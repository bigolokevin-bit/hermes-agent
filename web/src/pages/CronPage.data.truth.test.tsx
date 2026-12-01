// @vitest-environment jsdom
/**
 * 定时任务编辑器失败可见（审计 2026-12-01 D-02）：技能/工具集清单原先被
 * `.catch(() => [])` 吞成空数组，选择器读起来是「你没有技能」。现在失败态
 * 在对应选择器下一行写清原因，并与真·空清单区分。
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
  createCronJob: vi.fn(),
  updateCronJob: vi.fn(),
  deleteCronJob: vi.fn(),
  pauseCronJob: vi.fn(),
  resumeCronJob: vi.fn(),
  triggerCronJob: vi.fn(),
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

async function render(): Promise<void> {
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
}

function buttonByText(needle: string): HTMLButtonElement | null {
  return (
    (Array.from(document.querySelectorAll("button")).find(
      (b) => (b.textContent ?? "").trim().toLowerCase() === needle.toLowerCase(),
    ) as HTMLButtonElement | undefined) ?? null
  );
}

beforeEach(() => {
  api.getCronJobs.mockReset().mockResolvedValue([]);
  api.getProfiles.mockReset().mockResolvedValue({ profiles: [{ name: "default" }] });
  api.getCronDeliveryTargets.mockReset().mockResolvedValue({ targets: [{ id: "local", name: "Local" }] });
  api.getSkills.mockReset().mockRejectedValue(new Error("技能读口 502"));
  api.getToolsets.mockReset().mockRejectedValue(new Error("工具集读口 502"));
  api.getModelOptions.mockReset().mockResolvedValue(null);
  document.body.replaceChildren();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

describe("定时任务表单：清单读失败可见（D-02）", () => {
  it("技能/工具集读失败各写一行原因，不冒充空清单", async () => {
    await render();
    await waitFor(() => buttonByText("Create") !== null || buttonByText("创建") !== null, "create button");
    const create = must(buttonByText("Create") ?? buttonByText("创建"), "Create 按钮");
    await act(async () => {
      create.click();
    });
    await waitFor(() => !!document.querySelector('[data-testid="cron-skills-error"]'), "skills error line");
    expect(mustText("cron-skills-error")).toContain("技能清单读取失败");
    expect(mustText("cron-skills-error")).toContain("技能读口 502");
    expect(mustText("cron-skills-error")).toContain("不是「没有安装技能」");
    expect(mustText("cron-advanced-toolsets-error")).toContain("工具集清单读取失败");
    expect(mustText("cron-advanced-toolsets-error")).toContain("工具集读口 502");
  });
});
