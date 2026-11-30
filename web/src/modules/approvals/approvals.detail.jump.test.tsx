// @vitest-environment jsdom
// console-approvals-trail 5.2：从历史决策行的审计编号真实点击跳到审计详情页。
// 口径（2026-12-01 总控）：
//  1) 真点真跳——点 ev_ 链接后落到 /audit?detail=<同一个 ev_>，落地页里编号逐字等于原编号；
//  2) 查无腿——形制合法但不存在的编号走同一入口，落地页出「审计侧无此事件 + 编号 + 返回审批台」，
//     且不得渲染任何审计行；
//  3) 不许被筛选吃掉——带 detail 进入时把时间窗调窄，目标事件仍在（单独一例）；
//  4) 两条变异各验一次红（evidence 里记）。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useEffect } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { must } from "@/test/must";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));
const clip = vi.hoisted(() => ({ copied: [] as string[] }));
vi.mock("@/lib/clipboard", () => ({
  copyTextToClipboard: vi.fn(async (value: string) => {
    clip.copied.push(value);
    return true;
  }),
}));

import { ApiError } from "@/lib/api-error";
import ApprovalsHistoryModulePage from "@/modules/approvals/ApprovalsHistoryModulePage";
import { AuditEventsModulePage } from "@/modules/audit/AuditEventsModulePage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let seenPath = "";

/** MemoryRouter 不改 window.location，用探针把当前地址记下来。 */
function PathProbe(): null {
  const loc = useLocation();
  const path = `${loc.pathname}${loc.search}`;
  // 记录地址必须放 effect：渲染期改模块级变量会触发 react-hooks/globals。
  useEffect(() => {
    seenPath = path;
  }, [path]);
  return null;
}
let container: HTMLDivElement | null = null;

const q = (id: string) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => (must(q(id), id).textContent ?? "").replace(/\s+/g, " ").trim();

const HIT = "ap_hit_52";
const MISSING = "ev_DEADBEEF52A1B2C3"; // 形制合法（ev_ + 十六进制），但服务端没有这条
const EVENT_ID = "ev_LIVE52A1B2C3D4E5F6";

const HISTORY_ROW = { approvalId: HIT, title: "等待你点头的发布", status: "approved" };

async function flush(times = 12): Promise<void> {
  for (let i = 0; i < times; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2));
    });
  }
}

/** 服务端侧：历史列表 + 审计列表 + 审计详情（详情按 id 决定存在与否）。 */
function serve(): void {
  api.fetchJSON.mockImplementation(async (url: string) => {
    if (url.includes("/api/approval?")) return {};
    if (url.includes("/api/audit-detail")) {
      const id = new URL(url, "http://x").searchParams.get("id") ?? "";
      if (id === EVENT_ID) {
        return {
          eventId: EVENT_ID,
          occurredAt: "2026-12-01T02:00:00.000Z",
          action: "approval.decided",
          actor: { type: "human", id: "human:1001" },
          resource: { type: "approval", id: HIT },
          outcome: "succeeded",
        };
      }
      // 查无：与控制台读口一致，403/404 合流为 denied。必须是真 ApiError ——
      // 只有它带 status，failureInfo 才能把 404 认成 denied（普通 Error 会落成 error 相位）。
      throw new ApiError("audit.not_found", { status: 404, body: "audit.not_found", url });
    }
    if (url.includes("/api/audit")) return { items: [], nextCursor: null };
    if (url.includes("/api/approvals")) return { items: [HISTORY_ROW], nextCursor: null };
    return { items: [], nextCursor: null };
  });
}

async function open(path: string): Promise<void> {
  if (root) await act(async () => root?.unmount());
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <MemoryRouter initialEntries={[path]}>
        <PathProbe />
        <Routes>
          {/* 5.2 只复用既有两页：不加新路由，测试里这两行就是它们在 App.tsx 里的落地 */}
          <Route path="/approvals" element={<ApprovalsHistoryModulePage />} />
          <Route path="/audit" element={<AuditEventsModulePage />} />
        </Routes>
      </MemoryRouter>,
    );
  });
  await flush();
}

