// @vitest-environment jsdom
/**
 * 默认设置页行为契约（2026-12-16 起）：
 *   - 4 个 real:true 字段（model-text / model-fallback / notify-density / st-limit）可编辑；
 *   - 保存走 PUT /api/config（写门三件套 headers + 部分配置体），成功后回读 GET 刷新；
 *   - 骨架字段（real:false）保持 disabled，title 如实说「未读到该配置项」；
 *   - 无改动 / 校验不过时保存不可点；重置只还原表单不发请求。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchJSON = vi.fn();
vi.mock("@/lib/api", () => ({ fetchJSON: (...args: unknown[]) => fetchJSON(...args) }));
vi.mock("@/lib/api-error", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    requestId?: string;
    body: string;
    constructor(message: string, init: { status: number; requestId?: string; body?: string }) {
      super(message);
      this.status = init.status;
      this.requestId = init.requestId;
      this.body = init.body ?? "";
    }
  },
}));
vi.mock("@nous-research/ui", async () => {
  const { Children } = await import("react");
  return {
    Button: ({ children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { outlined?: boolean }) => {
      const { outlined, ...rest } = props;
      void outlined;
      return <button {...rest}>{children}</button>;
    },
    Input: (props: React.InputHTMLAttributes<HTMLInputElement>) => <input {...props} />,
    Switch: ({ checked, disabled, ...rest }: { checked?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) => (
      <button role="switch" aria-checked={checked} disabled={disabled} {...rest} />
    ),
    // combobox 形制：外层 span 带 data-value（与旧 mock 的读数锚点一致），
    // 内层把每个 SelectOption 渲染成可点选项，onClick 走 onValueChange，
    // 这样 select 字段的编辑路径（notify-density）也能在 jsdom 里驱动。
    Select: ({
      children,
      value,
      disabled,
      onValueChange,
    }: {
      children?: React.ReactNode;
      value?: string;
      disabled?: boolean;
      onValueChange?: (value: string) => void;
    }) => (
      <span role="combobox" data-value={value} aria-disabled={disabled ? "true" : undefined}>
        {Children.map(children, (child) => {
          const props = (child as { props?: { value?: string; children?: React.ReactNode } } | null)?.props;
          const optionValue = props?.value;
          return (
            <button
              key={optionValue}
              type="button"
              role="option"
              data-option-value={optionValue}
              disabled={disabled}
              onClick={() => {
                if (optionValue !== undefined) onValueChange?.(optionValue);
              }}
            >
              {props?.children}
            </button>
          );
        })}
      </span>
    ),
    SelectOption: () => null,
  };
});
import { SettingsPage } from "./SettingsPage";
import { ApiError } from "@/lib/api-error";
import { must } from "@/test/must";

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  fetchJSON.mockReset();
  window.history.replaceState({}, "", "/");
  // 写门要 CSRF cookie；默认给一个，缺失场景在用例里显式过期。
  document.cookie = "console_csrf=test-csrf-token";
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.cookie = "console_csrf=; Max-Age=0";
});
async function render() {
  await act(async () => {
    root.render(<SettingsPage />);
  });
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

const CONFIG_PAYLOAD = {
  model: "qwen3.8-flash",
  fallback_providers: ["alpha", "beta"],
  max_live_sessions: 16,
  max_concurrent_sessions: null,
  agent: { gateway_timeout: 1800, run_budget_seconds: null, api_max_retries: 3 },
  cron: { catch_up_missed: true, script_timeout_seconds: 3600, max_parallel_jobs: null },
  auxiliary: { transient_retries: 2, vision: { model: "" }, compression: { model: "" } },
  model_context_length: 0,
  display: { compact: false, timestamps: false },
  checkpoints: { enabled: false, max_total_size_mb: 500, max_file_size_mb: 10, retention_days: 7, max_snapshots: 20, auto_prune: true },
  approvals: { mode: "smart", timeout: 300, approvers: ["*"], cron_mode: "deny", unattended_mode: "deny", destructive_slash_confirm: true, mcp_reload_confirm: true },
  command_allowlist: [],
  proxy: { enabled: false, tunnel_port: 9090, credential_source: "env" },
  security: { website_blocklist: { enabled: false }, allow_private_urls: false },
  network: { force_ipv4: false },
  hooks: {},
  plugins: { hook_callback_timeout: 30 },
};

const SUMMARY_PAYLOAD = {
  gateway: {
    platform: "hermes-agent",
    version: "unknown",
    gateway_state: "running",
    status: "ok",
    active_agents: 0,
    updated_at: "2026-11-24T09:00:27Z",
  },
};

const SOURCES_PAYLOAD = {
  asOf: "2026-11-24T09:00:31Z",
  sources: [
    { id: "console", port: 8092, state: "ok" },
    { id: "runtime", port: 8103, state: "down" },
    { id: "bisheng", port: 7860, state: "ok" },
  ],
};

type ReadOptions = { config?: unknown; putResult?: unknown; putError?: unknown };

function liveReads(options: ReadOptions = {}) {
  fetchJSON.mockImplementation((url: string, init?: RequestInit) => {
    if (url === "/api/config") {
      if (init?.method === "PUT") {
        return options.putError !== undefined
          ? Promise.reject(options.putError)
          : Promise.resolve(options.putResult ?? { ok: true });
      }
      return Promise.resolve(options.config ?? CONFIG_PAYLOAD);
    }
    if (url.includes("/api/hermes-summary")) return Promise.resolve(SUMMARY_PAYLOAD);
    return Promise.resolve(SOURCES_PAYLOAD);
  });
}

/**
 * 首读（任何 PUT 之前的 GET）给 CONFIG_PAYLOAD，写成功后的回读给 savedPayload。
 * 注意：同页 ProviderKeyTable / CheckpointTable / ConfigGaps 也各自直读
 * /api/config，且子组件 effect 先于页面自身 effect——所以不能按 GET 次序
 * 区分，只能按「是否已经发生过 PUT」区分。
 */
