// @vitest-environment jsdom
/**
 * 渠道写口以回读为准，删前端自造态（审计 2026-12-02 P1-4）：
 * 旧代码 ① PUT 回包 hot_served 为真时断言「the running gateway is connecting」
 * ——屏上没有任何连接读数；② 开关直接把 state 写成 "pending_restart"（前端
 * 乐观冒充）。新口径：写后整表回读，enabled/state 以服务端现值为准；结论按
 * 回读出，生效条件按 hot_served 的真实语义分叉。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const apiMocks = vi.hoisted(() => ({
  getMessagingPlatforms: vi.fn(),
  updateMessagingPlatform: vi.fn(),
  getTelegramOnboardingStatus: vi.fn(),
  getWhatsAppOnboardingStatus: vi.fn(),
  getRelayLinks: vi.fn(),
  testMessagingPlatform: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ api: apiMocks }));
import ChannelsPage from "@/pages/ChannelsPage";
import { PageHeaderProvider } from "@/contexts/PageHeaderProvider";
import { must } from "@/test/must";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
async function waitFor(cond: () => boolean, label: string): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > 4000) throw new Error(`waitFor: ${label} never became true`);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  }
}
const row = (over: Record<string, unknown> = {}) => ({
  id: "discord",
  name: "Discord",
  description: "",
  docs_url: "",
  enabled: false,
  configured: true,
  gateway_running: true,
  state: "disconnected",
  error_code: null,
  error_message: null,
  updated_at: null,
  home_channel: null,
  env_vars: [
    {
      key: "DISCORD_TOKEN",
      required: false,
      is_set: false,
      redacted_value: null,
      description: "",
      prompt: "Bot token",
      help: "",
      url: null,
      is_password: true,
      advanced: false,
    },
  ],
  ...over,
});
const list = (...platforms: unknown[]) => ({
  env_path: "/x/.env",
  gateway_start_command: "hermes gateway start",
  platforms,
});
async function render(res: unknown): Promise<void> {
  apiMocks.getMessagingPlatforms.mockResolvedValue(res);
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <MemoryRouter initialEntries={["/channels"]}>
        <PageHeaderProvider pluginTabs={[]}>
          <ChannelsPage />
        </PageHeaderProvider>
      </MemoryRouter>,
    );
  });
  await waitFor(() => !!document.body.textContent?.includes("Discord"), "channel row");
}
function toastText(): string {
  return must(document.querySelector('[role="status"]'), "toast").textContent ?? "";
}
function click(node: Element | null | undefined, what: string): void {
  must(node, what).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
}
beforeEach(() => {
  apiMocks.getMessagingPlatforms.mockReset();
  apiMocks.updateMessagingPlatform.mockReset();
  apiMocks.testMessagingPlatform.mockReset().mockResolvedValue({ ok: true, message: "ok" });
  apiMocks.getTelegramOnboardingStatus.mockReset().mockResolvedValue({ mode: null });
  apiMocks.getWhatsAppOnboardingStatus.mockReset().mockResolvedValue({ link: null, status: null });
  apiMocks.getRelayLinks.mockReset().mockResolvedValue({ accounts: [] });
  document.body.replaceChildren();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
  vi.clearAllMocks();
});
describe("开关以回读为准（P1-4）", () => {
  it("PUT 回 200 但回读 enabled 未变：报「没落地」，屏上不出现前端自造的 pending_restart 徽标", async () => {
    await render(list(row({ enabled: false, state: "disconnected" })));
    apiMocks.updateMessagingPlatform.mockResolvedValue({ ok: true, platform: "discord", hot_served: false });
    // 回读纹丝不动（写被吞）：旧代码此时已把本地行改成 enabled+pending_restart。
    apiMocks.getMessagingPlatforms.mockResolvedValue(list(row({ enabled: false, state: "disconnected" })));
    const sw = must(document.querySelector('button[aria-label="Enable Discord"]'), "enable switch");
    await act(async () => {
      click(sw, "enable switch");
    });
    await waitFor(() => !!document.querySelector('[role="status"]'), "toast");
    const message = toastText();
    expect(message).toContain("平台接口回了 200，这一改没落地");
    expect(message).not.toContain("已启用并读回");
    // 徽标区不得出现乐观写的 Restart to apply（pending_restart 的屏上标签）。
    const bodyText = document.body.textContent ?? "";
    expect(bodyText).not.toContain("Restart to apply");
  });
  it("回读一致：成功话术带「并读回」，未热加载则声明「重启网关后生效」", async () => {
    await render(list(row({ enabled: false, state: "disconnected" })));
    apiMocks.updateMessagingPlatform.mockResolvedValue({ ok: true, platform: "discord", hot_served: false });
    apiMocks.getMessagingPlatforms.mockResolvedValue(list(row({ enabled: true, state: "disconnected" })));
    const sw = must(document.querySelector('button[aria-label="Enable Discord"]'), "enable switch");
    await act(async () => {
      click(sw, "enable switch");
    });
    await waitFor(() => !!document.querySelector('[role="status"]'), "toast");
    const message = toastText();
    expect(message).toContain("已启用并读回");
    expect(message).toContain("重启网关后生效");
  });

  it("没有写入会话：不发写、不重读，明说要登录（不把未写入说成已提交）", async () => {
    await render(list(row({ enabled: false, state: "disconnected" })));
    apiMocks.updateMessagingPlatform.mockResolvedValue({ ok: false, reason: "no_session" });
    const readsBefore = apiMocks.getMessagingPlatforms.mock.calls.length;
    const sw = must(document.querySelector('button[aria-label="Enable Discord"]'), "enable switch");
    await act(async () => {
      click(sw, "enable switch");
    });
    await waitFor(() => !!document.querySelector('[role="status"]'), "toast");
    const message = toastText();
    expect(message).toContain("需要登录");
    expect(message).not.toContain("已启用");
    expect(apiMocks.getMessagingPlatforms.mock.calls.length).toBe(readsBefore);
  });
});
describe("保存以回读为准（P1-4）", () => {
  async function saveToken(): Promise<void> {
    click(
      Array.from(document.querySelectorAll("button")).find((b) => (b.textContent ?? "").includes("Configure")),
      "configure button",
    );
    await waitFor(() => !!document.getElementById("field-DISCORD_TOKEN"), "config dialog");
    const input = must(document.getElementById("field-DISCORD_TOKEN"), "token input") as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(input, "dc-token-123");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    click(
      Array.from(document.querySelectorAll('[role="dialog"] button')).find((b) =>
        (b.textContent ?? "").includes("Save & enable"),
      ),
      "save button",
    );
    await waitFor(() => !!document.querySelector('[role="status"]'), "toast");
  }
  it("PUT 回 200 但回读 is_set 仍为假：报「没落地」，不出现 connecting 类断言", async () => {
    await render(list(row()));
    apiMocks.updateMessagingPlatform.mockResolvedValue({ ok: true, platform: "discord", hot_served: true });
    apiMocks.getMessagingPlatforms.mockResolvedValue(list(row())); // 回读：token 仍未设置
    await saveToken();
    const message = toastText();
    expect(message).toContain("平台接口回了 200，这一改没落地");
    expect(message).toContain("DISCORD_TOKEN");
    expect(message.toLowerCase()).not.toContain("connecting");
  });
  it("回读全落地且热加载受理：说「热加载已受理」并指向读回的 state，不断言网关动作", async () => {
    await render(list(row()));
    apiMocks.updateMessagingPlatform.mockResolvedValue({ ok: true, platform: "discord", hot_served: true });
    apiMocks.getMessagingPlatforms.mockResolvedValue(
      list(row({ enabled: true, state: "connecting", env_vars: [{ ...row().env_vars[0], is_set: true }] })),
    );
    await saveToken();
    const message = toastText();
    expect(message).toContain("已保存并读回");
    expect(message).toContain("热加载已受理");
    // 旧文案断言「the running gateway is connecting」；新文案必须引向读数而非替网关说话。
    expect(message.toLowerCase()).not.toContain("the running gateway");
    expect(message).toContain("以读回的 state 为准");
  });
});
