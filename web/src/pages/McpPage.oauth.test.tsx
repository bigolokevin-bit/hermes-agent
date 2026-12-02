// @vitest-environment jsdom
/**
 * MCP 授权不再伪造握手结果（审计 2026-12-02 P2-4）：
 * 旧代码在 OAuth 流程走完后直接 setTestResults({ ok: true, tools: [] })，
 * 卡片立刻显示「Connected — no tools」——流程完成 ≠ 服务器可达。
 * 新口径：握手读数只能来自服务端（flow.tools 回包或补跑一次 testMcpServer）；
 * 拿不到就写「已授权（未握手）」，卡片不出现 ok 徽标。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const apiMocks = vi.hoisted(() => ({
  getMcpServers: vi.fn(),
  getMcpCatalog: vi.fn(),
  testMcpServer: vi.fn(),
  authMcpServer: vi.fn(),
  getMcpOAuthFlow: vi.fn(),
}));
const oauth = vi.hoisted(() => ({ completeMcpDashboardOAuth: vi.fn() }));
vi.mock("@/lib/api", () => ({ api: apiMocks }));
vi.mock("@/lib/mcp-dashboard-oauth", () => oauth);
import McpPage from "@/pages/McpPage";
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
const SERVER = {
  name: "crm-mcp",
  transport: "http",
  url: "https://crm.example/mcp",
  command: null,
  args: [],
  env: {},
  auth: "oauth",
  enabled: true,
  tools: null,
};
async function render(): Promise<void> {
  apiMocks.getMcpServers.mockResolvedValue({ servers: [SERVER] });
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <MemoryRouter initialEntries={["/mcp"]}>
        <PageHeaderProvider pluginTabs={[]}>
          <McpPage />
        </PageHeaderProvider>
      </MemoryRouter>,
    );
  });
  await waitFor(() => !!document.body.textContent?.includes("crm-mcp"), "server card");
}
async function authenticate(): Promise<void> {
  const btn = Array.from(document.querySelectorAll("button")).find(
    (b) => (b.textContent ?? "").trim() === "Authenticate",
  );
  await act(async () => {
    must(btn, "authenticate button").dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true }),
    );
  });
  await waitFor(() => !!document.querySelector('[role="status"]'), "toast");
}
function toastText(): string {
  return must(document.querySelector('[role="status"]'), "toast").textContent ?? "";
}
beforeEach(() => {
  apiMocks.getMcpServers.mockReset();
  apiMocks.getMcpCatalog.mockReset().mockResolvedValue({ entries: [], diagnostics: [] });
  apiMocks.testMcpServer.mockReset();
  oauth.completeMcpDashboardOAuth.mockReset();
  document.body.replaceChildren();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
  vi.clearAllMocks();
});
describe("OAuth 完成后不冒充握手成功（P2-4）", () => {
  it("回包无 tools 且真握手失败：卡片显示失败原因，不出现 Connected/no tools", async () => {
    await render();
    oauth.completeMcpDashboardOAuth.mockResolvedValue({
      flow_id: "f1",
      server_name: "crm-mcp",
      status: "approved",
      authorization_url: null,
      error: null,
    });
    apiMocks.testMcpServer.mockResolvedValue({ ok: false, error: "upstream unreachable", tools: [] });
    await authenticate();
    const message = toastText();
    expect(message).toContain("已授权，但握手失败");
    expect(message).not.toContain("authentication complete");
    // 卡片读数区显示的是真握手的失败原因；旧代码在这里渲染 ok:true。
    const bodyText = document.body.textContent ?? "";
    expect(bodyText).toContain("upstream unreachable");
    expect(bodyText).not.toContain("Connected — no tools");
  });
  it("真握手补跑失败（请求抛错）：写「已授权（未握手）」，卡片不出现任何 ok 读数", async () => {
    await render();
    oauth.completeMcpDashboardOAuth.mockResolvedValue({
      flow_id: "f1",
      server_name: "crm-mcp",
      status: "approved",
      authorization_url: null,
      error: null,
    });
    apiMocks.testMcpServer.mockRejectedValue(new Error("502"));
    await authenticate();
    const message = toastText();
    expect(message).toContain("已授权（未握手）");
    const bodyText = document.body.textContent ?? "";
    expect(bodyText).not.toContain("Connected — no tools");
    expect(bodyText).not.toContain("Tools: ");
  });
  it("服务端回包带 tools：按回包渲染工具数，成功话术含「握手回读」", async () => {
    await render();
    oauth.completeMcpDashboardOAuth.mockResolvedValue({
      flow_id: "f1",
      server_name: "crm-mcp",
      status: "approved",
      authorization_url: null,
      error: null,
      tools: [{ name: "list_deals", description: "" }],
    });
    await authenticate();
    expect(toastText()).toContain("握手回读 1 个工具");
    expect(document.body.textContent ?? "").toContain("Tools: list_deals");
    // 回包已含读数，不再多跑一次 testMcpServer。
    expect(apiMocks.testMcpServer).not.toHaveBeenCalled();
  });
});
