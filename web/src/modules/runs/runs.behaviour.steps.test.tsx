// @vitest-environment jsdom
// 覆盖规格 Scenario: 回包带执行步数 / Scenario: 回包缺执行步数
// 5.2a · 行为用例（总控 @2933 裁定：5.2 拆开，5.2a 只覆盖三件事，5.2 保持未勾）
//   ① 进度缺总步数时不绘制进度条（无 progress / role=progressbar，也无「已完成 N%」）
//   ② 缺号写「服务端未提供执行步数」，不写 0 步
//   ③ 详情读失败不改运行状态：行内状态（data-status / aria-label）与失败前逐字相同，
//      且出现请求编号；不为失败补一个假状态。
// 三条判据都只判目标块，不扫整页（3.2 的教训：整页找文案会被筛选器/侧栏状态词误伤）。

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { must } from "@/test/must";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));
const clip = vi.hoisted(() => ({ copyTextToClipboard: vi.fn() }));
vi.mock("@/lib/clipboard", () => clip);

import { ApiError } from "@/lib/api-error";
import { RunsModulePage } from "./RunsModulePage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

async function waitFor(cond: () => boolean, label = "condition"): Promise<void> {
  let guard = 0;
  while (!cond()) {
    if (++guard > 600) throw new Error(`waitFor: ${label} never became true`);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  }
}

async function render(entry: string): Promise<void> {
  await act(async () => {
    root?.unmount();
  });
  document.body.replaceChildren();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(createElement(MemoryRouter, { initialEntries: [entry] }, createElement(RunsModulePage)));
  });
}

const node = (testid: string): HTMLElement | null =>
  document.querySelector(`[data-testid='${testid}']`) as HTMLElement | null;
const text = (testid: string): string => must(node(testid), testid).textContent ?? "";

const RUN_ID = "rn_behaviour_000000000000001";
const DEEP_LINK = `/runs?run=${encodeURIComponent(RUN_ID)}`;

const RUN = {
  runId: RUN_ID,
  status: "running",
  employeeId: "emp_behaviour_01",
  startedAt: "2026-11-18T02:00:00.000Z",
  costUsd: null,
};

const EVENTS = {
  items: [
    { seq: 1, eventType: "run.started", occurredAt: "2026-11-18T02:00:01.000Z", payload: {} },
    { seq: 2, eventType: "tool.called", occurredAt: "2026-11-18T02:00:02.000Z", payload: {} },
  ],
  hasMore: false,
};

function serve(detail: Record<string, unknown> | Error) {
  api.fetchJSON.mockImplementation(async (url: string) => {
    if (url.includes("/api/run-detail")) {
      if (detail instanceof Error) throw detail;
      return { ...RUN, ...detail };
    }
    if (url.includes("/api/run-events")) return EVENTS;
    if (url.includes("/api/employees")) return { items: [{ employeeId: "emp_behaviour_01", name: "陈可" }] };
    if (url.includes("/api/runs") || url.includes("/api/run-stats")) return { items: [RUN], nextCursor: null };
    return { items: [] };
  });
}

/** 详情块（页面里唯一的 run5-detail / run5-detail-error 容器） */
const detailBlock = (): HTMLElement | null => node("run5-detail") ?? node("run5-detail-error");

/** 只在这个块里找，避免被页面其它部分的同名词误伤 */
const inBlock = (block: HTMLElement | null, re: RegExp): boolean => re.test(must(block, "文本节点").textContent);

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  document.body.replaceChildren();
  api.fetchJSON.mockReset();
});

describe("5.2a 行为：进度不画 / 缺号不写 0 / 失败不改状态", () => {
  it("① 有执行步数：报告 N 步，且详情块里没有任何进度条形制", async () => {
    serve({ lastEventSeq: 7 });
    await render(DEEP_LINK);
    await waitFor(() => node("run6-steps-executed") !== null, "steps executed");

    expect(text("run6-steps-executed")).toContain("已执行 7 步");
    expect(text("run6-steps-executed")).toContain("不画进度条");
    expect(node("run6-steps-executed")?.getAttribute("data-steps-source")).toBe("lastEventSeq");

    const block = detailBlock();
    expect(block).not.toBeNull();
    // 进度条：元素与角色两条都判（role 能被读屏与测试同时看到，元素漏了就是视觉假进度）
    expect(block?.querySelector("progress")).toBeNull();
    expect(block?.querySelector('[role="progressbar"]')).toBeNull();
    expect(inBlock(block, /已完成\s*\d+\s*%/)).toBe(false);
  });

  it("② 缺号：写「服务端未提供执行步数」，不写 0 步，也不画进度条", async () => {
    serve({ lastEventSeq: null });
    await render(DEEP_LINK);
    await waitFor(() => node("run6-steps-unknown") !== null, "steps unknown");

    expect(text("run6-steps-unknown")).toContain("服务端未提供执行步数");
    expect(node("run6-steps-executed")).toBeNull();

    const block = detailBlock();
    expect(inBlock(block, /已执行\s*0\s*步/)).toBe(false);
    expect(block?.querySelector("progress")).toBeNull();
    expect(block?.querySelector('[role="progressbar"]')).toBeNull();
  });

  it("③ 详情读失败：运行状态不被改写，且给出请求编号", async () => {
    serve(
      new ApiError("读取这条运行失败了", {
        status: 500,
        body: "run.read_failed",
        url: "/agent-api/api/run-detail",
        requestId: "rid-run-500-behaviour",
      }),
    );
    await render(DEEP_LINK);
    await waitFor(() => node("run5-detail-error") !== null, "detail error");

    // 不补假状态：列表行的状态原样来自列表读数（running），失败不改它
    const row = document.querySelector("[data-testid='run5-row-0']") as HTMLElement | null;
    expect(row).not.toBeNull();
    expect(row?.getAttribute("data-status")).toBe("running");
    expect(row?.getAttribute("aria-label") ?? "").toContain("运行中");

    // 失败态必须能追到一次请求
    expect(must(detailBlock(), "文本节点").textContent).toContain("rid-run-500-behaviour");

    // 详情没读出来时，不许先报一个步数（尤其不许报 0 步）
    expect(node("run6-steps-executed")).toBeNull();
    expect(node("run6-steps-unknown")).toBeNull();
    expect(inBlock(detailBlock(), /已执行\s*\d+\s*步/)).toBe(false);
  });
});
