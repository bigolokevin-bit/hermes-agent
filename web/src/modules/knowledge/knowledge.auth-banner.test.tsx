// 知识页登录态状态条（kn-auth-banner）。契约：BFF 新增 auth-state / reconnect 两端点。
// 显示门控：state!=="valid" 或页面已出现 502 upstream_unreachable 才渲染；valid 且无 502 整条不占位。
// 重连回包如实播报：valid→已重新连接+重拉；expired/unreachable→原文(+detail≤200)可重试；
// unavailable→禁用+title；409→「已经在重连了」不当失败；网络失败→带请求编号。
// 文案红线：不出现「立即生效」；失败不写成「已保存」；unreachable 不隐藏。
// auth-state GET 与 reconnect POST 都走原生 fetch（不进读台账 / fetchJsonStrict 读序）。
// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getMock = vi.fn(); // fetchJsonStrict（页面主读口）
const fetchMock = vi.fn(); // global fetch（auth-state GET + reconnect POST）
vi.mock("@/modules/models/fetchJson", () => ({
  fetchJsonStrict: (url: string) => getMock(url),
}));

import KnowledgeModulePage from "./KnowledgeModulePage";
import { must } from "@/test/must";
import { resetKnwSources } from "./sourceReads";

const AUTH_STATE = "/agent-api/api/knowledge/auth-state";
const RECONNECT = "/agent-api/api/knowledge/reconnect";
const SPACES = "/agent-api/api/knowledge/spaces?limit=20";
const DOCS = "/agent-api/api/documents?limit=50";

const SP = { asOf: "2026-11-19T08:00:00Z", items: [{ spaceId: "sp_x", name: "测试空间", docCount: 2, status: "synced" }] };

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    json: async () => body,
  };
}

/** auth-state 应答由 auth() 控制；reconnect 应答由 reconnect() 控制（可 reject 走网络失败）。 */
let auth = () => Promise.resolve(jsonResponse(200, { ok: true, state: "valid", checkedAt: "2026-11-19T08:00:00Z" }));
let reconnect = () => Promise.resolve(jsonResponse(200, { ok: true, state: "valid", checkedAt: "2026-11-19T08:10:00Z" }));

/** 页面读口保持健康：状态条是本轮唯一被测的块，别让主数据错误态串台。 */
function wirePages() {
  getMock.mockImplementation((url: string) => {
    if (url === SPACES) return Promise.resolve(SP);
    if (url === DOCS) return Promise.resolve({ asOf: SP.asOf, documents: [] });
    return Promise.resolve({ asOf: SP.asOf });
  });
  fetchMock.mockImplementation((url: unknown) => {
    const u = String(url);
    if (u === AUTH_STATE) return auth();
    if (u === RECONNECT) return reconnect();
    return Promise.resolve(jsonResponse(404, { code: "not_found" }));
  });
}

const setAuth = (state: string) => {
  auth = () => Promise.resolve(jsonResponse(200, { ok: true, state, checkedAt: "2026-11-19T08:00:00Z" }));
};
const setAuthError = () => {
  auth = () => Promise.resolve(jsonResponse(502, { ok: false }));
};

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function render() {
  act(() => root.unmount());
  root = createRoot(container);
  await act(async () => {
    root.render(createElement(MemoryRouter, { initialEntries: ["/knowledge"] }, createElement(KnowledgeModulePage)));
  });
  await act(async () => {});
}

