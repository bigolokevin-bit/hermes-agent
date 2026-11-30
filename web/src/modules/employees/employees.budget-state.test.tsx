// @vitest-environment jsdom
/**
 * 2.4 今日预算读口：预算档三态不可互冒充——
 * `set` 有预算档（悬停可见月成本/单次/日 token 上限）、
 * `unset` 读口通但该员工未设预算（格内带「未设预算」标签）、
 * `unknown` 读不到（矩阵腿失败或回包无该员工行，带「预算读不到」标签）。
 * 今日已花仍取运行读口 costToday；台账口是 per-employee 查询，不在这里放大成 N 次请求。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

vi.mock("@/lib/api", () => ({ fetchJSON: vi.fn() }));

vi.mock("@nous-research/ui", () => ({
  Badge: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  Button: ({
    children,
    onClick,
    ...rest
  }: {
    children?: ReactNode;
    onClick?: () => void;
    [k: string]: unknown;
  }) => (
    <button type="button" onClick={onClick} {...(rest as Record<string, never>)}>
      {children}
    </button>
  ),
  Card: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  CardContent: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
}));

import { fetchJSON } from "@/lib/api";
import EmployeesModulePage from "@/modules/employees/EmployeesModulePage";
import { must } from "@/test/must";

const mock = vi.mocked(fetchJSON);
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const EMP_ID = "emp_AAAA1111BBBB2222";

const employees = {
  items: [
    {
      employeeId: EMP_ID,
      name: "小鲤",
      title: "内容编辑",
      lifecycleState: "active",
      updatedAt: "2026-11-17T05:52:48.030Z",
      department: "内容中心",
    },
  ],
};

type MatrixRow = Record<string, unknown>;
type Scenario = { matrixRow: MatrixRow | null; matrixFails?: boolean };

function serve({ matrixRow, matrixFails }: Scenario): void {
  mock.mockImplementation(async (url: string) => {
    const u = String(url);
    if (u.includes("/api/employees?")) return employees;
    if (u.endsWith("/api/matrix")) {
      if (matrixFails) throw new Error("502 matrix upstream down");
      return { items: matrixRow ? [matrixRow] : [] };
    }
    if (u.includes("/api/runs?")) return { items: [] };
    if (u.includes("/api/employee-stats")) return { total: 1, byLifecycle: { active: 1 } };
    if (u.includes("/api/health/sources")) return { sources: [{ state: "ok" }], asOf: "2026-11-24T06:20:18Z" };
    if (u.includes("/api/auth/me")) return { org_id: "t_seakoi_pilot" };
    if (u.includes("/api/workstations")) return { items: [{ bindingType: "group", status: "active" }] };
    if (u.includes("/api/effective-config")) return { version: { knowledgeScopes: ["kb"] }, grants: [{ expiresAt: null }] };
    if (u.includes("/api/approvals?status=all")) return { items: [] };
    return {};
  });
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  mock.mockReset();
});

async function render(): Promise<void> {
  await act(async () => {
    root.render(
      <MemoryRouter>
        <EmployeesModulePage />
      </MemoryRouter>,
    );
  });
  // 第二腿（矩阵 + 运行）在首屏之后到位，再给一拍。
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

describe("员工列表 · 今日预算读口（2.4）", () => {
  it("矩阵回传预算档时标 set，格内不带标签，悬停可见月成本上限", async () => {
    serve({
      matrixRow: {
        employeeId: EMP_ID,
        skillRefs: ["skill:写作"],
        skillCount: 1,
        budget: { dailyTokens: 2000000, monthlyCostUsd: 100, perRunMaxUsd: 1 },
      },
    });
    await render();
    const cell = q(`emp-cost-${EMP_ID}`);
    expect(cell?.getAttribute("data-budget-state")).toBe("set");
    expect(q(`emp-budget-state-${EMP_ID}`)).toBeNull();
    expect(cell?.getAttribute("title") ?? "").toContain("月成本上限");
    expect(cell?.getAttribute("title") ?? "").toContain("单次上限");
  });

  it("读口通但该员工未设预算（budget 对象在、字段全空）→ 标签「未设预算」，与「读不到」分开", async () => {
    serve({ matrixRow: { employeeId: EMP_ID, skillRefs: [], skillCount: 0, budget: {} } });
    await render();
    const cell = q(`emp-cost-${EMP_ID}`);
    expect(cell?.getAttribute("data-budget-state")).toBe("unset");
    const tag = q(`emp-budget-state-${EMP_ID}`);
    expect(tag?.textContent?.trim()).toBe("未设预算");
    const title = tag?.getAttribute("title") ?? "";
    expect(title).toContain("未设预算");
    expect(title).toContain("不是读不到");
  });

  it("矩阵腿失败 → 标签「预算读不到」，不冒充「未设预算」", async () => {
    serve({ matrixRow: null, matrixFails: true });
    await render();
    const cell = q(`emp-cost-${EMP_ID}`);
    expect(cell?.getAttribute("data-budget-state")).toBe("unknown");
    const tag = q(`emp-budget-state-${EMP_ID}`);
    expect(tag?.textContent?.trim()).toBe("预算读不到");
    const title = tag?.getAttribute("title") ?? "";
    expect(title).toContain("读不到");
    expect(title).toContain("不冒充「未设预算」");
    // 今日已花一条仍可读（运行腿成功且窗口取全 → 真空集「无」），本行不因预算腿失败丢读数。
    expect(must(cell, "文本节点").textContent).toContain("无");
  });

  it("矩阵回包不带 budget 对象 → 也算读不到（不是未设）", async () => {
    serve({ matrixRow: { employeeId: EMP_ID, skillRefs: [], skillCount: 0 } });
    await render();
    expect(q(`emp-cost-${EMP_ID}`)?.getAttribute("data-budget-state")).toBe("unknown");
    expect(q(`emp-budget-state-${EMP_ID}`)?.textContent?.trim()).toBe("预算读不到");
  });

  it("矩阵回包没有该员工行 → 也算读不到（不是未设）", async () => {
    serve({ matrixRow: null });
    await render();
    expect(q(`emp-cost-${EMP_ID}`)?.getAttribute("data-budget-state")).toBe("unknown");
    expect(q(`emp-budget-state-${EMP_ID}`)?.textContent?.trim()).toBe("预算读不到");
  });
});
