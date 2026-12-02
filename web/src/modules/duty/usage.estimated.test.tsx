// @vitest-environment jsdom
/**
 * 2026-12-02 假状态审计 P2-1：`estimatedRuns` 缺字段不等于 0。
 * 任一桶缺这个字段时不给合计，只写「有 N 天未上报估算条数，合计不成立」。
 */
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

const week = beijingDayWindow(7);
const LEDGER = {
  period_days: 30,
  tokens: { total_input: 10, total_output: 5, total_cache_read: 2 },
  cost: { source: "cost_ledger", cost_usd: 1.5, cost_status: "upstream", rows: 3 },
  as_of: "2026-11-19T01:20:00Z",
};
const SUMMARY = {
  asOf: "2026-11-19T23:59:00Z",
  kpis: [{ key: "runs", label: "运行", value: 33, available: true }],
};

function runStats(estimated: Array<number | null>) {
  return {
    asOf: "2026-11-19T23:59:00Z",
    buckets: week.slots.slice(0, estimated.length).map((s, i) => ({
      bucketStart: `${s.key}T00:00:00+08:00`,
      runs: 10 + i,
      cost_usd: 1 + i,
      ...(estimated[i] === null ? {} : { estimated_runs: estimated[i] }),
    })),
    totals: { runs: 33, costUsd: 6 },
  };
}

async function mount(stats: ReturnType<typeof runStats>): Promise<void> {
  api.fetchJSON.mockReset();
  api.fetchJSON.mockImplementation((...args: unknown[]) => {
    const url = typeof args[0] === "string" ? (args[0] as string) : "";
    if (url.includes("/run-stats")) return Promise.resolve(stats);
    if (url.includes("/workbench/summary")) return Promise.resolve(SUMMARY);
    if (url.includes("days=1"))
      return Promise.resolve({ ...LEDGER, period_days: 1, sources: { dashboard_usage: { state: "ok" } } });
    return Promise.resolve(LEDGER);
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
  const start = Date.now();
  while (document.querySelector(".animate-pulse") !== null) {
    if (Date.now() - start > 3000) throw new Error("UsagePage never settled");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  }
}

function estimatedText(): Element | null {
  return document.querySelector("[data-testid='usg4-trend-estimated']");
}

beforeEach(() => api.fetchJSON.mockReset());
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

describe("P2-1 估算条数缺字段不求和", () => {
  it("任一桶缺 estimated_runs：只写缺失天数，不给合计", async () => {
    await mount(runStats([2, 3, null]));
    const note = must(estimatedText(), "估算合计句").textContent ?? "";
    expect(note).toContain("有 1 天未上报估算条数");
    expect(note).toContain("合计不成立");
    expect(note).not.toContain("其中");
    expect(note).not.toMatch(/其中\s*\d+/);
  });

  it("每个桶都上报：合计等于真值之和", async () => {
    await mount(runStats([2, 3, 4]));
    const note = must(estimatedText(), "估算合计句").textContent ?? "";
    expect(note).toContain("其中 9 条运行被标为估算");
    expect(note).not.toContain("合计不成立");
  });
});
