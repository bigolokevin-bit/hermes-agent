// @vitest-environment jsdom
/**
 * workbench-ia 2.4：头部预算三行的上屏口径。
 * 三条用例钉住「真值 + 比例预警」「缺台账行写无台账行、缺预算线写未设定」「读口失败写未接入」。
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
  vi.mocked(fetchWorkstations).mockResolvedValue([] as never);
  vi.mocked(fetchEffectiveConfig).mockResolvedValue({ scopes: [], grants: [], resolvedAt: null });
  vi.mocked(fetchApprovalsEvidence).mockResolvedValue([] as never);
  vi.mocked(fetchJSON).mockImplementation(((url: string) => {
    if (url.includes("/api/employees")) return Promise.resolve({ items: [] });
    if (url.includes("/api/run-stats")) return Promise.resolve({ totals: {} });
    if (url.includes("/api/budget-usage")) return Promise.resolve({ items: [] });
    if (url.includes("/api/tasks")) return Promise.resolve({ items: [] });
    if (url.includes("/api/effective-config")) return Promise.resolve({});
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
  await act(async () => {
    await Promise.resolve();
  });
}

function text(testid: string): string {
  return must(container.querySelector(`[data-testid="${testid}"]`), "文本节点").textContent;
}

function attr(testid: string, name: string): string | null {
  return container.querySelector(`[data-testid="${testid}"]`)?.getAttribute(name) ?? null;
}

describe("EmployeeDetailWorkbench 预算三行（2.4）", () => {
  it("真值：今日/本月/预算线三行 + 比例与预警档", async () => {
    vi.mocked(fetchJSON).mockImplementation(((url: string) => {
      if (url.includes("/api/employees")) return Promise.resolve({ items: [] });
      if (url.includes("/api/run-stats")) return Promise.resolve({ totals: {} });
      if (url.includes("/api/tasks")) return Promise.resolve({ items: [] });
      if (url.includes("periodKind=month")) return Promise.resolve({ items: [{ costUsd: 80 }] });
      if (url.includes("/api/budget-usage")) return Promise.resolve({ items: [{ costUsd: 12.5 }] });
      if (url.includes("/api/effective-config")) {
        return Promise.resolve({ version: { budget: { monthlyCostUsd: 100, dailyTokens: 2000000 } } });
      }
      return Promise.resolve({});
    }) as never);

    await render();

    expect(text("ed5-budget-today-value")).toContain("$12.50");
    expect(text("ed5-budget-month-value")).toContain("$80.00");
    expect(text("ed5-budget-cap-value")).toContain("$100.00");
    // 80 / 100 = 80.0%，落「偏高」档（60%–85%）
    expect(text("ed5-budget-ratio")).toContain("80.0%");
    expect(text("ed5-budget-ratio")).toContain("偏高");
    expect(attr("ed5-budget-ratio", "data-level")).toBe("watch");
    // 今日行明写没有美元上限，不编一个上限出来
    expect(text("ed5-budget-footnote")).toContain("今日无美元上限");

    const urls = vi.mocked(fetchJSON).mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("periodKind=day") && url.includes(`employeeId=${EMP}`))).toBe(true);
    expect(urls.some((url) => url.includes("periodKind=month") && /period=\d{4}-\d{2}$/.test(url))).toBe(true);
    expect(urls.some((url) => url.includes(`/api/effective-config?id=${EMP}`))).toBe(true);
  });

  it("缺行：今日/本月写无台账行不写 $0，预算线缺字段写未设定且不出比例", async () => {
    vi.mocked(fetchJSON).mockImplementation(((url: string) => {
      if (url.includes("/api/employees")) return Promise.resolve({ items: [] });
      if (url.includes("/api/run-stats")) return Promise.resolve({ totals: {} });
      if (url.includes("/api/tasks")) return Promise.resolve({ items: [] });
      if (url.includes("periodKind=month")) return Promise.resolve({ items: [], missingEmployeeIds: [EMP] });
      if (url.includes("/api/budget-usage")) return Promise.resolve({ items: [] });
      if (url.includes("/api/effective-config")) return Promise.resolve({ version: { budget: {} } });
      return Promise.resolve({});
    }) as never);

    await render();

    expect(text("ed5-budget-today-value")).toContain("今日无台账行");
    expect(text("ed5-budget-today")).toContain("不是 $0");
    expect(text("ed5-budget-month-value")).toContain("本月无台账行");
    expect(text("ed5-budget-cap-value")).toContain("未设定");
    // 2026-12-16 人话化改造：字段名不再上卡面，进行 title 与「数据口径」块，
    // 断言随之移到 title，强度不减。
    expect(attr("ed5-budget-cap", "title")).toContain("monthlyCostUsd");
    expect(text("ed5-budget-caliber")).toContain("monthlyCostUsd");
    expect(text("ed5-budget-ratio")).toContain("—");
    expect(text("ed5-budget-ratio")).toContain("不估算比例");
    expect(attr("ed5-budget-ratio", "data-level")).toBe("unset");
    // 缺行是「真无记录」，不是读口失败
    expect(attr("ed5-budget-today-value", "data-phase")).toBe("ok");
    expect(attr("ed5-budget-cap-value", "data-phase")).toBe("ok");
  });

  it("读口失败：三行写未接入并带原因，不冒充 0 也不冒充未设定", async () => {
    vi.mocked(fetchJSON).mockImplementation(((url: string) => {
      if (url.includes("/api/employees")) return Promise.resolve({ items: [] });
      if (url.includes("/api/run-stats")) return Promise.resolve({ totals: {} });
      if (url.includes("/api/tasks")) return Promise.resolve({ items: [] });
      if (url.includes("/api/budget-usage")) return Promise.reject(new Error("401 console.unauthenticated"));
      if (url.includes("/api/effective-config")) return Promise.reject(new Error("503 runtime.unavailable"));
      return Promise.resolve({});
    }) as never);

    await render();

    expect(text("ed5-budget-today-value")).toContain("平台未提供");
    expect(text("ed5-budget-month-value")).toContain("平台未提供");
    expect(text("ed5-budget-cap-value")).toContain("平台未提供");
    expect(text("ed5-budget-today")).toContain("401");
    expect(text("ed5-budget-cap")).toContain("503");
    expect(attr("ed5-budget-today-value", "data-phase")).toBe("missing");
    expect(attr("ed5-budget-ratio", "data-level")).toBe("unset");
  });
});
