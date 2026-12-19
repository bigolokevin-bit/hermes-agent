// @vitest-environment jsdom
/**
 * 员工详情第 10 节「通信桥」（只读）。
 *
 * 六条用例各自能单独证伪：
 * 1) 正常独占：显示绑定状态与已配置键名，绝不显示键值；
 * 2) 目标 profile 与 default 回包逐字相同 ⇒ 只说「身份未确认」，不出现「已连接/已绑定」；
 * 3) feishu / wecom / wecom_callback 三个平台各自成行，不合并；
 * 4) 读失败 ⇒ failureCopy("read_failed") 那句 + 请求编号 + 重试，且不冒充「未绑定」；
 * 5) 请求的 profile= 是 `emp-` 小写 slug，不带大写员工号；
 * 6) 空配置 ⇒「未绑定通信桥」，而不是空表。
 */
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

// @nous-research/ui ships .webp assets node-sser vitest cannot load; stub the
// four primitives our section renders (same shape as the module-page suite).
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

import { failureCopy } from "@/components/console/failureCopy";
import { ApiError } from "@/lib/api-error";
import { CommBridgeSection } from "@/modules/employee-detail/CommBridgeSection";
import { must, mustText } from "@/test/must";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const EMP_ID = "emp_86A81CE8FF6F42E187BCF2B540";
const SLUG = "emp-86a81ce8";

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
    gatewayRunning?: boolean;
    errorCode?: string;
    errorMessage?: string;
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
    gateway_running: opts.gatewayRunning ?? true,
    relay_fronted: false,
    relay_exclusive: false,
    disabled_by_relay: false,
    home_channel: null,
    ingress_url: null,
    error_code: opts.errorCode ?? null,
    error_message: opts.errorMessage ?? null,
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

/** 按 URL 上的 profile= 分发回包；未登记的组合一律 404。 */
function stubProfiles(map: Record<string, { status: number; body: unknown } | Error>) {
  api.fetchJSON.mockImplementation((url: string) => {
    const profile = new URL(String(url), "http://x").searchParams.get("profile") ?? "";
    const hit = map[profile];
    if (!hit) return Promise.resolve({ platforms: [] });
    if (hit instanceof Error) return Promise.reject(hit);
    if (hit.status >= 300) {
      return Promise.reject(
        new ApiError("boom", { status: hit.status, body: "", url: String(url), requestId: "REQ-42" }),
      );
    }
    return Promise.resolve(hit.body);
  });
}

async function mount() {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<CommBridgeSection empId={EMP_ID} />);
  });
}

const sectionText = () => mustText("edcfg-bridge");

