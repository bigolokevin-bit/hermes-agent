// @vitest-environment jsdom
// 覆盖规格 Scenario: token 读口 degraded / Scenario: 回包缺 token 字段
// 4.1 — 用量三项：degraded / 缺项 / 读取失败三种沉默分开说，且都不写 0。
// 判据（总控口径）：
//  ① mock usage ok 且 tokens 有值 → 三格真值、无「未接入」；
//  ② mock degraded + tokens 全 null → 三格「未接入：用量上报超时」、不出现 0 token 形制，
//     同时账本成本照常显示（tokens 缺不等于整卡未接入）；
//  ③ mock 500 → 读取失败面板 + 原因，不出现「未接入」的 token 说法。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-error";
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

async function mount(handler: (url: string) => Promise<unknown>): Promise<void> {
  api.fetchJSON.mockReset();
  api.fetchJSON.mockImplementation((...args: unknown[]) => {
    const first = args[0];
    const url = typeof first === "string" ? first : "";
    return handler(url);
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

const DEGRADED = {
  ...LEDGER,
  tokens: { total_input: null, total_output: null, total_cache_read: null },
  sources: { dashboard_usage: { state: "degraded", reason: "timeout" } },
};

function routed(main: unknown) {
  return async (url: string): Promise<unknown> => {
    if (url.includes("/run-stats")) return RUN_STATS;
    if (url.includes("/workbench/summary")) return SUMMARY;
    if (url.includes("days=1")) return { ...LEDGER, period_days: 1, sources: { dashboard_usage: { state: "ok" } } };
    return main;
  };
}

beforeEach(() => api.fetchJSON.mockReset());
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

describe("用量三项 4.1：三种沉默分开说", () => {
  it("tokens 有值就照原文显示，不出现「未接入」", async () => {
    await mount(routed(LEDGER));
    expect(cellText("usg4-token-input")).toContain("1,234,567");
    expect(cellText("usg4-token-output")).toContain("45,678");
    expect(cellText("usg4-token-cache")).toContain("90,000");
    expect(text()).not.toContain("平台未提供：用量上报");
    expect(el("usg4-token-degraded")).toBeNull();
  });

  it("degraded(timeout)：三格写「未接入：用量上报超时」，不写 0，同时账本成本照常显示", async () => {
    await mount(routed(DEGRADED));
    for (const id of ["usg4-token-input", "usg4-token-output", "usg4-token-cache"]) {
      expect(cellText(id)).toContain("平台未提供：用量上报超时");
      expect(cellText(id)).not.toContain("0");
    }
    expect(el("usg4-token-degraded")?.textContent).toContain("不是没跑过");
    expect(el("usg4-token-degraded")?.textContent).toContain("不写 0");
    // 并存：成本有值就照实显示，不能因为 tokens 缺就把整卡说成未接入
    expect(cellText("usg4-cost-total")).toContain("$1,284.42");
    expect(text()).not.toMatch(/0\s*个?\s*token/i);
  });

  it("回包缺 tokens 段且无 sources：写「未接入」并点名缺项，不冒充 degraded", async () => {
    const noTokens: Record<string, unknown> = { ...LEDGER };
    delete noTokens.tokens;
    await mount(routed(noTokens));
    expect(cellText("usg4-token-input")).toContain("平台未提供");
    expect(cellText("usg4-token-input")).not.toContain("超时");
    expect(el("usg4-token-missing")?.textContent).toContain("不写 0");
    expect(el("usg4-token-degraded")).toBeNull();
  });

  it("主读口 500：走读取失败面板与原因，不出 token 的「未接入」说法", async () => {
    await mount(async (url: string) => {
      if (url === "") return LEDGER;
      if (url.includes("/run-stats")) return RUN_STATS;
      if (url.includes("/workbench/summary")) return SUMMARY;
      if (url.includes("days=1")) return { ...LEDGER, period_days: 1 };
      return Promise.reject(
        new ApiError("用量服务这次没有答上来", {
          status: 500,
          body: "upstream down",
          url,
        }),
      );
    });
    expect(el("usg4-error")).toBeTruthy();
    expect(el("usg4-token-degraded")).toBeNull();
    expect(text()).not.toContain("平台未提供：用量上报超时");
  });
});
