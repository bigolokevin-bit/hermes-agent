// @vitest-environment jsdom
// console-approvals-trail 2.2：详情下方只读关系链（提审人 → 审批单 → 审计事件 + 决策记录）。
// 四条硬口径：只用以证实的取数 / 拓扑不发明 / 空关系与读失败分开 / 一次审计查询建索引（禁 N+1）。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApprovalTrail, auditIndexUrl, fetchDecidedAuditIndex, indexDecidedEvents } from "./ApprovalTrail";
import { must } from "@/test/must";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLDivElement | null = null;

const q = (id: string) => document.querySelector(`[data-testid="${id}"]`);
const text = (id: string) => (must(q(id), id).textContent ?? "").trim();
const attr = (id: string, name: string) => q(id)?.getAttribute(name) ?? null;

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  container?.remove();
  container = null;
  vi.unstubAllGlobals();
});

async function render(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(<MemoryRouter>{node}</MemoryRouter>);
  });
  await act(async () => {
    await Promise.resolve();
  });
}

const DETAIL_BASE = {
  approvalId: "ap_TEST_1",
  requestedBy: "employee:emp_86A8",
  decisions: [] as { actor: string; verdict: string; at: string }[],
};

describe("console-approvals-trail 2.2 关系链", () => {
  it("审计索引一次查询（limit=200）并按 approvalId / resource.id / correlationId 建映射", async () => {
    const url = auditIndexUrl(new Date("2026-12-01T00:00:00.000Z"));
    expect(url).toContain("/agent-api/api/audit?");
    expect(url).toContain("action=approval.decided");
    expect(url).toContain("limit=200");

    const index = indexDecidedEvents({
      events: [
        { eventId: "ev_A", approvalId: "ap_TEST_1" },
        { eventId: "ev_B", resource: { id: "ap_TEST_2" } },
        { eventId: "ev_C", correlationId: "ap_TEST_3" },
        { eventId: "", approvalId: "ap_DROPPED" },
      ],
    });
    expect(index.get("ap_TEST_1")).toBe("ev_A");
    expect(index.get("ap_TEST_2")).toBe("ev_B");
    expect(index.get("ap_TEST_3")).toBe("ev_C");
    expect(index.has("ap_DROPPED")).toBe(false);
  });

  it("命中审计事件：连线到 /audit?detail=，决策记录逐条上屏，只发一次请求", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ events: [{ eventId: "ev_HIT", approvalId: "ap_TEST_1" }] }),
    });
    await render(
      <ApprovalTrail
        detail={{
          ...DETAIL_BASE,
          decisions: [
            { actor: "approval.viewer01", verdict: "批准", at: "2026-11-30 10:00" },
            { actor: "opsadmin", verdict: "驳回", at: "2026-11-30 11:00" },
          ],
        }}
      />,
    );

    expect(q("apr5-trailmap")).not.toBeNull();
    expect(attr("apr5-trailmap", "data-audit")).toBe("ok");
    expect(text("apr5-trailmap-requester")).toBe("employee:emp_86A8");
    expect(text("apr5-trailmap-approval")).toBe("ap_TEST_1");
    expect(text("apr5-trailmap-edge-request")).toContain("提审");
    expect(text("apr5-trailmap-edge-decide")).toContain("决策");
    const link = q("apr5-trailmap-audit-link") as HTMLAnchorElement | null;
    expect(link?.getAttribute("href")).toBe("/audit?detail=ev_HIT");
    expect(text("apr5-trailmap-decision-actor-0")).toBe("approval.viewer01");
    expect(text("apr5-trailmap-decision-verdict-1")).toBe("驳回");
    // 一次查询建索引：不做逐行 N+1
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // 只有一个 live 之外的普通节点，不画推出来的边
    expect(text("apr5-trailmap-note")).toContain("平台没有提供这个关系字段");
  });

  it("审计侧查无该事件：写「审计侧无此事件」，不拿别的事件顶；decisions 空 ⇒ 真 0 文案", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ events: [{ eventId: "ev_OTHER", approvalId: "ap_SOMEBODY_ELSE" }] }),
    });
    await render(<ApprovalTrail detail={{ ...DETAIL_BASE }} />);

    expect(text("apr5-trailmap-audit-missing")).toBe("审计侧无此事件");
    expect(q("apr5-trailmap-audit-link")).toBeNull();
    expect(text("apr5-trailmap-decisions-empty")).toContain("尚无决策记录（确认为 0）");
    expect(q("apr5-trailmap-decision-list")).toBeNull();
  });

  it("pagination: hit on page 2 via nextCursor still links (cursor carried, not truncated)", async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("cursor=c2")) {
        return { ok: true, json: async () => ({ events: [{ eventId: "ev_P2", approvalId: "ap_TEST_1" }], nextCursor: null, hasMore: false }) };
      }
      return { ok: true, json: async () => ({ events: [{ eventId: "ev_P1", approvalId: "ap_OTHER" }], nextCursor: "c2", hasMore: true }) };
    });
    await render(<ApprovalTrail detail={{ ...DETAIL_BASE }} />);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain("cursor=c2");
    const link = q("apr5-trailmap-audit-link") as HTMLAnchorElement | null;
    expect(link?.getAttribute("href")).toBe("/audit?detail=ev_P2");
    expect(q("apr5-trailmap-audit-missing")).toBeNull();
  });

  it("pagination cap: 25 pages still has more ⇒ truncated, stops fetching", async () => {
    fetchMock.mockImplementation(async () => ({
      ok: true,
      json: async () => ({ events: [], nextCursor: `c${fetchMock.mock.calls.length}`, hasMore: true }),
    }));
    const result = await fetchDecidedAuditIndex();
    expect(fetchMock).toHaveBeenCalledTimes(25);
    expect(result.pagesRead).toBe(25);
    expect(result.truncated).toBe(true);
  });

  it("truncated miss: never says 审计侧无此事件; states partial window read", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ events: [], nextCursor: "same", hasMore: true }),
    });
    await render(<ApprovalTrail detail={{ ...DETAIL_BASE }} />);

    const miss = text("apr5-trailmap-audit-missing");
    expect(miss).not.toBe("审计侧无此事件");
    expect(miss).toContain("部分事件");
    expect(miss).toContain("已取 0 条");
    expect(miss).toContain("未命中不等于审计侧无此事件");
    expect(q("apr5-trailmap-audit-link")).toBeNull();
  });

  it("审计读口失败：写「关系链读取失败 + 原因」，不画空图冒充", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 503, json: async () => ({}) });
    await render(<ApprovalTrail detail={{ ...DETAIL_BASE }} />);

    expect(attr("apr5-trailmap", "data-audit")).toBe("error");
    expect(text("apr5-trailmap-audit-fail")).toContain("关系链读取失败");
    expect(text("apr5-trailmap-audit-fail")).toContain("503");
    expect(q("apr5-trailmap-audit-missing")).toBeNull();
    expect(q("apr5-trailmap-audit-link")).toBeNull();
  });
});
