// @vitest-environment jsdom
/**
 * workbench-ia 2.2：头部四统计的上屏口径。
 * 三条用例分别钉住「真值」「真零 / 空账不冒充 $0」「读口失败写未接入」。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

vi.mock("@/lib/api", () => ({ fetchJSON: vi.fn() }));
// 右栏两件子组件各自要读口，本用例只关心头部四统计，替换为占位。
vi.mock("./ChatSessionsMini", () => ({ ChatSessionsMini: () => <div data-testid="stub-mini" /> }));
vi.mock("./EmployeeDetailRail", () => ({ default: () => <div data-testid="stub-rail" /> }));

import { fetchJSON } from "@/lib/api";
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
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

function mockApi(handler: (url: string) => Promise<unknown>) {
  vi.mocked(fetchJSON).mockImplementation(((url: string) => handler(url)) as never);
}

async function render() {
  await act(async () => {
    root.render(
      <MemoryRouter>
        <EmployeeDetailWorkbench employeeId={EMP} renderChatHost={(): ReactNode => <div />} />
      </MemoryRouter>,
    );
  });
}

function text(testid: string): string {
  return must(container.querySelector(`[data-testid="${testid}"]`), "文本节点").textContent;
}

function phase(testid: string): string | null {
  return container.querySelector(`[data-testid="${testid}"]`)?.getAttribute("data-phase") ?? null;
}

describe("EmployeeDetailWorkbench 头部四统计（2.2）", () => {
  it("真值：四项都上屏，各带时间窗与来源标注", async () => {
    const urls: string[] = [];
    mockApi(async (url) => {
      urls.push(url);
      if (url.includes("/api/run-stats")) {
        return { totals: { runs: 12, succeeded: 9, failed: 3 }, asOf: "2026-11-30T08:00:00.000Z" };
      }
      if (url.includes("/api/budget-usage")) {
        return { items: [{ costUsd: 0.5 }, { costUsd: 0.25 }], asOf: "2026-11-30T08:00:00.000Z" };
      }
      if (url.includes("/api/tasks")) return { items: [{ status: "open" }, { status: "done" }, { status: "blocked" }] };
      return {};
    });
    await render();

    expect(phase("ed5-stat-runs-value")).toBe("ok");
    expect(text("ed5-stat-runs-value")).toBe("12");
    expect(text("ed5-stat-success-value")).toBe("75.0%");
    expect(text("ed5-stat-cost-value")).toBe("$0.7500");
    expect(text("ed5-stat-todo-value")).toBe("2");

    // 每个格子都必须写出窗口与来源，不靠读者猜。2026-12-16 人话化改造：
    // 窗口/来源从卡面挪进格子 title 与「数据口径」块，断言随之移到 title，
    // 强度不减（信息仍必须在场，只是不再铺在屏上）。
    for (const key of ["runs", "success", "cost", "todo"]) {
      const title =
        container.querySelector(`[data-testid="ed5-stat-${key}"]`)?.getAttribute("title") ?? "";
      expect(title).toContain("窗口");
      expect(title).toContain("来源");
    }
    expect(
      container.querySelector('[data-testid="ed5-stat-runs"]')?.getAttribute("title"),
    ).toContain("近 7 天");
    expect(
      container.querySelector('[data-testid="ed5-stat-cost"]')?.getAttribute("title"),
    ).toContain("今日");
    // 人话化契约：可见卡面不再出现 API 路径等技术串。
    expect(text("ed5-workbench-stats")).not.toContain("/api/");

    // 读口契约：运行窗含今天须取明天（to 排他）。
    const runsUrl = urls.find((u) => u.includes("/api/run-stats")) ?? "";
    const params = new URL(runsUrl, "http://x").searchParams;
    expect(params.get("employeeId")).toBe(EMP);
    expect(params.get("bucket")).toBe("day");
    expect(params.get("from")).not.toBeNull();
    expect(params.get("to")).not.toBeNull();
    expect(params.get("from")! < params.get("to")!).toBe(true);
    // 待办必须带 employee: 前缀，裸 id 会被上游 400。
    expect(urls.some((u) => u.includes("assignee=employee%3A" + EMP))).toBe(true);
    expect(urls.some((u) => u.includes("periodKind=day"))).toBe(true);
  });

  it("真零与空账：运行 0 照写 0，成功率写「—」不写 0%，今日无台账行不写 $0", async () => {
    mockApi(async (url) => {
      if (url.includes("/api/run-stats")) {
        return { totals: { runs: 0, succeeded: 0, failed: 0, cancelled: 0, running: 0 } };
      }
      if (url.includes("/api/budget-usage")) {
        return { items: [], missingEmployeeIds: [EMP], asOf: "2026-11-30T08:00:00.000Z" };
      }
      if (url.includes("/api/tasks")) return { items: [] };
      return {};
    });
    await render();

    expect(text("ed5-stat-runs-value")).toBe("0");
    expect(text("ed5-stat-success-value")).toBe("—");
    expect(text("ed5-stat-success-meta")).toContain("无成功/失败样本");
    expect(text("ed5-stat-cost-value")).toBe("今日无台账行");
    expect(text("ed5-stat-cost-meta")).toContain("不是 $0");
    expect(text("ed5-stat-todo-value")).toBe("0");
    // 「今日无台账行」不是缺读口，phase 仍是 ok。
    expect(phase("ed5-stat-cost-value")).toBe("ok");
  });

  it("读口失败：写「未接入」并附原因，不落成 0", async () => {
    mockApi(async () => {
      throw new Error("401 console.unauthenticated");
    });
    await render();

    for (const key of ["runs", "success", "cost", "todo"]) {
      expect(phase(`ed5-stat-${key}-value`)).toBe("missing");
      expect(text(`ed5-stat-${key}-value`)).toBe("平台未提供");
      expect(text(`ed5-stat-${key}-meta`)).toContain("console.unauthenticated");
    }
  });

  it("成功率格子的 title 与「数据口径」写出分子/分母与「不含取消、中断与运行中」（审计 C-04，2026-12-16 起不进卡面）", async () => {
    mockApi(async (url) => {
      if (url.includes("/api/run-stats")) {
        return {
          totals: { runs: 14, succeeded: 9, failed: 3, cancelled: 1, running: 1 },
        };
      }
      if (url.includes("/api/budget-usage")) return { items: [] };
      if (url.includes("/api/tasks")) return { items: [] };
      return {};
    });
    await render();

    expect(text("ed5-stat-success-value")).toBe("75.0%");
    // 2026-12-16 人话化改造：分母口径从卡面挪进格子 title 与「数据口径」块，
    // 断言随之移到 title/caliber，强度不减——审计 C-04 仍要求分母定义可读。
    const title =
      container.querySelector('[data-testid="ed5-stat-success"]')?.getAttribute("title") ?? "";
    expect(title).toContain("成功 9 / 失败 3");
    expect(title).toContain("不含取消、中断与运行中");
    expect(title).toContain("成功率＝成功÷(成功＋失败)");
    expect(text("ed5-workbench-stats-caliber")).toContain("成功 9 / 失败 3");
  });
});
