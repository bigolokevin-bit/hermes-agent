// @vitest-environment jsdom
// console-approvals-trail 3.2 —— `/audit?detail=<ev_id>` 按编号定位唯一事件。
// 硬口径（2026-12-01 总控）：
//   ① 入口只认 `/audit?detail=`，按 eventId 精确匹配，不用模糊搜索顶替；
//   ② 查无时写全三件事：结论「审计侧无此事件」+ 原编号原样回显 + 「返回审批台」；
//      不给重试键；
//   ③ 带 detail 进入时筛选器原样保留、且不把目标过滤掉；清掉 detail 回到普通列表；
//   ④ 取数只一次（列表窗口 + 一次编号直查），并在界面注明「已核对：窗口内 + 编号直查」。
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-error";
import { must } from "@/test/must";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

import AuditEventsModulePage from "@/modules/audit/AuditEventsModulePage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

async function waitFor(cond: () => boolean, label = "condition"): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > 3000) throw new Error(`waitFor: ${label} never became true`);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  }
}

function LocationProbe(): ReactNode {
  const location = useLocation();
  return <span data-testid="probe-location">{`${location.pathname}${location.search}`}</span>;
}

async function render(entry: string): Promise<void> {
  await act(async () => {
    root?.unmount();
  });
  document.body.replaceChildren();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <MemoryRouter initialEntries={[entry]}>
        <AuditEventsModulePage />
        <LocationProbe />
      </MemoryRouter>,
    );
  });
  await waitFor(() => !document.querySelector(".animate-pulse"), "skeleton gone");
}

const q = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`);
const text = (id: string): string => (must(q(id), id).textContent ?? "").trim();
const urls = (): string[] => api.fetchJSON.mock.calls.map((call) => String(call[0]));
const listReads = (): number => urls().filter((url) => url.startsWith("/agent-api/api/audit?")).length;
const detailReads = (): number => urls().filter((url) => url.startsWith("/agent-api/api/audit-detail")).length;
const address = (): string => text("probe-location");

const PRESENT = "ev_954362D9A8FF4DB8AA5430F9E2";
const MISSING = "ev_000000000000000000000000";
const FILTERS = "window=30d&type=task.created&limit=25";

const ROW = {
  eventId: PRESENT,
  action: "task.created",
  occurredAt: "2026-11-30T02:10:00Z",
  recordedAt: "2026-11-30T02:10:01Z",
  outcome: "succeeded",
  actor: { type: "employee", id: "emp_86A81CE8FF6F42E187BCF2B540" },
  resource: { type: "approval", id: "ap_1122334455667788" },
};

beforeEach(() => {
  api.fetchJSON.mockReset();
  Object.defineProperty(window, "isSecureContext", { configurable: true, value: true });
});

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  root = null;
});

describe("3.2 审计页按编号定位唯一事件", () => {
  it("命中：一次编号直查就把这条事件展开，筛选参数原样保留", async () => {
    api.fetchJSON.mockImplementation(async (url) => {
      if (String(url).startsWith("/agent-api/api/audit-detail")) return { audit: ROW };
      return { items: [ROW] };
    });
    await render(`/audit?${FILTERS}&detail=${PRESENT}`);
    await waitFor(() => detailReads() === 1, "one detail read");
    expect(q("aud10-no-event")).toBeNull();
    expect(q("aud02-detail")).not.toBeNull();
    expect(detailReads()).toBe(1);
    // 精确匹配：直查用的是同一个编号
    expect(urls().some((url) => url.startsWith("/agent-api/api/audit-detail") && url.includes(PRESENT))).toBe(true);
    // 筛选参数一个字都不掉，detail 目标也没被过滤掉
    expect(address()).toContain("window=30d");
    expect(address()).toContain("type=task.created");
    expect(address()).toContain(`detail=${PRESENT}`);
  });

  it("查无：结论 + 原编号原样回显 + 返回审批台，且不给重试键", async () => {
    api.fetchJSON.mockImplementation(async (url) => {
      if (String(url).startsWith("/agent-api/api/audit-detail")) {
        throw new ApiError("该事件不存在或已过期", { status: 404, body: "audit.not_found", url: "/agent-api/api/audit-detail" });
      }
      return { items: [ROW] };
    });
    await render(`/audit?${FILTERS}&detail=${MISSING}`);
    await waitFor(() => q("aud10-no-event") !== null, "no-event panel");
    expect(text("aud10-no-event")).toContain("审计侧无此事件");
    expect(text("aud10-event-id")).toBe(MISSING);
    expect(text("aud10-checked")).toContain("已核对：窗口内 + 编号直查");
    const back = q("aud10-back-to-approvals") as HTMLAnchorElement | null;
    expect(back?.getAttribute("href")).toBe("/approvals?tab=history");
    // 不给重试键：编号不对时重试同一个编号只会再得同一个答复
    expect(q("aud10-no-event")?.querySelectorAll("button").length ?? 0).toBe(0);
    // 列表窗口 + 一次编号直查，共两次读，不逐行重问
    expect(listReads()).toBe(1);
    expect(detailReads()).toBe(1);
    // 筛选保留
    expect(address()).toContain("window=30d");
  });

  it("从列表点开的记录（不在本页时）仍走通用面板，不被 3.2 的查无块顶替", async () => {
    api.fetchJSON.mockImplementation(async (url) => {
      if (String(url).startsWith("/agent-api/api/audit-detail")) {
        throw new ApiError("该事件不存在或已过期", { status: 404, body: "audit.not_found", url: "/agent-api/api/audit-detail" });
      }
      return { items: [ROW] };
    });
    // 编号在本页窗口里，但详情读口说读不到 → 通用 denied 面板
    await render(`/audit?${FILTERS}&detail=${PRESENT}`);
    await waitFor(() => q("aud02-detail-denied") !== null, "generic denied panel");
    expect(q("aud10-no-event")).toBeNull();
  });
});
