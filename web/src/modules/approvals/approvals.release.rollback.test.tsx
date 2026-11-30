// @vitest-environment jsdom
// console-release-surface 2.4：上线回滚（无写口，阻塞声明）+ 配置回滚（走既有实时配置写口）。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { must } from "@/test/must";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

const edits = vi.hoisted(() => ({ saveEmployeeLiveField: vi.fn() }));
vi.mock("@/modules/employee-detail/employeeEdits", () => edits);

import { ApprovalsPendingModulePage } from "@/modules/approvals/ApprovalsPendingModulePage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const EMP = "emp_ABC123";
const ENTRY = `/approvals?tab=pending&view=release&employeeId=${EMP}`;
const REV = 7;

let root: Root | null = null;

const q = (id: string) => document.querySelector(`[data-testid="${id}"]`);
const text = (id: string) => (must(q(id), id).textContent ?? "").trim();
const attr = (id: string, name: string) => q(id)?.getAttribute(name) ?? null;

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

type Live = Record<string, unknown> | null;

function serve(options: { live?: Live; withHistory?: boolean } = {}): void {
  const live = options.live ?? null;
  const withHistory = options.withHistory ?? true;
  api.fetchJSON.mockImplementation(async (raw: unknown) => {
    const url = String(raw ?? "");
    if (url.startsWith("/agent-api/api/employees")) {
      return { items: [{ employeeId: EMP, name: "王芳" }], nextCursor: null };
    }
    if (url.startsWith("/agent-api/api/employee?id=")) {
      return { id: EMP, revision: REV, lifecycleState: "active" };
    }
    if (url.startsWith("/agent-api/api/employee-versions")) {
      return {
        items: withHistory
          ? [
              { versionNo: 6, knowledgeScopes: ["product_assistant", "nist-ai-rmf-100-1"], budget: { monthlyCostUsd: 100 } },
              { versionNo: 4, knowledgeScopes: ["product_assistant"], budget: { monthlyCostUsd: 80 } },
            ]
          : [],
      };
    }
    if (url.startsWith("/agent-api/api/effective-config")) {
      return {
        version: { versionNo: 6, knowledgeScopes: ["product_assistant", "nist-ai-rmf-100-1"], budget: { monthlyCostUsd: 100 } },
        liveConfig: live,
        overrides: live ? Object.keys(live) : [],
      };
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

beforeEach(() => {
  api.fetchJSON.mockReset();
  edits.saveEmployeeLiveField.mockReset();
  serve();
});

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  root = null;
  document.body.replaceChildren();
});

describe("console-release-surface 2.4：上线回滚 blocked + 配置回滚可写", () => {
  it("对外上线回滚写明不可回滚与原因，且不给按钮", async () => {
    await render();
    expect(text("apr5-release-rollback-launch-state")).toContain("当前不可回滚");
    expect(text("apr5-release-rollback-launch-reason")).toContain("没有对外上线的回滚写口");
    expect(q("apr5-release-rollback-launch")?.querySelector("button")).toBeNull();
    expect(text("apr5-release-rollback-config-note")).toContain("不是对外上线回滚");
  });

  it("配置回滚：点历史值 → 只带该字段 PATCH，写后读回并显示写前→写后", async () => {
    await render();
    // 默认选「知识范围」，v4 与当前不同 ⇒ 可点；v6 与当前相同 ⇒ 禁用
    expect(attr("apr5-release-rb-field-knowledgeScopes", "aria-pressed")).toBe("true");
    expect((q("apr5-release-rb-apply-knowledgeScopes-6") as HTMLButtonElement).disabled).toBe(true);
    expect(text("apr5-release-rb-current")).toContain("product_assistant");

    edits.saveEmployeeLiveField.mockImplementation(async () => {
      // 写入后读回：live 覆盖生效
      serve({ live: { knowledgeScopes: ["product_assistant"] } });
      return { revision: REV + 1 };
    });

    await click("apr5-release-rb-apply-knowledgeScopes-4");

    expect(edits.saveEmployeeLiveField).toHaveBeenCalledTimes(1);
    const call = edits.saveEmployeeLiveField.mock.calls[0] as unknown[];
    expect(call[0]).toBe(EMP);
    expect(call[1]).toBe(REV);
    expect(call[2]).toBe("knowledgeScopes");
    expect(call[3]).toEqual(["product_assistant"]);

    expect(text("apr5-release-rb-result")).toContain("写前");
    expect(text("apr5-release-rb-result")).toContain("写后");
    expect(text("apr5-release-rb-result")).toContain("配置回滚");
    expect(q("apr5-release-rb-fail")).toBeNull();
  });

  it("回滚失败：写口报错 ⇒ 写明当前生效值未变，不显示「已回退」结果", async () => {
    await render();
    edits.saveEmployeeLiveField.mockRejectedValue(new Error("403 forbidden"));
    await click("apr5-release-rb-apply-knowledgeScopes-4");
    expect(text("apr5-release-rb-fail")).toContain("当前生效值未变");
    expect(q("apr5-release-rb-result")).toBeNull();
  });

  it("版本历史为空 ⇒ 写「不清楚历史值，不猜」，不给回退按钮", async () => {
    await render();
    serve({ withHistory: false });
    await render();
    expect(text("apr5-release-rb-nohistory")).toContain("不猜");
    expect(document.querySelector('[data-testid^="apr5-release-rb-apply-"]')).toBeNull();
  });
});
