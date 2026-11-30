// @vitest-environment jsdom
/**
 * console-approvals-trail 3.3：历史表计数契约护栏。
 *
 * 三条硬口径（2026-12-01 总控）：
 *  ① 计数只说已加载——文案固定「已加载 N 条，非全量」，不得写「共 N 条」「全部已列」；
 *  ② 续读不重复计数——同一 approvalId 重复返回只算一次；无稳定 id 的行只增总量，并在
 *     title 里如实写「含可能重复」；
 *  ③ 与筛选耦合——改筛选后计数随新集合重算，title 里注明「计数随筛选窗口变化」。
 *
 * 载体现状：页头副行 `apv5-count` 仍是汇总条的「共 N 条 / 已加载 M 条」句式（那条已由
 * R77/R245 锁死），本拍新增的读数是 `apr5-history-count`——只报已加载，不报总数。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

const clip = vi.hoisted(() => ({ write: vi.fn() }));
vi.mock("@/lib/clipboard", () => ({
  isClipboardCopySupported: () => true,
  copyTextToClipboard: (text: string) => clip.write(text),
}));

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

const mock = api.fetchJSON;

import ApprovalsHistoryModulePage from "./ApprovalsHistoryModulePage";
import { must } from "@/test/must";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const P1 = { approvalId: "ap_p1", title: "第一条", status: "approved", createdAt: "2026-11-19T01:00:00Z" };
const P2 = { approvalId: "ap_p2", title: "第二条", status: "approved", createdAt: "2026-11-19T01:10:00Z" };
const P3 = { approvalId: "ap_p3", title: "第三条", status: "approved", createdAt: "2026-11-19T01:20:00Z" };
const P4 = { approvalId: "ap_p4", title: "第四条", status: "approved", createdAt: "2026-11-19T01:30:00Z" };
const RJ = { approvalId: "ap_rj1", title: "驳回一条", status: "rejected", createdAt: "2026-11-19T03:00:00Z", decidedAt: "2026-11-19T04:00:00Z" };
/** 没有稳定单据标识的一行：读口这回没给 approvalId。 */
const NO_ID = { title: "没有编号的一条", status: "approved", createdAt: "2026-11-19T02:00:00Z" };

const PAGE1 = { items: [P1, P2, P3], nextCursor: "pc-2" };
const PAGE2 = { items: [P3, P4] };

let container: HTMLDivElement | null = null;
let root: Root | null = null;

async function waitFor(condition: () => boolean, label: string): Promise<void> {
  const deadline = Date.now() + 3000;
  for (;;) {
    let done = false;
    await act(async () => {
      done = condition();
      if (!done) await new Promise((resolve) => setTimeout(resolve, 5));
    });
    if (done) return;
    if (Date.now() > deadline) throw new Error(`waitFor: ${label} never became true`);
  }
}

async function render(entry = "/approvals?tab=history"): Promise<void> {
  if (root) root.unmount();
  container?.remove();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <MemoryRouter initialEntries={[entry]}>
        <ApprovalsHistoryModulePage />
      </MemoryRouter>,
    );
  });
  await waitFor(() => document.querySelectorAll(".animate-pulse").length === 0, "initial reads settled");
}

function q(testId: string): HTMLElement | null {
  return container?.querySelector(`[data-testid="${testId}"]`) ?? null;
}

const countNode = () => q("apr5-history-count");
const countText = () => (must(countNode(), "文本节点").textContent).trim();
const countTitle = () => countNode()?.getAttribute("title") ?? "";

function rowIds(): string[] {
  return Array.from(container?.querySelectorAll('[data-testid^="apr5-row-ap_"]') ?? []).map(
    (node) => node.getAttribute("data-testid")?.slice("apr5-row-".length) ?? "",
  );
}

function click(testId: string): void {
  const node = q(testId);
  if (!node) throw new Error(`找不到 ${testId}`);
  node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  container = null;
  mock.mockReset();
  clip.write.mockReset();
});

function servePaged() {
  mock.mockImplementation((input: unknown) => {
    const url = String(input);
    if (url.includes("/api/approval?id=")) return Promise.resolve({});
    if (url.includes("status=rejected")) return Promise.resolve({ items: [RJ] });
    if (url.includes("cursor=")) return Promise.resolve(PAGE2);
    return Promise.resolve(PAGE1);
  });
}

describe("approvals.history.counts (3.3)", () => {
  it("① 只说已加载、非全量，不写「共 N 条」，title 写明计数随筛选窗口变化", async () => {
    servePaged();
    await render();
    await waitFor(() => countText() === "已加载 3 条，非全量", "count after first page");
    expect(countText()).toBe("已加载 3 条，非全量");
    expect(countText()).not.toContain("共");
    expect(countText()).not.toContain("全部已列");
    expect(countTitle()).toContain("计数随筛选窗口变化");
    expect(countTitle()).toContain("这里只报已加载");
  });

  it("② 续读按 approvalId 去重：第二页重复的 ap_p3 不再计一次", async () => {
    servePaged();
    await render();
    expect(rowIds()).toEqual(["ap_p1", "ap_p2", "ap_p3"]);
    click("apv-page-more");
    await waitFor(() => rowIds().join(",") === ["ap_p1", "ap_p2", "ap_p3", "ap_p4"].join(","), "page two appended");
    await waitFor(() => countText() === "已加载 4 条，非全量", "count after append (deduped)");
    expect(countText()).toBe("已加载 4 条，非全量");
    // 重复的 ap_p3 只算一次：4 条而不是 5 条
    expect(countText()).not.toContain("5 条");
  });

  it("③ 没有稳定单据标识的行只增总量，title 写明「含可能重复」", async () => {
    mock.mockImplementation(() => Promise.resolve({ items: [P1, NO_ID] }));
    await render();
    await waitFor(() => countText() === "已加载 2 条，非全量", "count with id-less row");
    expect(countText()).toBe("已加载 2 条，非全量");
    expect(countTitle()).toContain("含可能重复");
    expect(countTitle()).toContain("无法跨页判重");
  });

  it("④ 改筛选后计数随新集合重算，不带上一窗口的数字", async () => {
    servePaged();
    await render();
    expect(countText()).toBe("已加载 3 条，非全量");
    click("apv5-filter-status-rejected");
    await waitFor(() => rowIds().join(",") === "ap_rj1", "rejected rows");
    await waitFor(() => countText() === "已加载 1 条，非全量", "count after filter");
    expect(countText()).toBe("已加载 1 条，非全量");
    expect(countTitle()).toContain("计数随筛选窗口变化");
  });
});
