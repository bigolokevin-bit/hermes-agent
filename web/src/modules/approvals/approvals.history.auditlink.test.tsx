// @vitest-environment jsdom
/**
 * console-approvals-trail 3.1：历史决策「审计编号」列改指审计事件。
 *
 * 四条硬口径（2026-12-01 总控）：
 * 1) 索引一次建完：列表渲染前一次 `GET /api/audit?action=approval.decided&…&limit=200`，
 *    行内禁止逐行请求（本例断言 fetch 调用总数恒为 1）。
 * 2) 编号列的真值只能是审计的 `ev_…`；映射缺失写「审计侧无此事件」并带 title，不编造。
 * 3) 链接只到 `/audit?detail=<ev_id>`；整窗未取到时不逐行重复，改在列表下方说明一次。
 * 4) 空表与读失败分陈：审计失败时决策行照常出，编号列统一写失败原因。
 */
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { must } from "@/test/must";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

vi.mock("@nous-research/ui", () => ({
  Badge: ({ children }: { children?: ReactNode }) => <span>{children}</span>,
  Button: ({
    children,
    onClick,
    ...rest
  }: {
    children?: ReactNode;
    onClick?: () => void;
    [k: string]: unknown;
  }) => (
    <button type="button" onClick={onClick} {...(rest as Record<string, never>)}>
      {children}
    </button>
  ),
  Card: ({ children, ...rest }: { children?: ReactNode; [k: string]: unknown }) => (
    <div {...(rest as Record<string, never>)}>{children}</div>
  ),
  CardContent: ({ children, className }: { children?: ReactNode; className?: string }) => (
    <div className={className}>{children}</div>
  ),
}));

import ApprovalsHistoryModulePage from "@/modules/approvals/ApprovalsHistoryModulePage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLDivElement | null = null;
const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  if (container) container.remove();
  container = null;
  api.fetchJSON.mockReset();
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

const q = (id: string) => document.querySelector(`[data-testid="${id}"]`);
const text = (id: string) => (must(q(id), id).textContent ?? "").trim();
const refs = () =>
  Array.from(document.querySelectorAll('[data-testid^="apr5-auditref-"]')).map((el) => ({
    id: String(el.getAttribute("data-testid")),
    text: (el.textContent ?? "").trim(),
    href: el.querySelector("a")?.getAttribute("href") ?? null,
    title: el.querySelector("[title]")?.getAttribute("title") ?? null,
  }));

const AP_A = {
  approvalId: "ap_auditA",
  title: "审计联调甲",
  status: "approved",
  riskLevel: "low",
  approvers: [{ userId: "human:7", name: "郑涛" }],
  requestId: "req-audit-a",
  createdAt: "2026-11-19T01:00:00Z",
  decidedAt: "2026-11-19T02:00:00Z",
};
const AP_B = {
  approvalId: "ap_auditB",
  title: "审计联调乙",
  status: "approved",
  riskLevel: "low",
  approvers: [{ userId: "human:8", name: "李蕾" }],
  requestId: "req-audit-b",
  createdAt: "2026-11-20T01:00:00Z",
  decidedAt: "2026-11-20T02:00:00Z",
};

/** 一窗已决审计：只给 A 命中，B 故意不给 → 覆盖「无此事件」分支。 */
const AUDIT_OK = {
  events: [
    {
      eventId: "ev_AUDIT_A",
      action: "approval.decided",
      approvalId: "ap_auditA",
      occurredAt: "2026-11-19T02:00:05Z",
    },
  ],
};

async function render(rows: unknown[] = [AP_A, AP_B]): Promise<void> {
  api.fetchJSON.mockImplementation(async (url: string) => {
    if (String(url).includes("/api/approvals")) return { items: rows };
    return { items: [], nextCursor: null };
  });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(
      <MemoryRouter initialEntries={["/approvals?tab=history"]}>
        <ApprovalsHistoryModulePage />
      </MemoryRouter>,
    );
  });
  // 等审计腿 settle（loading 文案消失）
  const start = Date.now();
  while (refs().some((r) => r.text.includes("读取中"))) {
    if (Date.now() - start > 3000) throw new Error("audit index never settled");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  }
}

