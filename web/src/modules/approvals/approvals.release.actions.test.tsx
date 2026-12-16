// @vitest-environment jsdom
// console-release-surface 3.0：发布动作历史改读 GET /agent-api/api/release/overview 的
// releases（不再逐动作码扫审计口）；按员工过滤展示；releases.state==="unavailable" 时
// 展示读取失败原因，不拿空列表冒充「没有记录」。
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { must } from "@/test/must";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

import { ApprovalsPendingModulePage } from "@/modules/approvals/ApprovalsPendingModulePage";
import { RELEASE_EVENT_LABEL } from "@/modules/approvals/ReleaseSurface";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const EMP = "emp_ABC123";
const EMP2 = "emp_DDD444";
const ENTRY = `/approvals?tab=pending&view=release&employeeId=${EMP}`;

let root: Root | null = null;

const q = (id: string) => document.querySelector(`[data-testid="${id}"]`);
const text = (id: string) => (must(q(id), id).textContent ?? "").trim();
const urls = () => api.fetchJSON.mock.calls.map((call) => String(call[0] ?? ""));

async function render(entry: string = ENTRY): Promise<void> {
  await act(async () => {
    root?.unmount();
  });
  document.body.replaceChildren();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const page: ReactNode = <ApprovalsPendingModulePage />;
  await act(async () => {
    root?.render(<MemoryRouter initialEntries={[entry]}>{page}</MemoryRouter>);
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

function employee(employeeId: string, name: string): Record<string, unknown> {
  return {
    employeeId,
    name,
    title: "",
    lifecycleState: "draft",
    published: false,
    currentVersionId: null,
    currentVersionNo: null,
    checks: [],
    targets: [],
  };
}

function serve(overview: Record<string, unknown>): void {
  api.fetchJSON.mockImplementation(async (raw: unknown) => {
    const url = String(raw ?? "");
    if (url === "/agent-api/api/release/overview") return overview;
    return { items: [], nextCursor: null };
  });
}

beforeEach(() => {
  api.fetchJSON.mockReset();
});

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  root = null;
  document.body.replaceChildren();
});

describe("3.0 请求形制：只读服务端发布面", () => {
  it("发布面只发一次 GET release/overview，不再逐动作码扫审计口", async () => {
    serve({ employees: [], releases: { state: "ok", items: [] }, asOf: "2026-12-16T02:51:04Z" });
    await render("/approvals?tab=pending&view=release");
    const overviewCalls = urls().filter((url) => url === "/agent-api/api/release/overview");
    expect(overviewCalls).toHaveLength(1);
    expect(urls().some((url) => url.startsWith("/agent-api/api/audit?"))).toBe(false);
    expect(urls().some((url) => url.startsWith("/agent-api/api/employees"))).toBe(false);
  });

  it("动作码标签常量：发布/生命周期两个码有中文标签，认不出的码原样展示", () => {
    expect(RELEASE_EVENT_LABEL["employee.release.published"]).toBe("发布上线");
    expect(RELEASE_EVENT_LABEL["employee.lifecycle.transitioned"]).toBe("生命周期切换");
  });
});

describe("3.0 发布记录：按员工过滤、如实渲染", () => {
  it("记录渲染时间/操作者/动作/前后状态，且只显示所选员工的行", async () => {
    serve({
      employees: [employee(EMP, "王芳"), employee(EMP2, "李工")],
      releases: {
        state: "ok",
        items: [
          {
            eventId: "evt_1",
            occurredAt: "2026-12-01T02:30:00.000Z",
            actor: { type: "user", id: "u_opsadmin" },
            responsibleHumanId: "1",
            action: "employee.release.published",
            employeeId: EMP,
            employeeVersionRef: "empv_2",
            beforeLifecycleState: "onboarding",
            afterLifecycleState: "active",
          },
          {
            eventId: "evt_2",
            occurredAt: "2026-12-02T02:30:00.000Z",
            actor: { type: "system", id: "employee-api" },
            action: "employee.lifecycle.transitioned",
            employeeId: EMP2,
            beforeLifecycleState: "draft",
            afterLifecycleState: "onboarding",
          },
          {
            eventId: null,
            occurredAt: null,
            actor: null,
            responsibleHumanId: "7",
            action: "employee.version.created",
            employeeId: EMP,
            beforeLifecycleState: null,
            afterLifecycleState: null,
          },
        ],
      },
      asOf: "2026-12-16T02:51:04Z",
    });
    await render();
    // 所选员工（王芳）的两条：发布上线 + 认不出的码原样。
    expect(text(`apr5-release-rel-at-${EMP}-0`)).toBe(
      new Date("2026-12-01T02:30:00.000Z").toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false }),
    );
    expect(text(`apr5-release-rel-actor-${EMP}-0`)).toBe("user · u_opsadmin");
    expect(text(`apr5-release-rel-action-${EMP}-0`)).toBe("发布上线");
    expect(text(`apr5-release-rel-transition-${EMP}-0`)).toBe("入职中 → 在岗");
    expect(text(`apr5-release-rel-at-${EMP}-1`)).toBe("记录里没有给出发生时刻");
    expect(text(`apr5-release-rel-actor-${EMP}-1`)).toBe("责任人 7");
    expect(text(`apr5-release-rel-action-${EMP}-1`)).toBe("employee.version.created");
    // 其它员工的记录不进这张卡；EMP2 的卡只显示它自己的行。
    expect(document.querySelector(`[data-testid="apr5-release-rel-row-${EMP}-2"]`)).toBeNull();
    expect(text(`apr5-release-rel-action-${EMP2}-0`)).toBe("生命周期切换");
    expect(text(`apr5-release-rel-transition-${EMP2}-0`)).toBe("草稿 → 入职中");
    // 审计编号可跳审计原文。
    const link = q(`apr5-release-rel-link-${EMP}-0`)?.getAttribute("href") ?? "";
    expect(link).toBe("/audit?detail=evt_1");
  });

  it("releases unavailable ⇒ 展示读取失败原因，不拿空列表冒充「没有记录」", async () => {
    serve({
      employees: [employee(EMP, "王芳")],
      releases: { state: "unavailable", items: [], detail: "审计读口返回 HTTP 503" },
      asOf: "2026-12-16T02:51:04Z",
    });
    await render();
    expect(q(`apr5-release-rel-unavailable-${EMP}`)).not.toBeNull();
    expect(text(`apr5-release-rel-unavailable-${EMP}`)).toContain("审计读口返回 HTTP 503");
    expect(text(`apr5-release-rel-unavailable-${EMP}`)).toContain("不拿空列表冒充");
    expect(q(`apr5-release-rel-empty-${EMP}`)).toBeNull();
  });

  it("releases ok 但该员工没有记录 ⇒ 如实写「没有发布动作记录」", async () => {
    serve({
      employees: [employee(EMP, "王芳")],
      releases: { state: "ok", items: [] },
      asOf: "2026-12-16T02:51:04Z",
    });
    await render();
    expect(q(`apr5-release-rel-empty-${EMP}`)).not.toBeNull();
    expect(text(`apr5-release-rel-empty-${EMP}`)).toContain("没有发布动作记录");
    expect(q(`apr5-release-rel-unavailable-${EMP}`)).toBeNull();
  });

  it("员工选择器用 overview.employees：选中枚 chip 按下（深链上下文）", async () => {
    serve({
      employees: [employee(EMP, "王芳"), employee(EMP2, "李工")],
      releases: { state: "ok", items: [] },
      asOf: "2026-12-16T02:51:04Z",
    });
    await render();
    const chip = q(`apr5-release-pick-${EMP}`);
    expect(chip).not.toBeNull();
    expect(chip?.getAttribute("aria-pressed")).toBe("true");
    expect(q(`apr5-release-pick-${EMP2}`)?.getAttribute("aria-pressed")).toBe("false");
    expect(text("apr5-release-title")).toContain("王芳");
    expect(text("apr5-release-asof")).toContain("数据截至");
  });
});