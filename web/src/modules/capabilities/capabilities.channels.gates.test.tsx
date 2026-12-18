// @vitest-environment jsdom
//
// console-capabilities-gates 3.3：发送门 / 熔断 / 最近拦截三块都没有独立读口，
// 所以每块只出「平台未提供 + 缺的读口 + 需要的字段形状」的声明；三块各自独立可被推翻
// ——只给其中一块的数据，另两块的声明必须还在。任何恒为 0 的计数都不得上屏。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CapChannelsPane } from "./ChannelsPane";
import { must } from "@/test/must";

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const routes = new Map<string, { status: number; body: unknown }>();

function response(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
    headers: new Headers({ "content-type": "application/json" }),
  } as unknown as Response;
}

function stub(baseGateway: Record<string, unknown>, status = 200) {
  routes.clear();
  routes.set("/api/hermes-summary", { status, body: { gateway: baseGateway } });
  routes.set("/api/messaging/platforms", { status: 200, body: { platforms: [] } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const hit = routes.get(url) ?? routes.get(new URL(url, "http://x").pathname);
      if (!hit) return response(404, { code: "console.unknown_route" });
      return response(hit.status, hit.body);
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
  for (let i = 0; i < 10; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

const BASE = {
  updated_at: "2026-12-01T02:30:00Z",
  platforms: { feishu: { state: "connected", needs_attention: false } },
};

describe("平台接入 3.3：三块缺口声明", () => {
  it("三块都平台未提供时各出一块声明，不点名路径与字段形状，且屏上没有恒为 0 的计数", async () => {
    stub(BASE);
    await render();
    expect(q("cap-send-gate")?.getAttribute("data-state")).toBe("missing");
    expect(q("cap-breaker")?.getAttribute("data-state")).toBe("missing");
    expect(q("cap-recent-blocks")?.getAttribute("data-state")).toBe("missing");
    expect(text("cap-send-gate-tag")).toBe("平台未提供");
    // 声明只写人话：路径与字段形状不再上屏。
    expect(q("cap-send-gate-port")).toBeNull();
    expect(q("cap-send-gate-needs")).toBeNull();
    expect(q("cap-breaker-port")).toBeNull();
    expect(q("cap-breaker-needs")).toBeNull();
    expect(q("cap-recent-blocks-port")).toBeNull();
    expect(q("cap-recent-blocks-needs")).toBeNull();
    expect(text("cap-send-gate-detail")).toContain("拿不到放行与拦截计数");
    expect(text("cap-breaker-detail")).toContain("拿不到熔断状态与触发史");
    expect(text("cap-recent-blocks-detail")).toContain("拿不到拦截台账");
    // 承诺词一律不出现。
    const body = container.textContent ?? "";
    expect(body).not.toContain("即将支持");
    expect(body).not.toContain("后续版本");
    // 没有真值表 / 没有 0 计数格。
    expect(q("cap-send-gate-table")).toBeNull();
    expect(q("cap-breaker-table")).toBeNull();
    expect(q("cap-block-row-0")).toBeNull();
    // 屏上不允许出现恒为 0 的拦截计数。
    expect(body).not.toMatch(/拦截\s*0\s*次/);
  });

  it("只给 send_gate：发送门出真值，熔断与拦截台账的声明仍在", async () => {
    stub({
      ...BASE,
      send_gate: { passed: 42, blocked: 3, timeout_fallback: 1, admin_override_enabled: false },
    });
    await render();
    expect(q("cap-send-gate")?.getAttribute("data-state")).toBe("provided");
    expect(text("cap-send-gate-row-0")).toContain("42");
    expect(text("cap-send-gate-row-1")).toContain("3");
    expect(q("cap-send-gate-port")).toBeNull();
    expect(q("cap-breaker")?.getAttribute("data-state")).toBe("missing");
    expect(q("cap-recent-blocks")?.getAttribute("data-state")).toBe("missing");
  });

  it("只给 circuit_breaker：熔断出真值，另两块声明不动", async () => {
    stub({
      ...BASE,
      circuit_breaker: { state: "open", opened_at: "2026-12-01 03:10", cooldown_seconds: 120, triggers: [1, 2] },
    });
    await render();
    expect(q("cap-breaker")?.getAttribute("data-state")).toBe("provided");
    expect(text("cap-breaker-row-0")).toContain("open");
    expect(text("cap-breaker-row-3")).toContain("2 条");
    expect(q("cap-breaker-port")).toBeNull();
    expect(q("cap-send-gate")?.getAttribute("data-state")).toBe("missing");
    expect(q("cap-recent-blocks")?.getAttribute("data-state")).toBe("missing");
  });

  it("只给 recent_blocks 空数组是已确认没有；给非空数组出真值行，另两块声明不动", async () => {
    stub({ ...BASE, recent_blocks: [] });
    await render();
    expect(q("cap-recent-blocks")?.getAttribute("data-state")).toBe("zero");
    expect(text("cap-recent-blocks-tag")).toBe("已确认没有");
    expect(text("cap-recent-blocks-detail")).toContain("已确认没有");
    expect(q("cap-send-gate")?.getAttribute("data-state")).toBe("missing");
    expect(q("cap-breaker")?.getAttribute("data-state")).toBe("missing");

    act(() => root.unmount());
    container.remove();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    stub({
      ...BASE,
      recent_blocks: [{ at: "2026-12-01 03:20", employee: "王芳", action: "message.send", target: "飞书群", reason: "命中发送门", result: "blocked" }],
    });
    await render();
    expect(q("cap-blocks-table")?.getAttribute("data-state")).toBe("provided");
    expect(text("cap-block-row-0")).toContain("王芳");
    expect(text("cap-block-row-0")).toContain("命中发送门");
    expect(q("cap-recent-blocks-port")).toBeNull();
  });

  it("网关摘要读失败：三块都写原因，不写缺口当成 0", async () => {
    stub({}, 502);
    await render();
    for (const id of ["cap-send-gate", "cap-breaker", "cap-recent-blocks"]) {
      expect(q(id)?.getAttribute("data-state")).toBe("failed");
      expect(text(`${id}-detail`)).toContain("这次没读到网关摘要");
      expect(text(`${id}-detail`)).toContain("不把缺数补成 0");
    }
  });
});