beforeEach(() => {
  serve();
  clip.copied.length = 0;
  // 历史页的审计索引走原生 fetch（不是 fetchJSON）：命中一条已决事件，行上才会出现真实编号链接。
  vi.stubGlobal("fetch", vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      // 审计读口的行键是 events（不是 items）——indexDecidedEvents 只认 events
      events: [
        { eventId: EVENT_ID, approvalId: HIT, resource: { type: "approval", id: HIT }, occurredAt: "2026-12-01T02:00:00.000Z" },
      ],
    }),
  })));
});

afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  root = null;
  container?.remove();
  container = null;
  api.fetchJSON.mockReset();
  vi.unstubAllGlobals();
});

describe("5.2 审计编号 → 审计详情（真点真跳）", () => {
  it("点历史行的 ev_ 编号后落到 /audit?detail=<同一个编号>，落地页编号逐字相同", async () => {
    await open("/approvals?tab=history&status=approved");

    const link = document.querySelector(
      `a[href="/audit?detail=${EVENT_ID}"]`,
    ) as HTMLAnchorElement | null;
    expect(link, "历史行的编号链接触发点").not.toBeNull();
    expect((must(link, "文本节点").textContent).trim()).toBe(EVENT_ID);

    await act(async () => {
      link?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    });
    await flush();

    // 落地页：detail 卡在（正文按字段呈现，编号本身不逐字印在正文里），
    // 编号逐字相同由这张卡自己的「复制事件链接」交回——剪贴板里必须还是同一个 ev_。
    expect(q("aud02-detail"), "审计详情卡").not.toBeNull();
    const copy = q("audE-link") as HTMLButtonElement | null;
    expect(copy, "复制事件链接").not.toBeNull();
    await act(async () => {
      copy?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    });
    await flush(4);
    expect(clip.copied.join("\n"), "复制出来的永久链接").toContain(EVENT_ID);
    // 不是靠失败兜底：查无块不该出现
    expect(q("aud10-no-event")).toBeNull();
  });

  it("形制合法但不存在的编号：出「审计侧无此事件 + 编号 + 返回审批台」，且不渲染任何审计行", async () => {
    await open(`/audit?detail=${MISSING}`);

    expect(q("aud10-no-event"), "查无块").not.toBeNull();
    expect(text("aud10-event-id")).toBe(MISSING);
    expect(text("aud10-no-event")).toContain("审计侧无此事件");
    const back = q("aud10-back-to-approvals") as HTMLAnchorElement | null;
    expect(back?.getAttribute("href")).toBe("/approvals?tab=history");
    // 不得渲染任何审计行（列表为空 + 查无结论，不能拿行冒充）
    expect(document.querySelectorAll('[data-testid^="aud01-row-"]').length).toBe(0);
    expect(q("aud02-detail")).toBeNull();
  });

  it("带 detail 进入时把时间窗调窄，目标事件仍在（筛选不得吃掉 detail）", async () => {
    await open(`/audit?detail=${EVENT_ID}`);
    expect(q("aud02-detail"), "审计详情卡").not.toBeNull();

    const today = q("aud01-filter-window-24h") as HTMLButtonElement | null;
    expect(today, "时间窗按钮（最近 24 小时）").not.toBeNull();
    await act(async () => {
      today?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
    });
    await flush();

    // 时间窗换成更窄的一档后，detail 仍要挂在屏上（它由编号直查，不靠列表窗口）
    expect(q("aud02-detail"), "窄窗后审计详情卡").not.toBeNull();
    expect(seenPath, "地址仍带着这个编号").toContain(`detail=${EVENT_ID}`);
    expect(q("aud10-no-event")).toBeNull();
  });
});
