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

/** 按 URL / method 分发：GET platforms 按 profile 取，PUT 交给 onPut，POST /test 回 probe。 */
function installStub() {
  api.fetchJSON.mockImplementation((url: string, init?: RequestInit) => {
    const u = String(url);
    if (u.startsWith("/api/profiles")) {
      return Promise.resolve({ profiles: profiles.map((name) => ({ name })) });
    }
    if (init?.method === "PUT") {
      return Promise.resolve(onPut ? onPut(u, init) : { ok: true, platform: "feishu", hot_served: false });
    }
    if (init?.method === "POST" && u.includes("/test?")) {
      return Promise.resolve(probe);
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
  profiles = [SLUG];
  onPut = null;
  probe = { ok: true, state: "connected", message: "Connected.", auth_posture: "allowlist" };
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
  it("PUT body.profile=slug，平台 URL 上没有 ?profile=", async () => {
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
    expect(url).toBe("/api/messaging/platforms/feishu");
    expect(url).not.toContain("?");
    expect(url).not.toContain("profile=");
    const body = bodyOf(init);
    expect(body.profile).toBe(SLUG);
    expect(body.enabled).toBe(true);
    expect((body.env as Record<string, string>).FEISHU_APP_ID).toBe("cli_new_app_id");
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
    expect(status).toContain("本次保存之后重新连接成功");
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