function liveReadsWithSaved(savedPayload: unknown, options: { putError?: unknown } = {}) {
  let putDone = false;
  fetchJSON.mockImplementation((url: string, init?: RequestInit) => {
    if (url === "/api/config") {
      if (init?.method === "PUT") {
        putDone = true;
        return options.putError !== undefined ? Promise.reject(options.putError) : Promise.resolve({ ok: true });
      }
      return Promise.resolve(putDone ? savedPayload : CONFIG_PAYLOAD);
    }
    if (url.includes("/api/hermes-summary")) return Promise.resolve(SUMMARY_PAYLOAD);
    return Promise.resolve(SOURCES_PAYLOAD);
  });
}

const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const val = (key: string) =>
  (container.querySelector(`[data-testid="set5-ctl-${key}"]`) as HTMLInputElement | null)?.value;
/** select 用设计系统控件（role=combobox），读数在 data-value 上。 */
const sval = (key: string) =>
  container.querySelector(`[data-testid="set5-ctl-${key}"] [role="combobox"]`)?.getAttribute("data-value");
const btn = (id: string) => must(q(id), id) as HTMLButtonElement;
const fieldText = (key: string) =>
  (must(container.querySelector(`[data-testid="set5-field-${key}"]`), `set5-field-${key}`).textContent ?? "").trim();
const statusText = () => q("set5-save-status")?.textContent ?? "";

