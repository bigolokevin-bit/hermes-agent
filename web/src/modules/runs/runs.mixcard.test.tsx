// @vitest-environment jsdom
// 覆盖规格 Scenario: 窗口内有运行 / Scenario: 窗口内无运行 / Scenario: 样本不足 / Scenario: 读取失败
/**
 * console-overview-runs 3.1：运行构成卡的五条口径。
 * 断言的是「屏幕上的说法」：p95 不许被读成平均值、缺项不补 0、
 * 成功率只在样本数 > 0 时报，空窗口整卡说「没有运行记录」。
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
import { must, mustText } from "@/test/must";

let root: Root | null = null;

function totalsOf(patch: Record<string, unknown>): Record<string, unknown> {
  return {
    runs: 85,
    succeeded: 84,
    failed: 1,
    cancelled: 0,
    interrupted: 0,
    running: 0,
    pending: 0,
    sampleCount: 85,
    costUsd: 0.12,
    p95: 25,
    successRate: 0.988,
    ...patch,
  };
}

function serve(
  totals: Record<string, unknown> | { omit: string[] },
  opts: { listRows?: "one" | "none"; statsFails?: boolean } = {},
) {
  const omit: string[] | null = (totals as { omit?: string[] }).omit ?? null;
  api.fetchJSON.mockImplementation(async (url: string) => {
    if (url.includes("/api/run-stats")) {
      if (opts.statsFails === true) throw new Error("run-stats 503");
      if (omit !== null) {
        const body = totalsOf({});
        for (const key of omit) delete body[key];
        return { totals: body, buckets: [] };
      }
      return { totals: totals as Record<string, unknown>, buckets: [] };
    }
    if (url.includes("/api/runs")) {
      if (opts.listRows === "none") return { items: [], nextCursor: null };
      return {
        items: [
          {
            runId: "rn_01M783CARD0001AAAAAAAAA",
            status: "succeeded",
            costStatus: "upstream",
            costUsd: 0.01,
            startedAt: "2026-11-18T02:00:00Z",
            endedAt: "2026-11-18T02:00:09Z",
          },
        ],
      };
    }
    return { items: [] };
  });
}

/**
 * 卡内正文：从任一 run6-mix-* 节点往上找最近的 `.console-card`。
 * 注意：ConsoleCard 渲染成 `div.console-card`，不是 `<section>`；用 closest("section")
 * 会恒得空串，让「卡内不含某句」这类否定断言空过（5.1 复核时发现并修正）。
 */
function cardText(): string {
  const node = document.querySelector('[data-testid^="run6-mix-"]');
  return (must(node?.closest(".console-card"), "文本节点").textContent).trim();
}

/** 5.5：走公共 mustText —— 取不到就抛，别让「卡内不含某句」这类否定断言空过。 */
function text(testid: string): string {
  return mustText(testid);
}

