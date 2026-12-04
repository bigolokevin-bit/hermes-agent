// @vitest-environment jsdom
/**
 * 员工详情第 10 节「通信桥」写口：按员工（profile）绑定飞书 / 企微应用。
 *
 * 每条用例都能单独证伪，且全部 mock fetch（不碰真环境）：
 * 1) 写请求 body 带 profile，URL 上没有 ?profile=；
 * 2) slug 不在 GET /api/profiles 列表 ⇒ 不发写请求并提示；
 * 3) secret 留空 ⇒ env 里不含该键（留空=不改）；
 * 4) 勾「清除」⇒ clear_env 含该键且 env 不含；
 * 5) 保存 200 但读回未变 ⇒ 「已提交，但读回未生效」；
 * 6) 读回 state=error + error_code ⇒ 如实显示错误码，不报「已绑定」；
 * 7) 解绑 ⇒ clear_env 覆盖该平台全部键 + enabled:false；
 * 8) 身份未确认 ⇒ 没有保存入口，也不出现「已绑定」。
 */
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

vi.mock("@nous-research/ui", () => ({
  Badge: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  Button: ({
    children,
    onClick,
    ...rest
  }: {
    children?: ReactNode;
    onClick?: () => void;
    [k: string]: unknown;
  }) => (
    <button type="button" onClick={onClick} {...(rest as Record<string, never>)}>
      {children}
    </button>
  ),
  Card: ({ children, ...rest }: { children?: ReactNode; [k: string]: unknown }) => (
    <div {...(rest as Record<string, never>)}>{children}</div>
  ),
  CardContent: ({ children, className }: { children?: ReactNode; className?: string }) => (
    <div className={className}>{children}</div>
  ),
}));

import { CommBridgeSection } from "@/modules/employee-detail/CommBridgeSection";
import { ApiError } from "@/lib/api-error";
import { BRIDGE_PLATFORM_SPECS } from "@/modules/employee-detail/commBridgeWrite";
import { must, mustText } from "@/test/must";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const EMP_ID = "emp_86A81CE8FF6F42E187BCF2B540";
const SLUG = "emp-86a81ce8";
const FEISHU = BRIDGE_PLATFORM_SPECS.find((spec) => spec.id === "feishu")!;
const FEISHU_KEYS = FEISHU.fields.map((field) => field.key);

type EnvKey = { key: string; required?: boolean; is_set: boolean };

function platform(
  id: string,
  name: string,
  opts: {
    state?: string;
    enabled?: boolean;
    configured?: boolean;
    keys?: EnvKey[];
    at?: string;
    error_code?: string | null;
    error_message?: string | null;
  } = {},
) {
  return {
    id,
    name,
    description: "",
    docs_url: null,
    enabled: opts.enabled ?? false,
    configured: opts.configured ?? false,
    state: opts.state ?? "disabled",
    gateway_running: true,
    relay_fronted: false,
    relay_exclusive: false,
    disabled_by_relay: false,
    home_channel: null,
    ingress_url: null,
    error_code: opts.error_code ?? null,
    error_message: opts.error_message ?? null,
    env_vars: (opts.keys ?? []).map((k) => ({
      key: k.key,
      required: k.required ?? true,
      is_set: k.is_set,
      redacted_value: k.is_set ? `«redacted:${k.key.toLowerCase()}…5c16»` : null,
      value: null,
    })),
    updated_at: opts.at ?? "2026-12-01T02:30:00.123456Z",
  };
}

const catalog = (...rows: ReturnType<typeof platform>[]) => ({ platforms: rows });

let mine: ReturnType<typeof catalog>;
let def: ReturnType<typeof catalog>;
let profiles: string[];
let onPut: ((url: string, init: RequestInit) => unknown) | null;
/** POST /test 的回包（默认：自测通过，但平台行 updated_at 不会因此前进）。 */
let probe: unknown;
/** 哨兵：该端点按 404 抛 ApiError（车道 A 的 verify/reconnect 还没上线的现网形状）。 */
const ABSENT = Symbol("endpoint 404");
/** POST /verify?profile= 的回包；默认 404（后端未上线 ⇒ 必须回退旧行为）。 */
let verifyResp: unknown;
/** POST /reconnect?profile= 的回包；默认 404。 */
let reconnectResp: unknown;
/** 专门验证「写门没回读」的用例把它打开：PUT 回包就不带 verified。 */
let dropVerified = false;

/** PUT 的 URL 末段就是平台 id（写门回读要拿它核对 verified.id）。 */
const platformIdOf = (url: string) => url.split("?")[0]!.split("/").filter(Boolean).pop() ?? "";

