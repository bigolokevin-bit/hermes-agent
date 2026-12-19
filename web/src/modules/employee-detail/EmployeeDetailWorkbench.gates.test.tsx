// @vitest-environment jsdom
/**
 * workbench-ia 2.3：头部四门 chips 的上屏口径。
 * 三条用例钉住「真判据上屏」「腿失败不冒充未通过」「V3 恒未接策略」。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

vi.mock("@/lib/api", () => ({ fetchJSON: vi.fn() }));
vi.mock("@/modules/duty/api", () => ({
  fetchWorkstations: vi.fn(),
  fetchEffectiveConfig: vi.fn(),
  fetchApprovalsEvidence: vi.fn(),
}));
vi.mock("./ChatSessionsMini", () => ({ ChatSessionsMini: () => <div data-testid="stub-mini" /> }));
vi.mock("./EmployeeDetailRail", () => ({ default: () => <div data-testid="stub-rail" /> }));

import { fetchJSON } from "@/lib/api";
import { fetchApprovalsEvidence, fetchEffectiveConfig, fetchWorkstations } from "@/modules/duty/api";
import EmployeeDetailWorkbench from "@/modules/employee-detail/EmployeeDetailWorkbench";
import { must } from "@/test/must";

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const EMP = "emp_A3F1B2C4D5E6";

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  // 头部信息与四统计在本文件里无关：一律给空壳回包。
  vi.mocked(fetchJSON).mockImplementation(((url: string) => {
    if (url.includes("/api/employees")) return Promise.resolve({ items: [] });
    if (url.includes("/api/run-stats")) return Promise.resolve({ totals: {} });
    if (url.includes("/api/budget-usage")) return Promise.resolve({ items: [] });
    if (url.includes("/api/tasks")) return Promise.resolve({ items: [] });
    return Promise.resolve({});
  }) as never);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

async function render() {
  await act(async () => {
    root.render(
      <MemoryRouter>
        <EmployeeDetailWorkbench employeeId={EMP} renderChatHost={(): ReactNode => <div />} />
      </MemoryRouter>,
    );
  });
  // allSettled 后的 setState 需要再落一拍
  await act(async () => {
    await Promise.resolve();
  });
}

function verdict(key: string): string | null {
  return container.querySelector(`[data-testid="ed5-gate-${key}"]`)?.getAttribute("data-verdict") ?? null;
}

function chip(key: string): string {
  return must(container.querySelector(`[data-testid="ed5-gate-${key}"]`), "文本节点").textContent;
}

function href(key: string): string | null {
  return container.querySelector(`[data-testid="ed5-gate-${key}"]`)?.getAttribute("href") ?? null;
}

describe("EmployeeDetailWorkbench 四门 chips（2.3）", () => {
  it("真判据：四门按 readiness 纯函数出 pass/fail，按钮可点进对应分区", async () => {
    vi.mocked(fetchWorkstations).mockResolvedValue([
      { stationId: "st_1", bindingType: "group", status: "active", channel: "feishu" },
    ] as never);
    vi.mocked(fetchEffectiveConfig).mockResolvedValue({
      scopes: ["product_assistant"],
      grants: [{ expiresAt: "2027-12-31T00:00:00Z" }],
      resolvedAt: null,
    });
    vi.mocked(fetchApprovalsEvidence).mockResolvedValue([
      { subjectId: EMP, status: "approved", expiresAt: "2027-12-31T00:00:00Z", hasApprover: true },
    ] as never);

    await render();

    expect(verdict("V1")).toBe("pass");
    expect(chip("V1")).toContain("V1 群@");
    expect(chip("V1")).toContain("通过");
    expect(verdict("V2")).toBe("pass");
    expect(verdict("V6")).toBe("pass");
    // V3：GATE_READ_PORTS 登记不可判定 → 整门「未接策略」，既不 pass 也不 fail
    expect(verdict("V3")).toBe("policy");
    expect(chip("V3")).toContain("未接策略");
    // 点击进分区：四门实体在配置分区「权限与授权」，V6 落审批分区
    expect(href("V1")).toContain("zone=permission");
    expect(href("V6")).toContain("zone=approvals");
    // PC-1：证据腿不再手写 limit=200（上游单页上限 100，cap 收口到
    // APPROVALS_AGGREGATE_LIMIT 默认值）。
    expect(
      vi.mocked(fetchApprovalsEvidence).mock.calls.every(
        (c) => c[0] === undefined || Number(c[0]) <= 100,
      ),
    ).toBe(true);
  });

  it("腿失败：该门 unknown + 原因进 title，绝不落成未通过", async () => {
    vi.mocked(fetchWorkstations).mockRejectedValue(new Error("401 console.unauthenticated"));
    vi.mocked(fetchEffectiveConfig).mockResolvedValue({ scopes: [], grants: [], resolvedAt: null });
    vi.mocked(fetchApprovalsEvidence).mockRejectedValue(new Error("403 console.forbidden"));

    await render();

    expect(verdict("V1")).toBe("unknown");
    expect(chip("V1")).toContain("待核实");
    const title = must(container.querySelector('[data-testid="ed5-gate-V1"]'), "节点").getAttribute("title") ?? "";
    expect(title).toContain("工位信息不可用");
    expect(title).toContain("401");
    // V2 腿成功但判据不满足 → 真实 fail（区别于读口失败）
    expect(verdict("V2")).toBe("fail");
    expect(chip("V2")).toContain("未通过");
    expect(verdict("V6")).toBe("unknown");
  });
});
