// @vitest-environment jsdom
// 2026-11-24 待处理 pane 九卡骨架形制契约（本车道新增，不改既有测试语义）。
//
// 断言的是「形」而不是业务：骨架 L3319–3535 的九张卡都在、卡头是 h2、
// 模块内没有第二个 tablist、空态是紧凑的空面板＋诚实句（骨架行只属于
// loading；2026-12-16 Oracle pass-2：队列/谁在等/发布卡的真空态不再摆
// 灰骨架行冒充数据）、指标带只出现真值（读不到的项不摆「—」）、
// 缺读口只在卡底留一行 11px 声明。

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

import ApprovalsPendingModulePage from "@/modules/approvals/ApprovalsPendingModulePage";
import { must } from "@/test/must";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

const server = async (url: string): Promise<unknown> => {
  const u = String(url);
  if (u.includes("/api/approval-stats")) return { pending: 0, dueSoon: 0, asOf: "2026-11-24T07:57:29Z" };
  if (u.includes("/api/approvals")) return { items: [] };
  return {};
};

async function mount(): Promise<void> {
  api.fetchJSON.mockReset();
  api.fetchJSON.mockImplementation(server);
  document.body.replaceChildren();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <MemoryRouter initialEntries={["/approvals"]}>
        <ApprovalsPendingModulePage />
      </MemoryRouter>,
    );
  });
  await waitFor(() => !document.querySelector(".animate-pulse"), "initial load settled");
  await waitFor(() => !!document.querySelector('[data-testid="apr5-today-card"]'), "overview painted");
}

beforeEach(() => {
  document.cookie = "console_csrf=test-csrf-token; path=/";
});

afterEach(() => {
  document.cookie = "console_csrf=; path=/; max-age=0";
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

const cards = (): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>(".console-card"));

describe("待处理 pane 九卡骨架", () => {
  it("骨架的九张卡都在，卡头逐字对得上", async () => {
    await mount();
    const labels = cards().map((card) => must(card.querySelector("h2"), "文本节点").textContent);
    expect(labels).toEqual([
      "待办队列 · 按等待时长排序",
      "批量操作",
      "今日办结",
      "审批负载",
      "谁在等",
      "近 7 天申请",
      "配置发布审批",
      "发布链",
      "校验项",
    ]);
  });

  it("卡头是 h2，模块内零 tablist，也没有 data-fixture", async () => {
    await mount();
    const page = document.querySelector('[data-testid="apr5-page-pending"]') as HTMLElement;
    expect(page.querySelectorAll("h2").length).toBe(9);
    expect(page.querySelectorAll('[role="tablist"]').length).toBe(0);
    expect(page.querySelectorAll("[data-fixture]").length).toBe(0);
  });

  it("空态用紧凑的空面板与诚实句说话：队列不留灰骨架行，骨架只属于 loading", async () => {
    await mount();
    // overview 两腿落定后才是 ready 相（骨架测试要钉的是 ready+真空的形制）。
    await waitFor(
      () =>
        document
          .querySelector('[data-testid="apr5-today-foot"]')
          ?.textContent?.includes("今天还没有办结任何申请。") === true,
      "overview ready",
    );
    const head = document.querySelector(".apr5-qhead") as HTMLElement;
    expect(head.children.length).toBe(7);
    // 队列真空：紧凑空面板在场（原因/下一步/刷新逐字），三行灰骨架退场。
    const empty = document.querySelector('[data-testid="apr5-empty"]') as HTMLElement;
    expect(empty, "compact empty panel painted").toBeTruthy();
    expect(empty.textContent).toContain("现在没有需要你处理的申请");
    expect(
      document.querySelectorAll('[data-testid="apr5-ghost-row"]').length,
      "no ghost rows at a loaded+empty queue (skeleton belongs to loading only)",
    ).toBe(0);
    // 今日办结/近 7 天：ready+真空同样不摆假骨架行（Oracle UI-03），只留表头与诚实句。
    for (const testId of ["apr5-today-ghost", "apr5-mine-ghost"]) {
      expect(document.querySelector(`[data-testid="${testId}"]`), testId).toBeNull();
    }
    const today = document.querySelector('[data-testid="apr5-today-card"]') as HTMLElement;
    expect(today.textContent).toContain("今天还没有办结任何申请。");
    const mine = document.querySelector('[data-testid="apr5-mine-card"]') as HTMLElement;
    expect(mine.textContent).toContain("近 7 天没有读到申请");
    // 谁在等：ready 真空不摆骨架行，只留卡底诚实句。
    const waiters = document.querySelector('[data-testid="apr5-waiters-card"]') as HTMLElement;
    expect(waiters.querySelector('[data-testid="apr5-waiters-ghost"]')).toBeNull();
    expect(waiters.textContent).toContain("队列为空，此刻没有人在等。");
    // 配置发布审批：缺读口卡不摆假表头/骨架行，缺口声明逐字保留。
    const release = document.querySelector('[data-testid="apr5-release-card"]') as HTMLElement;
    expect(release.querySelector(".apr5-th"), "no fake table head on a never-wired card").toBeNull();
    expect(release.querySelector(".apr5-gh"), "no fake ghost rows on a never-wired card").toBeNull();
    expect(release.textContent).toContain("平台未提供：配置发布审批列表这一项暂时不显示。");
  });

  it("指标带只用真值：待批 0 上屏，算不出的「最早提交」整项不出现", async () => {
    await mount();
    const band = document.querySelector('[data-testid="apr5-metric-band"]') as HTMLElement;
    expect(band.textContent).toContain("待批");
    expect(band.textContent).toContain("近 7 天通过");
    expect(band.textContent).not.toContain("最早提交");
    expect(band.textContent).not.toContain("—");
  });

  it("缺读口只在卡底留一行 11px 声明，正文不写端点名", async () => {
    await mount();
    const releaseFoot = document.querySelector('[data-testid="apr5-release-missing"]') as HTMLElement;
    expect(releaseFoot.textContent).toContain("平台未提供");
    const pageText = must(document.querySelector('[data-testid="apr5-page-pending"]'), "文本节点").textContent;
    expect(pageText).not.toContain("/api/");
    expect(pageText).not.toContain("console.");
  });

  it("loading 相仍有骨架行（今日办结/近 7 天），证明 ghost 只在真实加载时出现", async () => {
    api.fetchJSON.mockReset();
    // 队列本身读到空（overview 两腿才会启用）；overview 的无状态列表腿挂起，
    // 使 overview.phase 保持 loading，验证 ghost 只在真实加载相出现。
    api.fetchJSON.mockImplementation((url: string) => {
      const u = String(url);
      if (u.includes("status=pending")) return Promise.resolve({ items: [] });
      if (u.includes("/api/approval-stats")) return Promise.resolve({ pending: 0, dueSoon: 0, asOf: "2026-11-24T07:57:29Z" });
      if (u.includes("/api/approvals")) return new Promise(() => {});
      return Promise.resolve({});
    });
    document.body.replaceChildren();
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => {
      root?.render(
        <MemoryRouter initialEntries={["/approvals"]}>
          <ApprovalsPendingModulePage />
        </MemoryRouter>,
      );
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(document.querySelector('[data-testid="apr5-today-ghost"]')).toBeTruthy();
    expect(document.querySelector('[data-testid="apr5-mine-ghost"]')).toBeTruthy();
  });
});
