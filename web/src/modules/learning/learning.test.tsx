// @vitest-environment jsdom
// 学习图只读页：`/api/learning/graph` 不带任何 query 原样读取；统计卡五读数取自
// stats（stats 非对象时统一「—」，绝不回填 0）；节点行 kind 用 技能/记忆 表、
// 未知码原样显示；活体空载荷落诚实空态而不是失败态；nodes 非数组按形状漂移进
// 失败态且可重试；375 无固定宽字面量。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-error";
import { failureCopy } from "@/components/console/failureCopy";
import { must, mustText } from "@/test/must";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

import { LearningModulePage } from "./LearningModulePage";
import { readGraph } from "./learning";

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

async function render(): Promise<void> {
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <MemoryRouter initialEntries={["/learning"]}>
        <LearningModulePage />
      </MemoryRouter>,
    );
  });
}

async function mount(payload: unknown): Promise<void> {
  api.fetchJSON.mockReset();
  api.fetchJSON.mockResolvedValue(payload);
  await render();
  await waitFor(() => document.querySelector("[data-testid='edlearn-loading']") === null, "settled");
}

/** Every URL the page asked for, in order. */
function urls(): string[] {
  return api.fetchJSON.mock.calls.map((call) => String(call[0]));
}

// 块体而非箭头：`mockReset()` 返回 mock 本身，箭头会把 mock 当成钩子的清理函数
// 注册，vitest 随后在收尾时零参调用它 —— 于是每次都会多出一条 `fetchJSON()` 假读数。
beforeEach(() => {
  api.fetchJSON.mockReset();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

/** 上游活体形状（今日实测：真实全空）。 */
const LIVE_EMPTY = {
  nodes: [],
  edges: [],
  clusters: [],
  memory: [],
  stats: {
    nodes: 0,
    related_edges: 0,
    edges_per_node: 0.0,
    linked_nodes: 0,
    isolated_pct: 100.0,
    categories: 0,
    agent_created: 0,
    used: 0,
    top_categories: [],
    memory_nodes: 0,
    memory_skill_edges: 0,
    learned_skills: 0,
  },
};

/** 有信号的载荷：技能 + 记忆两类节点、两个集群、stats 全给真值。 */
const RICH = {
  nodes: [
    {
      id: "pdf-tools",
      label: "pdf-tools",
      kind: "skill",
      timestamp: 1731000000,
      category: "documents",
      useCount: 3,
      state: "active",
      createdBy: "agent",
      pinned: false,
    },
    {
      id: "mem:card-1:0",
      label: "用户偏好深色主题",
      kind: "memory",
      memorySource: "card",
      timestamp: "2026-11-02",
      category: "memory",
      useCount: 0,
      state: "active",
      createdBy: "memory",
      pinned: false,
    },
  ],
  edges: [{ source: "mem:card-1:0", target: "pdf-tools" }],
  clusters: [
    { category: "documents", count: 1 },
    { category: "memory", count: 1 },
  ],
  memory: [],
  stats: {
    nodes: 2,
    related_edges: 1,
    edges_per_node: 0.5,
    linked_nodes: 2,
    isolated_pct: 0.0,
    categories: 2,
    agent_created: 1,
    used: 1,
    top_categories: [],
    memory_nodes: 1,
    memory_skill_edges: 1,
    learned_skills: 1,
  },
};

describe("learning read", () => {
  it("asks exactly /api/learning/graph — no query at all", async () => {
    await mount(RICH);
    expect(urls()).toEqual(["/api/learning/graph"]);
  });

  it("renders stats readings, node rows and clusters from the payload", async () => {
    await mount(RICH);
    const stats = [...document.querySelectorAll("[data-testid='edlearn-stat']")].map((n) => n.textContent);
    // 学习技能 / 记忆节点 / 记忆-技能边 / 已使用 / 孤立占比 — all from stats, in order.
    expect(stats).toEqual(["1", "1", "1", "1", "0%"]);
    const rows = document.querySelectorAll("[data-testid='edlearn-row']");
    expect(rows).toHaveLength(2);
    expect(mustText("edlearn-node-label", must(rows[0], "first row"))).toBe("pdf-tools");
    expect(mustText("edlearn-node-kind", must(rows[0], "first row"))).toBe("技能");
    expect(mustText("edlearn-node-category", must(rows[0], "first row"))).toBe("documents");
    expect(mustText("edlearn-node-use", must(rows[0], "first row"))).toBe("3");
    expect(mustText("edlearn-node-state", must(rows[0], "first row"))).toBe("active");
    expect(mustText("edlearn-node-by", must(rows[0], "first row"))).toBe("agent");
    expect(mustText("edlearn-node-kind", must(rows[1], "second row"))).toBe("记忆");
    // 记忆节点的真值是 0（被用过的次数），不是缺字段，必须原样显示 0 而不是「—」。
    expect(mustText("edlearn-node-use", must(rows[1], "second row"))).toBe("0");
    expect(document.querySelectorAll("[data-testid='edlearn-cluster']")).toHaveLength(2);
    const categories = [...document.querySelectorAll("[data-testid='edlearn-cluster-category']")].map((n) => n.textContent);
    const counts = [...document.querySelectorAll("[data-testid='edlearn-cluster-count']")].map((n) => n.textContent);
    expect(categories).toEqual(["documents", "memory"]);
    expect(counts).toEqual(["1", "1"]);
    expect(mustText("edlearn-status-line", document.body)).toBe("已读取 2 个节点、1 条关联边");
  });

  it("the live empty payload lands on the honest empty state, never an error", async () => {
    await mount(LIVE_EMPTY);
    expect(document.querySelector("[data-testid='edlearn-empty']")).not.toBeNull();
    expect(document.querySelector("[data-testid='edlearn-error']")).toBeNull();
    expect(mustText("edlearn-empty-headline", document.body)).toBe("当前没有带学习信号的节点");
    const explain = mustText("edlearn-empty-explain", document.body);
    expect(explain).toContain("有学习信号的非内置技能与记忆片段");
    expect(explain).toContain("不代表页面出错");
    expect(mustText("edlearn-status-line", document.body)).toBe("读取成功，学习图里没有带学习信号的节点");
    // stats 的真读数（全 0 是上游事实）照常显示，孤立占比 100% 也是真值。
    const stats = [...document.querySelectorAll("[data-testid='edlearn-stat']")].map((n) => n.textContent);
    expect(stats).toEqual(["0", "0", "0", "0", "100%"]);
    // 空态不是列表失败：表不渲染，也不出现「加载失败」字样。
    expect(document.querySelector("[data-testid='edlearn-table-wrap']")).toBeNull();
    expect(document.body.textContent).not.toContain("加载失败");
  });

  it("shape drift (nodes not an array) enters the failure state and retry re-reads", async () => {
    await mount({ ...LIVE_EMPTY, nodes: {} });
    await waitFor(() => document.querySelector("[data-testid='edlearn-error']") !== null, "error shown");
    expect(document.querySelector("[data-testid='edlearn-empty']")).toBeNull();
    const headline = failureCopy("bad_shape", { segment: "nodes", field: "学习图读数" }).headline;
    expect(mustText("edlearn-error-headline", document.body)).toBe(headline);
    expect(mustText("edlearn-error-headline", document.body)).toContain("nodes");
    expect(mustText("edlearn-error-port", document.body)).toContain("/api/learning/graph");
    const retry = must(document.querySelector("[data-testid='edlearn-retry']"), "失败态重试按钮");
    const before = api.fetchJSON.mock.calls.length;
    await act(async () => {
      (retry as HTMLElement).click();
    });
    await waitFor(() => api.fetchJSON.mock.calls.length === before + 1, "重试再读一次");
    expect(urls()[urls().length - 1]).toBe("/api/learning/graph");
  });

  it("stats:null (or missing) reads 「—」 in every number slot, never a fabricated 0", async () => {
    await mount({ ...RICH, stats: null });
    const stats = [...document.querySelectorAll("[data-testid='edlearn-stat']")].map((n) => n.textContent);
    expect(stats).toEqual(["—", "—", "—", "—", "—"]);
    expect(document.body.textContent).not.toMatch(/学习技能\s*0/);
    // 键整个缺失同样是「—」，不是 0。
    await mount({ ...RICH, stats: {} });
    const again = [...document.querySelectorAll("[data-testid='edlearn-stat']")].map((n) => n.textContent);
    expect(again).toEqual(["—", "—", "—", "—", "—"]);
  });

  it("an unknown kind code prints verbatim — no third invented label", async () => {
    await mount({
      ...RICH,
      nodes: [{ ...RICH.nodes[0], kind: "tool" }],
    });
    expect(mustText("edlearn-node-kind", must(document.querySelector("[data-testid='edlearn-row']"), "row"))).toBe(
      "tool",
    );
    const table = mustText("edlearn-table-wrap", document.body);
    expect(table).not.toContain("技能");
    expect(table).not.toContain("未知");
  });

  it("a 502 read goes through failureCopy and names the read port, no empty state", async () => {
    api.fetchJSON.mockReset();
    api.fetchJSON.mockImplementation((url?: string) =>
      Promise.reject(
        new ApiError("upstream unreachable", {
          status: 502,
          body: '{"code":"learning.upstream_unreachable"}',
          url: url ?? "",
        }),
      ),
    );
    await render();
    await waitFor(() => document.querySelector("[data-testid='edlearn-error']") !== null, "error shown");
    expect(mustText("edlearn-error-headline", document.body)).toBe(failureCopy("read_failed").headline);
    expect(mustText("edlearn-error-port", document.body)).toContain("/api/learning/graph");
    expect(document.querySelector("[data-testid='edlearn-empty']")).toBeNull();
  });

  it("keeps the page and table at fluid width (no px/rem width literals) for 375", async () => {
    await mount(RICH);
    const pageEl = must(document.querySelector("[data-testid='edlearn-page']"), "edlearn-page");
    expect(pageEl.className).toContain("min-w-0");
    expect(pageEl.className).toContain("w-full");
    expect(pageEl.className).toContain("max-w-full");
    const wrap = must(document.querySelector("[data-testid='edlearn-table-wrap']"), "table wrap");
    expect(wrap.className).toContain("overflow-x-auto");
    const fixed = [...pageEl.querySelectorAll("*")].filter((node) =>
      /\b(?:w|min-w|max-w)-\[\d+(?:px|rem)\]/.test(node.className),
    );
    expect(fixed).toEqual([]);
  });

  it("readGraph keeps nulls as nulls instead of coercing", () => {
    const g = readGraph({
      nodes: [{ id: "x" }],
      edges: [],
      clusters: [{ count: 2 }],
      stats: "nope",
    });
    expect(g.nodes[0]).toEqual({
      id: "x",
      label: null,
      kind: null,
      category: null,
      useCount: null,
      state: null,
      createdBy: null,
    });
    expect(g.clusters[0]).toEqual({ category: null, count: 2 });
    expect(g.stats).toBeNull();
    expect(() => readGraph({ nodes: [], edges: "x", clusters: [] })).toThrowError(/edges/);
    expect(() => readGraph({ nodes: [], edges: [], clusters: 3 })).toThrowError(/clusters/);
    expect(() => readGraph(null)).toThrowError(/nodes/);
  });
});