async function click(testid: string) {
  const node = document.querySelector(`[data-testid="${testid}"]`) as HTMLElement | null;
  expect(node, testid).toBeTruthy();
  await act(async () => {
    node?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await act(async () => {});
}

const q = (testid: string) => document.querySelector(`[data-testid="${testid}"]`);
const urls = () => getMock.mock.calls.map((c: unknown[]) => String(c[0]));
const spacesCount = () => urls().filter((u) => u === SPACES).length;
const reconnectCalls = () => fetchMock.mock.calls.filter((c: unknown[]) => String(c[0]) === RECONNECT).length;

describe("knowledge auth banner (kn-auth-banner)", () => {
  beforeEach(() => {
    getMock.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    auth = () => Promise.resolve(jsonResponse(200, { ok: true, state: "valid", checkedAt: "2026-11-19T08:00:00Z" }));
    reconnect = () => Promise.resolve(jsonResponse(200, { ok: true, state: "valid", checkedAt: "2026-11-19T08:10:00Z" }));
    resetKnwSources();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it("valid 且无 502：整条不渲染（不占位、无空壳）——变异「valid 也渲染条」在此打红", async () => {
    wirePages();
    await render();
    expect(q("kn-auth-banner")).toBeNull();
    expect(q("kn-auth-reconnect")).toBeNull();
  });

  it("expired：渲染状态条与按钮，文案如实", async () => {
    wirePages();
    setAuth("expired");
    await render();
    expect(q("kn-auth-banner")).toBeTruthy();
    expect((must(q("kn-auth-banner-text"), "状态句").textContent)).toContain("知识库登录已过期");
    expect((must(q("kn-auth-banner-text"), "状态句").textContent)).toContain("不是最新的");
    expect(q("kn-auth-reconnect")).toBeTruthy();
    expect(must(q("kn-auth-reconnect") as HTMLButtonElement, "重连按钮").disabled).toBe(false);
    // 否定：expired 态不铺 unreachable 的补充行（只判目标块，不嵌另一分支整句）
    expect(q("kn-auth-banner-hint")).toBeNull();
  });

  it("unreachable：渲染「连不上知识库服务」与补充行", async () => {
    wirePages();
    setAuth("unreachable");
    await render();
    expect((must(q("kn-auth-banner-text"), "状态句").textContent)).toContain("连不上知识库服务");
    expect((must(q("kn-auth-banner-hint"), "补充行").textContent)).toContain("上游服务没起来");
    expect(q("kn-auth-reconnect")).toBeTruthy();
  });

  it("点击后 valid：回执「已重新连接」并立刻重拉当前页数据（复用 reload）", async () => {
    wirePages();
    setAuth("expired");
    reconnect = () => Promise.resolve(jsonResponse(200, { ok: true, state: "valid", checkedAt: "2026-11-19T08:10:00Z" }));
    await render();
    const before = spacesCount();
    expect(before).toBeGreaterThanOrEqual(1);
    await click("kn-auth-reconnect");
    expect(spacesCount()).toBeGreaterThan(before); // 重拉当前页
    expect((must(q("kn-auth-banner"), "状态条").textContent)).toContain("已重新连接");
    expect(q("kn-auth-banner-hint")).toBeNull();
  });

  it("点击后 expired：保留按钮可重试并附 detail（≤200）", async () => {
    wirePages();
    setAuth("expired");
    reconnect = () => Promise.resolve(jsonResponse(200, { ok: true, state: "expired", detail: "令牌已过期，请在服务端刷新" }));
    await render();
    await click("kn-auth-reconnect");
    expect((must(q("kn-auth-banner-text"), "状态句").textContent)).toContain("知识库登录已过期");
    expect((must(q("kn-auth-reconnect-note"), "回执").textContent)).toContain("令牌已过期");
    expect(must(q("kn-auth-reconnect") as HTMLButtonElement, "重连按钮").disabled).toBe(false); // 可重试
    // 截断：detail 超 200 字只留前 200
    reconnect = () => Promise.resolve(jsonResponse(200, { ok: true, state: "expired", detail: "长".repeat(300) }));
    await click("kn-auth-reconnect");
    expect((must(q("kn-auth-reconnect-note"), "回执").textContent)).toHaveLength(200);
  });

  it("点击后 unavailable：禁用按钮并给 title——变异「unavailable 仍可点」在此打红", async () => {
    wirePages();
    setAuth("expired");
    reconnect = () => Promise.resolve(jsonResponse(200, { ok: false, state: "unavailable", detail: "本机没有 reconnect 脚本" }));
    await render();
    await click("kn-auth-reconnect");
    const note = (must(q("kn-auth-reconnect-note"), "回执").textContent);
    expect(note).toContain("这台机器上跑不了自动重连");
    expect(note).toContain("本机没有 reconnect 脚本");
    const btn = must(q("kn-auth-reconnect") as HTMLButtonElement, "重连按钮");
    expect(btn.disabled).toBe(true);
    expect(btn.getAttribute("title")).toBeTruthy();
    const calls = reconnectCalls();
    await click("kn-auth-reconnect"); // 禁用态再点不触新请求
    expect(reconnectCalls()).toBe(calls);
  });

  it("并发 409：显示「已经在重连了，稍等。」不当失败", async () => {
    wirePages();
    setAuth("expired");
    reconnect = () => Promise.resolve(jsonResponse(409, { code: "knowledge.reconnect_in_progress" }));
    await render();
    await click("kn-auth-reconnect");
    expect((must(q("kn-auth-reconnect-note"), "回执").textContent)).toContain("已经在重连了");
    expect(must(q("kn-auth-reconnect") as HTMLButtonElement, "重连按钮").disabled).toBe(false);
  });

  it("网络失败：带请求编号口径，按钮保留", async () => {
    wirePages();
    setAuth("expired");
    reconnect = () => Promise.reject(new Error("network down"));
    await render();
    await click("kn-auth-reconnect");
    expect((must(q("kn-auth-reconnect-note"), "回执").textContent)).toContain("请求编号");
    expect(must(q("kn-auth-reconnect") as HTMLButtonElement, "重连按钮").disabled).toBe(false);
  });

  it("auth-state 读失败：不阻塞主数据，也不渲染状态条", async () => {
    wirePages();
    setAuthError();
    await render();
    expect(document.querySelectorAll('[data-testid="knv-spaces-sub"]').length).toBe(1); // 主数据照常
    expect(q("kn-auth-banner")).toBeNull(); // auth-state 读失败 + 无兜底 → 不渲染
  });
});
