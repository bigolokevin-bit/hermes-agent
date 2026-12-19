// @vitest-environment jsdom
// 5.3 — 行为用例：三项未接入不进合计、预估依赖缺失不给数（依赖 4.2）。
// 判据（总控口径）：
//  ① 卡内断言：degraded 或任一格未接入 → 卡内出现「不可合计」，且卡内不存在任何合计数字
//     （刻意用行内 `合计 <数字>` 形制判，而不是页面任意数字）；全页不出现「0 tokens / 0 输入」这类把缺失说成零的写法；
//  ② 三态各一条：全真值 = 精确和且带「本页相加」；缺一项 = 点名未接入项且无数字；degraded = 同上且含「用量上报超时」；
//  ③ 上游自带合计必须单列并带「不是本页相加」，出现上游数字时卡内不得出现「本页相加」；
//  ④ 判据只判目标卡（token 卡），不扫整页结论——整页只做「不把缺失写成零」的负向检查。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { must } from "@/test/must";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

import { UsagePage } from "./UsagePage";
import { beijingDayWindow } from "./usageTrend";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

async function waitFor(cond: () => boolean, label = "condition"): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > 3000) throw new Error(`waitFor: ${label} never became true`);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  }
}

async function mount(main: unknown): Promise<void> {
  api.fetchJSON.mockReset();
  api.fetchJSON.mockImplementation((...args: unknown[]) => {
    const first = args[0];
    const url = typeof first === "string" ? first : "";
    if (url.includes("/run-stats")) return Promise.resolve(RUN_STATS);
    if (url.includes("/workbench/summary")) return Promise.resolve(SUMMARY);
    if (url.includes("days=1")) return Promise.resolve({ ...LEDGER, period_days: 1, sources: { dashboard_usage: { state: "ok" } } });
    return Promise.resolve(main);
  });
  document.body.replaceChildren();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <MemoryRouter initialEntries={["/overview?tab=usage"]}>
        <UsagePage />
      </MemoryRouter>,
    );
  });
  await waitFor(() => document.querySelector(".animate-pulse") === null, "settled");
}

const el = (testId: string): Element | null => document.querySelector(`[data-testid='${testId}']`);
const cellText = (testId: string): string => must(el(testId), testId).textContent ?? "";
/** token 卡本体：ConsoleCard 渲染成 div.console-card（不是 section）。取不到即抛，避免空串让否定断言恒真。 */
const tokenCard = (): Element => {
  const anchor = must(el("usg4-token-input"), "usg4-token-input");
  return must(anchor.closest(".console-card"), "usg4-token-input 的 .console-card 容器");
};
const cardText = (): string => tokenCard().textContent ?? "";
const pageText = (): string => document.body.textContent ?? "";

const week = beijingDayWindow(7);
const RUN_STATS = { asOf: "2026-11-19T23:59:00Z", buckets: week.slots.slice(0, 3).map((s, i) => ({ bucketStart: `${s.key}T00:00:00+08:00`, runs: 10 + i, cost_usd: 1 + i })), totals: { runs: 33, costUsd: 6 } };
const SUMMARY = { asOf: "2026-11-19T23:59:00Z", kpis: [{ key: "runs", label: "运行", value: 33, available: true }] };

const LEDGER = {
  period_days: 30,
  tokens: { total_input: 1234567, total_output: 45678, total_cache_read: 90000 },
  cost: { source: "cost_ledger", cost_usd: 1284.42, cost_status: "upstream", rows: 418 },
  as_of: "2026-11-19T01:20:00Z",
};

// 1234567 + 45678 + 90000 = 1,370,245
const EXACT_TOTAL = "1,370,245";
/** 只认「合计 <数字>」这一种行内形制（本页唯一会给合计的地方）。 */
const TOTAL_WITH_NUMBER = /合计\s*[\d,]{1,}/;

beforeEach(() => api.fetchJSON.mockReset());
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

describe("5.3 三项未接入不进合计、预估依赖缺失不给数", () => {
  it("缺一项（缓存读取未接入）：卡内写「不可合计」并点名，卡内没有任何合计数字，全页不把缺失写成零", async () => {
    await mount({ ...LEDGER, tokens: { total_input: 1234567, total_output: 45678, total_cache_read: null } });

    const card = cardText();
    expect(cellText("usg4-token-total")).toContain("不可合计");
    expect(card).toContain("缓存读取");
    expect(card).toContain("平台未提供");
    // 卡内不存在任何「合计 <数字>」形制（部分和不允许以合计名义出现）
    expect(card).not.toMatch(TOTAL_WITH_NUMBER);
    expect(card).not.toContain(EXACT_TOTAL);
    // 可用项仍各自显示真值，但不会因此被加成合计
    expect(cellText("usg4-token-input")).toContain("1,234,567");
    expect(cellText("usg4-token-cache")).toContain("平台未提供");

    // 全页负向：缺失不得写成零
    expect(pageText()).not.toMatch(/0\s*个?\s*token/i);
    expect(pageText()).not.toContain("0 输入");
  });

  it("degraded（用量上报超时）：同样不可合计，文案含「用量上报超时」，卡内无合计数字", async () => {
    await mount({
      ...LEDGER,
      tokens: { total_input: null, total_output: null, total_cache_read: null },
      sources: { dashboard_usage: { state: "degraded", reason: "timeout" } },
    });

    const card = cardText();
    expect(cellText("usg4-token-total")).toContain("不可合计");
    expect(card).toContain("用量上报超时");
    expect(card).toContain("不写 0");
    expect(card).not.toMatch(TOTAL_WITH_NUMBER);
    expect(card).not.toContain(EXACT_TOTAL);
    expect(pageText()).not.toMatch(/0\s*个?\s*token/i);
  });

  it("三格全有真值：合计等于精确和，且标明「本页相加」", async () => {
    await mount(LEDGER);

    const card = cardText();
    expect(cellText("usg4-token-total")).toContain(EXACT_TOTAL);
    expect(cellText("usg4-token-total")).toContain("本页相加");
    expect(card).not.toContain("不可合计");
    // 与精确和逐字对上（不是四舍五入或部分和）
    expect(card).toMatch(/合计\s*1,370,245/);
  });

  it("上游自带合计与三格分开：出现 999,999 时不出现「本页相加」，本页合计位仍写「不可合计」", async () => {
    await mount({
      ...LEDGER,
      tokens: { total_input: 1234567, total: 999999, total_output: 45678, total_cache_read: null },
    });

    const upstream = cellText("usg4-token-upstream-total");
    expect(upstream).toContain("999,999");
    expect(upstream).toContain("平台给的合计，不是本页相加");
    expect(upstream).toContain("不能与上方三格对账");
    // 两种来源不许混：卡内不得出现本页相加的**正向句**（上游那句里含「不是本页相加」，
    // 直接判 not.toContain("本页相加") 会被它自己误伤——这是本项目踩过两次的自伤模式）。
    expect(cardText()).not.toContain("（本页相加：输入");
    expect(cellText("usg4-token-total")).toContain("不可合计");
  });
});
