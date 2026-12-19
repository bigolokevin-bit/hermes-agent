// @vitest-environment jsdom
/**
 * 插件启停与提供方保存以重读为准（审计 2026-12-02 P1-3 / P2-5）：
 * 旧代码 toast 先于（或根本不）loadHub——200 就当「启用」，徽标还停在旧值；
 * 提供方保存同病。新口径：写 → await loadHub() → 按回包 runtime_status /
 * providers.memory_provider 出结论。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const api = vi.hoisted(() => ({
  getPluginsHub: vi.fn(),
  getPluginsCatalog: vi.fn(),
  enableAgentPlugin: vi.fn(),
  disableAgentPlugin: vi.fn(),
  setMemoryProvider: vi.fn(),
  updateMemoryProviderConfig: vi.fn(),
  getMemoryProviderConfig: vi.fn(),
  getPluginAutoUpdate: vi.fn(),
  setPluginAutoUpdate: vi.fn(),
  updateAllAgentPlugins: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ api }));
import PluginsPage from "@/pages/PluginsPage";
import { PageHeaderProvider } from "@/contexts/PageHeaderProvider";
import { must } from "@/test/must";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.stubGlobal("matchMedia", (query: string) => ({
  addEventListener() {},
  removeEventListener() {},
  matches: false,
  media: query,
  onchange: null,
}));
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
const hub = (runtimeStatus: string | null, memoryProvider = "") => ({
  plugins: [
    {
      name: "bridge-x",
      source: "git",
      version: "1.0.0",
      installed: true,
      installed_sha: null,
      runtime_status: runtimeStatus,
      auth_required: false,
      removed_reason: null,
      update_available: false,
      dashboard_manifest: null,
    },
  ],
  orphan_dashboard_plugins: [],
  providers: {
    memory_provider: memoryProvider,
    memory_options: [],
    context_engine: "compressor",
    context_options: [],
  },
});
async function render(initial: unknown): Promise<void> {
  api.getPluginsHub.mockResolvedValue(initial);
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <MemoryRouter initialEntries={["/plugins"]}>
        <PageHeaderProvider pluginTabs={[]}>
          <PluginsPage />
        </PageHeaderProvider>
      </MemoryRouter>,
    );
  });
  await waitFor(() => !!document.body.textContent?.includes("bridge-x"), "plugin row");
}
function buttonByText(needle: string): HTMLButtonElement {
  const btn = Array.from(document.querySelectorAll("button")).find((b) =>
    (b.textContent ?? "").trim().toLowerCase().includes(needle.toLowerCase()),
  );
  return must(btn, `button containing ${needle}`) as HTMLButtonElement;
}
function toastText(): string {
  return must(document.querySelector('[role="status"]'), "toast").textContent ?? "";
}
beforeEach(() => {
  api.getPluginsHub.mockReset();
  api.getPluginsCatalog.mockReset().mockResolvedValue({ entries: [], removed: [] });
  api.enableAgentPlugin.mockReset();
  api.disableAgentPlugin.mockReset();
  api.setMemoryProvider.mockReset();
  api.updateMemoryProviderConfig.mockReset();
  api.getMemoryProviderConfig.mockReset().mockResolvedValue({ fields: [] });
  api.getPluginAutoUpdate.mockReset().mockResolvedValue(null);
  api.setPluginAutoUpdate.mockReset().mockResolvedValue(null);
  document.body.replaceChildren();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
  vi.clearAllMocks();
});
describe("插件启停以重读为准（P1-3）", () => {
  it("禁用回 200 但重读仍 enabled 且不需重启：报「没落地」，不说成功", async () => {
    await render(hub("enabled"));
    api.disableAgentPlugin.mockResolvedValue({ ok: true, restart_required: false });
    api.getPluginsHub.mockResolvedValue(hub("enabled")); // 重读：纹丝不动
    await act(async () => {
      buttonByText("Disable").click();
    });
    await waitFor(() => !!document.querySelector('[role="status"]'), "toast");
    const message = toastText();
    expect(message).toContain("平台接口回了 200，这一改没落地");
    expect(message).not.toContain("已禁用并读回");
  });
  it("启用回 200 且重读为 enabled：成功话术带「已读回」与生效条件", async () => {
    await render(hub("disabled"));
    api.enableAgentPlugin.mockResolvedValue({ ok: true, restart_required: false });
    api.getPluginsHub.mockResolvedValue(hub("enabled"));
    await act(async () => {
      buttonByText("Enable").click();
    });
    await waitFor(() => !!document.querySelector('[role="status"]'), "toast");
    const message = toastText();
    expect(message).toContain("已启用并读回（运行中即时生效）");
  });
  it("restart_required:true：沿用「重启网关以应用」口径，不宣称已生效", async () => {
    await render(hub("disabled"));
    api.enableAgentPlugin.mockResolvedValue({ ok: true, restart_required: true });
    api.getPluginsHub.mockResolvedValue(hub("disabled"));
    await act(async () => {
      buttonByText("Enable").click();
    });
    await waitFor(() => !!document.querySelector('[role="status"]'), "toast");
    // 走既有的 restart 口径（en 测试环境为 "restart the gateway"），关键是
    // 不出现「已启用并读回」这种当场生效的断言。
    expect(toastText().toLowerCase()).toContain("restart the gateway");
    expect(toastText()).not.toContain("已启用并读回");
  });
});
describe("记忆提供方按重读定论（P2-5）", () => {
  it("保存回 200 但重读提供方还是旧值：写「当前提供方仍是 X」，不算成功", async () => {
    await render(hub(null));
    api.setMemoryProvider.mockResolvedValue({ ok: true });
    api.getPluginsHub.mockResolvedValue(hub(null, "legacy-prov"));
    await act(async () => {
      buttonByText("Save memory provider").click();
    });
    await waitFor(() => !!document.querySelector('[role="status"]'), "toast");
    const message = toastText();
    expect(message).toContain("当前提供方仍是 legacy-prov");
    expect(message).not.toContain("已读回");
  });
  it("重读一致：成功话术带「下次会话生效」（依据 providersHint 的读取时机）", async () => {
    await render(hub(null));
    api.setMemoryProvider.mockResolvedValue({ ok: true });
    api.getPluginsHub.mockResolvedValue(hub(null, ""));
    await act(async () => {
      buttonByText("Save memory provider").click();
    });
    await waitFor(() => !!document.querySelector('[role="status"]'), "toast");
    const message = toastText();
    expect(message).toContain("已读回");
    expect(message).toContain("下次会话生效");
  });
});
