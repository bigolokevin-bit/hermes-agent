// @vitest-environment jsdom
// 跨模块死链修复（路由与面包屑专项 · 2026-12-01）：运营总览的两枚入口链接
// 必须「href 形制正确 + 点击后真的渲染出目标内容」，不是只钉 to 字符串。
// 变异证明：把 href 改回 `/runs/${id}`（无注册路由）或 `/work?tab=tasks`
// （未登记 tab 键）都会让本文件对应腿变红。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { must, mustText } from "@/test/must";

const store = vi.hoisted(() => ({ urls: [] as string[] }));
vi.mock("@/lib/api", () => ({
  fetchJSON: vi.fn(async (url: string) => {
    store.urls.push(String(url));
    return serveFor(String(url));
  }),
}));
vi.mock("@/lib/clipboard", () => ({ copyTextToClipboard: vi.fn() }));
// ConsoleModulePage 的详情探针会 glob-import 员工详情页；本用例只走 work 面，
// 用同步 stub 免得把 890 行大页的 API 面拉进 jsdom（同 shell/console.test 手法）。
vi.mock("../employee-detail/EmployeeDetailModulePage", () => ({
  default: () => <div data-testid="probe-detail-page" />,
}));

import { OverviewView } from "./OverviewPage";
import { RunsModulePage } from "@/modules/runs/RunsModulePage";
import { ConsoleModulePage } from "@/shell/console";
import { consoleSurface } from "@/shell/TopBar";
import type { DutyData } from "@/modules/duty/useDutyData";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  store.urls.length = 0;
});

/** 运行页数据面：列表 / 详情 / 事件 / 员工名。URL 形制取自 runs.ts 真读数。 */
function serveFor(url: string): unknown {
  if (url.includes("/api/run-detail")) {
    return { runId: "run_0", status: "completed", employeeId: "emp_1", startedAt: "2026-11-22T04:00:00.000Z", costUsd: null };
  }
  if (url.includes("/api/run-events")) return { items: [] };
  if (url.includes("/api/runs") || url.includes("/api/run-stats")) {
    return { items: [RUN_ROW], nextCursor: null };
  }
  if (url.includes("/api/employees")) {
    return { items: [{ employeeId: "emp_1", name: "甲", lifecycleState: "active" }] };
  }
  return { items: [] };
}

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
});

const ready = <T,>(data: T) => ({ k: "ready" as const, data });

const RUN_ROW = {
  runId: "run_0",
  employeeId: "emp_1",
  status: "completed",
  startedAt: "2026-11-22T04:00:00.000Z",
};

function overviewFixture() {
  return {
    employees: ready([]),
    stats: ready({}),
    todayStats: ready({ totals: {} }),
    stats14: ready({ asOf: "2026-11-23T12:00:00Z", buckets: [] }),
    activity: ready({ cells: [] }),
    budgetDay: ready({ items: [], missingEmployeeIds: [] }),
    budgetMonth: ready({ items: [], missingEmployeeIds: [] }),
    approvalStats: ready({ pending: 0 }),
    approvals: ready([]),
    todayRuns: ready([]),
    recentRuns: ready([RUN_ROW]),
    failedRuns: ready([]),
    blockedTasks: ready([]),
  } as unknown as DutyData;
}

function UrlProbe() {
  const location = useLocation();
  return <span data-testid="url-probe">{location.pathname + location.search}</span>;
}

async function renderShellHarness() {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={["/overview"]}>
        <Routes>
          <Route
            path="/overview"
            element={
              <>
                <OverviewView
                  data={overviewFixture()}
                  matrix={ready({ items: [] })}
                  loading={false}
                  onRetry={() => {}}
                />
                <UrlProbe />
              </>
            }
          />
          <Route
            path="/runs"
            element={
              <>
                <RunsModulePage />
                <UrlProbe />
              </>
            }
          />
          <Route
            path="/work"
            element={
              <>
                <ConsoleModulePage
                  module="work"
                  live={{
                    board: <div data-testid="work-board-target">任务板面</div>,
                    runs: <div data-testid="work-runs-target">运行面</div>,
                  }}
                />
                <UrlProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
  });
}

