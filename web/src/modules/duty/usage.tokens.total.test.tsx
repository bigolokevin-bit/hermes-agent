// @vitest-environment jsdom
// 4.2 — 合计与推算排除未接入项。
// 判据（总控口径）：
//  ① 三格全有真值 → 合计等于精确和且单位一致；
//  ② 缺一项 → 「不可合计：<哪一格>未接入」，页面上不存在任何合计数值（部分和最隐蔽）；
//  ③ degraded → 同上，且不出现 0；
//  ④ 上游自带合计 → 照实显示但标注「上游给的合计，不是本页相加」。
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
const text = (): string => document.body.textContent ?? "";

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

beforeEach(() => api.fetchJSON.mockReset());
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

describe("用量合计 4.2：只加真值，缺一项就不给合计", () => {
  it("三格全有真值：合计等于精确和，单位与来源都写清", async () => {
    await mount(LEDGER);
    const total = cellText("usg4-token-total");
    expect(total).toContain(EXACT_TOTAL);
    expect(total).toContain("本页相加");
    expect(total).not.toContain("不可合计");
    expect(el("usg4-token-upstream-total")).toBeNull();
  });

  it("缺一项（缓存读取为 null）：写「不可合计」并点名，页面不存在任何合计数值", async () => {
    await mount({ ...LEDGER, tokens: { total_input: 1234567, total_output: 45678, total_cache_read: null } });
    const total = cellText("usg4-token-total");
    expect(total).toContain("不可合计");
    expect(total).toContain("缓存读取");
    expect(total).toContain("平台未提供");
    expect(total).toContain("也不把可用项加总后叫它合计");
    // 页面任何位置都不出现合计数字（部分和不允许以「合计」名义出现）
    expect(text()).not.toContain(EXACT_TOTAL);
    expect(text()).not.toMatch(/合计\s*[\d,]+/);
    expect(text()).not.toMatch(/合计\s*[\d,]{3,}/);
  });

  it("degraded：同样不可合计，且不出现 0 token 形制", async () => {
    await mount({
      ...LEDGER,
      tokens: { total_input: null, total_output: null, total_cache_read: null },
      sources: { dashboard_usage: { state: "degraded", reason: "timeout" } },
    });
    const total = cellText("usg4-token-total");
    expect(total).toContain("不可合计");
    expect(total).toContain("输入 Token");
    expect(text()).not.toContain(EXACT_TOTAL);
    expect(text()).not.toMatch(/0\s*个?\s*token/i);
  });

  it("上游自带合计：照实显示，但标注「上游给的合计，不是本页相加」，含未接入项时写明不能对账", async () => {
    await mount({
      ...LEDGER,
      tokens: { total_input: 1234567, total: 999999, total_output: 45678, total_cache_read: null },
    });
    const upstream = cellText("usg4-token-upstream-total");
    expect(upstream).toContain("999,999");
    expect(upstream).toContain("平台给的合计，不是本页相加");
    expect(upstream).toContain("不能与上方三格对账");
    // 两种合计来源不许混成一种：本页合计位仍是「不可合计」
    expect(cellText("usg4-token-total")).toContain("不可合计");
  });
});