/** 按 URL / method 分发：GET platforms 按 profile 取，PUT 交给 onPut，POST 各口回自己的桩。 */
function installStub() {
  api.fetchJSON.mockImplementation((url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.startsWith("/api/profiles")) {
      return Promise.resolve({ profiles: profiles.map((name) => ({ name })) });
    }
    if (init?.method === "PUT") {
      const base: unknown = onPut
        ? onPut(u, init)
        : { ok: true, platform: "feishu", hot_served: false };
      // BFF 写门成功形状带「写后回读」那一行；dropVerified 用例专门抽掉它。
      // 用 then 而不是直接 spread：405 用例传的是 rejected Promise，spread 会吞掉它。
      return Promise.resolve(base).then((out) => {
        if (dropVerified || !out || typeof out !== "object") return out;
        return { ...(out as Record<string, unknown>), verified: { id: platformIdOf(u) } };
      });
    }
    if (init?.method === "POST" && u.includes("/test?")) {
      return Promise.resolve(probe);
    }
    if (init?.method === "POST" && u.includes("/verify?")) {
      if (verifyResp === ABSENT) {
        return Promise.reject(
          new ApiError("not found", { status: 404, body: "", url: u, requestId: "REQ-404" }),
        );
      }
      return Promise.resolve(verifyResp);
    }
    if (init?.method === "POST" && u.includes("/reconnect?")) {
      if (reconnectResp === ABSENT) {
        return Promise.reject(
          new ApiError("not found", { status: 404, body: "", url: u, requestId: "REQ-404" }),
        );
      }
      return Promise.resolve(reconnectResp);
    }
    const profile = new URL(u, "http://x").searchParams.get("profile") ?? "";
    return Promise.resolve(profile === "default" ? def : mine);
  });
}

let container: HTMLDivElement;
let root: Root | null = null;

async function waitFor(cond: () => boolean, label: string): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > 3000) throw new Error(`waitFor: ${label} never became true`);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  }
}

const node = (testid: string) =>
  container.querySelector(`[data-testid='${testid}']`) as HTMLElement | null;
const textOf = (testid: string) => node(testid)?.textContent?.replace(/\s+/g, " ").trim() ?? "";
const puts = () =>
  api.fetchJSON.mock.calls.filter(
    (call) => (call[1] as RequestInit | undefined)?.method === "PUT",
  ) as Array<[string, RequestInit]>;
/** 按 URL 片段数请求（verify / reconnect / test 各走各的口，不许混）。 */
const postCalls = (fragment: string) =>
  api.fetchJSON.mock.calls.filter(
    (call) =>
      (call[1] as RequestInit | undefined)?.method === "POST" && String(call[0]).includes(fragment),
  );
const bodyOf = (init: RequestInit) => JSON.parse(String(init.body ?? "{}")) as Record<string, unknown>;

async function mount(waitRow = true) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<CommBridgeSection empId={EMP_ID} />);
  });
  if (waitRow) await waitFor(() => node("edcfg-bridge-row-feishu") !== null, "飞书卡出现");
}

async function click(testid: string) {
  const el = must(node(testid), testid);
  await act(async () => {
    el.click();
  });
}

