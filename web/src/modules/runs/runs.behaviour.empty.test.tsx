// @vitest-environment jsdom
// 覆盖规格 Scenario: 窗口内无运行 / Scenario: 读取失败（空窗口与读取失败互斥）
/**
 * console-overview-runs 5.1：空窗口时构成块还在，而且「空得对」。
 *
 * 断言的是三件事：
 * 1) 块还在：构成卡的 section 存在，六条计数都在且文本为「0」（真 0），样本数 0，
 *    P95 与平均值位是「—」，卡内不存在「0 毫秒 / 0ms / NaN / Infinity」。
 * 2) 与「读取失败」互斥：空窗口腿里没有「读取失败」也没有重试按钮。
 * 3) 反向互斥：失败腿里有失败块，且绝不出现「窗口内没有运行记录」。
 *
 * 判据只在构成卡内（3.2 的教训：整页扫文案会被筛选器的状态词误伤）。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));

vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("@/lib/api");
  return { ...actual, fetchJSON: api.fetchJSON };
});
vi.mock("@/lib/clipboard", () => ({ copyTextToClipboard: vi.fn().mockResolvedValue(true) }));

import RunsModulePage from "./RunsModulePage";
import { must } from "@/test/must";

const COUNT_KEYS = ["succeeded", "failed", "running", "pending", "cancelled", "interrupted"];

let root: Root | null = null;

function zeroTotals(): Record<string, unknown> {
  return {
    runs: 0,
    succeeded: 0,
    failed: 0,
    cancelled: 0,
    interrupted: 0,
    running: 0,
    pending: 0,
    sampleCount: 0,
    costUsd: 0,
    p95: null,
    successRate: null,
  };
}

function serve(opts: { statsFails?: boolean } = {}): void {
  api.fetchJSON.mockImplementation(async (url: string) => {
    if (url.includes("/api/run-stats")) {
      if (opts.statsFails === true) throw new Error("run-stats 503");
      return { totals: zeroTotals(), buckets: [] };
    }
    if (url.includes("/api/runs")) return { items: [], nextCursor: null };
    return { items: [] };
  });
}

/**
 * 构成卡的容器：ConsoleCard 渲染成 `div.console-card`（不是 `<section>`）。
 * 这里必须用 .console-card——3.x 早期版本用 closest("section") 恒得到 null，
 * 那些「卡内不含某文案」的否定断言因此是空过的（正向断言当场就红了）。
 */
function card(): HTMLElement | null {
  const node = document.querySelector('[data-testid^="run6-mix-"]');
  return (node?.closest(".console-card") as HTMLElement | null) ?? null;
}

function cardText(): string {
  return (must(card(), "文本节点").textContent).trim();
}

function text(testid: string): string {
  return must(document.querySelector(`[data-testid='${testid}']`), "文本节点").textContent?.trim();
}

async function render(entry = "/runs?window=24h"): Promise<void> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root?.render(
      <MemoryRouter initialEntries={[entry]}>
        <RunsModulePage />
      </MemoryRouter>,
    );
  });
  for (let i = 0; i < 12; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

beforeEach(() => {
  api.fetchJSON.mockReset();
  document.body.innerHTML = "";
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = "";
});

describe("5.1 空窗口：构成块还在且空得对", () => {
  it("六条计数为真 0，P95 与平均值位是「—」，卡内没有 0 毫秒/NaN/Infinity", async () => {
    serve();
    await render();

    const block = card();
    expect(block, "构成卡的 section 必须存在").not.toBeNull();

    // 六条计数都在，且文本就是「0」——不是「上游未提供」，也不是空。
    for (const key of COUNT_KEYS) {
      expect(text(`run6-mix-count-${key}`), `${key} 应显示真 0`).toBe("0");
    }
    expect(text("run6-mix-samples")).toBe("0");
    expect(text("run6-mix-empty")).toContain("窗口内没有运行记录");
    expect(text("run6-mix-p95")).toBe("—");
    expect(text("run6-mix-average")).toBe("—");

    // 四个形似读数不许出现（卡内；NaN/Infinity 顺带查整页）。
    const inside = cardText();
    expect(inside).not.toMatch(/0\s*毫秒/);
    expect(inside).not.toMatch(/0ms/i);
    expect(inside).not.toMatch(/NaN/);
    expect(inside).not.toMatch(/Infinity/);
    expect(document.body.textContent ?? "").not.toMatch(/NaN|Infinity/);
  });

  it("空窗口腿与「读取失败」互斥：没有失败句，也没有重试按钮", async () => {
    serve();
    await render();

    const inside = cardText();
    expect(inside).toContain("窗口内没有运行记录");
    expect(inside).not.toContain("读取失败");
    expect(document.querySelector('[data-testid="run6-mix-retry"]')).toBeNull();
    expect(document.querySelector('[data-testid="run6-mix-fail"]')).toBeNull();
  });

  it("失败腿反向互斥：有失败块与重试，绝不出现「窗口内没有运行记录」", async () => {
    serve({ statsFails: true });
    await render();

    const block = card();
    expect(block, "失败时卡壳与标题仍要在").not.toBeNull();
    const inside = cardText();
    expect(text("run6-mix-fail")).toContain("运行统计读取失败");
    expect(document.querySelector('[data-testid="run6-mix-retry"]')).not.toBeNull();
    expect(inside).not.toContain("窗口内没有运行记录");
    // 失败时不拿 0 顶：六条计数节点不应以真 0 的形式出现在失败壳里。
    for (const key of COUNT_KEYS) {
      expect(document.querySelector(`[data-testid='run6-mix-count-${key}']`), `${key} 不该在失败壳里`).toBeNull();
    }
  });
});