async function settle() {
  let guard = 0;
  const probe = () => container.querySelector('[data-testid="url-probe"]');
  while (probe() === null) {
    if (++guard > 600) throw new Error("settle: url-probe 从未出现");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  }
}

async function waitForNode(testid: string, label: string) {
  let guard = 0;
  while (container.querySelector(`[data-testid="${testid}"]`) === null) {
    if (++guard > 600) throw new Error(`waitFor: ${label} 从未渲染`);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  }
}

function clickLink(rootTestid: string, linkText: (t: string) => boolean, what: string) {
  const host = must(container.querySelector(`[data-testid="${rootTestid}"]`), what);
  const link = must(
    Array.from(host.querySelectorAll("a")).find((a) => linkText((a.textContent ?? "").trim())),
    `${what} 内的链接`,
  );
  return link as HTMLAnchorElement;
}

describe("运营总览跨模块链接 · 点击后真渲染", () => {
  it("最近活动运行编号：href 是查询形制 /runs/?run=<id>，点击后运行页渲染出该条详情", async () => {
    await renderShellHarness();
    const row = must(
      container.querySelector('[data-testid="ov6-activity-row"]'),
      "最近活动行",
    );
    const link = must(row.querySelector("a"), "运行编号链接") as HTMLAnchorElement;
    expect(must(link.getAttribute("href"), "运行编号 href")).toBe("/runs/?run=run_0");
    await act(async () => {
      link.click();
    });
    await settle();
    // 落点必须是运行页本体（shell 只注册 `/runs`；路径形制会穿到 `*` 兜底）。
    expect(mustText("url-probe")).toBe("/runs/?run=run_0");
    await waitForNode("run5-detail", "运行详情块");
    // 「对应那条运行」：详情读数按 run_0 拉取，不是别的行。
    expect(store.urls.some((u) => u.includes("/api/run-detail?id=run_0"))).toBe(true);
  });

  it("阻塞「查看全部」：href 落在登记的 board 键，点击后 work 任务板面渲染且地址有壳", async () => {
    await renderShellHarness();
    const link = clickLink("ov6-blockers", (t) => t.startsWith("查看全部"), "阻塞卡");
    expect(must(link.getAttribute("href"), "查看全部 href")).toBe("/work?tab=board");
    await act(async () => {
      link.click();
    });
    await settle();
    expect(mustText("url-probe")).toBe("/work?tab=board");
    await waitForNode("work-board-target", "任务板面");
    expect(container.querySelector('[data-testid="work-runs-target"]')).toBeNull();
    // 落点地址必须有外壳登记（非 null 的 surface），否则顶栏又掉回死文本。
    const surface = must(consoleSurface("/work", "?tab=board"), "consoleSurface(/work?tab=board)");
    // 层级形制变更（不是随手改）：旧实现这里只有一段「运营」且**不可点**，用户实机投诉
    // 「进了页面不知道怎么返回、路径不清晰」，2026-12-01 裁定改为「分组段必须可点」；
    // 2026-12-18 又裁定本页名归 h1 独占——面包屑末段与 h1 同字即自指（Oracle B1/C9），
    // 故这里只剩分组一段，但 href 必须给得出。退回「没有可点祖先」或「自指」立即红。
    expect(surface.trail.map((c) => c.label)).toEqual(["运营"]);
    expect(surface.trail[0].label).toBe("运营");
    expect(must(surface.trail[0].to, "面包屑第一段的 href（分组段必须可点）")).toBe("/overview");
    expect(surface.trail[0].to).not.toBe("#");
    expect(surface.trail.some((c) => c.label === surface.title)).toBe(false);
    expect(surface.title).toBe("任务与运行");
  });

  it("对照腿：未登记的 tab 键（tasks）整壳丢失——这正是被修掉的形制", () => {
    expect(consoleSurface("/work", "?tab=tasks")).toBeNull();
  });
});
