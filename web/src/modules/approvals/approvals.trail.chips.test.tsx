// @vitest-environment jsdom
// console-approvals-trail 1.1 / 1.2 / 1.3：分组 chips 行。
// 口径（2026-12-01 总控裁定）：上游 list_approvals 只认 assignee/status/limit/cursor/scope，
// 没有 requestedBy 与类型过滤 ⇒ 「我发起的」「配置发布」两个维度**禁用、不写 URL 参数**，
// title 写明原因；说明行常显（不是点过之后才出现）。
// 历史链接 ?view=mine / ?type=config-publish 仍能被识别，但只标「未接通」并说明本页仍显示全部待办。
import { act, useEffect, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { must } from "@/test/must";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

import { ApprovalsPendingModulePage } from "@/modules/approvals/ApprovalsPendingModulePage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let currentPath = "";

const q = (id: string) => document.querySelector(`[data-testid="${id}"]`);
const text = (id: string) => (must(q(id), id).textContent ?? "").trim();
const attr = (id: string, name: string) => q(id)?.getAttribute(name) ?? null;

// MemoryRouter 不改 window.location；用 useLocation + effect 把当前查询串读出来。
function LocationProbe({ onChange }: { onChange: (next: string) => void }): null {
  const loc = useLocation();
  const next = `${loc.pathname}${loc.search}`;
  useEffect(() => {
    onChange(next);
  }, [next, onChange]);
  return null;
}

async function open(path: string): Promise<void> {
  await act(async () => {
    root?.unmount();
  });
  document.body.replaceChildren();
  currentPath = "";
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const page: ReactNode = <ApprovalsPendingModulePage />;
  await act(async () => {
    root?.render(
      <MemoryRouter initialEntries={[path]}>
        {page}
        <LocationProbe onChange={(next) => (currentPath = next)} />
      </MemoryRouter>,
    );
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

async function pick(id: string): Promise<void> {
  const el = q(id) as HTMLButtonElement | null;
  expect(el).not.toBeNull();
  await act(async () => {
    el?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

beforeEach(() => {
  api.fetchJSON.mockImplementation(async () => ({ items: [], nextCursor: null }));
  currentPath = "";
});

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = null;
  document.body.replaceChildren();
});

describe("console-approvals-trail 1.1/1.2：分组 chips 只放可筛维度", () => {
  it("默认「全部待办」可点且零参数；两个未接读口的维度禁用并写明原因，说明行常显", async () => {
    await open("/approvals?tab=pending");
    expect(q("apr5-trail-row")).not.toBeNull();
    expect(attr("apr5-trail-all", "data-selected")).toBe("1");
    expect(attr("apr5-trail-all", "aria-pressed")).toBe("true");
    expect(currentPath).not.toContain("view=");
    expect(currentPath).not.toContain("type=");

    // 未接读口的两项：disabled + aria-disabled + title 逐字写明「不可筛」
    for (const key of ["mine", "config-publish"]) {
      const el = q(`apr5-trail-${key}`) as HTMLButtonElement | null;
      expect(el).not.toBeNull();
      expect(el?.disabled).toBe(true);
      expect(attr(`apr5-trail-${key}`, "aria-disabled")).toBe("true");
      expect(attr(`apr5-trail-${key}`, "data-available")).toBe("0");
      expect(el?.title).toBe("平台接口 list_approvals 无 requestedBy/类型过滤参数，接线前不可筛");
    }

    // 说明行常显（默认态也在）
    expect(q("apr5-trail-note")).not.toBeNull();
    expect(text("apr5-trail-note")).toContain("尚未接通");
  });

  it("点禁用的「我发起的」不发请求也不改 URL", async () => {
    await open("/approvals?tab=pending");
    const before = currentPath;
    await pick("apr5-trail-mine");
    expect(currentPath).toBe(before);
    expect(currentPath).not.toContain("view=mine");
    expect(attr("apr5-trail-all", "aria-pressed")).toBe("true");
  });

  it("历史链接 ?view=mine：落到承接视图（2.1），不再与全量队列同屏", async () => {
    await open("/approvals?tab=pending&view=mine");
    // 2.1 起该 URL 走「我发起的」承接视图：整页只出标题/原因/恢复指引，队列与 chips 行都不出现。
    expect(q("apr5-mine-view")).not.toBeNull();
    expect(q("apr5-trail-chips")).toBeNull();
    expect(q("apr5-board")).toBeNull();
  });

  it("历史链接 ?type=config-publish 同理；点回「全部待办」清掉残留参数", async () => {
    await open("/approvals?tab=pending&type=config-publish");
    expect(text("apr5-trail-config-publish")).toContain("未接通");
    expect(attr("apr5-trail-config-publish", "data-available")).toBe("0");
    expect(text("apr5-trail-note")).toContain("本页仍显示全部待办");

    await pick("apr5-trail-all");
    expect(currentPath).not.toContain("view=");
    expect(currentPath).not.toContain("type=");
    expect(attr("apr5-trail-all", "aria-pressed")).toBe("true");
  });

  it("?view=release 仍由发布面接管，chips 行不出现", async () => {
    await open("/approvals?tab=pending&view=release");
    expect(q("apr5-release-surface")).not.toBeNull();
    expect(q("apr5-trail-row")).toBeNull();
  });
});

describe("console-approvals-trail 1.3：队列读口报错时分组入口保留", () => {
  it("队列 502：chips 行仍在，并点名失败原因与重试在队列区", async () => {
    api.fetchJSON.mockImplementation(async (url: string) => {
      if (String(url).includes("/api/approvals?")) {
        throw new Error("这次没能读到审批：数据服务暂时没有响应，请稍后重试。");
      }
      return { items: [], nextCursor: null };
    });
    await open("/approvals?tab=pending");
    expect(q("apr5-trail-chips")).not.toBeNull();
    expect(q("apr5-trail-fail")).not.toBeNull();
    expect(text("apr5-trail-fail")).toContain("队列数据源这次没读成功");
    expect(text("apr5-trail-fail")).toContain("刷新列表");
    // 重试入口在队列区（既有 ErrorPanel），不因报错消失
    expect(q("apr5-retry")).not.toBeNull();
  });

  it("`?view=mine` 落到「我发起的」承接视图：不渲染队列、不给重试、参数不被吞", async () => {
    await open("/approvals?tab=pending&view=mine");
    expect(q("apr5-mine-view")).not.toBeNull();
    expect(q("apr5-board")).toBeNull();
    expect(q("apr5-page-pending")).toBeNull();
    expect(text("apr5-mine-title")).toBe("我发起的");
    expect(text("apr5-mine-reason")).toContain("平台接口 list_approvals 无 requestedBy 参数，本视图暂未开放。");
    expect(text("apr5-mine-hint")).toContain("按提审人列自行识别");
    const back = q("apr5-mine-back") as HTMLAnchorElement | null;
    expect(back?.getAttribute("href") ?? "").toContain("/approvals?tab=pending");
    // 不得出现条数、空态、重试：这里没有读口失败，重试会让人以为上游坏了
    const body = document.body.textContent ?? "";
    expect(body).not.toMatch(/0\s*(条|项)/);
    expect(q("apr5-retry")).toBeNull();
    expect(q("apr5-trail-chips")).toBeNull();
  });
});
