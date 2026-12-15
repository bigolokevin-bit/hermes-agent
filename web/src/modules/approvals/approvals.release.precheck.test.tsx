// @vitest-environment jsdom
// console-release-surface 2.3：上线前检查——可取证项参与判定，无读口/无闸项降级为「提示，不参与拦截」，读到失败不冒充通过。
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
const ENTRY = `/approvals?tab=pending&view=release&employeeId=${EMP}`;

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
  const page: ReactNode = <ApprovalsPendingModulePage />;
  await act(async () => {
    root?.render(<MemoryRouter initialEntries={[ENTRY]}>{page}</MemoryRouter>);
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

type Fixture = {
  employee?: unknown | "fail";
  versions?: unknown[] | "fail";
  workstations?: unknown[] | "fail";
};

function serve(fixture: Fixture): void {
  api.fetchJSON.mockImplementation(async (raw: unknown) => {
    const url = String(raw ?? "");
    if (url.startsWith("/agent-api/api/employee?")) {
      if (fixture.employee === "fail") throw new Error("读不到员工");
      return fixture.employee ?? { employeeId: EMP, lifecycleState: "draft", revision: 4 };
    }
    if (url.startsWith("/agent-api/api/employee-versions?")) {
      if (fixture.versions === "fail") throw new Error("读不到版本");
      return { items: fixture.versions ?? [{ versionNo: 1 }], nextCursor: null };
    }
    if (url.startsWith("/agent-api/api/workstations?")) {
      if (fixture.workstations === "fail") throw new Error("读不到工位");
      return { items: fixture.workstations ?? [] };
    }
    if (url.startsWith("/agent-api/api/audit?")) return { events: [] };
    return { items: [], nextCursor: null };
  });
}

beforeEach(() => {
  api.fetchJSON.mockReset();
  serve({});
});

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  root = null;
  document.body.replaceChildren();
});

describe("2.3 上线前检查", () => {
  it("可取证三项参与判定：草稿员工缺工位 ⇒ workstation fail 且结论写「会被服务端拒绝」", async () => {
    serve({ employee: { employeeId: EMP, lifecycleState: "draft" }, versions: [{ versionNo: 1 }], workstations: [] });
    await render();
    const block = q("apr5-release-precheck");
    expect(block).not.toBeNull();
    expect(text("apr5-release-precheck-gate")).toContain("拦截由服务端迁移闸执行");
    expect(q("apr5-release-check-lifecycle")).not.toBeNull();
    expect(q("apr5-release-check-version")).not.toBeNull();
    expect(q("apr5-release-check-workstation")).not.toBeNull();
    expect(attr("apr5-release-check-lifecycle", "data-check")).toBe("pass");
    expect(attr("apr5-release-check-version", "data-check")).toBe("pass");
    expect(attr("apr5-release-check-workstation", "data-check")).toBe("fail");
    expect(attr("apr5-release-check-workstation", "data-blocks")).toBe("1");
    expect(text("apr5-release-check-state-workstation")).toContain("未通过");
    // 每项都必须写得出取证方式
    for (const key of ["lifecycle", "version", "workstation", "identity", "approval"]) {
      expect(text(`apr5-release-check-evidence-${key}`)).toContain("取证方式：");
    }
    expect(text("apr5-release-precheck-verdict")).toContain("会被服务端拒绝");
  });

  it("身份绑定读口已接（只读）/ 无闸项降级为提示且不参与拦截", async () => {
    serve({ employee: { employeeId: EMP, lifecycleState: "draft" }, versions: [{ versionNo: 1 }], workstations: [{ id: "ws", status: "active" }] });
    await render();
    for (const key of ["identity", "approval"]) {
      expect(attr(`apr5-release-check-${key}`, "data-check")).toBe("hint");
      expect(attr(`apr5-release-check-${key}`, "data-blocks")).toBe("0");
      expect(text(`apr5-release-check-state-${key}`)).toContain("提示");
    }
    // 读口已接：detail 必须说「读口已接」并点名 employee-identity-links，
    // evidence 保留写口事实（POST/DELETE），且不再出现「无读口」。
    expect(text("apr5-release-check-detail-identity")).toContain("读口已接");
    expect(text("apr5-release-check-detail-identity")).toContain("employee-identity-links");
    expect(text("apr5-release-check-evidence-identity")).toContain("GET /agent-api/api/employee-identity-links?id=");
    expect(text("apr5-release-check-evidence-identity")).toContain("POST/DELETE /api/employees/{id}/identity-links");
    expect(text("apr5-release-check-detail-identity")).not.toContain("无读口");
    expect(text("apr5-release-check-detail-approval")).toContain("无服务端闸");
    // 可取证项全过 ⇒ 结论不得说「会被拒」
    expect(text("apr5-release-precheck-verdict")).not.toContain("会被服务端拒绝");
    expect(text("apr5-release-precheck-verdict")).toContain("服务端仍会在写入时复验");
  });

  it("前置读口失败 ⇒ 可取证项落 unknown，不冒充通过（结论写「读不到」）", async () => {
    serve({ employee: "fail", versions: "fail", workstations: "fail" });
    await render();
    expect(q("apr5-release-precheck")).not.toBeNull();
    expect(attr("apr5-release-precheck", "data-precheck")).toBe("ok");
    for (const key of ["lifecycle", "version", "workstation"]) {
      expect(attr(`apr5-release-check-${key}`, "data-check")).toBe("unknown");
      expect(attr(`apr5-release-check-${key}`, "data-blocks")).toBe("1");
    }
    // 读不到 ≠ 通过：结论必须提示不可当作已检查
    expect(text("apr5-release-precheck-verdict")).toContain("读不到");
    expect(text("apr5-release-precheck-verdict")).not.toContain("都已通过");
  });
});
