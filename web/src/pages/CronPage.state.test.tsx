// @vitest-environment jsdom
/**
 * 徽标读数只认上游（审计 2026-12-02 P1-1）：
 * 缺 `state` 时旧代码拿 `enabled` 旗标推成「scheduled」并染绿——配置态冒充
 * 调度器运行态。新口径：缺 state 写「状态未上报」中性色；已知值上中文映射；
 * 未知值照实展示（那是服务端事实），工程原值进 title。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const api = vi.hoisted(() => ({
  getCronJobs: vi.fn(),
  getProfiles: vi.fn(),
  getCronDeliveryTargets: vi.fn(),
  getSkills: vi.fn(),
  getToolsets: vi.fn(),
  getModelOptions: vi.fn(),
}));
vi.mock("@/lib/api", () => ({ api }));
import CronPage from "@/pages/CronPage";
import { PageHeaderProvider } from "@/contexts/PageHeaderProvider";
import { must, mustText } from "@/test/must";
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
async function renderJobs(jobs: Record<string, unknown>[]): Promise<void> {
  api.getCronJobs.mockResolvedValue(jobs);
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <MemoryRouter initialEntries={["/cron"]}>
        <PageHeaderProvider pluginTabs={[]}>
          <CronPage />
        </PageHeaderProvider>
      </MemoryRouter>,
    );
  });
  await waitFor(
    () => document.querySelectorAll("[data-testid^='cron-state-']").length >= jobs.length,
    "job badges",
  );
}
beforeEach(() => {
  api.getCronJobs.mockReset();
  api.getProfiles.mockReset().mockResolvedValue({ profiles: [{ name: "default" }] });
  api.getCronDeliveryTargets
    .mockReset()
    .mockResolvedValue({ targets: [{ id: "local", name: "Local" }] });
  api.getSkills.mockReset().mockResolvedValue([]);
  api.getToolsets.mockReset().mockResolvedValue([]);
  api.getModelOptions.mockReset().mockResolvedValue(null);
  document.body.replaceChildren();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
  vi.clearAllMocks();
});
describe("定时任务徽标：缺 state 不推算（P1-1）", () => {
  it("回包缺 state 且 enabled:true：徽标写「状态未上报」，不出现推算的 scheduled/已调度", async () => {
    await renderJobs([
      { id: "j-no-state", name: "日报", enabled: true, schedule: { kind: "cron", expr: "0 9 * * *" } },
    ]);
    const badge = mustText("cron-state-default:j-no-state", document);
    expect(badge).toBe("状态未上报");
    // 否定断言只打这枚徽标：旧代码在这里渲染 "scheduled"（绿）即红。
    expect(badge).not.toContain("scheduled");
    expect(badge).not.toContain("已调度");
  });
  it("上游回 paused：中文映射上屏，工程原值进 title", async () => {
    await renderJobs([
      { id: "j-paused", name: "周报", enabled: true, state: "paused", schedule: { kind: "cron", expr: "0 9 * * 1" } },
    ]);
    const node = must(document.querySelector("[data-testid='cron-state-default:j-paused']"), "paused badge");
    expect(node.textContent?.trim()).toBe("已暂停");
    expect(node.getAttribute("title")).toContain("paused");
  });
  it("上游回未知值 queued：照实展示（服务端事实），不染绿", async () => {
    await renderJobs([
      { id: "j-queued", name: "排队", enabled: true, state: "queued", schedule: { kind: "cron", expr: "0 9 * * *" } },
    ]);
    const node = must(document.querySelector("[data-testid='cron-state-default:j-queued']"), "queued badge");
    expect(node.textContent?.trim()).toBe("queued");
  });
});
