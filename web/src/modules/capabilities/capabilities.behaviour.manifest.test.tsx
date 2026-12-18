// @vitest-environment jsdom
/**
 * console-capabilities-gates 6.2（行为用例）：
 * 1) 飞书已连接时不出现在可接入清单里（同一平台只出现在一边）；
 * 2) 发送门/熔断/拦截三块平台未提供时，页面上不出现「拦截 0 次」这类静态值，
 *    也不出现「全部放行 / 熔断未触发」这类假绿结论。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CapChannelsPane } from "./ChannelsPane";
import { must } from "@/test/must";

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Reply = { status: number; body: unknown };
const routes = new Map<string, Reply>();

function reply(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
    headers: new Headers({ "content-type": "application/json" }),
  } as unknown as Response;
}

function stub(routeset: Record<string, Reply>) {
  routes.clear();
  for (const [url, value] of Object.entries(routeset)) routes.set(url, value);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const hit = routes.get(url) ?? routes.get(new URL(url, "http://x").pathname);
      if (!hit) return reply(404, { code: "console.unknown_route" });
      return reply(hit.status, hit.body);
    }),
  );
}

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => (must(q(id), id).textContent ?? "").trim();

async function render() {
  await act(async () => {
    root.render(
      <MemoryRouter>
        <CapChannelsPane />
      </MemoryRouter>,
    );
  });
  for (let i = 0; i < 12; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

// 真实平台返回形状：已连接侧是对象，目录侧是数组。
const SUMMARY = {
  gateway: {
    updated_at: "2026-12-01T02:30:00Z",
    platforms: { feishu: { state: "connected", needs_attention: false } },
  },
};
const CATALOG = {
  platforms: [
    { id: "feishu", name: "飞书", state: "connected" },
    { id: "telegram", name: "Telegram", state: "disabled" },
    { id: "slack", name: "Slack", state: "disabled" },
  ],
};

describe("6.2 平台清单互斥 + 发送门不渲染 0 拦截", () => {
  it("飞书已连接时只出现在已连接侧，可接入清单里没有第二次", async () => {
    stub({
      "/api/hermes-summary": { status: 200, body: SUMMARY },
      "/api/messaging/platforms": { status: 200, body: CATALOG },
    });
    await render();

    expect(text("cap-channel-state-feishu")).toContain("connected");
    expect(q("cap-channel-connectable-feishu")).toBeNull();
    expect(text("cap-channel-connectable-telegram")).toContain("可接入，尚未连接");
    // 目录 3 项、明细 1 项 ⇒ 可接入 2 项。
    expect(text("cap-channel-connectable-count")).toContain("2 个可接入");
  });

  it("发送门等三块无读口时只出声明，不出现 0 拦截或假绿结论", async () => {
    stub({
      "/api/hermes-summary": { status: 200, body: SUMMARY },
      "/api/messaging/platforms": { status: 200, body: CATALOG },
    });
    await render();

    expect(q("cap-send-gate")?.getAttribute("data-state")).toBe("missing");
    expect(q("cap-breaker")?.getAttribute("data-state")).toBe("missing");
    expect(q("cap-recent-blocks")?.getAttribute("data-state")).toBe("missing");
    // 三块各出一句人话声明（路径与字段形状不上屏），不能只说一句「暂无数据」。
    expect(text("cap-send-gate-detail")).toContain("拿不到放行与拦截计数");
    expect(text("cap-breaker-detail")).toContain("拿不到熔断状态与触发史");
    expect(text("cap-recent-blocks-detail")).toContain("拿不到拦截台账");
    expect(q("cap-send-gate-port")).toBeNull();
    expect(q("cap-breaker-port")).toBeNull();
    expect(q("cap-recent-blocks-port")).toBeNull();

    const body = container.textContent ?? "";
    expect(body).not.toMatch(/拦截\s*0\s*次/);
    expect(body).not.toMatch(/0\s*次拦截/);
    expect(body).not.toContain("全部放行");
    expect(body).not.toContain("熔断未触发");
    expect(body).not.toContain("即将支持");
    expect(body).not.toContain("后续版本");
  });
});
