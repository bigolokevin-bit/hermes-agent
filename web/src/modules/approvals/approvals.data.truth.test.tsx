// @vitest-environment jsdom
/**
 * 审批卡数据真实性（审计 2026-12-01 C-05 / C-06 / E-02 / D-03）。
 *
 * 四条各自可证伪：
 * 1. 统计读口失败时禁止用队列页行数顶「待批」，卡底如实说失败；
 * 2. 「读取失败」与「读口未接入」与「真零」三态文案互不相同；
 * 3. 「今日办结」是单页口径，卡面与卡底都写明「本页」与来源/窗口；
 * 4. 来源与窗口必须落在卡底。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

import ApprovalsPendingModulePage from "@/modules/approvals/ApprovalsPendingModulePage";
import { must, mustText } from "@/test/must";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

async function waitFor(cond: () => boolean, label: string): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > 3000) throw new Error(`waitFor: ${label} never became true`);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  }
}

type StatsReply = { kind: "ok"; body: unknown } | { kind: "reject"; error: string };

interface ServeOptions {
  stats: StatsReply;
  /** 无状态列表（overview 腿）的回答；null = 真失败。 */
  all: { kind: "ok"; body: unknown } | { kind: "reject"; error: string };
}

function serve(opts: ServeOptions) {
  return (url: string): Promise<unknown> => {
    const u = String(url);
    if (u.includes("/api/approval-stats")) {
      return opts.stats.kind === "reject"
        ? Promise.reject(new Error(opts.stats.error))
        : Promise.resolve(opts.stats.body);
    }
    // 队列腿恒为空：overview 两条腿只有队列空时才发。
    if (u.includes("status=pending")) return Promise.resolve({ items: [] });
    if (u.includes("/api/approvals")) {
      return opts.all.kind === "reject"
        ? Promise.reject(new Error(opts.all.error))
        : Promise.resolve(opts.all.body);
    }
    return Promise.resolve({});
  };
}

async function mount(opts: ServeOptions): Promise<void> {
  api.fetchJSON.mockReset();
  api.fetchJSON.mockImplementation(serve(opts) as never);
  document.body.replaceChildren();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <MemoryRouter initialEntries={["/approvals"]}>
        <ApprovalsPendingModulePage />
      </MemoryRouter>,
    );
  });
  await waitFor(() => !!document.querySelector('[data-testid="apr5-load-card"]'), "load card");
  // 两条腿都落定后再断言卡底。
  await waitFor(
    () => !mustText("apr5-load-foot").includes("还在读"),
    "overview legs settled",
  );
}

beforeEach(() => {
  document.cookie = "console_csrf=test-csrf-token; path=/";
});

afterEach(() => {
  document.cookie = "console_csrf=; path=/; max-age=0";
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

const pendingNumber = (): Element | null => document.querySelector('[data-testid="apr5-load-pending"]');

describe("审批负载卡：读口失败不得用页长顶总数（C-05）", () => {
  it("统计读口失败：不出现待批数，卡底写读取失败并声明不报总数", async () => {
    await mount({
      stats: { kind: "reject", error: "统计读口 503" },
      all: { kind: "ok", body: { items: [] } },
    });
    const foot = mustText("apr5-load-foot");
    expect(pendingNumber()).toBeNull();
    expect(foot).toContain("读取失败");
    expect(foot).toContain("本卡不报待批总数");
    expect(foot).not.toContain("待批数来自审批统计数据源");
  });

  it("读口未接入（答了但没这份数）与读取失败不同句", async () => {
    await mount({
      stats: { kind: "ok", body: {} },
      all: { kind: "ok", body: { items: [] } },
    });
    const foot = mustText("apr5-load-foot");
    expect(pendingNumber()).toBeNull();
    expect(foot).toContain("平台未提供");
    expect(foot).not.toContain("读取失败");
  });

  it("真零照写 0，且卡底仍标明来源是统计读口", async () => {
    await mount({
      stats: { kind: "ok", body: { pending: 0, dueSoon: 0, asOf: "2026-12-01T02:00:00Z" } },
      all: { kind: "ok", body: { items: [] } },
    });
    expect(mustText("apr5-load-pending")).toBe("0");
    expect(mustText("apr5-load-foot")).toContain("待批数来自审批统计数据源");
  });
});

describe("今日办结卡：单页口径与来源/窗口（C-06 / E-02）", () => {
  const beijingToday = (): string =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(new Date());

  it("动作位写「本页 N 项」，卡底写明单页来源与北京日窗口", async () => {
    const day = beijingToday();
    const decided = [
      { approvalId: "ap_today_1", title: "轮换密钥", status: "approved", decidedAt: `${day}T02:00:00+08:00` },
      { approvalId: "ap_today_2", title: "删除旧表", status: "rejected", decidedAt: `${day}T03:00:00+08:00` },
    ];
    await mount({
      stats: { kind: "ok", body: { pending: 0, dueSoon: 0 } },
      all: { kind: "ok", body: { items: decided } },
    });
    const card = must(
      document.querySelector('[data-testid="apr5-today-card"]'),
      "今日办结卡",
    ) as HTMLElement;
    await waitFor(() => card.textContent?.includes("本页 2 项") ?? false, "today count");
    const foot = mustText("apr5-today-foot");
    expect(foot).toContain("单页");
    expect(foot).toContain("北京日");
    expect(foot).toContain("本页已加载行内");
    // 动作位不再是裸总数：没有「本页」前缀的数字会被读成全量。
    expect(card.textContent ?? "").not.toMatch(/今日办结\s*2 项/);
  });
});