beforeEach(() => {
  api.fetchJSON.mockReset();
  document.body.replaceChildren();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

describe("通信桥 1：正常独占（两 profile 不同）", () => {
  it("显示绑定状态与已配置键名，键值不上屏", async () => {
    stubProfiles({
      [SLUG]: {
        status: 200,
        body: catalog(
          platform("feishu", "飞书", {
            state: "connected",
            enabled: true,
            configured: true,
            keys: [
              { key: "FEISHU_APP_ID", is_set: true },
              { key: "FEISHU_APP_SECRET", is_set: true },
              { key: "FEISHU_VERIFY_TOKEN", is_set: false },
            ],
          }),
          platform("wecom", "企业微信智能机器人", { state: "disabled", enabled: false, configured: false }),
        ),
      },
      default: {
        status: 200,
        body: catalog(platform("feishu", "飞书", { state: "disabled", enabled: false, configured: false })),
      },
    });
    await mount();
    await waitFor(() => {
      const node = container.querySelector("[data-testid='edcfg-bridge-row-feishu']");
      return node !== null;
    }, "飞书行出现");

    // state=connected 只是配置态：屏幕不许把它说成已连接。
    const stateText = mustText("edcfg-bridge-state-feishu");
    expect(stateText).toContain("已配置 · 连接未确认");
    expect(stateText).not.toContain("已连接");
    expect(stateText).not.toContain("已接通");
    expect(
      must(container.querySelector("[data-testid='edcfg-bridge-state-feishu']"), "飞书状态胶囊").getAttribute("title"),
    ).toContain("adapter(s) connected");
    expect(mustText("edcfg-bridge-flag-feishu")).toContain("已启用");
    expect(mustText("edcfg-bridge-flag-feishu")).toContain("已配置");

    const keys = mustText("edcfg-bridge-keys-feishu");
    expect(keys).toContain("FEISHU_APP_ID");
    expect(keys).toContain("FEISHU_APP_SECRET");
    // 只列 is_set=true 的键；未设置的键不充数。
    expect(keys).not.toContain("FEISHU_VERIFY_TOKEN");
    // 键值（含上游的脱敏预览）一律不上屏。
    expect(sectionText()).not.toContain("redacted");
    expect(sectionText()).not.toContain("5c16");

    // 「更新于」是凭据的提交时间：只读页没有本机保存记录 ⇒ 如实写「未上报」，
    // 不拿平台启用记录的 updated_at 顶替。
    expect(mustText("edcfg-bridge-at-feishu")).toContain("未上报");
    expect(mustText("edcfg-bridge-at-feishu")).toContain("本机保存时间");
  });
});

describe("通信桥 2：防假绑定（回包逐字相同 ⇒ 身份未确认）", () => {
  it("目标 profile 与 default 指纹相同：只说身份未确认，不出现已连接/已绑定", async () => {
    const identical = catalog(
      platform("feishu", "飞书", {
        state: "connected",
        enabled: true,
        configured: true,
        keys: [{ key: "FEISHU_APP_ID", is_set: true }],
      }),
    );
    stubProfiles({
      [SLUG]: { status: 200, body: identical },
      default: { status: 200, body: identical },
    });
    await mount();
    await waitFor(
      () => container.querySelector("[data-testid='edcfg-bridge-unconfirmed']") !== null,
      "身份未确认分支出现",
    );

    const text = mustText("edcfg-bridge-unconfirmed");
    expect(text).toContain("暂时无法确认这位员工的身份");
    expect(text).toContain("本节的绑定状态");
    // 不许把 default 的读数冒充成这位员工的绑定。
    expect(sectionText()).not.toContain("已连接");
    expect(sectionText()).not.toContain("已绑定");
    expect(sectionText()).not.toContain("已接通");
    expect(container.querySelector("[data-testid='edcfg-bridge-row-feishu']")).toBeNull();
  });
});

describe("通信桥 3：飞书 / 企微智能机器人 / 企微自建应用 各自成行", () => {
  it("三个平台 id 是三条独立行，不合并", async () => {
    stubProfiles({
      [SLUG]: {
        status: 200,
        body: catalog(
          platform("feishu", "飞书", {
            state: "connected",
            enabled: true,
            configured: true,
            keys: [{ key: "FEISHU_APP_ID", is_set: true }],
          }),
          platform("wecom", "企微智能机器人", {
            state: "not_configured",
            enabled: true,
            configured: false,
            keys: [{ key: "WECOM_BOT_ID", is_set: false }],
          }),
          platform("wecom_callback", "企微自建应用", {
            state: "gateway_stopped",
            enabled: true,
            configured: true,
            keys: [{ key: "WECOM_CALLBACK_TOKEN", is_set: true }],
          }),
        ),
      },
      default: {
        status: 200,
        body: catalog(platform("feishu", "飞书", { state: "disabled", enabled: false })),
      },
    });
    await mount();
    await waitFor(
      () => container.querySelector("[data-testid='edcfg-bridge-row-wecom_callback']") !== null,
      "三条行都出现",
    );

    expect(mustText("edcfg-bridge-row-feishu")).toContain("飞书");
    expect(mustText("edcfg-bridge-row-wecom")).toContain("企微智能机器人");
    expect(mustText("edcfg-bridge-row-wecom_callback")).toContain("企微自建应用");
    // 三行三份状态，不是一行里拼三个词。
    expect(mustText("edcfg-bridge-state-feishu")).toContain("已配置 · 连接未确认");
    expect(mustText("edcfg-bridge-state-wecom")).toContain("缺凭据");
    expect(mustText("edcfg-bridge-state-wecom_callback")).toContain("网关未运行");
    expect(container.querySelectorAll("[data-testid^='edcfg-bridge-row-']").length).toBe(3);
  });
});

describe("通信桥 4：读失败走 read_failed，不冒充未绑定", () => {
  it("给出统一失败句 + 请求编号 + 重试，且不显示「未绑定通信桥」", async () => {
    stubProfiles({
      [SLUG]: { status: 500, body: null },
      default: { status: 200, body: catalog(platform("feishu", "飞书")) },
    });
    await mount();
    await waitFor(
      () => container.querySelector("[data-testid='edcfg-bridge-failed']") !== null,
      "失败态出现",
    );

    const text = mustText("edcfg-bridge-failed");
    expect(text).toContain(failureCopy("read_failed").headline);
    expect(mustText("edcfg-bridge-failed-rid")).toContain("REQ-42");
    expect(must(container.querySelector("[data-testid='edcfg-bridge-retry']"), "重试按钮")).toBeTruthy();
    expect(sectionText()).not.toContain("未绑定通信桥");
  });
});

describe("通信桥 5：只用 emp- 小写 slug 发请求", () => {
  it("profile= 是员工 slug，不出现大写员工号", async () => {
    stubProfiles({
      [SLUG]: {
        status: 200,
        body: catalog(
          platform("feishu", "飞书", {
            state: "connected",
            enabled: true,
            configured: true,
            keys: [{ key: "FEISHU_APP_ID", is_set: true }],
          }),
        ),
      },
      default: { status: 200, body: catalog(platform("feishu", "飞书")) },
    });
    await mount();
    await waitFor(
      () => container.querySelector("[data-testid='edcfg-bridge-row-feishu']") !== null,
      "读取完成",
    );

    const urls = api.fetchJSON.mock.calls.map((call) => String(call[0]));
    expect(urls.length).toBeGreaterThanOrEqual(2);
    // 目标请求带小写 slug。
    expect(urls.some((u) => u.includes(`/api/messaging/platforms?profile=${SLUG}`))).toBe(true);
    // 回落比对腿确实发了 default。
    expect(urls.some((u) => u.includes("profile=default"))).toBe(true);
    // 大写员工号一个都不许出现在请求里。
    for (const url of urls) {
      expect(url).not.toContain("86A81CE8");
      expect(url).not.toContain(EMP_ID);
      expect(url).not.toContain("emp_");
    }
  });
});

describe("通信桥 7：实际生效凭据（本员工 vs 默认 profile 继承）", () => {
  it("本员工自己有 enabled && configured ⇒ 说本员工已单独绑定、用本员工凭据", async () => {
    stubProfiles({
      [SLUG]: {
        status: 200,
        body: catalog(
          platform("feishu", "飞书", {
            state: "connected",
            enabled: true,
            configured: true,
            keys: [{ key: "FEISHU_APP_ID", is_set: true }],
          }),
        ),
      },
      default: {
        status: 200,
        body: catalog(platform("wecom", "企微智能机器人", { state: "disabled", enabled: false, configured: false })),
      },
    });
    await mount();
    await waitFor(
      () => container.querySelector("[data-testid='edcfg-bridge-effective']") !== null,
      "实际生效凭据行出现",
    );

    const text = mustText("edcfg-bridge-effective");
    expect(text).toContain("实际生效凭据");
    expect(text).toContain("本员工已单独绑定，运行使用本员工凭据");
    // 有本员工凭据时不许改口成「继承默认」。
    expect(text).not.toContain("系统默认配置已启用");
    const title = must(
      container.querySelector("[data-testid='edcfg-bridge-effective']"),
      "实际生效凭据行",
    ).getAttribute("title");
    // PC-2/3.2：可见串（屏上文案与 title）不带工程词；配置标识（slug）只进 title 供核对。
    expect(title).toContain(SLUG);
    expect(title).toContain("已启用并完成配置");
    expect(title).not.toContain("profile");
  });

  it("本员工无配置、系统默认有 ⇒ 说默认配置已启用（含北京时间）、运行用默认凭据", async () => {
    stubProfiles({
      [SLUG]: {
        status: 200,
        body: catalog(
          platform("feishu", "飞书", { state: "disabled", enabled: false, configured: false }),
          platform("wecom", "企微智能机器人", { state: "disabled", enabled: false, configured: false }),
        ),
      },
      default: {
        status: 200,
        body: catalog(
          platform("feishu", "飞书", {
            state: "connected",
            enabled: true,
            configured: true,
            keys: [
              { key: "FEISHU_APP_ID", is_set: true },
              { key: "FEISHU_APP_SECRET", is_set: true },
            ],
            at: "2026-11-26T05:44:28Z",
          }),
        ),
      },
    });
    await mount();
    await waitFor(
      () => container.querySelector("[data-testid='edcfg-bridge-effective']") !== null,
      "实际生效凭据行出现",
    );

    const text = mustText("edcfg-bridge-effective");
    expect(text).toContain("本员工未单独绑定");
    expect(text).toContain("系统默认配置已启用");
    expect(text).toContain("2026-11-26 13:44"); // UTC+8，不是页面时钟
    expect(text).toContain("运行时会使用默认凭据");
    // 继承不是绑定：屏幕文案不许把默认配置说成「已绑定 / 已连接」。
    expect(text).not.toContain("已绑定");
    expect(text).not.toContain("已连接");
    const title = must(
      container.querySelector("[data-testid='edcfg-bridge-effective']"),
      "实际生效凭据行",
    ).getAttribute("title");
    // PC-2/3.2：title 去工程词：slug 进括号；「沿用系统默认」替代 profile 级继承说法。
    expect(title).toContain(SLUG);
    expect(title).toContain("沿用系统默认");
    expect(title).toContain("不是本员工的绑定");
    expect(title).not.toContain("profile");
  });

  it("本员工与系统默认都没有配置 ⇒ 如实说两边都没有", async () => {
    stubProfiles({
      [SLUG]: {
        status: 200,
        body: catalog(
          platform("feishu", "飞书", {
            state: "disabled",
            enabled: false,
            configured: false,
            at: "2026-12-01T02:00:00.000000Z",
          }),
          platform("wecom", "企微智能机器人", { state: "disabled", enabled: false, configured: false }),
        ),
      },
      default: {
        status: 200,
        body: catalog(
          platform("feishu", "飞书", {
            state: "disabled",
            enabled: false,
            configured: false,
            at: "2026-12-01T02:05:00.000000Z",
          }),
        ),
      },
    });
    await mount();
    await waitFor(
      () => container.querySelector("[data-testid='edcfg-bridge-effective']") !== null,
      "实际生效凭据行出现",
    );

    const text = mustText("edcfg-bridge-effective");
    expect(text).toContain("本员工与系统默认都没有配置通信桥");
    expect(text).not.toContain("已启用");
    expect(text).not.toContain("已绑定");
  });
});

describe("通信桥 8：身份未确认时不编继承结论", () => {
  it("目标 profile 与 default 回包逐字相同 ⇒ 实际生效凭据行不出现", async () => {
    const identical = catalog(
      platform("feishu", "飞书", {
        state: "disabled",
        enabled: false,
        configured: false,
      }),
    );
    stubProfiles({
      [SLUG]: { status: 200, body: identical },
      default: { status: 200, body: identical },
    });
    await mount();
    await waitFor(
      () => container.querySelector("[data-testid='edcfg-bridge-unconfirmed']") !== null,
      "身份未确认分支出现",
    );

    // 回落数据不能用来编「默认有配置」的继承结论。
    expect(container.querySelector("[data-testid='edcfg-bridge-effective']")).toBeNull();
    expect(sectionText()).toContain("暂时无法确认这位员工的身份");
  });
});

describe("通信桥 6：空配置也显示三张可编辑卡片", () => {
  it("三个平台都未启用、无键 ⇒ 未绑定提示 + 三张卡（不再只读）", async () => {
    stubProfiles({
      [SLUG]: {
        status: 200,
        body: catalog(
          platform("feishu", "飞书", { state: "disabled", enabled: false, configured: false, keys: [{ key: "FEISHU_APP_ID", is_set: false }] }),
          platform("wecom", "企微智能机器人", { state: "not_configured", enabled: true, configured: false }),
          platform("wecom_callback", "企微自建应用", { state: "disabled", enabled: false, configured: false }),
        ),
      },
      // default 不同（多一个已配置平台），否则会先命中「身份未确认」。
      default: {
        status: 200,
        body: catalog(
          platform("feishu", "飞书", {
            state: "connected",
            enabled: true,
            configured: true,
            keys: [{ key: "FEISHU_APP_ID", is_set: true }],
          }),
        ),
      },
    });
    await mount();
    await waitFor(
      () => container.querySelector("[data-testid='edcfg-bridge-empty']") !== null,
      "空配置态出现",
    );

    const text = mustText("edcfg-bridge-empty");
    expect(text).toContain("尚未绑定任何通信桥");
    expect(text).toContain("填写凭据并保存");
    // 空配置不再隐藏表单：三张平台卡都在，且各有一个保存按钮。
    expect(container.querySelectorAll("[data-testid^='edcfg-bridge-row-']").length).toBe(3);
    expect(container.querySelectorAll("[data-testid^='edcfg-bridge-save-']").length).toBe(3);
  });
});

describe("通信桥 9：配置态不许说成连接态", () => {
  it("state=connected ⇒ 已配置 · 连接未确认，且屏上不出现「已连接」", async () => {
    stubProfiles({
      [SLUG]: {
        status: 200,
        body: catalog(
          platform("feishu", "飞书", {
            state: "connected",
            enabled: true,
            configured: true,
            gatewayRunning: true,
            keys: [{ key: "FEISHU_APP_ID", is_set: true }],
          }),
        ),
      },
      default: {
        status: 200,
        body: catalog(platform("feishu", "飞书", { state: "disabled", enabled: false, configured: false })),
      },
    });
    await mount();
    await waitFor(
      () => container.querySelector("[data-testid='edcfg-bridge-row-feishu']") !== null,
      "飞书行出现",
    );

    const stateText = mustText("edcfg-bridge-state-feishu");
    expect(stateText).toContain("已配置 · 连接未确认");
    expect(stateText).not.toContain("已连接");
    expect(sectionText()).not.toContain("已连接");
    expect(sectionText()).not.toContain("已绑定");
  });

  it("gateway_running=false ⇒ 网关未运行", async () => {
    stubProfiles({
      [SLUG]: {
        status: 200,
        body: catalog(
          platform("feishu", "飞书", {
            state: "connected",
            enabled: true,
            configured: true,
            gatewayRunning: false,
            keys: [{ key: "FEISHU_APP_ID", is_set: true }],
          }),
        ),
      },
      default: {
        status: 200,
        body: catalog(platform("feishu", "飞书", { state: "disabled", enabled: false, configured: false })),
      },
    });
    await mount();
    await waitFor(
      () => container.querySelector("[data-testid='edcfg-bridge-row-feishu']") !== null,
      "飞书行出现",
    );

    const stateText = mustText("edcfg-bridge-state-feishu");
    expect(stateText).toContain("网关未运行");
    expect(stateText).not.toContain("已配置 · 连接未确认");
  });

  it("error_code 有值 ⇒ 原样显示该码，不显示「已配置 · 连接未确认」", async () => {
    stubProfiles({
      [SLUG]: {
        status: 200,
        body: catalog(
          platform("feishu", "飞书", {
            state: "connected",
            enabled: true,
            configured: true,
            gatewayRunning: true,
            errorCode: "feishu_app_locked",
            errorMessage: "Another local Hermes gateway is already using this Feishu app_id (PID 42)",
            keys: [{ key: "FEISHU_APP_ID", is_set: true }],
          }),
        ),
      },
      default: {
        status: 200,
        body: catalog(platform("feishu", "飞书", { state: "disabled", enabled: false, configured: false })),
      },
    });
    await mount();
    await waitFor(
      () => container.querySelector("[data-testid='edcfg-bridge-row-feishu']") !== null,
      "飞书行出现",
    );

    expect(mustText("edcfg-bridge-state-feishu")).toContain("feishu_app_locked");
    expect(sectionText()).toContain("feishu_app_locked");
    expect(sectionText()).not.toContain("已配置 · 连接未确认");
    expect(sectionText()).not.toContain("已连接");
  });
});