async function type(testid: string, value: string) {
  const el = must(node(testid), testid) as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

beforeEach(() => {
  api.fetchJSON.mockReset();
  document.body.replaceChildren();
  window.localStorage.clear();
  // 写门要求 CSRF 双提交：登录态才有 console_csrf cookie，缺它必须零请求。
  document.cookie = "console_csrf=csrf-test; path=/";
  profiles = [SLUG];
  onPut = null;
  dropVerified = false;
  probe = { ok: true, state: "connected", message: "Connected.", auth_posture: "allowlist" };
  // 默认按「车道 A 还没上线」建模：两个新口 404，旧用例必须原样走旧行为。
  verifyResp = ABSENT;
  reconnectResp = ABSENT;
  def = catalog(platform("feishu", "飞书", { state: "disabled", enabled: false, configured: false }));
  mine = catalog(
    platform("feishu", "飞书", {
      state: "disabled",
      enabled: false,
      configured: false,
      keys: [
        { key: "FEISHU_APP_ID", is_set: true },
        { key: "FEISHU_APP_SECRET", is_set: true },
      ],
    }),
    platform("wecom", "企微智能机器人", { state: "disabled", enabled: false, configured: false }),
    platform("wecom_callback", "企微自建应用", { state: "disabled", enabled: false, configured: false }),
  );
  installStub();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

describe("写口 1：profile 只走 body，URL 不带 query", () => {
  it("PUT 走 BFF 写门、带三门头，body.profile=slug，平台 URL 上没有 ?profile=", async () => {
    onPut = () => {
      mine = catalog(
        platform("feishu", "飞书", {
          state: "pending_restart",
          enabled: true,
          configured: true,
          keys: [
            { key: "FEISHU_APP_ID", is_set: true },
            { key: "FEISHU_APP_SECRET", is_set: true },
          ],
        }),
      );
      return { ok: true, platform: "feishu", hot_served: true };
    };
    await mount();
    await click("edcfg-bridge-enabled-feishu");
    await type("edcfg-bridge-input-feishu-FEISHU_APP_ID", "cli_new_app_id");

    await click("edcfg-bridge-save-feishu");
    await waitFor(() => puts().length === 1, "PUT 发出");
    await waitFor(() => textOf("edcfg-bridge-status-feishu").includes("已保存"), "读回生效");

    const [url, init] = puts()[0]!;
    expect(url).toBe("/agent-api/api/messaging/platforms/feishu");
    expect(url).not.toContain("?");
    expect(url).not.toContain("profile=");
    // 写门三门头：显式写标记 + 幂等键 + CSRF 双提交。
    const headers = (init.headers ?? {}) as Record<string, string>;
    expect(headers["x-console-write"]).toBe("1");
    expect(headers["Idempotency-Key"]).toMatch(/^bridge-put-/);
    expect(headers["X-Console-CSRF"]).toBe("csrf-test");
    const body = bodyOf(init);
    expect(body.profile).toBe(SLUG);
    expect(body.enabled).toBe(true);
    expect((body.env as Record<string, string>).FEISHU_APP_ID).toBe("cli_new_app_id");
  });
});

describe("写口 1b：写门回读才是成功判据", () => {
it("PUT 200 但没有 verified 行 ⇒ 说「未确认生效」，不报已保存", async () => {
dropVerified = true;
onPut = () => ({ ok: true });
await mount();
await click("edcfg-bridge-enabled-feishu");
await click("edcfg-bridge-save-feishu");

await waitFor(
  () => textOf("edcfg-bridge-error-feishu").includes("未确认生效"),
  "未确认生效提示出现",
);
expect(textOf("edcfg-bridge-error-feishu")).toContain("没有回读确认");
expect(mustText("edcfg-bridge")).not.toContain("已保存并读回生效");
expect(mustText("edcfg-bridge")).not.toContain("已绑定");
});

it("PUT 200 但 verified 是别的平台行 ⇒ 同样不算成功", async () => {
dropVerified = true;
onPut = () => ({ ok: true, verified: { id: "wecom" } });
await mount();
await click("edcfg-bridge-enabled-feishu");
await click("edcfg-bridge-save-feishu");

await waitFor(
  () => textOf("edcfg-bridge-error-feishu").includes("未确认生效"),
  "id 不符也要拦",
);
});
});

describe("写口 1c：没有 CSRF cookie ⇒ 零请求并要求登录", () => {
it("拿不到 console_csrf ⇒ 不发 PUT，提示登录", async () => {
document.cookie = "console_csrf=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
await mount();
await click("edcfg-bridge-enabled-feishu");
await click("edcfg-bridge-save-feishu");

await waitFor(
  () => textOf("edcfg-bridge-error-feishu").includes("需要登录"),
  "登录提示出现",
);
expect(puts().length).toBe(0);
});
});

describe("写口 2：slug 不在 GET /api/profiles ⇒ 拒绝发请求", () => {
  it("profile 未建 ⇒ 不发 PUT，提示停止提交", async () => {
    profiles = ["default", "emp-someoneelse"];
    await mount();
    await click("edcfg-bridge-enabled-feishu");
    await click("edcfg-bridge-save-feishu");
    await waitFor(() => node("edcfg-bridge-unknown-feishu") !== null, "未知档案提示出现");

    expect(puts().length).toBe(0);
    expect(textOf("edcfg-bridge-unknown-feishu")).toContain(
      "这位员工还没有独立的运行时档案，已停止提交",
    );
  });
});

describe("写口 3：secret 留空 = 不改", () => {
  it("只填 App ID 时，env 里没有 FEISHU_APP_SECRET", async () => {
    // 让读回与提交意图一致（enabled true、APP_ID 有值、SECRET 仍 is_set）。
    onPut = () => {
      mine = catalog(
        platform("feishu", "飞书", {
          state: "pending_restart",
          enabled: true,
          configured: true,
          keys: [
            { key: "FEISHU_APP_ID", is_set: true },
            { key: "FEISHU_APP_SECRET", is_set: true },
          ],
        }),
      );
      return { ok: true, platform: "feishu", hot_served: true };
    };
    await mount();
    await click("edcfg-bridge-enabled-feishu");
    await type("edcfg-bridge-input-feishu-FEISHU_APP_ID", "cli_only_id");
    await click("edcfg-bridge-save-feishu");
    await waitFor(() => puts().length === 1, "PUT 发出");

    const env = bodyOf(puts()[0]![1]).env as Record<string, string>;
    expect(env.FEISHU_APP_ID).toBe("cli_only_id");
    expect("FEISHU_APP_SECRET" in env).toBe(false);
  });
});

describe("写口 4：勾「清除」才进 clear_env", () => {
  it("清除 App Secret ⇒ clear_env 含该键、env 不含", async () => {
    onPut = () => {
      mine = catalog(
        platform("feishu", "飞书", {
          state: "not_configured",
          enabled: true,
          configured: false,
          keys: [{ key: "FEISHU_APP_ID", is_set: true }],
        }),
      );
      return { ok: true, platform: "feishu", hot_served: true };
    };
    await mount();
    await click("edcfg-bridge-enabled-feishu");
    await click("edcfg-bridge-clear-feishu-FEISHU_APP_SECRET");
    await click("edcfg-bridge-save-feishu");
    await waitFor(() => puts().length === 1, "PUT 发出");

    const body = bodyOf(puts()[0]![1]);
    expect((body.clear_env as string[]).includes("FEISHU_APP_SECRET")).toBe(true);
    expect("FEISHU_APP_SECRET" in (body.env as Record<string, string>)).toBe(false);
  });
});

describe("写口 5：保存 200 但读回未变 ⇒ 已提交但读回未生效", () => {
  it("读回仍 disabled ⇒ 不报保存成功", async () => {
    // 200，但 mine 保持 disabled（模拟 .env 被托管时 save_env_value 静默返回）。
    onPut = () => ({ ok: true, platform: "feishu", hot_served: false });
    await mount();
    await click("edcfg-bridge-enabled-feishu");
    await type("edcfg-bridge-input-feishu-FEISHU_APP_ID", "cli_new_app_id");
    await click("edcfg-bridge-save-feishu");

    await waitFor(
      () => textOf("edcfg-bridge-status-feishu").includes("已提交，但读回未生效"),
      "未生效提示出现",
    );
    const status = textOf("edcfg-bridge-status-feishu");
    expect(status).not.toContain("已保存并读回生效");
    expect(textOf("edcfg-bridge-readback-feishu")).toContain("实际状态：未配置");
  });
});

describe("写口 6：上游 error_code 如实显示，不冒充已绑定", () => {
  it("读回 state=error + error_code ⇒ 显示该码且没有「已绑定」", async () => {
    onPut = () => {
      mine = catalog(
        platform("feishu", "飞书", {
          state: "error",
          enabled: true,
          configured: true,
          error_code: "feishu_app_locked",
          error_message: "Another local Hermes gateway is already using this Feishu app_id (PID 42)",
          keys: [
            { key: "FEISHU_APP_ID", is_set: true },
            { key: "FEISHU_APP_SECRET", is_set: true },
          ],
        }),
      );
      return { ok: true, platform: "feishu", hot_served: true };
    };
    await mount();
    await click("edcfg-bridge-enabled-feishu");
    await type("edcfg-bridge-input-feishu-FEISHU_APP_ID", "cli_new_app_id");
    await click("edcfg-bridge-save-feishu");

    await waitFor(
      () => textOf("edcfg-bridge-status-feishu").includes("feishu_app_locked"),
      "错误码出现",
    );
    expect(textOf("edcfg-bridge-status-feishu")).toContain("已提交，但上游报错");
    expect(textOf("edcfg-bridge-upstream-feishu")).toContain("feishu_app_locked");
    expect(mustText("edcfg-bridge")).not.toContain("已绑定");
  });
});

describe("写口 6b：写口未接（405 console.read_only）⇒ 先说清已降级只读，再附上游码", () => {
  it("PUT 405 ⇒ 出现「写口未接，已降级为只读。」与 console.read_only，且不出现已保存", async () => {
    onPut = () =>
      Promise.reject(
        new ApiError("first console is read-only; only GET/HEAD allowed", {
          status: 405,
          body: JSON.stringify({
            code: "console.read_only",
            message: "first console is read-only; only GET/HEAD allowed",
          }),
          url: "/api/messaging/platforms/feishu",
          requestId: "REQ-405",
        }),
      );
    await mount();
    await click("edcfg-bridge-enabled-feishu");
    await click("edcfg-bridge-save-feishu");

    await waitFor(
      () => textOf("edcfg-bridge-error-feishu").includes("写口未接"),
      "只读降级提示出现",
    );
    const err = textOf("edcfg-bridge-error-feishu");
    expect(err).toContain("写口未接，已降级为只读。");
    expect(err).toContain("console.read_only");
    expect(err).toContain("请求编号 REQ-405");
    expect(mustText("edcfg-bridge")).not.toContain("已保存并读回生效");
    expect(mustText("edcfg-bridge")).not.toContain("已绑定");
  });
});

describe("写口 7：解绑 = 全键 clear_env + enabled:false", () => {
  it("确认解绑后覆盖该平台全部键，并说明不影响默认档案", async () => {
    mine = catalog(
      platform("feishu", "飞书", {
        state: "connected",
        enabled: true,
        configured: true,
        keys: FEISHU_KEYS.map((key) => ({ key, is_set: true })),
      }),
      platform("wecom", "企微智能机器人", { state: "disabled", enabled: false }),
      platform("wecom_callback", "企微自建应用", { state: "disabled", enabled: false }),
    );
    onPut = () => {
      mine = catalog(
        platform("feishu", "飞书", { state: "disabled", enabled: false, configured: false }),
        platform("wecom", "企微智能机器人", { state: "disabled", enabled: false }),
        platform("wecom_callback", "企微自建应用", { state: "disabled", enabled: false }),
      );
      return { ok: true, platform: "feishu", hot_served: true };
    };
    await mount();
    await click("edcfg-bridge-unbind-feishu");
    expect(textOf("edcfg-bridge-unbind-confirm-feishu")).toContain(
      "解绑后该员工不再接收该渠道消息",
    );
    expect(textOf("edcfg-bridge-unbind-confirm-feishu")).toContain("不会影响默认档案");

    await click("edcfg-bridge-unbind-yes-feishu");
    await waitFor(() => puts().length === 1, "解绑 PUT 发出");

    const body = bodyOf(puts()[0]![1]);
    expect(body.enabled).toBe(false);
    expect(body.profile).toBe(SLUG);
    expect((body.clear_env as string[]).slice().sort()).toEqual(FEISHU_KEYS.slice().sort());
    expect(body.env).toEqual({});
  });
});

describe("写口 8：身份未确认 ⇒ 不让保存", () => {
  it("目标与 default 回包相同 ⇒ 无保存按钮、无「已绑定」", async () => {
    const identical = catalog(
      platform("feishu", "飞书", { state: "disabled", enabled: false, configured: false }),
    );
    mine = identical;
    def = identical;
    await mount(false);
    await waitFor(() => node("edcfg-bridge-unconfirmed") !== null, "身份未确认分支出现");

    expect(container.querySelector("[data-testid^='edcfg-bridge-save-']")).toBeNull();
    expect(mustText("edcfg-bridge")).not.toContain("已绑定");
    expect(mustText("edcfg-bridge-unconfirmed")).toContain("不能在这里保存");
  });
});

/** 让读回行看起来像「刚写入成功」：enabled、keys 都齐。 */
function appliedVersion(at: string) {
  return catalog(
    platform("feishu", "飞书", {
      state: "connected",
      enabled: true,
      configured: true,
      at,
      keys: [
        { key: "FEISHU_APP_ID", is_set: true },
        { key: "FEISHU_APP_SECRET", is_set: true },
      ],
    }),
  );
}

describe("写口 9：保存后的连通性必须三态，不许把旧连接说成已验证", () => {
  it("错误 secret：自测 ok 但平台状态早于本次保存 ⇒ 只说「未确认」并给重启路径", async () => {
    onPut = () => {
      // 关键：运行中的平台行 updated_at 停在很久以前（旧适配器），保存没有让它前进。
      mine = appliedVersion("2026-12-01T02:30:00.000Z");
      return { ok: true, platform: "feishu", hot_served: true };
    };
    await mount();
    await click("edcfg-bridge-enabled-feishu");
    await type("edcfg-bridge-input-feishu-FEISHU_APP_SECRET", "invalid_secret_probe_8f2a");
    await click("edcfg-bridge-save-feishu");

    await waitFor(
      () => textOf("edcfg-bridge-status-feishu").includes("连接未确认"),
      "未确认状态出现",
    );
    const status = textOf("edcfg-bridge-status-feishu");
    expect(status).toContain("凭据已保存");
    expect(status).toContain("需要重启网关后才会使用新凭据");
    // 假成功必须消失：旧适配器的 ok 自测不能变成「已验证 / 已生效」。
    expect(status).not.toContain("连接已验证");
    expect(status).not.toContain("已生效");
    expect(status).not.toContain("连接成功");
    // 给的是真命令，不是假按钮。
    expect(mustText("edcfg-bridge-status-feishu")).toContain("hermes -p default gateway restart");
    expect(must(node("edcfg-bridge-recheck-feishu"), "重新校验按钮")).toBeTruthy();
  });

  it("服务端自测明确失败 ⇒ 「凭据或连接被拒」+ 上游状态码，绝不出现已验证", async () => {
    probe = {
      ok: false,
      state: "startup_failed",
      message: "Feishu app_secret invalid (code 10014)",
      auth_posture: null,
    };
    onPut = () => {
      mine = appliedVersion("2026-12-01T02:30:00.000Z");
      return { ok: true, platform: "feishu", hot_served: true };
    };
    await mount();
    await click("edcfg-bridge-enabled-feishu");
    await type("edcfg-bridge-input-feishu-FEISHU_APP_SECRET", "invalid_secret_probe_8f2a");
    await click("edcfg-bridge-save-feishu");

    await waitFor(
      () => textOf("edcfg-bridge-status-feishu").includes("凭据或连接被拒"),
      "被拒状态出现",
    );
    const status = textOf("edcfg-bridge-status-feishu");
    expect(status).toContain("适配器启动失败");
    expect(status).toContain("startup_failed");
    expect(status).not.toContain("连接已验证");
    expect(mustText("edcfg-bridge-reject-code-feishu")).toContain("startup_failed");
  });

  it("重启后自测通过且平台在保存之后重新报过状态 ⇒ 「连接已验证」", async () => {
    onPut = () => {
      // 模拟重启后的平台行：updated_at 晚于保存时刻（2099 是确定的「之后」）。
      mine = appliedVersion("2099-01-01T00:00:00.000Z");
      return { ok: true, platform: "feishu", hot_served: true };
    };
    await mount();
    await click("edcfg-bridge-enabled-feishu");
    await type("edcfg-bridge-input-feishu-FEISHU_APP_SECRET", "good_secret_after_restart");
    await click("edcfg-bridge-save-feishu");

    await waitFor(
      () => textOf("edcfg-bridge-status-feishu").includes("连接已验证"),
      "已验证状态出现",
    );
    const status = textOf("edcfg-bridge-status-feishu");
    expect(status).toContain("已在本次保存后重新连接");
    expect(status).toContain("仅白名单用户可用");
  });
});

describe("写口 10：「更新于」用本机保存时间，不用平台启用记录", () => {
  it("未保存过 ⇒ 未上报；保存后 ⇒ 本机保存时间，且不再写北京时间", async () => {
    onPut = () => {
      mine = appliedVersion("2026-12-01T02:30:00.000Z");
      return { ok: true, platform: "feishu", hot_served: true };
    };
    await mount();
    const before = textOf("edcfg-bridge-at-feishu");
    expect(before).toContain("未上报");
    expect(before).not.toContain("北京时间");

    await click("edcfg-bridge-enabled-feishu");
    await type("edcfg-bridge-input-feishu-FEISHU_APP_SECRET", "saved_once");
    await click("edcfg-bridge-save-feishu");
    await waitFor(
      () => textOf("edcfg-bridge-status-feishu").includes("凭据已保存"),
      "保存完成",
    );

    const after = textOf("edcfg-bridge-at-feishu");
    expect(after).toContain("本机保存时间");
    expect(after).not.toContain("未上报");
    // 平台行的 2026-12-01 02:30 是旧状态时间，不能冒充凭据时间。
    expect(after).not.toContain("2026-12-01 10:30");
  });
});

/**
 * 保存后真校验状态机（verify + reconnect，车道 A 契约）。
 *
 * 钉住四条红线：
 * - rejected 只说被拒（带上游码），绝不出现「已保存 / 已生效 / 已验证」；
 * - verify 404 回退旧行为且**不报错**；
 * - reconnect failed 说「凭据有效但连接没能重建」，重启命令降级为兜底；
 * - 本机没有保存记录时点「重新校验」，绝不触发 reconnect。
 */
describe("写口 11：verify accepted + reconnect reconnected ⇒ 连接已验证（带校验时刻）", () => {
  it("保存后按序 verify→reconnect，reconnected 才绿，并显示校验时刻", async () => {
    verifyResp = {
      ok: true,
      checked: true,
      state: "accepted",
      code: null,
      message: "Credentials accepted by upstream.",
    };
    reconnectResp = { ok: true, state: "reconnected", message: "Adapter reconnected." };
    onPut = () => {
      // 关键：平台行 updated_at 停在旧时刻 ⇒ 旧 /test 路径只能判「未确认」；
      // 绿档必须由 reconnect 挣出来，不是靠时间戳巧合。
      mine = appliedVersion("2026-12-01T02:30:00.000Z");
      return { ok: true, platform: "feishu", hot_served: true };
    };
    await mount();
    await click("edcfg-bridge-enabled-feishu");
    await type("edcfg-bridge-input-feishu-FEISHU_APP_SECRET", "good_secret");
    await click("edcfg-bridge-save-feishu");
    await waitFor(
      () => textOf("edcfg-bridge-status-feishu").includes("连接已验证"),
      "已验证状态出现",
    );

    const status = mustText("edcfg-bridge-status-feishu");
    expect(status).toContain("已在本次保存后重新连接");
    // 校验走的是两个新口，profile 只走 query（与 /test 同为只认 query 的 POST）。
    expect(postCalls(`/verify?profile=${SLUG}`).length).toBe(1);
    expect(postCalls(`/reconnect?profile=${SLUG}`).length).toBe(1);
    // 校验时刻单独一行：有值，不是「未上报时刻」。
    const at = mustText("edcfg-bridge-verified-at-feishu");
    expect(at).toContain("校验时刻");
    expect(at).not.toContain("未上报时刻");
  });
});

describe("写口 12：verify 各态如实，不许混说三个维度", () => {
  it("rejected ⇒ 红色「凭据或连接被拒（上游码 10014）」+ 原文，且不出现已保存/已生效/已验证", async () => {
    verifyResp = {
      ok: false,
      checked: true,
      state: "rejected",
      code: 10014,
      message: "Feishu app_secret invalid (code 10014)",
    };
    onPut = () => {
      mine = appliedVersion("2026-12-01T02:30:00.000Z");
      return { ok: true, platform: "feishu", hot_served: true };
    };
    await mount();
    await click("edcfg-bridge-enabled-feishu");
    await type("edcfg-bridge-input-feishu-FEISHU_APP_SECRET", "invalid_secret");
    await click("edcfg-bridge-save-feishu");
    await waitFor(
      () => textOf("edcfg-bridge-status-feishu").includes("凭据或连接被拒"),
      "被拒状态出现",
    );

    const statusNode = must(node("edcfg-bridge-status-feishu"), "状态块");
    const status = mustText("edcfg-bridge-status-feishu");
    expect(status).toContain("凭据或连接被拒（上游码 10014）");
    expect(statusNode.className).not.toContain("edw-write-ok");
    // 原文 message 上屏（英文原样）。
    expect(mustText("edcfg-bridge-reject-msg-feishu")).toContain("app_secret invalid");
    // 红线：被拒档一个字都不许说成功。
    expect(status).not.toContain("已保存");
    expect(status).not.toContain("已生效");
    expect(status).not.toContain("已验证");
    // 被拒后不许再烧 reconnect。
    expect(postCalls("/reconnect?").length).toBe(0);
    // 保留重新校验按钮（改名后）。
    const recheck = must(node("edcfg-bridge-recheck-feishu"), "重新校验按钮");
    expect(recheck.textContent).toBe("重新校验");
  });

  it("no_credentials ⇒ 如实说没有可用凭据，不说成功", async () => {
    verifyResp = {
      ok: false,
      checked: true,
      state: "no_credentials",
      code: null,
      message: "no credentials on file",
    };
    onPut = () => {
      mine = appliedVersion("2026-12-01T02:30:00.000Z");
      return { ok: true, platform: "feishu", hot_served: true };
    };
    await mount();
    await click("edcfg-bridge-enabled-feishu");
    await type("edcfg-bridge-input-feishu-FEISHU_APP_SECRET", "not_landed");
    await click("edcfg-bridge-save-feishu");
    await waitFor(
      () => textOf("edcfg-bridge-status-feishu").includes("没有可用凭据"),
      "无凭据状态出现",
    );

    const status = mustText("edcfg-bridge-status-feishu");
    expect(status).toContain("该平台没有可用凭据");
    expect(status).toContain("no credentials on file");
    expect(status).not.toContain("已生效");
    expect(status).not.toContain("已验证");
    expect(postCalls("/reconnect?").length).toBe(0);
  });

  it("unsupported ⇒ 明说该平台不支持自动校验，不说成功", async () => {
    verifyResp = { ok: false, checked: false, state: "unsupported", code: null, message: null };
    onPut = () => {
      mine = appliedVersion("2026-12-01T02:30:00.000Z");
      return { ok: true, platform: "feishu", hot_served: true };
    };
    await mount();
    await click("edcfg-bridge-enabled-feishu");
    await type("edcfg-bridge-input-feishu-FEISHU_APP_SECRET", "whatever");
    await click("edcfg-bridge-save-feishu");
    await waitFor(
      () => textOf("edcfg-bridge-status-feishu").includes("不支持自动校验"),
      "不支持校验状态出现",
    );

    const status = mustText("edcfg-bridge-status-feishu");
    expect(status).toContain("该平台不支持自动校验");
    expect(status).not.toContain("已生效");
    expect(status).not.toContain("已验证");
  });
});

describe("写口 13：reconnect failed / verify 缺席 / 未保存重校验", () => {
  it("reconnect failed ⇒ 黄色「凭据有效，但连接没能重建」+ 失败原因 + 兜底命令（写明不是唯一路径）", async () => {
    verifyResp = { ok: true, checked: true, state: "accepted", code: null, message: null };
    reconnectResp = {
      ok: false,
      state: "failed",
      message: "gateway refused: previous adapter still shutting down",
    };
    onPut = () => {
      mine = appliedVersion("2026-12-01T02:30:00.000Z");
      return { ok: true, platform: "feishu", hot_served: true };
    };
    await mount();
    await click("edcfg-bridge-enabled-feishu");
    await type("edcfg-bridge-input-feishu-FEISHU_APP_SECRET", "valid_secret");
    await click("edcfg-bridge-save-feishu");
    await waitFor(
      () => textOf("edcfg-bridge-status-feishu").includes("连接没能重建"),
      "重连失败状态出现",
    );

    const status = mustText("edcfg-bridge-status-feishu");
    expect(status).toContain("凭据有效，但连接没能重建");
    expect(status).toContain("gateway refused");
    // 兜底命令保留，但明确不是唯一路径。
    expect(status).toContain("hermes -p default gateway restart");
    expect(status).toContain("这是兜底，不是唯一路径");
    expect(status).not.toContain("连接已验证");
    // 黄档不是红也不是绿。
    const statusNode = must(node("edcfg-bridge-status-feishu"), "状态块");
    expect(statusNode.querySelector('[class*="edw-write-error"]')).toBeNull();
    expect(statusNode.querySelector('[class*="edw-write-ok"]')).toBeNull();
  });

  it("verify 404（后端未上线）⇒ 回退旧行为：已保存但连接未确认 + 重启命令，不报错", async () => {
    // verifyResp/reconnectResp 默认就是 ABSENT（404）。
    onPut = () => {
      mine = appliedVersion("2026-12-01T02:30:00.000Z");
      return { ok: true, platform: "feishu", hot_served: true };
    };
    await mount();
    await click("edcfg-bridge-enabled-feishu");
    await type("edcfg-bridge-input-feishu-FEISHU_APP_SECRET", "blind_save");
    await click("edcfg-bridge-save-feishu");
    await waitFor(
      () => textOf("edcfg-bridge-status-feishu").includes("连接未确认"),
      "回退到旧未确认态",
    );

    expect(postCalls("/verify?").length).toBe(1);
    const status = mustText("edcfg-bridge-status-feishu");
    expect(status).toContain("凭据已保存，但连接未确认。");
    expect(status).toContain("hermes -p default gateway restart");
    // 回退不是错误：错误块不出现，也不炸 reconnect。
    expect(node("edcfg-bridge-error-feishu")).toBeNull();
    expect(postCalls("/reconnect?").length).toBe(0);
    // 旧 /test 自测仍被打（保持现状行为）。
    expect(postCalls("/test?").length).toBeGreaterThanOrEqual(1);
  });

  it("未保存过时点「重新校验」⇒ 只 verify 不 reconnect，凭据/连接两维分开说", async () => {
    verifyResp = { ok: true, checked: true, state: "accepted", code: null, message: null };
    reconnectResp = { ok: true, state: "reconnected", message: "must not be called" };
    await mount();
    // localStorage 没有这台机器的保存记录 ⇒ 重校验不得替用户「补一次重连」。
    await click("edcfg-bridge-recheck-feishu");
    await waitFor(
      () => textOf("edcfg-bridge-status-feishu").includes("连接未确认"),
      "重校验结果出现",
    );

    expect(postCalls("/verify?").length).toBeGreaterThanOrEqual(1);
    expect(postCalls("/reconnect?").length).toBe(0);
    const status = mustText("edcfg-bridge-status-feishu");
    // 凭据维度（对方接受）与连接维度（未确认）分开，且不与「何时保存」混写。
    expect(status).toContain("凭据已通过对方校验，但运行中的连接未确认。");
    expect(status).not.toContain("连接已验证");
    expect(status).not.toContain("已生效");
    expect(mustText("edcfg-bridge-at-feishu")).toContain("未上报");
  });
});

describe("写口 14：后端 /reconnect 回 state=connected（gateway 的真实用词）也算重连成功", () => {
  it("connected 与 reconnected 同为一次成功，必须显示「连接已验证」而不是「结果不明」", async () => {
    verifyResp = { ok: true, checked: true, state: "accepted", code: null, message: "Credentials accepted by upstream." };
    // 后端 hermes_cli/web_routers/messaging.py 回的是 `state:"connected"`；
    // 只认 "reconnected" 会把真成功判成「结果不明」，这正是一线踩过的坑。
    reconnectResp = { ok: true, state: "connected", message: "feishu reconnected with the saved credentials." };
    onPut = () => {
      mine = appliedVersion("2026-12-01T02:30:00.000Z");
      return { ok: true, platform: "feishu", hot_served: true };
    };
    await mount();
    await click("edcfg-bridge-enabled-feishu");
    await type("edcfg-bridge-input-feishu-FEISHU_APP_SECRET", "good_secret");
    await click("edcfg-bridge-save-feishu");
    await waitFor(
      () => textOf("edcfg-bridge-status-feishu").includes("连接已验证"),
      "connected 也要判成功",
    );
    const status = mustText("edcfg-bridge-status-feishu");
    expect(status).not.toContain("未确认");
    expect(mustText("edcfg-bridge-verified-at-feishu")).not.toContain("未上报");
  });
});

describe("写口 15：白名单口径说明（2026-12-03 只写 open_id ⇒ 私聊被静默丢弃）", () => {
  it("提示块存在，且同一句里点明白名单比对的是 user_id、只写 open_id 不够", async () => {
    await mount();
    const hint = mustText("edcfg-bridge-allowlist-hint");
    expect(hint).toContain("user_id");
    expect(hint).toContain("open_id");
    expect(hint).toContain("不够");
  });

  it("给了被拦时的检索关键词 unrecognized 与日志路径，能据此拿到 user_id", async () => {
    await mount();
    const hint = mustText("edcfg-bridge-allowlist-hint");
    expect(hint).toContain("unrecognized");
    expect(hint).toContain("gateway.log");
  });

  it("给了免手抄的配对路径：unauthorized_dm_behavior 设 pair + hermes pairing approve", async () => {
    await mount();
    const hint = mustText("edcfg-bridge-allowlist-hint");
    expect(hint).toContain("unauthorized_dm_behavior");
    expect(hint).toContain("pair");
    expect(hint).toContain("hermes pairing approve");
  });

  it("这段话不承诺即时生效：不得出现「立即生效」「已连接」", async () => {
    await mount();
    const hint = mustText("edcfg-bridge-allowlist-hint");
    expect(hint).not.toContain("立即生效");
    expect(hint).not.toContain("已连接");
  });
});

describe("写口 1d：审计结果如实上屏", () => {
  it("回包 audit.recorded=true ⇒ 说「本次改动已记入审计」", async () => {
    onPut = () => ({
      ok: true,
      platform: "feishu",
      audit: { recorded: true, eventId: "ev_test" },
    });
    mine = catalog(
      platform("feishu", "飞书", {
        state: "connected",
        enabled: true,
        configured: true,
        keys: [
          { key: "FEISHU_APP_ID", is_set: true },
          { key: "FEISHU_APP_SECRET", is_set: true },
        ],
      }),
    );
    await mount();
    await click("edcfg-bridge-save-feishu");
    await waitFor(
      () => textOf("edcfg-bridge-status-feishu").includes("已保存"),
      "落 savedOnly",
    );
    const audit = must(node("edcfg-bridge-audit-feishu"), "edcfg-bridge-audit-feishu");
    expect(audit.getAttribute("data-audit-recorded")).toBe("true");
    expect(mustText("edcfg-bridge-audit-feishu")).toContain("已记入审计");
  });

  it("回包 audit.recorded=false ⇒ 说「审计未落」并带上原因", async () => {
    onPut = () => ({
      ok: true,
      platform: "feishu",
      audit: { recorded: false, reason: "domain rejected audit write (HTTP 400)" },
    });
    mine = catalog(
      platform("feishu", "飞书", {
        state: "connected",
        enabled: true,
        configured: true,
        keys: [
          { key: "FEISHU_APP_ID", is_set: true },
          { key: "FEISHU_APP_SECRET", is_set: true },
        ],
      }),
    );
    await mount();
    await click("edcfg-bridge-save-feishu");
    await waitFor(
      () => textOf("edcfg-bridge-status-feishu").includes("已保存"),
      "落 savedOnly",
    );
    const audit = must(node("edcfg-bridge-audit-feishu"), "edcfg-bridge-audit-feishu");
    expect(audit.getAttribute("data-audit-recorded")).toBe("false");
    expect(mustText("edcfg-bridge-audit-feishu")).toContain("审计未落");
    expect(mustText("edcfg-bridge-audit-feishu")).toContain(
      "domain rejected audit write (HTTP 400)",
    );
  });
});
