// @vitest-environment jsdom
/**
 * 档案写口以回读为准（审计 2026-12-02 P1-2 / P2-6）：
 * 旧代码 PUT 成功后前端自改列表、SOUL 写完不读，200 就当「已保存」。
 * 新口径：setProfileModel 后整表重读，按回包的 model 出提示；
 * SOUL 用现成读口 getProfileSoul 比对内容，不一致写「没落地」。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const api = vi.hoisted(() => ({
  getProfiles: vi.fn(),
  getActiveProfile: vi.fn(),
  getModelOptions: vi.fn(),
  setProfileModel: vi.fn(),
  getProfileSoul: vi.fn(),
  updateProfileSoul: vi.fn(),
  getProfileSetupCommand: vi.fn(),
  setActiveProfile: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ api }));
import ProfilesPage from "@/pages/ProfilesPage";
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
vi.stubGlobal("ResizeObserver", class {
  disconnect() {}
  observe() {}
  unobserve() {}
});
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
const PROFILE = {
  name: "worker",
  path: "/profiles/worker",
  is_default: false,
  model: "old-model",
  provider: "openai",
  has_env: false,
  skill_count: 0,
  gateway_running: false,
  description: "",
  description_auto: false,
  distribution_name: null,
  distribution_version: null,
  distribution_source: null,
  has_alias: false,
};
const CHOICES = {
  providers: [
    { slug: "openai", name: "OpenAI", models: ["old-model", "new-model"] },
  ],
};
async function render(): Promise<void> {
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <MemoryRouter initialEntries={["/profiles"]}>
        <PageHeaderProvider pluginTabs={[]}>
          <ProfilesPage />
        </PageHeaderProvider>
      </MemoryRouter>,
    );
  });
  await waitFor(() => !!document.body.textContent?.includes("worker"), "profile list");
}
function click(node: Element | null | undefined, what: string): void {
  (must(node, what) as HTMLElement).click();
}
async function openAction(label: string): Promise<void> {
  const trigger = document.querySelector('button[aria-label="Actions"]');
  click(trigger, "actions trigger");
  await act(async () => {});
  const item = Array.from(document.querySelectorAll('[role="menuitem"]')).find((b) =>
    (b.textContent ?? "").includes(label),
  );
  click(item, `menu item ${label}`);
  await act(async () => {});
}
function toastText(): string {
  return must(document.querySelector('[role="status"]'), "toast").textContent ?? "";
}
beforeEach(() => {
  api.getProfiles.mockReset().mockResolvedValue({ profiles: [PROFILE] });
  api.getActiveProfile.mockReset().mockResolvedValue({ active: "default", current: "default" });
  api.getModelOptions.mockReset().mockResolvedValue(CHOICES);
  api.setProfileModel.mockReset().mockResolvedValue({ ok: true });
  api.getProfileSoul.mockReset().mockResolvedValue({ content: "old soul", exists: true });
  api.updateProfileSoul.mockReset().mockResolvedValue({ ok: true });
  api.getProfileSetupCommand.mockReset().mockResolvedValue({ command: "" });
  api.setActiveProfile.mockReset().mockResolvedValue({ ok: true, active: "worker" });
  document.body.replaceChildren();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
  vi.clearAllMocks();
});
describe("模型保存以重读为准（P1-2）", () => {
  it("PUT 回 200 但重读仍是旧值：报「没落地」，列表显示服务端现值而非前端草稿", async () => {
    await render();
    await openAction("Change model");
    // 直接保存当前选中值；第二次 getProfiles 回包把 model 打回 null（写被吞）。
    api.getProfiles.mockResolvedValue({ profiles: [{ ...PROFILE, model: null }] });
    click(document.querySelector('[role="dialog"] button.uppercase'), "save model");
    await waitFor(() => !!document.querySelector('[role="status"]'), "toast");
    const message = toastText();
    expect(message).toContain("平台接口回了 200，这一改没落地");
    expect(message).not.toContain("并读回");
    await waitFor(() => document.body.textContent?.includes("worker") === true, "list back");
  });
  it("重读一致：成功话术含「并读回」与生效条件「新的运行/会话生效」", async () => {
    await render();
    await openAction("Change model");
    click(document.querySelector('[role="dialog"] button.uppercase'), "save model");
    await waitFor(() => !!document.querySelector('[role="status"]'), "toast");
    const message = toastText();
    expect(message).toContain("并读回");
    expect(message).toContain("新的运行/会话生效");
    // 回读后整表刷新：setProfiles 以重读结果为准。
    expect(api.getProfiles).toHaveBeenCalledTimes(2);
  });
});
describe("SOUL 保存以回读为准（P2-6）", () => {
  it("PUT 回 200 但回读内容不一致：报「没落地」，不说已保存", async () => {
    await render();
    await openAction("Edit SOUL.md");
    await waitFor(() => !!document.querySelector('[role="dialog"] textarea'), "soul editor");
    const area = must(document.querySelector('[role="dialog"] textarea'), "soul textarea") as HTMLTextAreaElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(area, "NEW SOUL BODY");
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    api.updateProfileSoul.mockResolvedValue({ ok: true });
    // 回读落到了别的值（截断/写错 profile 的形状）。
    api.getProfileSoul.mockResolvedValue({ content: "DIFFERENT", exists: true });
    click(document.querySelector('[role="dialog"] button.uppercase'), "save soul");
    await waitFor(() => !!document.querySelector('[role="status"]'), "toast");
    const message = toastText();
    expect(message).toContain("平台接口回了 200，这一改没落地");
    expect(message).not.toContain("已保存");
  });
  it("回读一致：成功话术带「只影响新会话」", async () => {
    await render();
    await openAction("Edit SOUL.md");
    await waitFor(() => !!document.querySelector('[role="dialog"] textarea'), "soul editor");
    const area = must(document.querySelector('[role="dialog"] textarea'), "soul textarea") as HTMLTextAreaElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(area, "NEW SOUL BODY");
      area.dispatchEvent(new Event("input", { bubbles: true }));
    });
    api.getProfileSoul.mockResolvedValue({ content: "NEW SOUL BODY", exists: true });
    click(document.querySelector('[role="dialog"] button.uppercase'), "save soul");
    await waitFor(() => !!document.querySelector('[role="status"]'), "toast");
    const message = toastText();
    expect(message).toContain("只影响新会话");
  });
});

describe("默认档案切换以写门回读为准", () => {
  it("没有写入会话：明说没切、不把未切换说成已切换", async () => {
    api.setActiveProfile.mockResolvedValue({ ok: false, reason: "no_session" });
    await render();
    await openAction("Set as active");
    await waitFor(() => !!document.querySelector('[role="status"]'), "toast");
    const message = toastText();
    expect(message).toContain("需要登录");
    expect(message).toContain("没有切换");
    expect(message).not.toContain("Active profile set");
  });

  it("回读确认后按回读值上屏（不用请求原文）", async () => {
    api.setActiveProfile.mockResolvedValue({ ok: true, active: "worker" });
    await render();
    await openAction("Set as active");
    await waitFor(() => !!document.querySelector('[role="status"]'), "toast");
    expect(toastText()).toContain("Active profile set: worker");
  });
});
