// @vitest-environment jsdom
/**
 * 3.1 四列显示格式与回包一致（真值列）：
 * - 成功率按 sampleCount 保留一位小数，84/85 = 98.8% 不许四舍五入成 99%；
 * - 今日已花 <$1 用 4 位小数，$0.011498 不许被压成 $0.01（更不能落 $0.00 冒充真零）；
 * - 技能列读口只回 skillCount、没回 skillRefs 时写「N 项」，不写「无」。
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

type RunRow = Record<string, unknown>;
type Scenario = { matrixRow: Record<string, unknown>; runs?: RunRow[] };

function serve({ matrixRow, runs = [] }: Scenario): void {
  mock.mockImplementation(async (url: string) => {
    const u = String(url);
    if (u.includes("/api/employees?")) return employees;
    if (u.endsWith("/api/matrix")) return { items: [matrixRow] };
    if (u.includes("/api/runs?")) return { items: runs };
    if (u.includes("/api/employee-stats")) return { total: 1, byLifecycle: { active: 1 } };
    if (u.includes("/api/health/sources")) return { sources: [{ state: "ok" }], asOf: "2026-11-24T06:20:18Z" };
    if (u.includes("/api/auth/me")) return { org_id: "t_seakoi_pilot" };
    if (u.includes("/api/workstations")) return { items: [{ bindingType: "group", status: "active" }] };
    if (u.includes("/api/effective-config")) return { version: { knowledgeScopes: ["kb"] }, grants: [{ expiresAt: null }] };
    if (u.includes("/api/approvals?status=all")) return { items: [] };
    return {};
  });
}

const BUDGET_ROW = {
  employeeId: EMP_ID,
  skillRefs: [] as string[],
  skillCount: 0,
  budget: { dailyTokens: 2000000, monthlyCostUsd: 100, perRunMaxUsd: 1 },
};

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
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

function runRow(status: string, costUsd?: number, startedAt?: string): RunRow {
  return { employeeId: EMP_ID, status, ...(costUsd === undefined ? {} : { costUsd }), ...(startedAt ? { startedAt } : {}) };
}

describe("员工列表 · 四列真值显示格式（3.1）", () => {
  it("成功率按样本保留一位小数：84 成功 + 1 失败 = 98.8%，不是 99%", async () => {
    const runs = [
      ...Array.from({ length: 84 }, () => runRow("completed")),
      runRow("failed"),
    ];
    serve({ matrixRow: BUDGET_ROW, runs });
    await render();
    const cell = q(`emp-rate-${EMP_ID}`);
    expect(cell?.textContent?.trim()).toBe("98.8%");
    expect(must(cell, "文本节点").textContent).not.toContain("99%");
    expect(cell?.getAttribute("title") ?? "").toContain("保留一位小数");
  });

  it("整数百分比不补小数位：3 成功 0 失败 = 100%", async () => {
    serve({
      matrixRow: BUDGET_ROW,
      runs: [runRow("completed"), runRow("completed"), runRow("completed")],
    });
    await render();
    expect(q(`emp-rate-${EMP_ID}`)?.textContent?.trim()).toBe("100%");
  });

  it("今日已花 <$1 保留 4 位小数：0.011498 → $0.0115（不压成 $0.01/$0.00）", async () => {
    serve({
      matrixRow: BUDGET_ROW,
      runs: [runRow("completed", 0.011498, new Date().toISOString())],
    });
    await render();
    const cell = q(`emp-cost-${EMP_ID}`);
    expect(must(cell, "文本节点").textContent).toContain("$0.0115");
    expect(cell?.querySelector(".emp-zero")).toBeNull();
  });

  it("技能读口只回计数、没回引用清单 → 写「3 项」，不写「无」", async () => {
    serve({ matrixRow: { ...BUDGET_ROW, skillRefs: [], skillCount: 3 } });
    await render();
    const cell = q(`emp-skills-${EMP_ID}`);
    const count = q(`emp-skill-count-${EMP_ID}`);
    expect(count?.textContent?.trim()).toBe("3 项");
    expect(cell?.querySelector(".emp-zero")).toBeNull();
    expect(count?.getAttribute("title") ?? "").toContain("skillCount");
  });
});
