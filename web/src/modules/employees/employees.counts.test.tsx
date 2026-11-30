// @vitest-environment jsdom
/**
 * 3.2 计数一致：卡底「按已加载 N 人统计」与表格可见行数必须同源可核，
 * 页头四个数的口径句也必须写「可见 M 人」而不是含混的「已加载 N 人」——
 * 页头四个数由 availabilityCounts(visibleItems) 派生（筛选后行数），
 * 而 N 是已加载行数；两者不等时（部门桶本地筛选）文案必须把两个数都写出来。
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

const IDS = ["emp_AAAA1111BBBB2222", "emp_CCCC3333DDDD4444", "emp_EEEE5555FFFF6666"];

const employees = {
  items: [
    { employeeId: IDS[0], name: "小鲤", title: "内容编辑", lifecycleState: "active", department: "内容中心", updatedAt: "2026-11-17T05:52:48.030Z" },
    { employeeId: IDS[1], name: "小鲸", title: "内容审核", lifecycleState: "active", department: "内容中心", updatedAt: "2026-11-17T05:52:48.030Z" },
    { employeeId: IDS[2], name: "小鲲", title: "平台工程", lifecycleState: "active", department: "技术中心", updatedAt: "2026-11-17T05:52:48.030Z" },
  ],
};

const budget = { dailyTokens: 2000000, monthlyCostUsd: 100, perRunMaxUsd: 1 };

function serve(): void {
  mock.mockImplementation(async (url: string) => {
    const u = String(url);
    if (u.includes("/api/employees?")) return employees;
    if (u.endsWith("/api/matrix")) {
      return { items: IDS.map((employeeId) => ({ employeeId, skillRefs: [], skillCount: 0, budget })) };
    }
    if (u.includes("/api/runs?")) return { items: [] };
    if (u.includes("/api/employee-stats")) return { total: 3, byLifecycle: { active: 3 } };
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

async function render(entry = "/employees"): Promise<void> {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[entry]}>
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
const rows = () => container.querySelectorAll('[data-testid^="employees-row-"]');

describe("员工列表 · 计数一致（3.2）", () => {
  it("无筛选：卡底写「按已加载 N 人统计」，N 与表格行数、读口 items 数三者相等", async () => {
    serve();
    await render();
    const notes = q("emp-list-notes");
    expect(notes?.getAttribute("data-loaded-count")).toBe("3");
    expect(notes?.getAttribute("data-visible-count")).toBe("3");
    expect(q("emp-list-scope-note")?.textContent?.trim()).toBe("按已加载 3 人统计");
    expect(rows().length).toBe(3);
    for (const id of IDS) expect(q(`employees-row-${id}`)).not.toBeNull();
  });

  it("部门桶筛选后：可见 2 / 已加载 3，卡底与页头口径句都写明两个数", async () => {
    serve();
    await render("/employees?dept=内容中心");
    const notes = q("emp-list-notes");
    expect(notes?.getAttribute("data-loaded-count")).toBe("3");
    expect(notes?.getAttribute("data-visible-count")).toBe("2");
    const note = must(q("emp-list-scope-note"), "文本节点").textContent?.trim();
    expect(note).toContain("已加载 3 人");
    expect(note).toContain("可见 2 人统计");
    expect(rows().length).toBe(2);
    expect(q(`employees-row-${IDS[2]}`)).toBeNull();
    const title = q("emp-page-summary")?.getAttribute("title") ?? "";
    expect(title).toContain("按当前可见 2 人逐行派生");
    expect(title).toContain("已加载 3 人");
  });

  it("筛选到零行时仍区分「已加载 N」与「可见 0」，不把 N 当行数", async () => {
    serve();
    await render("/employees?dept=不存在的部门");
    const notes = q("emp-list-notes");
    expect(notes?.getAttribute("data-loaded-count")).toBe("3");
    expect(notes?.getAttribute("data-visible-count")).toBe("0");
    expect(rows().length).toBe(0);
    expect(must(q("emp-list-scope-note"), "文本节点").textContent).toContain("可见 0 人统计");
  });
});