async function render(entry = "/runs"): Promise<void> {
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
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

beforeEach(() => {
  api.fetchJSON.mockReset();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

describe("运行构成卡 3.1：五条口径", () => {
  it("p95 标成 95 分位耗时，且常显「服务端不提供平均耗时字段」", async () => {
    serve(totalsOf({}));
    await render();
    expect(text("run6-mix-p95-label")).toBe("95 分位耗时（不是平均耗时）");
    expect(text("run6-mix-p95")).toBe("25 ms");
    expect(text("run6-mix-no-avg")).toContain("服务端不提供平均耗时字段");
    expect(document.body.textContent ?? "").not.toMatch(/平均耗时\s*[:：]\s*\d/);
  });

  it("成功率带分子/分母原文，样本数上屏；0% 不会出现", async () => {
    serve(totalsOf({}));
    await render();
    expect(text("run6-mix-rate")).toContain("99%");
    expect(text("run6-mix-rate")).toContain("成功 84");
    expect(text("run6-mix-rate")).toContain("样本 85");
    expect(text("run6-mix-samples")).toBe("85");
    expect(document.body.textContent ?? "").not.toContain("0%");
  });

  it("样本数为 0 时写「—（窗口内无样本）」，不写 0%", async () => {
    serve(totalsOf({ runs: 0, succeeded: 0, failed: 0, sampleCount: 0, successRate: null, p95: null }));
    await render();
    expect(text("run6-mix-rate")).toBe("—（窗口内无样本）");
    expect(text("run6-mix-p95")).toBe("—");
    expect(text("run6-mix-empty")).toContain("窗口内没有运行记录");
    expect(document.body.textContent ?? "").not.toContain("0%");
  });

  it("缺哪一项就写「服务端未提供」，不补 0", async () => {
    serve({ omit: ["cancelled", "succeeded", "sampleCount"] });
    await render();
    expect(text("run6-mix-count-cancelled")).toBe("服务端未提供");
    expect(text("run6-mix-count-succeeded")).toBe("服务端未提供");
    expect(text("run6-mix-count-failed")).toBe("1");
    expect(text("run6-mix-samples")).toBe("服务端未提供样本数");
    expect(text("run6-mix-rate")).toBe("服务端未提供样本数");
  });

  it("缺运行总数时不画条形比例，也不说「窗口内没有运行」", async () => {
    serve({ omit: ["runs"] });
    await render();
    expect(text("run6-mix-total-missing")).toContain("服务端没有提供运行总数");
    expect(document.querySelector('[data-testid="run6-mix-empty"]')).toBeNull();
    expect(text("run6-mix-count-succeeded")).toBe("84");
    const widths = Array.from(document.querySelectorAll(".console-bar i")).map(
      (el) => (el as HTMLElement).style.width,
    );
    expect(widths.every((w) => w === "0%")).toBe(true);
  });

  it("全部时间窗口按读口上限收窄到 90 天，并在卡内说明", async () => {
    serve(totalsOf({}));
    await render("/runs?window=all");
    const statsUrl = api.fetchJSON.mock.calls.map((c) => String(c[0])).find((u) => u.includes("/api/run-stats")) ?? "";
    const from = new URL(statsUrl, "http://x").searchParams.get("from") ?? "";
    const days = (Date.now() - Date.parse(from)) / 86400000;
    expect(days).toBeGreaterThan(89);
    expect(days).toBeLessThan(91);
    expect(text("run6-mix-range-note")).toContain("运行统计单次最多 90 天");
  });

  it("跨域数字不出现：写明待审批属审批域", async () => {
    serve(totalsOf({}));
    await render();
    expect(text("run6-mix-approvals-note")).toBe("待审批属审批域，本页不取。");
    expect(document.querySelector("[data-testid='run6-mix-count-approvals']")).toBeNull();
  });
});

describe("运行构成卡 3.2：空窗口与读取失败必须一眼区分", () => {
  it("空窗口：卡保留、六条计数为真 0、写「窗口内没有运行记录」，不出现「读取失败」", async () => {
    serve(
      totalsOf({ runs: 0, succeeded: 0, failed: 0, running: 0, pending: 0, cancelled: 0, interrupted: 0, sampleCount: 0, successRate: null, p95: null, costUsd: 0 }),
      { listRows: "none" },
    );
    await render("/runs?window=7d");
    expect(document.querySelector('[data-testid="run5-split-empty"]')).not.toBeNull();
    expect(text("run6-mix-empty")).toContain("窗口内没有运行记录");
    expect(text("run6-mix-count-succeeded")).toBe("0");
    expect(text("run6-mix-samples")).toBe("0");
    expect(text("run6-mix-p95")).toBe("—");
    expect(document.querySelector('[data-testid="run6-mix-fail"]')).toBeNull();
    expect(cardText()).not.toContain("运行统计读取失败");
  });

  it("读取失败：卡壳与标题仍在，写原因并可重试，不出现「窗口内没有运行记录」", async () => {
    serve(totalsOf({}), { statsFails: true });
    await render();
    expect(document.body.textContent ?? "").toContain("运行构成");
    expect(text("run6-mix-fail")).toContain("运行统计读取失败");
    expect(document.querySelector('[data-testid="run6-mix-retry"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="run6-mix-empty"]')).toBeNull();
    expect(cardText()).not.toContain("窗口内没有运行记录");
    const before = api.fetchJSON.mock.calls.filter((call) => String(call[0]).includes("/api/run-stats")).length;
    await act(async () => {
      (document.querySelector('[data-testid="run6-mix-retry"]') as HTMLButtonElement).dispatchEvent(
        new MouseEvent("click", { bubbles: true }),
      );
    });
    for (let i = 0; i < 6; i += 1) {
      await act(async () => {
        await Promise.resolve();
      });
    }
    const after = api.fetchJSON.mock.calls.filter((call) => String(call[0]).includes("/api/run-stats")).length;
    expect(after).toBeGreaterThan(before);
  });
});

describe("运行构成卡 3.3：样本不足只标注，失败主因不自行归类", () => {
  it("样本 12 条：P95 保留数值并标「不足 30 条，P95 仅供参考」", async () => {
    serve(totalsOf({ sampleCount: 12, p95: 37 }));
    await render();
    expect(text("run6-mix-p95")).toContain("37 ms");
    expect(text("run6-mix-p95-note")).toContain("样本 12 条，不足 30 条，P95 仅供参考");
    // 保留数值、不删；也不把 P95 说成平均值
    expect(document.body.textContent ?? "").toContain("95 分位耗时（不是平均耗时）");
  });

  it("样本充足时不加「仅供参考」这句，免得被读成区间值", async () => {
    serve(totalsOf({ sampleCount: 85, p95: 25 }));
    await render();
    expect(text("run6-mix-p95")).toContain("25 ms");
    expect(document.querySelector('[data-testid="run6-mix-p95-note"]')).toBeNull();
  });

  it("失败主因写「服务端未提供分类字段，本卡不归因」，不按失败行文案聚类", async () => {
    serve(totalsOf({ failed: 3, sampleCount: 85 }));
    await render();
    expect(text("run6-mix-reason-gap")).toBe("失败主因：服务端未提供分类字段，本卡不归因。");
    expect(cardText()).not.toContain("本页无失败");
    expect(cardText()).not.toContain("失败 3 ");
  });
});
