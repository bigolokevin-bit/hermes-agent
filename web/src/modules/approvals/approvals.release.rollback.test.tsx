// @vitest-environment jsdom
// console-release-surface 2.4：上线回滚（无写口，阻塞声明）+ 版本内容回滚
// （POST /api/employee-version-rollback：用旧版内容新建一个版本，不改写历史）。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { must } from "@/test/must";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

import { ApprovalsPendingModulePage } from "@/modules/approvals/ApprovalsPendingModulePage";
import { ApiError } from "@/lib/api-error";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const EMP = "emp_ABC123";
const ENTRY = `/approvals?tab=pending&view=release&employeeId=${EMP}`;
const ROLLBACK_URL = "/agent-api/api/employee-version-rollback";

let root: Root | null = null;

const q = (id: string) => document.querySelector(`[data-testid="${id}"]`);
function text(id: string): string {
  const node = must(q(id), id).textContent;
  if (node === null) throw new Error(`节点没有文本：${id}`);
  return node.trim();
}

async function render(): Promise<void> {
  await act(async () => {
    root?.unmount();
  });
  document.body.replaceChildren();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <MemoryRouter initialEntries={[ENTRY]}>
        <ApprovalsPendingModulePage />
      </MemoryRouter>,
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

type PostHandler = (url: string, init?: RequestInit) => Promise<unknown> | unknown;

function serve(options: { withHistory?: boolean; post?: PostHandler } = {}): void {
  const withHistory = options.withHistory ?? true;
  api.fetchJSON.mockImplementation(async (raw: unknown, init?: RequestInit) => {
    const url = String(raw ?? "");
    if (url === ROLLBACK_URL && init?.method === "POST") {
      if (options.post) return await options.post(url, init);
      return { id: "empv_7", versionNo: 7, effectiveFrom: "2026-12-03T04:00:00.000Z" };
    }
    if (url.startsWith("/agent-api/api/employees")) {
      return { items: [{ employeeId: EMP, name: "王芳" }], nextCursor: null };
    }
    if (url.startsWith("/agent-api/api/employee?id=")) {
      return { id: EMP, revision: 7, lifecycleState: "active" };
    }
    if (url.startsWith("/agent-api/api/employee-versions")) {
      return {
        items: withHistory
          ? [
              { id: "empv_6", versionNo: 6, effectiveFrom: "2026-12-01T04:00:00.000Z", changeNote: "v6 当前生效" },
              { id: "empv_4", versionNo: 4, effectiveFrom: "2026-11-20T04:00:00.000Z", changeNote: "v4 旧版" },
            ]
          : [],
      };
    }
    if (url.startsWith("/agent-api/api/effective-config")) {
      return { version: { versionNo: 6 } };
    }
    if (url.startsWith("/agent-api/api/workstations")) return { items: [] };
    if (url.startsWith("/agent-api/api/audit?")) return { events: [] };
    if (url.startsWith("/agent-api/api/approvals")) return { items: [], nextCursor: null };
    return { items: [], nextCursor: null };
  });
}

async function click(id: string): Promise<void> {
  const el = q(id) as HTMLElement | null;
  expect(el).not.toBeNull();
  await act(async () => {
    el?.click();
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

function posts(): Array<{ url: string; init?: RequestInit }> {
  return api.fetchJSON.mock.calls
    .map((call) => ({ url: String(call[0] ?? ""), init: call[1] as RequestInit | undefined }))
    .filter((call) => call.init?.method === "POST");
}

beforeEach(() => {
  document.cookie = "console_csrf=csrf-test; path=/";
  api.fetchJSON.mockReset();
  serve();
});

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  root = null;
  document.body.replaceChildren();
  document.cookie = "console_csrf=; path=/; max-age=0";
});

describe("console-release-surface 2.4：上线回滚 blocked + 版本内容回滚走同一端点", () => {
  it("对外上线回滚写明不可回滚与原因，且不给按钮", async () => {
    await render();
    expect(text("apr5-release-rollback-launch-state")).toContain("当前不可回滚");
    expect(text("apr5-release-rollback-launch-reason")).toContain("没有对外上线（发布）的回滚写操作");
    expect(q("apr5-release-rollback-launch")?.querySelector("button")).toBeNull();
    expect(text("apr5-release-rollback-config-note")).toContain("回滚=用这个版本的内容新建一个版本");
  });

  it("二次确认写明「不改写历史」→ 确认后 POST 同一端点，成功显示新版本号与生效时间", async () => {
    await render();
    await click("apr5-release-rb-apply-empv_4");
    expect(q("apr5-release-rb-confirm-empv_4")).not.toBeNull();
    expect(text("apr5-release-rb-confirm-empv_4")).toContain("回滚=用这个版本的内容新建一个版本，历史版本不会被改写");
    expect(posts()).toHaveLength(0);

    await click("apr5-release-rb-confirm-go-empv_4");

    expect(posts()).toHaveLength(1);
    expect(posts()[0].url).toBe(ROLLBACK_URL);
    expect(JSON.parse(String(posts()[0].init?.body))).toEqual({ employeeId: EMP, versionId: "empv_4" });
    expect(text("apr5-release-rb-result")).toContain("已创建新版本 v7");
    expect(text("apr5-release-rb-result")).toContain("生效时间");
    expect(text("apr5-release-rb-result")).toContain("历史版本没有被改写");
    expect(q("apr5-release-rb-fail")).toBeNull();
    // 写后重读：版本列表至少读过两次（首读 + 回滚后重读）。
    const reads = api.fetchJSON.mock.calls.filter((call) => String(call[0] ?? "").startsWith("/agent-api/api/employee-versions"));
    expect(reads.length).toBeGreaterThanOrEqual(2);
  });

  it("失败不造成功：noop 如实写当前版本，不显示「已创建新版本」", async () => {
    serve({
      post: () =>
        Promise.reject(
          new ApiError("noop", {
            status: 400,
            body: JSON.stringify({ code: "employee.rollback_noop", message: "already head" }),
            url: ROLLBACK_URL,
          }),
        ),
    });
    await render();
    await click("apr5-release-rb-apply-empv_6");
    await click("apr5-release-rb-confirm-go-empv_6");
    expect(text("apr5-release-rb-fail")).toContain("employee.rollback_noop");
    expect(text("apr5-release-rb-fail")).toContain("就是当前生效版本");
    expect(q("apr5-release-rb-result")).toBeNull();
  });

  it("版本历史为空 ⇒ 写「不清楚有哪些版本，不猜」，不给回滚按钮", async () => {
    serve({ withHistory: false });
    await render();
    expect(text("apr5-release-rb-nohistory")).toContain("不猜");
    expect(document.querySelector('[data-testid^="apr5-release-rb-apply-"]')).toBeNull();
  });
});
