// @vitest-environment jsdom
// console-release-surface 2.2：上线动作清单与详情只读审计事件（契约 release-surface-observable-fields）。
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { must } from "@/test/must";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

import { ApprovalsPendingModulePage } from "@/modules/approvals/ApprovalsPendingModulePage";
import { RELEASE_AUDIT_ACTIONS, releaseAuditUrl } from "@/modules/approvals/ReleaseSurface";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const EMP = "emp_ABC123";
const ENTRY = `/approvals?tab=pending&view=release&employeeId=${EMP}`;

let root: Root | null = null;

const q = (id: string) => document.querySelector(`[data-testid="${id}"]`);
const text = (id: string) => (must(q(id), id).textContent ?? "").trim();
const urls = () => api.fetchJSON.mock.calls.map((call) => String(call[0] ?? ""));

async function render(entry: string, page: ReactNode): Promise<void> {
  await act(async () => {
    root?.unmount();
  });
  document.body.replaceChildren();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<MemoryRouter initialEntries={[entry]}>{page}</MemoryRouter>);
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

function serve(events: unknown[]): void {
  api.fetchJSON.mockImplementation(async (raw: unknown) => {
    const url = String(raw ?? "");
    if (url.startsWith("/agent-api/api/employees")) {
      // 实测形状：行键是 employeeId（不是 id）。用真形状做夹具，免得解析器写错也全绿。
      return { items: [{ employeeId: EMP, name: "王芳" }], nextCursor: null };
    }
    if (url.startsWith("/agent-api/api/audit?")) {
      const action = new URL(url, "http://x").searchParams.get("action") ?? "";
      const rows = (events as { action?: string }[]).filter((event) => (event?.action ?? "") === action);
      return { events: rows };
    }
    return { items: [], nextCursor: null };
  });
}

beforeEach(() => {
  api.fetchJSON.mockReset();
  serve([]);
});

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  root = null;
  document.body.replaceChildren();
});

describe("console-release-surface 2.2：请求形制钉死", () => {
  it("审计读口逐字带 action=<动作码>&resourceId=<裸员工 id>", () => {
    const url = releaseAuditUrl("employee.lifecycle.transitioned", EMP);
    expect(url).toContain("action=employee.lifecycle.transitioned&resourceId=emp_ABC123");
    expect(url).not.toContain("employee%3A");
    expect(url).not.toContain("resourceId=employee:");
    expect(url).toContain("limit=20");
    expect(url.startsWith("/agent-api/api/audit?")).toBe(true);
  });

  it("四个动作码都是契约里实测过的常量", () => {
    expect(RELEASE_AUDIT_ACTIONS.map((action) => action.code)).toEqual([
      "employee.lifecycle.transitioned",
      "employee.access_mode_changed",
      "employee.live_config_changed",
      "approval.decided",
    ]);
  });
});

describe("console-release-surface 2.2：动作清单与详情", () => {
  it("只渲染操作者/生效时刻两列；缺 occurredAt 不拿 recordedAt 冒充", async () => {
    serve([
      {
        eventId: "evt_1",
        occurredAt: "2026-12-01T02:30:00.000Z",
        recordedAt: "2026-12-01T03:00:00.000Z",
        actor: { type: "user", id: "u_opsadmin" },
        action: "employee.lifecycle.transitioned",
        resource: { type: "employee", id: EMP },
      },
      {
        eventId: "evt_2",
        recordedAt: "2026-12-01T01:00:00.000Z",
        actor: { type: "system", id: "employee-api" },
        action: "approval.decided",
        resource: { type: "employee", id: EMP },
      },
    ]);
    await render(ENTRY, <ApprovalsPendingModulePage />);
    expect(q("apr5-release-log-table")).not.toBeNull();
    expect(text("apr5-release-log-actor-0")).toBe("u_opsadmin");
    expect(text("apr5-release-log-actor-1")).toBe("employee-api");
    // 有 occurredAt 的按上海时区展示；缺的写「没有给出发生时刻」，不落 recordedAt。
    expect(text("apr5-release-log-at-0")).toBe(new Date("2026-12-01T02:30:00.000Z").toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false }));
    expect(text("apr5-release-log-at-1")).toBe("记录里没有给出发生时刻");
    // 两列之外的字段不在表格里（生效目标 / 回滚基线只以「不可观察 + 原因」出现）。
    expect(text("apr5-release-unobservable-target")).toContain("不可观察");
    expect(text("apr5-release-unobservable-baseline")).toContain("不可观察");
    const link = q("apr5-release-log-link-0")?.getAttribute("href") ?? "";
    expect(link).toBe("/audit?detail=evt_1");
    // 员工选择器认真形状 employeeId：选中的那枚 chip 必须按下（台账 200 却一枚 chip 都渲染不出来是实机踩过的坑）。
    const chip = q(`apr5-release-pick-${EMP}`);
    expect(chip).not.toBeNull();
    expect(chip?.getAttribute("aria-pressed")).toBe("true");
    // 请求 URL 真带过滤，且每个动作码各一次。
    const auditUrls = urls().filter((url) => url.startsWith("/agent-api/api/audit?"));
    expect(auditUrls).toHaveLength(4);
    for (const action of RELEASE_AUDIT_ACTIONS) {
      expect(auditUrls.some((url) => url.includes(`action=${action.code}&resourceId=${EMP}`))).toBe(true);
    }
  });

  it("窗口内查不到动作时写明空态、窗口与过滤条件", async () => {
    serve([]);
    await render(ENTRY, <ApprovalsPendingModulePage />);
    expect(q("apr5-release-log-table")).toBeNull();
    expect(text("apr5-release-log-empty")).toContain("所选窗口内没有上线动作");
    const cond = text("apr5-release-log-empty-cond");
    expect(cond).toContain("窗口");
    expect(cond).toContain("employee.lifecycle.transitioned");
    expect(cond).toContain(EMP);
  });

  it("未选员工不读审计，并说明为什么不列行", async () => {
    await render("/approvals?tab=pending&view=release", <ApprovalsPendingModulePage />);
    expect(text("apr5-release-needs-scope")).toContain("先选一位员工");
    expect(urls().some((url) => url.startsWith("/agent-api/api/audit?"))).toBe(false);
  });
});