describe("审批历史 3.1：审计编号列接审计索引", () => {
  it("索引只请求一次，URL 带 action=approval.decided 与 limit=200；命中行链到 /audit?detail=", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => AUDIT_OK });
    await render();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("action=approval.decided");
    expect(url).toContain("limit=200");
    expect(url).toContain("from=");
    expect(url).toContain("to=");

    const hit = refs().find((r) => r.text === "ev_AUDIT_A");
    expect(hit).toBeTruthy();
    expect(hit!.href).toBe("/audit?detail=ev_AUDIT_A");
  });

  it("未命中写「审计侧无此事件」并带 title 说明，不留空也不编造编号", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => AUDIT_OK });
    await render();

    const miss = refs().find((r) => r.text === "审计侧无此事件");
    expect(miss).toBeTruthy();
    expect(miss!.href).toBeNull();
    expect(String(miss!.title ?? "")).toContain("审计");
  });

  it("整窗未取到已决事件：单元格退成「—」，列表下方说明一次窗口，不逐行重复", async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ events: [] }) });
    await render();

    const cells = refs();
    expect(cells.length).toBeGreaterThan(0);
    expect(cells.every((c) => c.text === "—")).toBe(true);
    expect(cells.every((c) => c.text !== "审计侧无此事件")).toBe(true);

    const note = text("apr5-audit-window");
    expect(note).toContain("本次窗口内未取到");
    expect(note).toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(document.querySelectorAll('[data-testid="apr5-audit-window"]').length).toBe(1);
  });

  it("pagination: second page via nextCursor supplies the hit; first page alone would miss", async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("cursor=audit-p2")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            events: [
              { eventId: "ev_PAGE2_A", action: "approval.decided", approvalId: "ap_auditA" },
              { eventId: "ev_PAGE2_B", action: "approval.decided", approvalId: "ap_auditB" },
            ],
            nextCursor: null,
            hasMore: false,
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          events: [{ eventId: "ev_PAGE1_OTHER", action: "approval.decided", approvalId: "ap_somebody" }],
          nextCursor: "audit-p2",
          hasMore: true,
        }),
      };
    });
    await render();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain("cursor=audit-p2");
    const hitA = refs().find((r) => r.text === "ev_PAGE2_A");
    const hitB = refs().find((r) => r.text === "ev_PAGE2_B");
    expect(hitA?.href).toBe("/audit?detail=ev_PAGE2_A");
    expect(hitB?.href).toBe("/audit?detail=ev_PAGE2_B");
  });

  it("truncated index miss: never says 审计侧无此事件, states partial read, window note is honest", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        events: [{ eventId: "ev_OTHER", approvalId: "ap_other" }],
        nextCursor: "stuck",
        hasMore: true,
      }),
    });
    await render();

    const cells = refs();
    expect(cells.length).toBeGreaterThan(0);
    expect(cells.every((c) => !c.text.includes("审计侧无此事件") || c.text.includes("未命中不等于审计侧无此事件"))).toBe(true);
    expect(cells.some((c) => c.text.includes("审计侧无此事件") && !c.text.includes("未命中不等于审计侧无此事件"))).toBe(false);
    expect(cells.some((c) => c.text.includes("部分事件") && c.text.includes("未命中不等于审计侧无此事件"))).toBe(true);
    const note = text("apr5-audit-window");
    expect(note).toContain("部分事件");
    expect(note).toContain("未命中不等于审计侧无此事件");
  });

  it("审计读失败：决策行照常出，编号列统一写失败原因，不整表消失", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 503, json: async () => ({}) });
    await render();

    // 行还在（表格没被整表拿掉）
    expect(q("apr5-row-ap_auditA")).not.toBeNull();
    const cells = refs();
    expect(cells.length).toBeGreaterThan(0);
    expect(cells.every((c) => c.text.includes("审计侧读取失败"))).toBe(true);
    expect(cells.some((c) => c.text.includes("503"))).toBe(true);
  });
});
