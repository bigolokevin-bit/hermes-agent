// @vitest-environment jsdom
// console-release-surface 2.5：从值班台「去上线」跳进来时，发布面标题要能看出是哪个员工，
// 且被携带的动作类型要标出来（上下文走 URL 参数，发布面自己读，值班台不新增请求）。
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { must } from "@/test/must";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

import { ApprovalsPendingModulePage } from "@/modules/approvals/ApprovalsPendingModulePage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const EMP = "emp_AAA111";
const NAME = "王芳";

let root: Root | null = null;

const q = (id: string) => document.querySelector(`[data-testid="${id}"]`);
const text = (id: string) => (must(q(id), id).textContent ?? "").trim();
const attr = (id: string, name: string) => q(id)?.getAttribute(name) ?? null;

async function open(path: string): Promise<void> {
  await act(async () => {
    root?.unmount();
  });
  document.body.replaceChildren();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const page: ReactNode = <ApprovalsPendingModulePage />;
  await act(async () => {
    root?.render(<MemoryRouter initialEntries={[path]}>{page}</MemoryRouter>);
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

function serve(): void {
  api.fetchJSON.mockImplementation(async (raw: unknown) => {
    const url = String(raw ?? "");
    if (url.startsWith("/agent-api/api/release/overview")) {
      // 3.0：标题的员工名来自服务端发布面读口的 employees 行。
      return {
        employees: [
          {
            employeeId: EMP,
            name: NAME,
            title: "值班",
            lifecycleState: "draft",
            published: false,
            currentVersionId: null,
            currentVersionNo: null,
            checks: [],
            targets: [],
          },
        ],
        releases: { state: "ok", items: [] },
        asOf: "2026-12-16T02:51:04Z",
      };
    }
    if (url.startsWith("/agent-api/api/employees?")) {
      return { items: [{ employeeId: EMP, name: NAME, lifecycleState: "draft" }] };
    }
    if (url.startsWith("/agent-api/api/employee?")) {
      return { employeeId: EMP, lifecycleState: "draft", revision: 4 };
    }
    if (url.startsWith("/agent-api/api/employee-versions?")) {
      return { items: [{ versionNo: 1 }], nextCursor: null };
    }
    if (url.startsWith("/agent-api/api/workstations?")) return { items: [] };
    if (url.startsWith("/agent-api/api/audit?")) return { events: [] };
    return { items: [], nextCursor: null };
  });
}

beforeEach(() => {
  api.fetchJSON.mockReset();
  serve();
});

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = null;
});

describe("2.5 值班台上下文：标题与动作类型", () => {
  it("带 employeeId + action 跳进来 ⇒ 标题含该员工，动作标 data-picked", async () => {
    await open(`/approvals?tab=pending&view=release&employeeId=${EMP}&action=lifecycle`);
    expect(text("apr5-release-title")).toContain("对外上线");
    expect(text("apr5-release-title")).toContain(NAME);
    expect(attr("apr5-release-action-lifecycle", "data-picked")).toBe("1");
    // 其它动作不被点亮
    expect(attr("apr5-release-action-access", "data-picked")).toBeNull();
  });

  it("不带上下文 ⇒ 标题保持「对外上线」，不点亮任何动作", async () => {
    await open("/approvals?tab=pending&view=release");
    expect(text("apr5-release-title")).toBe("对外上线");
    for (const key of ["lifecycle", "access", "live-config", "decision"]) {
      expect(attr(`apr5-release-action-${key}`, "data-picked")).toBeNull();
    }
  });
});
