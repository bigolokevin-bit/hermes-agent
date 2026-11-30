// @vitest-environment jsdom
// console-approvals-trail 5.1：行为用例（测用户能看见的东西，不测实现被调用）。
//
// 三条最该锁的行为（总控优先级）：
//   ① 未接通的分组 chip 不许让人以为筛过了 —— 点它不写 URL、页面照旧说「本页显示全部待办」。
//   ② 「我发起的」不许悄悄回落到全量队列 —— 落到 ?view=mine 时队列一行都不许出现。
//   ③ 审计编号查无时不许编造或留空 —— 未命中写「审计侧无此事件」，命中给出审计自己的 ev_ 编号与链接。
//
// 断言对象全是界面上的字 / 状态 / 可点性 / href；不断言任何函数被调用（fetch 次数只用于证明
// 「没有逐行请求」这一条用户可感知的后果：页面不会因为列表变长而打出一串请求）。
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { must } from "@/test/must";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));
vi.mock("@/lib/clipboard", () => ({ copyText: vi.fn(async () => true) }));

import { ApprovalsPendingModulePage } from "@/modules/approvals/ApprovalsPendingModulePage";
import ApprovalsHistoryModulePage from "@/modules/approvals/ApprovalsHistoryModulePage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLDivElement | null = null;
let currentPath = "";

const q = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => (must(q(id), id).textContent ?? "").replace(/\s+/g, " ").trim();
const body = () => (document.body.textContent ?? "").replace(/\s+/g, " ");

function LocationProbe(): null {
  const loc = useLocation();
  useEffect(() => {
    currentPath = `${loc.pathname}${loc.search}`;
  }, [loc]);
  return null;
}

async function open(path: string): Promise<void> {
  if (root) {
    await act(async () => root!.unmount());
    root = null;
    container?.remove();
  }
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(
      <MemoryRouter initialEntries={[path]}>
        <LocationProbe />
        {path.includes("tab=history") ? <ApprovalsHistoryModulePage /> : <ApprovalsPendingModulePage />}
      </MemoryRouter>,
    );
  });
  await flush();
}

/** 等真实读口腿落定（加载骨架消失 / 列表或空态出现）。 */
async function flush(times = 8): Promise<void> {
  for (let i = 0; i < times; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  }
}

const PENDING_ROW = {
  approvalId: "ap_visible_1",
  status: "pending",
  type: "employee.live_config",
  requestedBy: "human:1001",
  createdAt: "2026-11-30T02:00:00.000Z",
  title: "等待你点头的发布",
  riskLevel: "medium",
};

const HISTORY_HIT = {
  approvalId: "ap_hit",
  status: "approved",
  requestedBy: "human:1001",
  createdAt: "2026-11-30T02:00:00.000Z",
  title: "能对上审计的一条",
  decidedAt: "2026-11-30T03:00:00.000Z",
  verdict: "approved",
};
const HISTORY_MISS = {
  approvalId: "ap_miss",
  status: "approved",
  requestedBy: "human:1001",
  createdAt: "2026-11-30T02:00:00.000Z",
  title: "审计里没有的一条",
  decidedAt: "2026-11-30T03:00:00.000Z",
  verdict: "approved",
};
const DECIDED_EVENT = {
  eventId: "ev_BEHAVIOUR_HIT",
  action: "approval.decided",
  occurredAt: "2026-11-30T03:00:00.000Z",
  resource: { type: "approval", id: "ap_hit" },
  approvalId: "ap_hit",
};

beforeEach(() => {
  currentPath = "";
  api.fetchJSON.mockReset();
  api.fetchJSON.mockImplementation(async (url: string) => {
    if (url.includes("/api/employees")) return { items: [] };
    if (url.includes("/api/approval-stats")) return { pending: 1 };
    if (url.includes("/api/approvals?")) {
      // 待办队列：一条待处理；历史：两条已决
      const isHistory = url.includes("status=all") || url.includes("status=approved");
      return { items: isHistory ? [HISTORY_HIT, HISTORY_MISS] : [PENDING_ROW], nextCursor: null };
    }
    if (url.includes("/api/approval?")) return {};
    return { items: [] };
  });
  // 审计读口：真页面走的是原生 fetch（useDecidedAuditIndex），这里只给一条已决事件。
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/audit?")) {
        return new Response(JSON.stringify({ events: [DECIDED_EVENT] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
    }),
  );
});

afterEach(async () => {
  vi.unstubAllGlobals();
  if (root) {
    await act(async () => root!.unmount());
    root = null;
  }
  container?.remove();
  container = null;
});

describe("5.1 ① 未接通的分组 chip 不许让人以为筛过了", () => {
  it("两个未接通 chip 不可点、点它不改地址，页面字面写着「本页显示全部待办」", async () => {
    await open("/approvals?tab=pending");
    const mine = q("apr5-trail-mine");
    const config = q("apr5-trail-config-publish");
    expect(mine, "「我发起的」入口在").not.toBeNull();
    expect(config, "「配置发布」入口在").not.toBeNull();
    expect((mine as HTMLButtonElement).disabled, "未接通不可点").toBe(true);
    expect(mine!.getAttribute("aria-disabled")).toBe("true");
    expect((config as HTMLButtonElement).disabled).toBe(true);
    // 可见的字必须自己说清：这不是筛选结果
    expect(text("apr5-trail-note")).toContain("本页显示全部待办");

    await act(async () => {
      mine!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await flush(2);
    expect(currentPath, "点未接通 chip 不得写出筛选参数").not.toContain("view=mine");
    expect(body(), "队列仍在，且没有任何「已筛选」的说法").not.toContain("筛选结果：");
  });
});

describe("5.1 ② 「我发起的」不许悄悄回落成全量队列", () => {
  it("落到 ?view=mine 时页面没有队列行，只出标题/原因/回程入口", async () => {
    await open("/approvals?tab=pending&view=mine");
    expect(q("apr5-mine-view"), "承接视图在").not.toBeNull();
    expect(q("apr5-board"), "队列整块不在").toBeNull();
    expect(document.querySelectorAll('[data-testid^="apr5-row-"]').length, "一行队列都不许出现").toBe(0);
    expect(text("apr5-mine-title")).toBe("我发起的");
    expect(text("apr5-mine-reason")).toContain("本视图暂未开放");
    expect(text("apr5-mine-hint")).toContain("按提审人列自行识别");
    expect(q("apr5-mine-back")?.getAttribute("href")).toBe("/approvals?tab=pending");
  });
});

describe("5.1 ③ 审计编号查无时不许编造或留空", () => {
  it("命中给审计自己的 ev_ 编号与链接；未命中写「审计侧无此事件」而不是空格或造号", async () => {
    await open("/approvals?tab=history&status=approved");
    await flush(12);
    const hit = q("apr5-auditref-ap_hit");
    const miss = q("apr5-auditref-ap_miss");
    expect(hit, "命中行的编号格在").not.toBeNull();
    expect(miss, "未命中行的编号格在").not.toBeNull();

    const link = hit!.querySelector("a");
    expect(link, "命中行有审计链接").not.toBeNull();
    expect(link!.textContent?.trim()).toBe("ev_BEHAVIOUR_HIT");
    expect(link!.getAttribute("href")).toBe("/audit?detail=ev_BEHAVIOUR_HIT");

    expect(miss!.textContent?.trim(), "未命中必须给出人话结论").toBe("审计侧无此事件");
    expect(miss!.querySelector("a"), "未命中不得给出任何链接").toBeNull();
    expect(miss!.textContent, "不得编造 ev_ 编号").not.toContain("ev_");
  });
});
