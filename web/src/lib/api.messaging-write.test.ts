// @vitest-environment jsdom
/**
 * 渠道页写口（`api.updateMessagingPlatform`）必须经 BFF 写门：
 * ① URL 是 `/agent-api/api/messaging/platforms/{id}`，不再裸写仪表盘
 *   `/api/messaging/platforms/{id}`（那条路绕掉写门/CSRF/审计）；
 * ② 三门头齐全：`x-console-write`、`Idempotency-Key`、`X-Console-CSRF`（双提交）；
 * ③ 没有 CSRF cookie 时一个请求都不发，返回 `{ok:false, reason:"no_session"}`；
 * ④ 成功判据是写门回读：`verified.id` 不匹配或缺席 → 抛「未确认生效」；
 * ⑤ 上游 `hot_served` 透传（「热加载受理」与「需重启」不能都说成已保存）。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api, setManagementProfile } from "./api";
import { __resetAuthStormGuardForTests } from "./auth-storm-guard";

type Call = { url: string; init: RequestInit };

function stubFetch(body: unknown): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (input, init) => {
      calls.push({ url: String(input), init: init ?? {} });
      return new Response(JSON.stringify(body), {
        headers: { "Content-Type": "application/json" },
        status: 200,
      });
    }),
  );
  return calls;
}

function setCsrfCookie(value: string): void {
  document.cookie = `console_csrf=${value}; path=/`;
}

function clearCsrfCookie(): void {
  document.cookie = "console_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
}

beforeEach(() => {
  __resetAuthStormGuardForTests();
  clearCsrfCookie();
  setManagementProfile("");
});

afterEach(() => {
  clearCsrfCookie();
  setManagementProfile("");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("api.updateMessagingPlatform 走 BFF 写门", () => {
  it("URL + 三门头 + 幂等键前缀，回读命中才返回成功", async () => {
    setCsrfCookie("csrf-test");
    const calls = stubFetch({ ok: true, verified: { id: "discord", enabled: true }, upstream: { hot_served: true } });

    const out = await api.updateMessagingPlatform("discord", { enabled: true });

    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call.url.startsWith("/agent-api/api/messaging/platforms/discord")).toBe(true);
    expect(call.url.startsWith("/api/messaging/platforms/")).toBe(false);
    const headers = new Headers(call.init.headers);
    expect(call.init.method).toBe("PUT");
    expect(headers.get("x-console-write")).toBe("1");
    expect(headers.get("Idempotency-Key")).toMatch(/^channel-put-/);
    expect(headers.get("X-Console-CSRF")).toBe("csrf-test");
    expect(JSON.parse(String(call.init.body))).toEqual({ enabled: true });
    expect(out.ok).toBe(true);
    expect(out.hot_served).toBe(true);
  });

  it("没有 CSRF cookie：零请求，返回 no_session（不把未写入说成已提交）", async () => {
    const calls = stubFetch({ ok: true, verified: { id: "discord" } });

    const out = await api.updateMessagingPlatform("discord", { enabled: true });

    expect(calls).toHaveLength(0);
    expect(out).toEqual({ ok: false, reason: "no_session" });
  });

  it("写门没回读确认：抛「未确认生效」，不返回成功", async () => {
    setCsrfCookie("csrf-test");
    stubFetch({ ok: true, verified: { id: "slack", enabled: true } });

    await expect(api.updateMessagingPlatform("discord", { enabled: true }))
      .rejects.toThrow(/未确认生效/);
  });

  it("回读里根本没有 verified：同样按未确认生效处理", async () => {
    setCsrfCookie("csrf-test");
    stubFetch({ ok: true });

    await expect(api.updateMessagingPlatform("discord", { enabled: true }))
      .rejects.toThrow(/未确认生效/);
  });

  it("上游没给 hot_served 时透传为 undefined（屏上走「重启网关后生效」）", async () => {
    setCsrfCookie("csrf-test");
    stubFetch({ ok: true, verified: { id: "discord", enabled: true } });

    const out = await api.updateMessagingPlatform("discord", { enabled: true });
    expect(out.ok).toBe(true);
    expect(out.hot_served).toBeUndefined();
  });

  it("管理档案切换器选中朋友档案：profile 放请求体，不拼 ?profile= 也不写到默认档案", async () => {
    setCsrfCookie("csrf-test");
    setManagementProfile("friend");
    const calls = stubFetch({ ok: true, verified: { id: "discord", enabled: true } });

    await api.updateMessagingPlatform("discord", { enabled: true });

    const [call] = calls;
    expect(call.url).toBe("/agent-api/api/messaging/platforms/discord");
    expect(call.url).not.toContain("profile=");
    expect(JSON.parse(String(call.init.body))).toEqual({ enabled: true, profile: "friend" });
  });

  it("调用方显式给的 body.profile 优先于切换器（员工级写口不被覆盖）", async () => {
    setCsrfCookie("csrf-test");
    setManagementProfile("friend");
    const calls = stubFetch({ ok: true, verified: { id: "discord", enabled: true } });

    await api.updateMessagingPlatform("discord", { enabled: true, profile: "employee-a" });

    expect(JSON.parse(String(calls[0].init.body))).toEqual({ enabled: true, profile: "employee-a" });
  });
});