async function typeInto(key: string, text: string) {
  const input = must(
    container.querySelector(`[data-testid="set5-ctl-${key}"]`),
    `set5-ctl-${key}`,
  ) as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    setter.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function click(id: string) {
  await act(async () => {
    btn(id).click();
  });
}

async function chooseOption(key: string, option: string) {
  const optionButton = must(
    container.querySelector(
      `[data-testid="set5-ctl-${key}"] [role="option"][data-option-value="${option}"]`,
    ),
    `option ${option} of ${key}`,
  ) as HTMLButtonElement;
  await act(async () => {
    optionButton.click();
  });
}

const putCalls = () =>
  fetchJSON.mock.calls.filter(
    ([url, init]) => url === "/api/config" && (init as RequestInit | undefined)?.method === "PUT",
  );

describe("SettingsPage", () => {
  it("renders the form: 4 real fields editable, skeleton controls disabled, save/reset inert without changes", async () => {
    liveReads();
    await render();
    const cards = container.querySelectorAll('[data-testid^="set5-card-"]');
    expect(cards.length).toBeGreaterThanOrEqual(10);
    // 无改动：保存没东西可存、重置没东西可还原——两个按钮都不可点。
    expect(btn("set5-save")).toHaveProperty("disabled", true);
    expect(btn("set5-reset")).toHaveProperty("disabled", true);
    // 每个块 2–5 行；密钥库与检查点自 2.3 起不再有 kv 占位行，改用表 + 缺口声明。
    for (const card of cards) {
      const id = card.getAttribute("data-testid") ?? "";
      const rows = card.querySelectorAll(".set5-field");
      if (id === "set5-card-keys" || id === "set5-card-checkpoints") {
        expect(rows.length).toBe(0);
        continue;
      }
      expect(rows.length).toBeGreaterThanOrEqual(2);
      expect(rows.length).toBeLessThanOrEqual(5);
    }
    // 4 个真字段可编辑：3 个 input + 1 个 select（舒适/紧凑两项）。
    for (const key of ["model-text", "model-fallback", "st-limit"]) {
      const input = must(
        container.querySelector(`[data-testid="set5-ctl-${key}"]`),
        `set5-ctl-${key}`,
      ) as HTMLInputElement;
      expect(input.disabled, `${key} 应可编辑`).toBe(false);
      expect(input.readOnly, `${key} 不应只读`).toBe(false);
    }
    const densityOptions = [
      ...container.querySelectorAll('[data-testid="set5-ctl-notify-density"] [role="option"]'),
    ] as HTMLButtonElement[];
    expect(densityOptions.map((option) => option.textContent)).toEqual(["舒适", "紧凑"]);
    expect(densityOptions.every((option) => !option.disabled)).toBe(true);
    // 骨架字段：disabled + 诚实 title（不再是全页「只读」口径）。
    const controls = [
      ...container.querySelectorAll<HTMLInputElement | HTMLButtonElement>(
        'input, button[role="switch"], button[role="option"]',
      ),
    ];
    expect(controls.length).toBeGreaterThan(30);
    const enabled = controls.filter((control) => !control.disabled);
    // 恰好 5 个可点控件：3 个可编辑 input + 密度的 2 个选项；其余全 disabled。
    expect(enabled).toHaveLength(5);
    const schedInput = must(
      container.querySelector('[data-testid="set5-ctl-sched-concurrency"]'),
      "set5-ctl-sched-concurrency",
    ) as HTMLInputElement;
    expect(schedInput.disabled).toBe(true);
    expect(schedInput.title).toContain("未读到该配置项");
    // 页面不再自称只读环境。
    expect(container.textContent).not.toContain("只读环境");
    expect(container.textContent).toContain("配置写已开放");
  });

  it("fills real values from runtime summary and service probe", async () => {
    liveReads();
    await render();
    // 平台工程标识转人话，原值不上屏。
    expect(val("runtime-platform")).toBe("Hermes 运行时");
    expect(val("runtime-gateway")).toBe("运行中");
    expect(val("runtime-status")).toBe("正常");
    expect(val("runtime-active")).toBe("0");
    // 版本上游报 unknown → 未读到，不编版本号。
    expect(val("runtime-version")).toBe("未读到");
    // 真端口与连通态。
    expect(val("source-console")).toBe("8092 · 正常");
    expect(val("source-runtime")).toBe("8103 · 探测失败");
    expect(val("source-bisheng")).toBe("7860 · 正常");
  });

  it("keeps engineering enums off screen and has no em dash / tablist", async () => {
    liveReads();
    await render();
    const text = container.textContent ?? "";
    expect(text).not.toContain("hermes-agent");
    expect(text).not.toContain("running");
    expect(text).not.toContain("—");
    expect(container.querySelector('[role="tablist"]')).toBeNull();
    expect(container.querySelectorAll("[data-fixture]")).toHaveLength(0);
    expect(container.querySelector("h2")?.textContent).toContain("默认设置");
  });

  it("fills the 4 writable fields with editable values and keeps ambiguous ones unfilled", async () => {
    liveReads();
    await render();
    // 可编辑初值：文本原样、回退链逗号原文（空链为空串）、密度 舒适、上限纯数字（单位在 hint）。
    expect(val("model-text")).toBe("qwen3.8-flash");
    expect(val("model-fallback")).toBe("alpha,beta");
    expect(sval("notify-density")).toBe("舒适");
    expect(val("st-limit")).toBe("500");
    expect(fieldText("model-fallback")).toContain("逗号分隔");
    expect(fieldText("st-limit")).toContain("MB");
    expect(fieldText("model-text")).toContain("/api/config");
    // 「最大并发运行」有两个候选键，语义未对齐 ⇒ 不按名字填。
    expect(val("sched-concurrency")).toBe("未读到");
    expect(fieldText("sched-concurrency")).toContain("语义未对齐");
    // 配置层钩子表为空是真 0，不是读取失败。
    const hooksRow = must(
      container.querySelector('[data-testid="set5-cfg-row-hooks-0"]'),
      "set5-cfg-row-hooks-0",
    ).textContent;
    expect(hooksRow).toContain("0 个键（空）");
    // 检索默认值确实不在网关配置里：声明「没有这一段」，不写「不可读」。
    const retrieval = must(
      container.querySelector('[data-testid="set5-cfg-detail-retrieval"]'),
      "set5-cfg-detail-retrieval",
    ).textContent;
    expect(retrieval).toContain("没有这一段");
    expect(container.textContent).not.toContain("配置值当前不可读");
  });

  it("says 未读到 (not zero) when both read ports fail", async () => {
    fetchJSON.mockRejectedValue(new Error("down"));
    await render();
    expect(val("runtime-platform")).toBe("未读到");
    expect(val("source-console")).toBe("未读到");
    expect(container.textContent).toContain("数据可用性");
    expect(container.textContent).toContain("不代表 0 或停止");
    // 配置读不到：没有可写基线，4 个真字段也保持骨架化，保存/重置不可点。
    const input = must(
      container.querySelector('[data-testid="set5-ctl-model-text"]'),
      "set5-ctl-model-text",
    ) as HTMLInputElement;
    expect(input.disabled).toBe(true);
    expect(btn("set5-save")).toHaveProperty("disabled", true);
    expect(btn("set5-reset")).toHaveProperty("disabled", true);
  });

  it("shows 读取中 while the read ports are still pending", async () => {
    fetchJSON.mockImplementation(() => new Promise(() => {}));
    await render();
    expect(val("runtime-platform")).toBe("读取中…");
    expect(container.querySelector('[data-testid="set5-caliber"]')?.textContent).toContain("读取中…");
  });
});

describe("默认设置写路径（PUT /api/config）", () => {
  it("saves a changed field: write headers + partial body, then re-reads and shows 已保存", async () => {
    const saved = { ...CONFIG_PAYLOAD, model: "qwen3.8-plus" };
    liveReadsWithSaved(saved);
    await render();
    await typeInto("model-text", "qwen3.8-plus");
    // 有合法改动后保存才可点。
    expect(btn("set5-save").disabled).toBe(false);
    await click("set5-save");
    const puts = putCalls();
    expect(puts).toHaveLength(1);
    const request = puts[0]![1] as RequestInit;
    expect(request.method).toBe("PUT");
    expect(request.credentials).toBe("include");
    const headers = request.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers["x-console-write"]).toBe("1");
    expect(headers["X-Console-CSRF"]).toBe("test-csrf-token");
    expect((headers["Idempotency-Key"] ?? "").length).toBeGreaterThan(0);
    // 体只含改动字段，按点路径扁平展开。
    expect(JSON.parse(String(request.body))).toEqual({ config: { model: "qwen3.8-plus" } });
    // 成功态 + 回读为准：控件显示回读值，编辑态清空，保存回到不可点。
    expect(statusText()).toContain("已保存");
    expect(val("model-text")).toBe("qwen3.8-plus");
    expect(btn("set5-save").disabled).toBe(true);
    // 回读 GET 是写之后的最后一次 /api/config 调用。
    const urls = fetchJSON.mock.calls.map(([url]) => url);
    expect(urls[urls.length - 1]).toBe("/api/config");
    // 第二次写用新的 Idempotency-Key（每次唯一）。
    const firstKey = headers["Idempotency-Key"];
    await typeInto("model-text", "qwen3.8-max");
    await click("set5-save");
    const puts2 = putCalls();
    expect(puts2).toHaveLength(2);
    const secondKey = (puts2[1]![1] as RequestInit).headers as Record<string, string>;
    expect(secondKey["Idempotency-Key"]).toBeDefined();
    expect(secondKey["Idempotency-Key"]).not.toBe(firstKey);
  });

  it("density select writes back a boolean under display.compact", async () => {
    liveReadsWithSaved({ ...CONFIG_PAYLOAD, display: { compact: true, timestamps: false } });
    await render();
    expect(sval("notify-density")).toBe("舒适");
    await chooseOption("notify-density", "紧凑");
    expect(btn("set5-save").disabled).toBe(false);
    await click("set5-save");
    const puts = putCalls();
    expect(puts).toHaveLength(1);
    expect(JSON.parse(String((puts[0]![1] as RequestInit).body))).toEqual({
      config: { display: { compact: true } },
    });
    expect(statusText()).toContain("已保存");
  });

  it("clearing the fallback chain writes an explicit empty list", async () => {
    liveReadsWithSaved({ ...CONFIG_PAYLOAD, fallback_providers: [] });
    await render();
    expect(val("model-fallback")).toBe("alpha,beta");
    await typeInto("model-fallback", "");
    expect(btn("set5-save").disabled).toBe(false);
    await click("set5-save");
    const puts = putCalls();
    expect(puts).toHaveLength(1);
    expect(JSON.parse(String((puts[0]![1] as RequestInit).body))).toEqual({
      config: { fallback_providers: [] },
    });
    expect(statusText()).toContain("已保存");
  });

  it("does not enable save when the edit reverts to the read value", async () => {
    liveReads();
    await render();
    await typeInto("model-text", "qwen3.8-plus");
    expect(btn("set5-save").disabled).toBe(false);
    await typeInto("model-text", "qwen3.8-flash");
    expect(btn("set5-save").disabled).toBe(true);
    expect(putCalls()).toHaveLength(0);
  });

  it("shows the real failure state on 403 with code and request id, never 已保存", async () => {
    liveReadsWithSaved(CONFIG_PAYLOAD, {
      putError: new ApiError("服务端不接受这些字段：model。", {
        status: 403,
        body: JSON.stringify({ code: "config.field_not_allowed", fields: ["model"] }),
        url: "/api/config",
        requestId: "req-403-abc",
      }),
    });
    await render();
    await typeInto("model-text", "qwen3.8-plus");
    await click("set5-save");
    expect(putCalls()).toHaveLength(1);
    const status = must(q("set5-save-status"), "set5-save-status");
    expect(status.textContent).toContain("不接受");
    expect(status.textContent).not.toContain("已保存");
    // 请求编号与 code 进 title / 折叠处，主句保持简洁。
    expect(status.getAttribute("title")).toContain("req-403-abc");
    expect(status.getAttribute("title")).toContain("config.field_not_allowed");
    expect(status.textContent).toContain("req-403-abc");
    expect(status.textContent).toContain("config.field_not_allowed");
    // 失败保持编辑态（看得见提交了什么），保存可重试。
    expect(val("model-text")).toBe("qwen3.8-plus");
    expect(btn("set5-save").disabled).toBe(false);
  });

  it("shows the failure sentence on 502 and keeps the edit for retry", async () => {
    liveReadsWithSaved(CONFIG_PAYLOAD, {
      putError: new ApiError("网关没能连上后端服务。", {
        status: 502,
        body: "",
        url: "/api/config",
        requestId: "req-502",
      }),
    });
    await render();
    await typeInto("st-limit", "750");
    await click("set5-save");
    const status = must(q("set5-save-status"), "set5-save-status");
    expect(status.textContent).toContain("网关没能连上后端服务");
    expect(status.textContent).not.toContain("已保存");
    expect(status.getAttribute("title")).toContain("req-502");
    // 写未被确认：编辑态保留，值没有被乐观更新。
    expect(val("st-limit")).toBe("750");
  });

  it("blocks the send on an invalid number: inline error, save stays disabled", async () => {
    liveReads();
    await render();
    await typeInto("st-limit", "abc");
    expect(q("set5-error-st-limit")?.textContent).toContain("必须是数字");
    expect(btn("set5-save").disabled).toBe(true);
    await typeInto("st-limit", "-5");
    expect(q("set5-error-st-limit")?.textContent).toContain("不能是负数");
    expect(btn("set5-save").disabled).toBe(true);
    // 非法值一律不发送。
    expect(putCalls()).toHaveLength(0);
    // 改回合法值：错误消失，保存可点。
    await typeInto("st-limit", "750");
    expect(q("set5-error-st-limit")).toBeNull();
    expect(btn("set5-save").disabled).toBe(false);
  });

  it("blocks an empty model name inline", async () => {
    liveReads();
    await render();
    await typeInto("model-text", "   ");
    expect(q("set5-error-model-text")?.textContent).toContain("不能为空");
    expect(btn("set5-save").disabled).toBe(true);
    expect(putCalls()).toHaveLength(0);
  });

  it("reset restores the read config values without sending a request", async () => {
    liveReads();
    await render();
    const callsBefore = fetchJSON.mock.calls.length;
    await typeInto("model-text", "temp-model");
    await typeInto("st-limit", "999");
    expect(btn("set5-reset").disabled).toBe(false);
    await click("set5-reset");
    expect(val("model-text")).toBe("qwen3.8-flash");
    expect(val("st-limit")).toBe("500");
    expect(btn("set5-reset").disabled).toBe(true);
    expect(btn("set5-save").disabled).toBe(true);
    // 重置不发任何请求。
    expect(fetchJSON.mock.calls.length).toBe(callsBefore);
  });

  it("does not send the write without a CSRF cookie and says so honestly", async () => {
    document.cookie = "console_csrf=; Max-Age=0";
    liveReads();
    await render();
    await typeInto("model-text", "qwen3.8-plus");
    await click("set5-save");
    expect(putCalls()).toHaveLength(0);
    expect(statusText()).toContain("需要登录");
  });
});