// @vitest-environment jsdom
/**
 * 档案激活写口（`api.setActiveProfile`）必须经 BFF 写门：
 * ① URL 是 `/agent-api/api/profiles/active`，不再裸写仪表盘 `/api/profiles/active`
 *   （那条路绕掉写门/CSRF/审计）；
 * ② 三门头齐全：`x-console-write`、`Idempotency-Key`、`X-Console-CSRF`（双提交）；
 * ③ 没有 CSRF cookie 时一个请求都不发，返回 `{ok:false, reason:"no_session"}`；
 * ④ 成功判据是写门回读：`verified.active` 缺席 → 抛「未确认生效」；
 * ⑤ 回读值与请求名大小写/空白不敏感相等才算成功（否则说明生效的是别的档案）。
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

/** fetchJSON 用 Headers 实例下发（不是普通对象），所以按 Headers 读。 */
function headerOf(init: RequestInit, name: string): string | null {
  return new Headers(init.headers).get(name);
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

describe("api.setActiveProfile 走 BFF 写门", () => {
  it("URL + 三门头 + 幂等键前缀，回读命中才返回成功", async () => {
    setCsrfCookie("csrf-test");
    const calls = stubFetch({ ok: true, verified: { active: "studio" } });

    const out = await api.setActiveProfile("studio");

    expect(out).toEqual({ ok: true, active: "studio" });
    expect(calls).toHaveLength(1);
    const [call] = calls;
    expect(call.url.startsWith("/agent-api/api/profiles/active")).toBe(true);
    expect(call.url.startsWith("/api/profiles/active")).toBe(false);
    expect(call.init.method).toBe("POST");
    expect(headerOf(call.init, "x-console-write")).toBe("1");
    expect(headerOf(call.init, "Idempotency-Key")).toMatch(/^profile-active-/);
    expect(headerOf(call.init, "X-Console-CSRF")).toBe("csrf-test");
    expect(JSON.parse(String(call.init.body))).toEqual({ name: "studio" });
  });

  it("没有 CSRF cookie：一个请求都不发，明说要登录", async () => {
    const calls = stubFetch({ ok: true, verified: { active: "studio" } });

    const out = await api.setActiveProfile("studio");

    expect(out).toEqual({ ok: false, reason: "no_session" });
    expect(calls).toHaveLength(0);
  });

  it("回包没有回读确认（verified 缺失）：抛「未确认生效」", async () => {
    setCsrfCookie("csrf-test");
    stubFetch({ ok: true });

    await expect(api.setActiveProfile("studio")).rejects.toThrow(/未确认生效/);
  });

  it("回读到的档案不是所选那一个：抛「与所选不一致」", async () => {
    setCsrfCookie("csrf-test");
    stubFetch({ ok: true, verified: { active: "default" } });

    await expect(api.setActiveProfile("studio")).rejects.toThrow(/与所选不一致/);
  });

  it("大小写/空白不同但指向同一档案：按回读值返回", async () => {
    setCsrfCookie("csrf-test");
    stubFetch({ ok: true, verified: { active: " Studio " } });

    const out = await api.setActiveProfile("studio");

    expect(out).toEqual({ ok: true, active: " Studio " });
  });
});
