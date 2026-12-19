// @vitest-environment jsdom
/**
 * 会话改名以回读为准（审计 2026-12-02 P1-5）：
 * 旧代码 PATCH 回 200 就本地改两份列表并弹「Session renamed」——服务端截断或
 * 没落盘时，屏上已是新标题、刷新又回旧值。新口径：改名后用 getSessionDetail
 * 回读 title，列表与提示都跟着回读走。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const apiMocks = vi.hoisted(() => ({
  getSessions: vi.fn(),
  getSessionMessages: vi.fn(),
  getEmptySessionsCount: vi.fn(),
  getStatus: vi.fn(),
  searchSessions: vi.fn(),
  renameSession: vi.fn(),
  getSessionDetail: vi.fn(),
  deleteSession: vi.fn(),
  getProfiles: vi.fn(),
  getActiveProfile: vi.fn(),
  getSessionStats: vi.fn(),
  exportSessionUrl: vi.fn(),
}));
vi.mock("@/lib/api", () => ({
  api: apiMocks,
  setManagementProfile: vi.fn(),
  getManagementProfile: vi.fn(() => ""),
}));
vi.mock("@/components/PlatformsCard", () => ({ PlatformsCard: () => null }));
vi.mock("@/components/Markdown", () => ({
  Markdown: ({ content }: { content: string }) => <div data-testid="markdown">{content}</div>,
}));
import { I18nProvider } from "@/i18n";
import { SystemActionsProvider } from "@/contexts/SystemActions";
import { ProfileProvider } from "@/contexts/ProfileProvider";
import { PageHeaderProvider } from "@/contexts/PageHeaderProvider";
import SessionsPage from "@/pages/SessionsPage";
import { must } from "@/test/must";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;
async function waitFor(cond: () => boolean, label = "condition", timeoutMs = 4000) {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > timeoutMs) throw new Error(`waitFor: ${label} never became true`);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  }
}
function click(el: Element | null | undefined) {
  must(el, "click target").dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
}
const button = (label: string) => document.querySelector(`button[aria-label="${label}"]`);
const ROW = {
  id: "sid-1",
  profile: "default",
  source: "cli",
  model: null,
  title: "Old Title",
  started_at: 1,
  ended_at: null,
  last_active: 1,
  is_active: false,
  message_count: 2,
  tool_call_count: 0,
  input_tokens: 1,
  output_tokens: 1,
  preview: "hi",
};
async function render() {
  apiMocks.getSessions.mockImplementation(async (limit: number) => ({
    sessions: limit >= 50 ? [] : [ROW],
    total: limit >= 50 ? 0 : 1,
    limit,
    offset: 0,
  }));
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root.render(
      <I18nProvider>
        <MemoryRouter>
          <SystemActionsProvider>
            <ProfileProvider>
              <PageHeaderProvider pluginTabs={[]}>
                <SessionsPage />
              </PageHeaderProvider>
            </ProfileProvider>
          </SystemActionsProvider>
        </MemoryRouter>
      </I18nProvider>,
    ),
  );
  await waitFor(() => Boolean(button("Rename session")));
}
async function renameTo(title: string): Promise<void> {
  await act(async () => click(button("Rename session")));
  const input = document.querySelector<HTMLInputElement>('input[placeholder="Session title"]');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, title);
    input?.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => click(button("Save title")));
  await waitFor(() => Boolean(document.querySelector('[role="status"]')));
}
function toastText(): string {
  return must(document.querySelector('[role="status"]'), "toast").textContent ?? "";
}
beforeEach(() => {
  for (const fn of Object.values(apiMocks)) fn.mockReset();
  apiMocks.getStatus.mockResolvedValue({});
  apiMocks.getEmptySessionsCount.mockResolvedValue({ count: 0 });
  apiMocks.getProfiles.mockResolvedValue({ profiles: [] });
  apiMocks.getActiveProfile.mockResolvedValue({ current: "default", active: "default" });
  apiMocks.getSessionStats.mockResolvedValue({ by_source: {} });
  apiMocks.getSessionMessages.mockResolvedValue({ messages: [] });
  apiMocks.deleteSession.mockResolvedValue({ ok: true });
  apiMocks.exportSessionUrl.mockReturnValue("/api/sessions/x/export");
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 500 })));
  vi.stubGlobal("ResizeObserver", class {
    disconnect() {}
    observe() {}
    unobserve() {}
  });
  vi.stubGlobal("matchMedia", (query: string) => ({
    addEventListener() {},
    removeEventListener() {},
    matches: false,
    media: query,
    onchange: null,
  }));
  sessionStorage.clear();
});
afterEach(async () => {
  await act(async () => root?.unmount());
  container?.remove();
  vi.unstubAllGlobals();
});
describe("改名以回读为准（P1-5）", () => {
  it("PATCH 回 200 但回读仍是旧标题：报「没落地」，列表回到服务端现值", async () => {
    apiMocks.renameSession.mockResolvedValue({ ok: true, title: "New Title" });
    apiMocks.getSessionDetail.mockResolvedValue({ ...ROW, title: "Old Title" });
    await render();
    await renameTo("New Title");
    const message = toastText();
    expect(message).toContain("平台接口回了 200，这一改没落地");
    expect(message).not.toContain("已改名并读回");
    // 列表显示回读值，不是用户刚输入的草稿。
    await waitFor(() => document.body.textContent?.includes("Old Title") === true, "list shows server title");
    expect(document.body.textContent).not.toContain("New Title · 已改名");
  });
  it("回读失败：写「回读失败」并静默刷新列表，不说改名成功", async () => {
    apiMocks.renameSession.mockResolvedValue({ ok: true, title: "New Title" });
    apiMocks.getSessionDetail.mockRejectedValue(new Error("detail 502"));
    await render();
    await renameTo("New Title");
    const message = toastText();
    expect(message).toContain("已提交改名，但回读失败");
    expect(message).not.toContain("已改名并读回");
  });
  it("回读一致：成功话术「已改名并读回」", async () => {
    apiMocks.renameSession.mockResolvedValue({ ok: true, title: "New Title" });
    apiMocks.getSessionDetail.mockResolvedValue({ ...ROW, title: "New Title" });
    await render();
    await renameTo("New Title");
    expect(toastText()).toContain("已改名并读回");
  });
});
