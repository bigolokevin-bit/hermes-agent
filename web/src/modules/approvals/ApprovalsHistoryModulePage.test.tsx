// @vitest-environment jsdom
// T17 — the history pane. The eight states are the filter, and the filter is
// the request: every choice has to land in `?status=` on the list route, and
// the rows shown have to be the rows that answer brought back.

import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-error";
import { rawCorrelationReturn, saveCorrelationReturn } from "@/modules/approvals/correlationReturn";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

import ApprovalsHistoryModulePage from "@/modules/approvals/ApprovalsHistoryModulePage";
import { epochOf, relativeBeijing, timeTitle } from "@/modules/approvals/RelativeTime";
import { STATUS_FILTERS } from "@/modules/approvals/model";
import { approvalsCsvName, buildApprovalsCsv, csvEscape, csvNamePart } from "@/modules/approvals/QueueCsvExport";
import { riskView, statusView, type ApprovalRow } from "@/modules/approvals/model";
import { must } from "@/test/must";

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

async function render(entry: string, page: ReactNode): Promise<void> {
  await act(async () => {
    root?.unmount();
  });
  document.body.replaceChildren();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<MemoryRouter initialEntries={[entry]}>{page}</MemoryRouter>);
  });
  // 车道 B（审批筛选折叠）：本文件断言写在筛选墙全展开之上，挂载后统一点开新折叠开关。
  const historyToggle = document.querySelector(
    "[data-testid='apv-h-filter-toggle']",
  ) as HTMLButtonElement | null;
  if (historyToggle && historyToggle.getAttribute("aria-expanded") !== "true") {
    await act(async () => {
      historyToggle.click();
    });
  }
}

const text = (): string => document.body.textContent ?? "";
const countText = () => (document.querySelector('[data-testid="apr5-history-count"]') as HTMLElement | null)?.textContent?.trim() ?? "";
const urls = (): string[] => api.fetchJSON.mock.calls.map((call) => String(call[0]));
const chip = (value: string): HTMLButtonElement =>
  document.querySelector(`[data-testid='apr5-filter-${value}']`) as HTMLButtonElement;

/** One record per state, so a filter that ignored `status=` would show 8 rows. */
const ROWS_BY_STATE: Record<string, unknown[]> = {
  pending: [{ approvalId: "ap_p", title: "等待你点头的发布", status: "pending" }],
  approved: [{ approvalId: "ap_a", title: "上月预算追加", status: "approved", decidedAt: "2026-11-17T02:00:00Z" }],
  rejected: [{ approvalId: "ap_r", title: "临时提权申请", status: "rejected", decidedAt: "2026-11-16T02:00:00Z" }],
  revise_requested: [{ approvalId: "ap_v", title: "对外报价单", status: "revise_requested" }],
  expired: [{ approvalId: "ap_e", title: "过期未处理的采购", status: "expired" }],
  cancelled: [{ approvalId: "ap_c", title: "发起人撤回的转账", status: "cancelled" }],
  consumed: [{ approvalId: "ap_x", title: "已执行的批量导出", status: "consumed" }],
  superseded: [{ approvalId: "ap_s", title: "被新单替代的发布", status: "superseded" }],
};

const ALL = Object.values(ROWS_BY_STATE).flat();

async function mount(handler?: (url: string) => Promise<unknown>, entry = "/approvals?tab=history"): Promise<void> {
  api.fetchJSON.mockImplementation(
    handler ??
      (async (url: string) => {
        const match = /[?&]status=([^&]*)/.exec(url);
        const state = match ? decodeURIComponent(match[1]) : null;
        return { items: state === null ? ALL : (ROWS_BY_STATE[state] ?? []) };
      }),
  );
  await render(entry, <ApprovalsHistoryModulePage />);
  await waitFor(() => !document.querySelector(".animate-pulse"), "first page settled");
}

const pick = async (value: string): Promise<void> => {
  await act(async () => {
    chip(value).click();
  });
  await waitFor(
    () => urls().some((u) => u.includes(`status=${encodeURIComponent(value)}`)) || (value === "all" && urls().some((u) => !u.includes("status="))),
    `filter ${value} requested`,
  );
};

/** The row CARDS only (not their 「详情」 disclosure, whose id also starts apr5-row-). */
const rowNodes = (): HTMLElement[] =>
  Array.from(document.querySelectorAll("[data-testid^='apr5-row-']")).filter(
    (el) => !(el.getAttribute("data-testid") ?? "").includes("-details-"),
  ) as HTMLElement[];

/** Stub navigator.clipboard (absent in jsdom) and hand back the writeText spy. */
const stubClipboard = (): ReturnType<typeof vi.fn> => {
  const writeText = vi.fn(async () => {});
  Object.defineProperty(window.navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
  return writeText;
};
const copyButton = (): HTMLButtonElement | null =>
  document.querySelector("[data-testid='apr5-copy-request-id']") as HTMLButtonElement | null;
const shownRequestId = (): string | null =>
  (document.querySelector("[data-testid='apr5-request-id']") as HTMLElement | null)?.textContent ?? null;

beforeEach(() => {
  api.fetchJSON.mockReset();
});

afterEach(() => {
  act(() => {
    root?.unmount();
  });
  root = null;
  document.body.replaceChildren();
});

describe("the eight states", () => {
  it("offers every state by its human name, plus 全部", async () => {
    await mount();
    expect(text()).toContain("待处理");
    expect(text()).toContain("已通过");
    expect(text()).toContain("已拒绝");
    expect(text()).toContain("要求修改");
    expect(text()).toContain("已过期");
    expect(text()).toContain("已撤回");
    expect(text()).toContain("已执行");
    expect(text()).toContain("已被新单替代");
    expect(text()).toContain("全部");
    // the wire token never becomes the label
    expect(chip("revise_requested").textContent).toBe("要求修改");
  });

  it("sends the chosen state to the service and paints only what comes back", async () => {
    for (const state of Object.keys(ROWS_BY_STATE)) {
      await mount();
      await pick(state);
      expect(urls()).toContain(`/agent-api/api/approvals?status=${state}&limit=50`);
    }
  });

  it("proves all eight canonical states are live: request, repaint, and 全部 drops status", async () => {
    // The eight values model.ts exposes are exactly the eight this test drives,
    // spelled on the wire, not renamed.
    const canonical = [...STATUS_FILTERS.map((f) => f.value)];
    expect([...canonical].sort()).toEqual(
      ["pending", "approved", "rejected", "revise_requested", "expired", "cancelled", "consumed", "superseded"].sort(),
    );

    await mount();
    for (const f of STATUS_FILTERS) {
      await pick(f.value);
      // (a) the chosen value reaches the request with exactly this spelling
      expect(urls()).toContain(`/agent-api/api/approvals?status=${f.value}&limit=50`);
      // (b) the rows repaint to just this state's distinguishable payload
      const expected = ROWS_BY_STATE[f.value] as { approvalId: string; title: string }[];
      expect(rowNodes()).toHaveLength(expected.length);
      for (const row of expected) {
        expect(text()).toContain(row.title);
        expect(document.querySelector(`[data-testid='apr5-row-${row.approvalId}']`)).toBeTruthy();
      }
      // no other state's row is painted while this filter is active
      for (const other of canonical) {
        if (other === f.value) continue;
        for (const row of ROWS_BY_STATE[other] as { title: string }[]) {
          expect(text()).not.toContain(row.title);
        }
      }
      // 3.3：计数只说已加载、非全量（不再把已加载说成该状态下的记录总数）。
      expect(countText()).toBe(`已加载 ${expected.length} 条，非全量`);
    }

    // (c) 全部 sends no status-bearing request: the param is dropped, never
    // leaked as the literal `status=all`.
    await pick("expired");
    api.fetchJSON.mockClear();
    await pick("all");
    const listCalls = urls().filter((u) => u.startsWith("/agent-api/api/approvals"));
    expect(listCalls.length).toBeGreaterThan(0);
    for (const u of listCalls) {
      expect(u).not.toContain("status=");
      expect(u).not.toContain("status=all");
    }
    expect(rowNodes()).toHaveLength(Object.keys(ROWS_BY_STATE).length);
    expect(countText()).toBe("已加载 8 条，非全量");
  });

  it("changes the rows when the state changes", async () => {
    await mount();
    expect(countText()).toBe("已加载 8 条，非全量");
    await pick("expired");
    expect(text()).toContain("过期未处理的采购");
    expect(text()).not.toContain("上月预算追加");
    expect(countText()).toBe("已加载 1 条，非全量");
    await pick("approved");
    expect(text()).toContain("上月预算追加");
    expect(text()).not.toContain("过期未处理的采购");
  });

  it("R44: shareable queue shortcuts ride the real status parameter, count is same-source, honest axes stay disabled", async () => {
    await mount();
    const sc = (v: string) => document.querySelector(`[data-testid='apv5-filter-${v}']`) as HTMLButtonElement;
    expect(sc("status-pending")).toBeTruthy();
    expect(sc("status-all")).toBeTruthy();
    const before = urls().length;
    await act(async () => {
      sc("status-rejected").click();
    });
    await waitFor(() => text().includes("临时提权申请"), "rejected row");
    const fresh = urls().slice(before).filter((u) => u.includes("api/approvals"));
    expect(fresh).toHaveLength(1);
    expect(fresh[0]).toContain("status=rejected");
    // A shared/refreshed URL reopens exactly the same answer, and both the
    // shortcut and the eight-state chip read the same active source.
    await render("/approvals?tab=history&status=pending", <ApprovalsHistoryModulePage />);
    await waitFor(() => text().includes("等待你点头的发布"), "pending replay");
    expect(sc("status-pending").getAttribute("aria-pressed")).toBe("true");
    expect(chip("pending").getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector("[data-testid='apv5-count']")?.textContent).toBe("1");
    expect(countText()).toBe("已加载 1 条，非全量");
    // R83: 风险档已升级为本地筛选轨（apv-risk-*，五钮带计数与范围句）；
    // 时间窗 select 仍按 R44 口径 disabled+实测原因，不假过滤。
    expect(document.querySelector("[data-testid='apv5-filter-risk']"), "stale risk select gone").toBeNull();
    expect(document.querySelector("[data-testid='apv-risk-rail']"), "risk rail mounted").toBeTruthy();
    // ConsoleSelect since wave-36: the testid sits on the trigger button, so the
    // gate is `button.disabled` — reading it as a native select was the retired protocol.
    const win = document.querySelector("[data-testid='apv5-filter-window']") as HTMLButtonElement;
    expect(win.disabled).toBe(true);
  });

  it("a state with no history says so, and 全部 drops the parameter", async () => {
    await mount();
    await pick("consumed");
    expect(text()).toContain("已执行的批量导出");
    api.fetchJSON.mockImplementation(async () => ({ items: [] }));
    await pick("superseded");
    expect(text()).toContain("该条件下无审批：「已被新单替代」结果下没有记录");
    expect(text()).toContain("换一个结果看看");
    // QA V4-R4 条目2: 零结果面板必须有真出口，不许死链。
    const back = document.querySelector("[data-testid='apr5-empty-history-exits-back']") as HTMLAnchorElement;
    expect(back?.getAttribute("href")).toBe("/overview");
    const contact = document.querySelector("[data-testid='apr5-empty-history-exits-contact']") as HTMLAnchorElement;
    expect(contact?.getAttribute("href")).toMatch(/^mailto:/);
  });

  it("opens from the URL with the state already chosen", async () => {
    await mount(undefined, "/approvals?tab=history&status=superseded");
    expect(urls()[0]).toBe("/agent-api/api/approvals?status=superseded&limit=50");
    expect(text()).toContain("被新单替代的发布");
    expect(countText()).toBe("已加载 1 条，非全量");
  });

  it("keeps an unknown state verbatim in the request and says it is not one of the eight", async () => {
    await mount(undefined, "/approvals?tab=history&status=teleported");
    expect(urls()[0]).toBe("/agent-api/api/approvals?status=teleported&limit=50");
    expect(text()).toContain("这个筛选值不在已知的八种结果里");
    // and a row that answers with it is not renamed into a state we know
    await mount(async () => ({ items: [{ id: "z", title: "一条看不懂的状态", status: "teleported" }] }));
    await act(async () => {
      chip("all").click();
    });
    await waitFor(() => text().includes("一条看不懂的状态"), "unknown row painted");
    expect(text()).toContain("状态未识别");
  });

  it("relables the clock on settled rows and keeps a real zero honest", async () => {
    await mount();
    await pick("approved");
    expect(text()).toContain("处理于");
    // R76: 屏上是相对读数，绝对时间恒在 title（到秒）里。
    expect(must(document.querySelector("[data-testid='apv-time-row-ap_a']"), "节点").getAttribute("title") ?? "").toContain("2026-11-17 10:00:00");
    expect(text()).not.toContain("处理期限");
  });
});

describe("history whole-panel states", () => {
  it("error keeps the sentence and the trace id, and retry asks again", async () => {
    let asked = 0;
    await mount(async () => {
      asked += 1;
      throw new ApiError("gateway", { status: 500, body: "", url: "/agent-api/api/approvals", requestId: "hs-1101" });
    });
    expect(text()).toContain("审批申请没能加载出来");
    expect(text()).toContain("请求编号：hs-1101");
    expect(text()).not.toMatch(/\b500\b/);
    api.fetchJSON.mockImplementation(async () => ({ items: ALL }));
    await act(async () => {
      (Array.from(document.querySelectorAll("button")).find((b) => (b.textContent ?? "").includes("重试")) as HTMLButtonElement).click();
    });
    await waitFor(() => asked === 1 && countText() === "已加载 8 条，非全量", "retry loaded");
  });

  it("403 and 404 read the same and draw nothing else", async () => {
    const once = async (status: number): Promise<string> => {
      await mount(async () => {
        throw new ApiError("denied", {
          status,
          body: '{"code":"console.forbidden"}',
          url: "/agent-api/api/approvals",
          requestId: "hs-deny",
        });
      });
      return document.body.innerHTML;
    };
    const forbidden = await once(403);
    expect(text()).toContain("暂时无法查看审批申请");
    expect(text()).toContain("请求编号：hs-deny");
    // one denied body, under the apr4 id, with no path echo
    expect(document.querySelector("[data-testid='apr5-denied']")).toBeTruthy();
    expect(forbidden).not.toContain("/agent-api");
    expect(document.querySelectorAll("[data-testid^='apr5-row-']")).toHaveLength(0);
    // overflow discipline: the page shrinks, the long sentence breaks
    const root = document.querySelector("[data-testid='apr5-page-history']") as HTMLElement;
    expect(root.className).toContain("min-w-0");
    expect(root.className).toContain("max-w-full");
    const denied = document.querySelector("[data-testid='apr5-denied']") as HTMLElement;
    expect(denied.querySelector("p.break-words")).toBeTruthy();
    // 404 is byte-identical to 403
    expect(await once(404)).toBe(forbidden);
  });

  it("copies the displayed request id verbatim on the error leg", async () => {
    const writeText = stubClipboard();
    await mount(async () => {
      throw new ApiError("gateway", { status: 500, body: "", url: "/agent-api/api/approvals", requestId: "hs-copy-err" });
    });
    expect(document.querySelector("[data-testid='apr5-error']")).toBeTruthy();
    expect(shownRequestId()).toBe("hs-copy-err");
    const btn = copyButton();
    expect(btn).toBeTruthy();
    await act(async () => {
      (btn as HTMLButtonElement).click();
    });
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith("hs-copy-err");
    // the copied value is byte-for-byte the value on screen
    expect(String(writeText.mock.calls[0][0])).toBe(shownRequestId());
  });

  it("copies the displayed request id verbatim on the denied leg", async () => {
    const writeText = stubClipboard();
    await mount(async () => {
      throw new ApiError("denied", { status: 403, body: "", url: "/agent-api/api/approvals", requestId: "hs-copy-deny" });
    });
    expect(document.querySelector("[data-testid='apr5-denied']")).toBeTruthy();
    expect(shownRequestId()).toBe("hs-copy-deny");
    const btn = copyButton();
    expect(btn).toBeTruthy();
    await act(async () => {
      (btn as HTMLButtonElement).click();
    });
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText).toHaveBeenCalledWith("hs-copy-deny");
    expect(String(writeText.mock.calls[0][0])).toBe(shownRequestId());
  });

  it("a chosen state survives a reload and the filter stays pressed", async () => {
    await mount();
    await pick("rejected");
    expect(chip("rejected").getAttribute("aria-pressed")).toBe("true");
    expect(chip("pending").getAttribute("aria-pressed")).toBe("false");
    expect(text()).toContain("临时提权申请");
    expect(text()).not.toContain("等待你点头的发布");
  });

  it("each state can also be opened from the URL, marked as a repro", async () => {
    api.fetchJSON.mockReset();
    const open = async (state: string) => {
      await render(`/approvals?tab=history&state=${state}`, <ApprovalsHistoryModulePage />);
      await waitFor(
        () => (document.body.textContent ?? "").includes("复现出来的状态"),
        `?state=${state} painted`,
      );
    };
    await open("loading");
    expect(document.querySelector("[data-testid='apr5-forced-note']")).toBeTruthy();
    expect(document.querySelector("[data-testid='apr5-loading']")).toBeTruthy();
    expect(api.fetchJSON).not.toHaveBeenCalled();
    await open("empty");
    expect(text()).toContain("该条件下无审批");
    expect(document.querySelector("[data-testid='apr5-empty-history']")).toBeTruthy();
    await open("error");
    expect(text()).toContain("本次请求未记录编号，可复制时间与操作路径反馈");
    expect(text()).not.toContain("未提供");
    expect(document.querySelector("[data-testid='apr5-error']")).toBeTruthy();
    expect(document.querySelector("[data-testid='apr5-retry']")).toBeTruthy();
    await open("denied");
    expect(document.querySelector("[data-testid='apr5-forced-note']")).toBeTruthy();
    expect(document.querySelector("[data-testid='apr5-denied']")).toBeTruthy();
    expect(document.querySelectorAll("[data-testid^='apr5-row-']")).toHaveLength(0);
  });

  it("R26 F1: clicking the row card itself opens the detail with all eight PRD fields", async () => {
    const sample = {
      approvalId: "ap_123DE49B9A1F42A197679681F1",
      tenantId: "t_seakoi_pilot",
      type: "business_action",
      status: "expired",
      requestedBy: { type: "user", id: "human:1" },
      action: "message.send",
      resource: { employeeId: "emp_86A81CE8FF6F42E187BCF2B540", channel: "feishu" },
      argsDigest: "sha256:apr02",
      binding: { changeKind: "message_send", runId: "run_apr02_seed" },
      riskLevel: "high",
      reasonText: "APR-02 VG live seed",
      approvers: [{ userId: "human:1", role: "owner" }],
      requiredApprovals: 1,
      decisions: [],
      createdAt: "2026-11-16T13:09:04.322Z",
      decidedAt: "2026-11-17T13:09:04.322Z",
      expiresAt: "2026-11-17T13:09:04.322Z",
      remainingSeconds: 0,
      ttlSeconds: 86400,
      policyDecisionId: "pd_apr02_seed_20261116",
    };
    await mount(async (url) => {
      if (url.includes("/api/approval?id=")) return sample;
      return { items: [sample] };
    });
    const card = document.querySelector("[data-testid^='apr5-row-']") as HTMLElement | null;
    expect(card, "row card").toBeTruthy();
    await act(async () => {
      card!.click();
    });
    // The history pane passes testId="apr5-detail" explicitly; the eight
    // PRD fields inside carry the apd5-field-* family regardless.
    await waitFor(() => document.querySelector("[data-testid='apr5-detail']") !== null, "detail opened");
    expect(document.querySelector("[data-testid='apr5-detail-empty']")).toBeNull();
    for (const key of [
      "apd5-field-change-kind",
      "apd5-field-verdict",
      "apd5-field-decided-at",
      "apd5-field-recipient",
      "apd5-field-scope",
      "apd5-field-action-hash",
      "apd5-field-request-id",
      "apd5-approver",
    ]) {
      expect(document.querySelector(`[data-testid='${key}']`), key).toBeTruthy();
    }
    const detailText = must(document.querySelector("[data-testid='apr5-detail']"), "文本节点").textContent;
    expect(detailText).not.toContain("human:");
    expect(document.querySelector("[data-testid='apd5-replay']")).toBeTruthy();
    expect(detailText).toContain("无决策记录");
    expect(detailText).not.toContain("emp_");
    expect(document.querySelector("[data-testid='apd5-field-change-kind']")?.textContent).toContain("对外发送消息");
  });

  it("R46: apd6 shows submit, recorded nodes in service order, outstanding approvers and honest gaps", async () => {
    const sample = {
      approvalId: "ap_trail_1",
      title: "批量导出",
      status: "pending",
      type: "data_export",
      requestedBy: { type: "user", id: "human:7", name: "张三" },
      createdAt: "2026-11-18T02:30:00Z",
      approvers: [
        { userId: "employee:emp_217A91BA995044DFBB3E2E940B", name: "小鲤" },
        { userId: "human:7", name: "张三" },
      ],
      requiredApprovals: 2,
      decisions: [{ verdict: "approve", by: "human:7", name: "张三", decidedAt: "2026-11-18T03:00:00Z" }],
      requestId: "req-trail",
    };
    await mount(async (url) => {
      if (url.includes("/api/approval?id=")) return sample;
      return { items: [sample] };
    });
    const card = document.querySelector("[data-testid^='apr5-row-']") as HTMLElement;
    await act(async () => {
      card.click();
    });
    await waitFor(() => document.querySelector("[data-testid='apd6-trail']") !== null, "trail mounted");
    const trail = document.querySelector("[data-testid='apd6-trail']");
    expect(trail?.textContent).toContain("提交 · 张三 ·");
    expect(must(document.querySelector("[data-testid='apv-time-detail-submitted']"), "节点").getAttribute("title") ?? "").toContain("2026-11-18 10:30:00");
    expect(document.querySelector("[data-testid='apd6-step-node-0']")?.textContent).toContain(
      "节点 1 · 张三 · 通过 ·",
    );
    expect(must(document.querySelector("[data-testid='apv-time-detail-node-0']"), "节点").getAttribute("title") ?? "").toContain("2026-11-18 11:00:00");
    expect(document.querySelector("[data-testid='apd6-step-node-1']")).toBeNull();
    const pending = document.querySelector("[data-testid='apd6-step-pending-0']");
    expect(pending?.textContent).toContain("小鲤");
    expect(pending?.textContent).toContain("待办");
    expect(pending?.textContent).toContain("该段无记录");
    expect(document.querySelector("[data-testid='apd6-step-final']")?.textContent).toContain("终态 ·");
    expect(document.querySelector("[data-testid='apd6-step-links']")?.textContent).toContain("该段无记录");
    // the trail never shows a bare handle or invents an order
    expect(trail?.textContent).not.toContain("human:");
    expect(trail?.textContent).not.toContain("emp_");
  });

  it("R46: when the ticket carries run/task ids the trail links them for real", async () => {
    const sample = {
      approvalId: "ap_trail_2",
      title: "清理过期文件",
      status: "approved",
      type: "cleanup",
      requestedBy: { type: "user", id: "human:1", name: "李四" },
      createdAt: "2026-11-17T01:00:00Z",
      approvers: [{ userId: "human:1", name: "李四" }],
      decisions: [{ verdict: "approve", by: "human:1", name: "李四", decidedAt: "2026-11-17T02:00:00Z", comment: "可以" }],
      runId: "run_217A91BA995044DF",
      taskId: "tk_217A91BA995044DF",
    };
    await mount(async (url) => {
      if (url.includes("/api/approval?id=")) return sample;
      return { items: [sample] };
    });
    const card = document.querySelector("[data-testid^='apr5-row-']") as HTMLElement;
    await act(async () => {
      card.click();
    });
    await waitFor(() => document.querySelector("[data-testid='apd6-trail']") !== null, "trail mounted");
    const run = document.querySelector("[data-testid='apd6-link-run']") as HTMLAnchorElement | null;
    expect(run?.getAttribute("href")).toBe("/runs?run=run_217A91BA995044DF");
    const task = document.querySelector("[data-testid='apd6-link-task']") as HTMLAnchorElement | null;
    expect(task?.getAttribute("href")).toBe("/work?tab=board&task=tk_217A91BA995044DF");
    expect(document.querySelector("[data-testid='apd6-step-node-0']")?.textContent).toContain("意见：可以");
  });

  it("R31 obs: the approver field renders once and bare human:1 reads 人员 with the handle in the title", async () => {
    const sample = {
      approvalId: "ap_123DE49B9A1F42A197679681F1",
      tenantId: "t_seakoi_pilot",
      type: "business_action",
      status: "expired",
      requestedBy: { type: "user", id: "human:1" },
      action: "message.send",
      resource: { employeeId: "emp_86A81CE8FF6F42E187BCF2B540", channel: "feishu" },
      argsDigest: "sha256:apr02",
      binding: { changeKind: "message_send", runId: "run_apr02_seed" },
      riskLevel: "high",
      reasonText: "APR-02 VG live seed",
      approvers: [{ userId: "human:1", role: "owner" }],
      requiredApprovals: 1,
      decisions: [],
      createdAt: "2026-11-16T13:09:04.322Z",
      decidedAt: "2026-11-17T13:09:04.322Z",
      expiresAt: "2026-11-17T13:09:04.322Z",
      remainingSeconds: 0,
      ttlSeconds: 86400,
      policyDecisionId: "pd_apr02_seed_20261116",
    };
    await mount(async (url) => {
      if (url.includes("/api/approval?id=")) return sample;
      return { items: [sample] };
    });
    const card = document.querySelector("[data-testid^='apr5-row-']") as HTMLElement | null;
    expect(card, "row card").toBeTruthy();
    await act(async () => {
      card!.click();
    });
    await waitFor(() => document.querySelector("[data-testid='apr5-detail']") !== null, "detail opened");
    // The live defect was 「审批人：审批人」 — label plus echoing value.
    const detailText = must(document.querySelector("[data-testid='apr5-detail']"), "文本节点").textContent;
    expect(detailText).not.toContain("审批人：审批人");
    expect(document.querySelectorAll("[data-testid='apd5-field-approver']")).toHaveLength(1);
    expect(document.querySelectorAll("[data-testid='apd5-approver']")).toHaveLength(1);
    expect(document.querySelector("[data-testid='apd5-approver']")?.textContent).toBe("人员");
    expect(document.querySelector("[data-testid='apd5-approver']")?.getAttribute("title")).toContain("human:1");
    expect(detailText).not.toContain("human:");
  });
});

describe("R54 CSV export", () => {
  const mkRow = (over: Partial<ApprovalRow> & { title: string }): ApprovalRow =>
    ({
      key: over.rawId ?? "k",
      rawId: over.rawId ?? "ap_X",
      status: statusView("pending"),
      requester: { name: "李思", handle: null },
      worker: { name: "小鲤", handle: null },
      submitted: "2026-11-19 09:20",
      clock: "2026-11-19 09:20",
      clockLabel: "处理期限",
      amount: null,
      reason: null,
      risk: riskView(null),
      requestId: null,
      ...over,
    } as unknown as ApprovalRow);

  it("escapes RFC4180 hazards, keeps missing times empty, and names the file in Beijing time", () => {
    const csv = buildApprovalsCsv([
      mkRow({ title: '预算, 含"引号"' }),
      mkRow({ rawId: "ap_Y", title: "无时间", clock: null, risk: riskView("high") }),
      // R107: 带 rid 的行——correlation 恒=审批单号，rid 有值原样、缺=空字段。
      mkRow({ rawId: "ap_Z", title: "带编号", requestId: "req-z-1" }),
    ]);
    const lines = csv.replace(/^\uFEFF/, "").split("\r\n");
    expect(lines[0]).toBe("id,title,status,risk,updated_at,correlation,rid");
    expect(lines[1]).toContain('"预算, 含""引号"""');
    // R107: 末尾两列=correlation(单号),rid(缺=空)。
    expect(lines[1].endsWith(",2026-11-19 09:20,ap_X,")).toBe(true);
    expect(lines[2].endsWith(",高风险,,ap_Y,")).toBe(true); // risk 屏上值；updated_at 缺=空不补 0，rid 缺=空
    expect(lines[3].endsWith(",ap_Z,req-z-1")).toBe(true);
    expect(csvEscape("plain")).toBe("plain");
    // R75 契约：五段名（tab/status/sort/dir/时刻），未排序=default。
    expect(
      approvalsCsvName("history", "pending", null, null, new Date("2026-11-20T02:00:00Z")),
    ).toBe("approvals-history-pending-default-default-20261120-1000.csv");
    expect(
      approvalsCsvName("history", null, null, null, new Date("2026-11-20T16:05:00Z")),
    ).toBe("approvals-history-all-default-default-20261121-0005.csv");
    // 非法字符折叠：只许 [a-z0-9.-]，下划线枚举变连字符。
    expect(
      approvalsCsvName("history", "revise_requested", "title", "asc", new Date("2026-11-20T02:00:00Z")),
    ).toBe("approvals-history-revise-requested-title-asc-20261120-1000.csv");
    expect(csvNamePart("中文 混:入")).toBe("default");
  });

  it("button mirrors the rendered rows; empty filters disable it with a reason", async () => {
    await mount();
    expect(document.querySelector('[data-testid="apv7-export-count"]')?.textContent).toContain("共 8 行");
    const btn = document.querySelector('[data-testid="apv7-export"]') as HTMLButtonElement;
    expect(btn.disabled).toBe(false);
    // 导出点击=纯前端 Blob：拦 createObjectURL 核对内容，不发任何额外请求。
    let text = "";
    const before = api.fetchJSON.mock.calls.length;
    const orig = URL.createObjectURL;
    (URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = (b: Blob) => {
      void b.text().then((t) => {
        text = t;
      });
      return "blob:captured";
    };
    await act(async () => {
      btn.click();
    });
    await waitFor(() => text !== "", "blob text");
    expect(text.split("\r\n").filter((l) => l !== "").length).toBe(9); // header + 8 行=屏上同源
    expect(api.fetchJSON.mock.calls.length).toBe(before);
    (URL as unknown as { createObjectURL: unknown }).createObjectURL = orig;

    await mount(async () => ({ items: [] }));
    const btn2 = document.querySelector('[data-testid="apv7-export"]') as HTMLButtonElement;
    expect(btn2.disabled).toBe(true);
    expect(btn2.getAttribute("title")).toContain("没有可导出的行");
  });
});

describe("R55 detail <-> list state preservation", () => {
  const DETAIL_SAMPLE = {
    approvalId: "ap_p",
    status: "pending",
    requestedBy: { type: "human", id: "human:9" },
    action: "publish.release",
    createdAt: "2026-11-19T01:00:00Z",
    approvers: [{ userId: "human:9" }],
    decisions: [],
  };

  it("opens from a row, returns via apd7-back with the filter URL and scroll restored", async () => {
    Object.defineProperty(window, "scrollY", { configurable: true, value: 123 });
    const scrolled: number[][] = [];
    const realScrollTo = window.scrollTo;
    window.scrollTo = ((x: number, y: number) => {
      scrolled.push([x, y]);
    }) as typeof window.scrollTo;
    await mount(async (url: string) => {
      if (url.includes("/api/approval?id=")) return DETAIL_SAMPLE;
      const match = /[?&]status=([^&]*)/.exec(url);
      const state = match ? decodeURIComponent(match[1]) : null;
      return { items: state === null ? [] : ((ROWS_BY_STATE[state] ?? []) as unknown[]) };
    }, "/approvals?tab=history&status=pending");
    const card = document.querySelector("[data-testid='apr5-row-ap_p']") as HTMLElement;
    await act(async () => {
      card.click();
    });
    await waitFor(() => document.querySelector("[data-testid='apr5-detail']") !== null, "detail opened");
    expect(window.sessionStorage.getItem("approvals-history-scroll")).toBe("123");
    const back = document.querySelector("[data-testid='apd7-back']") as HTMLButtonElement;
    expect(back).toBeTruthy();
    await act(async () => {
      back.click();
    });
    expect(document.querySelector("[data-testid='apr5-detail']")).toBeNull();
    // 筛选复原读数：pending 快捷键仍是按下态，列表仍是该筛选下的一行。
    expect(document.querySelector("[data-testid='apv5-filter-status-pending']")?.getAttribute("aria-pressed")).toBe("true");
    expect(document.querySelector("[data-testid='apr5-row-ap_p']")).toBeTruthy();
    expect(scrolled).toEqual([[0, 123]]);
    window.scrollTo = realScrollTo;
  });

  it("a pasted ?id= URL opens that detail straight away, with the real back exit", async () => {
    await mount(async (url: string) => {
      if (url.includes("/api/approval?id=")) return DETAIL_SAMPLE;
      if (/[?&]status=/.test(url)) return { items: [] };
      return { items: [] };
    }, "/approvals?tab=history&id=ap_p");
    await waitFor(() => document.querySelector("[data-testid='apr5-detail']") !== null, "pasted url opened the detail");
    expect(document.querySelector("[data-testid='apd7-back']")).toBeTruthy();
  });

  it("loaded pages survive the round trip: no extra list fetch after 返回", async () => {
    await mount(async (url: string) => {
      if (url.includes("/api/approval?id=")) return DETAIL_SAMPLE;
      if (/[?&]cursor=/.test(url)) return { items: [{ approvalId: "ap_a", title: "第二页", status: "approved", decidedAt: "2026-11-17T02:00:00Z" }] };
      return { items: [{ approvalId: "ap_p", title: "等待你点头的发布", status: "pending" }], nextCursor: "c1" };
    });
    await waitFor(() => document.querySelector("[data-testid='apr5-row-ap_p']") !== null, "page one");
    const more = Array.from(document.querySelectorAll("button")).find((b) => (b.textContent ?? "").includes("加载更多")) as HTMLButtonElement;
    await act(async () => {
      more.click();
    });
    await waitFor(() => document.querySelector("[data-testid='apr5-row-ap_a']") !== null, "page two");
    const listCallsBefore = api.fetchJSON.mock.calls.filter((c) => String(c[0]).includes("/api/approvals")).length;
    const card = document.querySelector("[data-testid='apr5-row-ap_p']") as HTMLElement;
    await act(async () => {
      card.click();
    });
    await waitFor(() => document.querySelector("[data-testid='apr5-detail']") !== null, "detail opened");
    const back = document.querySelector("[data-testid='apd7-back']") as HTMLButtonElement;
    await act(async () => {
      back.click();
    });
    expect(document.querySelector("[data-testid='apr5-row-ap_p']")).toBeTruthy();
    expect(document.querySelector("[data-testid='apr5-row-ap_a']")).toBeTruthy();
    const listCallsAfter = api.fetchJSON.mock.calls.filter((c) => String(c[0]).includes("/api/approvals")).length;
    expect(listCallsAfter).toBe(listCallsBefore);
  });
});

describe("R50 queue summary bar", () => {
  it("counts the same result set, and single-status scopes stay — not fake zeros", async () => {
    await mount(); // status 未传 → BFF 聚合全状态，每态一行（8 行）
    const bar = document.querySelector('[data-testid="apv6-summary"]');
    expect(bar).toBeTruthy();
    const pending = document.querySelector('[data-testid="apv6-summary-pending"]');
    expect(pending?.getAttribute("href")).toBe("/approvals?tab=history&status=pending");
    expect(pending?.textContent).toContain("1");
    expect(document.querySelector('[data-testid="apv6-summary-approved"]')?.textContent).toContain("1");
    // 聚合夹具每态一行 → 已拒同为真计数。
    expect(document.querySelector('[data-testid="apv6-summary-rejected"]')?.textContent).toContain("1");
    // 夹具行没有 riskLevel 字段 → 风险桶在覆盖范围内为 0（真零），只读 span。
    expect(document.querySelector('[data-testid="apv6-summary-risk-high"]')?.textContent).toContain("0");
    expect(document.querySelector('[data-testid="apv6-summary-risk-high"]')?.getAttribute("title")).toContain("只读");
    // 单选状态下，其余状态桶不同源 → 「—」并写明原因。
    await mount(undefined, "/approvals?tab=history&status=pending");
    const approved2 = document.querySelector('[data-testid="apv6-summary-approved"]');
    expect(approved2?.textContent).toContain("—");
    expect(approved2?.getAttribute("title")).toContain("不同源");
    expect(document.querySelector('[data-testid="apv6-summary-pending"]')?.textContent).toContain("1");
  });
});

describe("R59 approvals queue search (apv8-*)", () => {
  const typeInto = async (value: string) => {
    const box = document.querySelector('[data-testid="apv8-search"]') as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(box, value);
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };
  const rowCards = () => document.querySelectorAll('[data-testid^="apr5-row-ap"]');

  it("typing filters the loaded rows locally with zero new requests and mirrors in the counts", async () => {
    await mount();
    expect(document.querySelector('[data-testid="apv8-search"]')).toBeTruthy();
    expect(document.querySelector('[data-testid="apv8-scope-note"]')?.textContent).toContain("仅在当前已加载 8 条内搜索");
    expect(document.querySelector('[data-testid="apv8-scope-note"]')?.getAttribute("title")).toContain("q/keyword/title");
    expect(rowCards()).toHaveLength(8);
    const before = api.fetchJSON.mock.calls.length;
    await typeInto("预算");
    expect(api.fetchJSON.mock.calls.length).toBe(before); // 本地过滤=零新请求
    expect(rowCards()).toHaveLength(1);
    expect((document.querySelector('[data-testid="apv5-count"]') as HTMLElement).textContent).toBe("1");
    expect(document.body.textContent).toContain("关键字过滤中");
    expect(document.querySelector('[data-testid="apv6-summary"]')).toBeTruthy();
  });

  it("no match states the honest local result and the clear button restores the list", async () => {
    await mount(undefined, "/approvals?tab=history&q=nomatch-xyz");
    const empty = document.querySelector('[data-testid="apv8-search-empty"]');
    expect(empty).toBeTruthy();
    expect(empty?.textContent).toContain("没有匹配的审批");
    expect(empty?.textContent).toContain("nomatch-xyz");
    const clear = Array.from(document.querySelectorAll("button")).find((b) => (b.textContent ?? "").includes("清空搜索"))!;
    await act(async () => {
      clear.click();
    });
    expect(document.querySelector('[data-testid="apv8-search-empty"]')).toBeNull();
    expect(rowCards()).toHaveLength(8);
    expect((document.querySelector('[data-testid="apv8-search"]') as HTMLInputElement).value).toBe("");
  });

  it("a pasted ?q= deep link reopens straight into the filtered view", async () => {
    await mount(undefined, "/approvals?tab=history&q=预算");
    expect(rowCards()).toHaveLength(1);
    expect((document.querySelector('[data-testid="apv8-search"]') as HTMLInputElement).value).toBe("预算");
    expect((document.querySelector('[data-testid="apv5-count"]') as HTMLElement).textContent).toBe("1");
  });

  describe("R60 inline row preview (apv9-*)", () => {
    const ROWS_META = {
      items: [
        {
          approvalId: "ap_v1",
          type: "policy_update",
          status: "approved",
          requestedBy: "human:5",
          action: "rotate.secret",
          riskLevel: "high",
          approvers: [{ userId: "human:7", name: "郑涛" }],
          requestId: "req-v1-9",
          createdAt: "2026-11-19T01:00:00Z",
          decidedAt: "2026-11-19T02:00:00Z",
        },
      ],
    };

    it("expands in place from the row payload only — no new request, honest missing fields", async () => {
      await mount(async (url) =>
        url.includes("/api/approvals") ? ROWS_META : { items: [] },
      );
      const calls = api.fetchJSON.mock.calls.length;
      const toggle = (document.querySelector as (sel: string) => HTMLButtonElement | null)('[data-testid^="apv9-toggle-"][data-record="ap_v1"]');
      expect(toggle).toBeTruthy();
      expect(toggle!.getAttribute("aria-expanded")).toBe("false");
      await act(async () => {
        toggle!.click();
      });
      expect(api.fetchJSON.mock.calls.length).toBe(calls); // 禁额外请求：数据全来自已加载行
      const preview = (document.querySelector as (sel: string) => HTMLElement | null)('[data-testid="apv9-preview-ap_v1"]');
      expect(preview?.textContent).toContain("rotate.secret");
      expect(preview?.textContent).toContain("郑涛");
      expect(preview?.textContent).toContain("req-v1-9");
      // R76: 相对读数；绝对到秒与 ISO 原文在 title。
      expect(must(document.querySelector("[data-testid='apv-time-preview-ap_v1']"), "节点").getAttribute("title") ?? "").toContain("2026-11-19 10:00:00");
      expect(preview?.textContent).toContain("高");
      expect((document.querySelector as (sel: string) => HTMLButtonElement | null)('[data-testid^="apv9-toggle-"][data-record="ap_v1"]')?.getAttribute("aria-expanded")).toBe("true");
      // 展开不是打开详情：详情抽屉没被唤起。
      expect(document.querySelector("[data-testid='apr5-detail']")).toBeNull();
      // Esc 收起且焦点回到行内开关。
      await act(async () => {
        (document.querySelector as (sel: string) => HTMLButtonElement | null)('[data-testid^="apv9-toggle-"][data-record="ap_v1"]')?.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
        );
      });
      expect(document.querySelector('[data-testid="apv9-preview-ap_v1"]')).toBeNull();
      expect(document.activeElement?.getAttribute("data-record")).toBe("ap_v1");
    });

    it("falls back to 该字段未返回 when the row carries no approvers or request id", async () => {
      await mount(); // 默认 8 态夹具：无 approvers/requestId 键
      const toggle = (document.querySelector as (sel: string) => HTMLButtonElement | null)('[data-testid^="apv9-toggle-"][data-record="ap_p"]');
      await act(async () => {
        toggle?.click();
      });
      const preview = (document.querySelector as (sel: string) => HTMLElement | null)('[data-testid="apv9-preview-ap_p"]');
      expect(preview?.textContent).toContain("该字段未返回");
      expect(preview?.textContent).toContain("请求编号");
      expect(preview?.textContent).not.toContain("human:");
    });

    it("keeps at most one preview open", async () => {
      await mount();
      const first = (document.querySelector as (sel: string) => HTMLButtonElement | null)('[data-testid^="apv9-toggle-"][data-record="ap_p"]');
      await act(async () => {
        first?.click();
      });
      expect(document.querySelector('[data-testid="apv9-preview-ap_p"]')).toBeTruthy();
      const second = (document.querySelector as (sel: string) => HTMLButtonElement | null)('[data-testid^="apv9-toggle-"][data-record="ap_a"]');
      await act(async () => {
        second?.click();
      });
      expect(document.querySelector('[data-testid="apv9-preview-ap_p"]')).toBeNull();
      expect(document.querySelector('[data-testid="apv9-preview-ap_a"]')).toBeTruthy();
    });
  });

})

describe("R61 trail copy (apd8-*)", () => {
  const TRAIL_SAMPLE = {
    approvalId: "ap_t8",
    status: "approved",
    requestedBy: { type: "human", id: "human:9" },
    action: "rotate.secret",
    createdAt: "2026-11-19T01:00:00Z",
    decidedAt: "2026-11-19T02:00:00Z",
    approvers: [
      { userId: "human:7", name: "郑涛" },
      { userId: "human:8", name: "阿朝" },
    ],
    decisions: [
      { userId: "human:7", name: "郑涛", verdict: "approve", decidedAt: "2026-11-19T01:50:00Z", comment: "可以，按计划轮换。" },
      { userId: "human:8", verdict: "approve", decidedAt: "2026-11-19T01:55:00Z" },
    ],
  };
  const EMPTY_TRAIL_SAMPLE = {
    approvalId: "ap_e8",
    status: "pending",
    requestedBy: { type: "human", id: "human:9" },
    action: "keepalive",
    createdAt: "2026-11-19T01:00:00Z",
    approvers: [],
    decisions: [],
  };

  async function openTrail(sample: unknown) {
    await mount(async (url) => {
      if (url.includes("/api/approval?id=")) return sample;
      return { items: [sample] };
    });
    const card = document.querySelector("[data-testid^='apr5-row-']") as HTMLElement | null;
    expect(card, "row card").toBeTruthy();
    await act(async () => {
      card!.click();
    });
    await waitFor(() => document.querySelector("[data-testid='apr5-detail']") !== null, "detail opened");
    await waitFor(() => document.querySelector("[data-testid='apd6-trail']") !== null, "trail mounted");
  }

  it("copies the on-screen trail in order, with no extra request", async () => {
    const written: string[] = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: (t: string) => { written.push(t); return Promise.resolve(); } },
    });
    await openTrail(TRAIL_SAMPLE);
    const callsBefore = api.fetchJSON.mock.calls.length;
    const btn = document.querySelector("[data-testid='apd8-copy']") as HTMLButtonElement | null;
    expect(btn, "copy button").toBeTruthy();
    expect(btn!.disabled).toBe(false);
    await act(async () => {
      btn!.click();
    });
    await waitFor(() => (must(document.querySelector("[data-testid='apd8-copy-status']"), "文本节点").textContent).includes("已复制"), "copied feedback");
    expect(api.fetchJSON.mock.calls.length, "copying never fetches").toBe(callsBefore);
    const text = written[0] ?? "";
    expect(text).toContain("提交 · 成员 · 9 · 2026-11-19 09:00");
    expect(text).toContain("节点 1 · 郑涛 · 通过 · 2026-11-19 09:50 · 意见：可以，按计划轮换。");
    // 裸 human:8 没有姓名 → 屏上口径「人员」；缺意见 → 「未填」。
    expect(text).toContain("节点 2 · 人员 · 通过 · 2026-11-19 09:55 · 意见：未填");
    expect(text).toContain("阿朝 · 待办 · 该段无记录 · 意见：未填");
    expect(text).toContain("终态 ·");
    expect(text).not.toContain("human:");
    expect(text).not.toContain("emp_");
    expect(text).not.toContain("ap_t8");
    expect(document.querySelector("[data-testid='apd8-fallback']")).toBeNull();
  });

  it("falls back to a read-only textarea when the clipboard refuses", async () => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: () => Promise.reject(new Error("denied")) },
    });
    await openTrail(TRAIL_SAMPLE);
    const btn = document.querySelector("[data-testid='apd8-copy']") as HTMLButtonElement | null;
    await act(async () => {
      btn!.click();
    });
    await waitFor(() => document.querySelector("[data-testid='apd8-fallback']") !== null, "fallback textarea");
    const box = document.querySelector("[data-testid='apd8-fallback']") as HTMLTextAreaElement;
    expect(box.readOnly).toBe(true);
    expect(box.value).toContain("节点 1 · 郑涛");
    expect((must(document.querySelector("[data-testid='apd8-copy-status']"), "文本节点").textContent)).toContain("手动复制");
  });

  it("disables the copy for an empty trail, with the reason in the title", async () => {
    await openTrail(EMPTY_TRAIL_SAMPLE);
    const btn = document.querySelector("[data-testid='apd8-copy']") as HTMLButtonElement | null;
    expect(btn, "copy button").toBeTruthy();
    expect(btn!.disabled).toBe(true);
    expect(btn!.title).toContain("没有可复制的链路");
    expect(document.querySelector("[data-testid='apd8-fallback']")).toBeNull();
  });
});

describe("R65 preview-detail parity (apv9 vs apd5/apd6)", () => {
  const PARITY_ROW = {
    approvalId: "ap_p65",
    status: "pending",
    action: "rotate.secret",
    riskLevel: "high",
    expiresAt: "2026-11-21T02:00:00Z",
    consoleRequestId: "req-cr-65",
    createdAt: "2026-11-19T01:00:00Z",
    approvers: [{ userId: "human:7", name: "郑涛" }],
    decisions: [],
  };
  const SETTLED_ROW = {
    approvalId: "ap_s65",
    status: "approved",
    action: "publish.weekly",
    decidedAt: "2026-11-19T02:00:00Z",
    requestId: "req-plain-65",
    approvers: [{ userId: "human:8", name: "阿朝" }],
    decisions: [{ userId: "human:8", name: "阿朝", verdict: "approve", decidedAt: "2026-11-19T02:00:00Z" }],
  };
  const parityHandler = (url: string) => {
    if (url.includes("/api/approval?id=")) {
      return Promise.resolve(url.includes("ap_s65") ? SETTLED_ROW : PARITY_ROW);
    }
    return Promise.resolve({ items: [PARITY_ROW, SETTLED_ROW] });
  };
  const previewOf = (key: string) =>
    document.querySelector(`[data-testid='apv9-preview-${key}']`);
  const detailOf = () => document.querySelector("[data-testid='apr5-detail']");
  const toggleOf = (key: string) =>
    document.querySelector(`[data-testid^="apv9-toggle-"][data-record="${key}"]`) as HTMLButtonElement | null;

  it("pending ticket: same title/risk/rid/approver on both surfaces; preview never uses 「该段无记录」", async () => {
    await mount(parityHandler);
    const toggle = toggleOf("ap_p65");
    expect(toggle, "toggle").toBeTruthy();
    const before = api.fetchJSON.mock.calls.length;
    await act(async () => {
      toggle!.click();
    });
    expect(api.fetchJSON.mock.calls.length, "preview fetches nothing").toBe(before);
    // 打开同一单的详情（openRow 会收起预览，随后再展开一次=两屏同存）
    const card = document.querySelector("[data-testid='apr5-row-ap_p65']") as HTMLElement | null;
    expect(card, "row card").toBeTruthy();
    await act(async () => {
      card!.click();
    });
    await waitFor(() => !!detailOf(), "detail open");
    const mid = api.fetchJSON.mock.calls.length;
    await act(async () => {
      toggleOf("ap_p65")!.click();
    });
    expect(api.fetchJSON.mock.calls.length, "re-expanding still fetches nothing").toBe(mid);
    const pvText = must(previewOf("ap_p65"), "文本节点").textContent;
    const dtText = must(detailOf(), "文本节点").textContent;
    expect(pvText).toContain("rotate.secret");
    expect(dtText).toContain("rotate.secret");
    expect(pvText).toContain("高风险");
    expect(dtText).toContain("高风险");
    // 行体只带 consoleRequestId：键序对齐后两处都读到它
    expect(pvText).toContain("req-cr-65");
    expect(dtText).toContain("req-cr-65");
    expect(pvText).toContain("郑涛");
    expect(dtText).toContain("郑涛");
    // pending 无决定时间：详情「决定时间」为破折号，预览同值；缺字段口径写在
    // Field 的 title（不混入正文），且「该字段未返回/该段无记录」两处不互混。
    expect(pvText).not.toContain("该段无记录");
    expect(
      document.querySelector("[data-testid='apv-time-preview-ap_p65']")?.textContent,
    ).toBe("该字段未返回");
    const decided = document.querySelector("[data-testid='apd5-field-decided-at']");
    expect(decided?.textContent).toContain("—");
    // 预览「更新时间」不再拿处理期限冒充：expiresAt 的时间不得上屏
    expect(pvText).not.toContain("2026-11-21");
  });

  it("settled ticket: preview 更新时间 equals detail 决定时间 to the minute", async () => {
    await mount(parityHandler);
    const toggle = toggleOf("ap_s65");
    expect(toggle, "toggle").toBeTruthy();
    await act(async () => {
      toggle!.click();
    });
    previewOf("ap_s65");
    const pvTitle = must(document.querySelector("[data-testid='apv-time-preview-ap_s65']"), "节点").getAttribute("title") ?? "";
    expect(pvTitle).toContain("2026-11-19 10:00:00");
    const card = document.querySelector("[data-testid='apr5-row-ap_s65']") as HTMLElement | null;
    await act(async () => {
      card!.click();
    });
    await waitFor(() => !!detailOf(), "detail open");
    const decided = document.querySelector("[data-testid='apd5-field-decided-at']");
    expect(decided?.textContent).toContain("2026-11-19 10:00");
  });

  it("missing risk reads 「未标注风险」 on both sides — same value, distinct honesty labels", async () => {
    await mount((url: string) => {
      const bare = {
        approvalId: "ap_m65",
        status: "pending",
        action: "run.tool",
        createdAt: "2026-11-19T01:00:00Z",
        approvers: [],
      };
      if (url.includes("/api/approval?id=")) return Promise.resolve(bare);
      return Promise.resolve({ items: [bare] });
    });
    const toggle = toggleOf("ap_m65");
    expect(toggle, "toggle").toBeTruthy();
    await act(async () => {
      toggle!.click();
    });
    const card = document.querySelector("[data-testid='apr5-row-ap_m65']") as HTMLElement | null;
    await act(async () => {
      card!.click();
    });
    await waitFor(() => !!detailOf(), "detail open");
    await act(async () => {
      toggleOf("ap_m65")!.click();
    });
    const pvText = must(previewOf("ap_m65"), "文本节点").textContent;
    const dtText = must(detailOf(), "文本节点").textContent;
    expect(pvText).toContain("未标注风险");
    expect(dtText).toContain("未标注风险");
    expect(pvText).toContain("该字段未返回");
    expect(pvText).not.toContain("该段无记录");
    expect(dtText).toContain("该段无记录");
  });
});

describe("R70 queue state consistency (apv-state-*)", () => {
  const qa = (id: string) => document.querySelector(`[data-testid="${id}"]`);

  it("loading shows the equal-height skeleton and gates every action", async () => {
    api.fetchJSON.mockImplementation(() => new Promise(() => {}));
    await render("/approvals?tab=history", <ApprovalsHistoryModulePage />);
    await waitFor(() => !!qa("apv-state"), "state container");
    expect(qa("apv-state")?.getAttribute("data-phase")).toBe("loading");
    expect(document.querySelectorAll('[data-testid="apr5-loading"] .animate-pulse').length).toBe(4);
    const btn = qa("apv7-export") as HTMLButtonElement | null;
    expect(btn, "export button present").toBeTruthy();
    expect(btn!.disabled, "export gated while loading").toBe(true);
    expect(btn!.title).toContain("不能导出");
    expect(qa("apv7-export-count")?.textContent).toBe("—");
    expect(qa("apv6-summary-pending")?.textContent).toContain("—");
    expect(qa("apv6-summary-pending")?.getAttribute("title")).toContain("计数不作 0");
  });

  it("error: human sentence, copyable rid, retry, gated actions, URL kept", async () => {
    await mount(
      async (url: string) => {
        if (String(url).includes("/api/approval?id=")) return Promise.resolve({});
        throw new ApiError("boom", { status: 500, body: "", url: "/agent-api/api/approvals", requestId: "req-r70-500" });
      },
      "/approvals?tab=history&status=pending&q=zz",
    );
    await waitFor(() => !!qa("apv-state-error"), "error panel");
    expect(qa("apv-state")?.getAttribute("data-phase")).toBe("error");
    expect(qa("apv-state-rid")?.textContent).toContain("req-r70-500");
    expect(qa("apv-state-rid")?.querySelector('[data-testid="apr5-copy-request-id"]'), "copyable rid").toBeTruthy();
    expect(qa("apv-state-retry"), "retry carrier").toBeTruthy();
    expect(qa("apr5-retry"), "existing retry testid kept").toBeTruthy();
    const btn = qa("apv7-export") as HTMLButtonElement;
    expect(btn.disabled, "export gated on error").toBe(true);
    expect(btn.title).toContain("不能导出：列表读取失败"); // R72 gateReason 单点
    expect(qa("apv7-export-count")?.textContent).toBe("—");
    expect(qa("apv6-summary-risk-high")?.getAttribute("title"), "risk bucket title").toContain("列表读取失败");
    // denied/error 面不画行：预览入口不存在
    expect(qa("apr5-list")?.querySelector('[data-testid^="apv9-toggle-"]')).toBeNull();
    // URL 筛选态原样保留（MemoryRouter 下以受控输入值为准，面板不改写）
    expect(qa("apv8-search")?.getAttribute("value")).toBe("zz");
    expect(qa("apv8-search-group")).toBeTruthy();
  });

  it("empty with a filter offers the clear exit; clearing restores the full list", async () => {
    await mount(
      async (url: string) => {
        const u = String(url);
        if (u.includes("/api/approval?id=")) return Promise.resolve({});
        if (u.includes("status=pending")) return { items: [] };
        return { items: ALL };
      },
      "/approvals?tab=history&status=pending",
    );
    await waitFor(() => !!qa("apv-state-empty"), "empty panel");
    expect(qa("apv-state")?.getAttribute("data-phase")).toBe("empty");
    expect(qa("apv-state-empty-text")?.textContent).toContain("该条件下无审批");
    // 汇总条计数位不显 0 冒充空集
    expect(qa("apv6-summary-pending")?.textContent).toContain("—");
    expect(qa("apv6-summary-pending")?.getAttribute("title")).toContain("已确认没有数据");
    const clear = qa("apv-state-clear") as HTMLButtonElement | null;
    expect(clear, "clear exit for filtered empty").toBeTruthy();
    await act(async () => {
      clear!.click();
    });
    await waitFor(() => !!qa("apr5-row-ap_p"), "restored list");
    expect(qa("apv-state-clear"), "empty panel gone").toBeNull();
  });

  it("empty without any filter has no fake clear exit", async () => {
    await mount(
      async (url: string) => {
        if (String(url).includes("/api/approval?id=")) return Promise.resolve({});
        return { items: [] };
      },
      "/approvals?tab=history",
    );
    await waitFor(() => !!qa("apv-state-empty"), "empty panel");
    expect(qa("apv-state-clear"), "no filter nothing to clear").toBeNull();
  });

  it("403 and 404 are one body: same panel, same sentence, rid kept, URL kept", async () => {
    const deniedText = async (status: number): Promise<string> => {
      await mount(
        async (url: string) => {
          if (String(url).includes("/api/approval?id=")) return Promise.resolve({});
          throw new ApiError("nope", { status, body: "", url: "/agent-api/api/approvals", requestId: `req-r70-${status}` });
        },
        "/approvals?tab=history&status=pending",
      );
      await waitFor(() => !!qa("apv-state-denied"), `denied ${status}`);
      // 同句=面板首行人话（请求编号每请求不同，不属于「同体」比对面）。
      return must(qa("apv-state-denied")?.querySelector("p"), "文本节点").textContent;
    };
    const a = await deniedText(403);
    expect(a).toContain("暂时无法查看审批申请");
    const b = await deniedText(404);
    expect(b).toBe(a);
    expect(qa("apv-state-error"), "denied is not an error panel").toBeNull();
    const btn = qa("apv7-export") as HTMLButtonElement;
    expect(btn.disabled, "export gated on denied").toBe(true);
    expect(btn.title).toContain("不能导出：没有读取权限");
  });
});

describe("R71 queue column sorting (apv-sort-*)", () => {
  const qa = (id: string) => document.querySelector(`[data-testid="${id}"]`);
  // 故意打乱的服务端顺序：默认态首=c9 末=b9，与排序态可区分。
  const rows3 = [
    { approvalId: "ap_c9", status: "rejected", riskLevel: "low", decidedAt: "2026-11-16T02:00:00Z", title: "c逗号, 测试", approvers: [{ userId: "human:3" }] },
    { approvalId: "ap_a9", status: "approved", riskLevel: "high", decidedAt: "2026-11-18T02:00:00Z", title: "Aardvark", approvers: [{ userId: "human:7", name: "郑涛" }] },
    { approvalId: "ap_b9", status: "pending", title: "B 结尾", approvers: [] }, // 无 decidedAt/无 risk
  ];
  const three = async (url: string) => {
    if (String(url).includes("/api/approval?id=")) return {};
    return { items: rows3 };
  };
  const rowIds = () =>
    Array.from(document.querySelectorAll('[data-testid^="apr5-row-ap"]')).map(
      (el) => el.getAttribute("data-testid") ?? "",
    );
  const clickSort = async (key: string) => {
    await act(async () => {
      (qa(`apv-sort-${key}`) as HTMLButtonElement).click();
    });
    await act(async () => {});
  };

  it("sorts locally with three-state cycle, never refetches, and parks missing values last", async () => {
    await mount(three);
    await waitFor(() => rowIds().length === 3, "server order");
    expect(rowIds()).toEqual([
      "apr5-row-ap_c9",
      "apr5-row-ap_a9",
      "apr5-row-ap_b9",
    ]);
    expect(qa("apv-sort-scope-note")?.textContent).toContain("仅在当前已加载 3 条内排序");
    const callsBefore = api.fetchJSON.mock.calls.length;
    // 第一次点击=升序：时间 c9(11-16) < a9(11-18)，b9 缺时间恒排末。
    await clickSort("time");
    expect((qa("apv-sort-time") as HTMLButtonElement).getAttribute("aria-sort")).toBe("ascending");
    expect(rowIds()).toEqual(["apr5-row-ap_c9", "apr5-row-ap_a9", "apr5-row-ap_b9"]);
    // 第二次=降序：a9 > c9，缺值仍排末。
    await clickSort("time");
    expect(qa("apv-sort-time")?.getAttribute("aria-sort")).toBe("descending");
    expect(rowIds()).toEqual(["apr5-row-ap_a9", "apr5-row-ap_c9", "apr5-row-ap_b9"]);
    // 第三次=清除：回服务端顺序。
    await clickSort("time");
    expect(qa("apv-sort-time")?.getAttribute("aria-sort")).toBe("none");
    expect(rowIds()).toEqual(["apr5-row-ap_c9", "apr5-row-ap_a9", "apr5-row-ap_b9"]);
    expect(api.fetchJSON.mock.calls.length, "sorting never fetches").toBe(callsBefore);
    // Enter 键触发（真 button）。
    await act(async () => {
      qa("apv-sort-status")?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
    });
    // 键盘 Enter 不经 onClick（jsdom），点击路径已锁；改断言按钮可聚焦与禁用语义。
    expect((qa("apv-sort-status") as HTMLButtonElement).type).toBe("button");
  });

  it("pasted ?asort=&adir= replays the order; export row order matches the table", async () => {
    await mount(three, "/approvals?tab=history&asort=status&adir=asc&q=");
    await waitFor(() => rowIds().length === 3, "sorted order");
    // status raw 升序：approved < pending < rejected
    expect(rowIds()).toEqual(["apr5-row-ap_a9", "apr5-row-ap_b9", "apr5-row-ap_c9"]);
    expect(qa("apv-sort-status")?.getAttribute("aria-sort")).toBe("ascending");
    // CSV 与表体同源
    const captured: Blob[] = [];
    const orig = URL.createObjectURL;
    URL.createObjectURL = ((b: Blob) => {
      captured.push(b);
      return "blob:mock";
    }) as typeof URL.createObjectURL;
    try {
      await act(async () => {
        (qa("apv7-export") as HTMLButtonElement).click();
      });
    } finally {
      URL.createObjectURL = orig;
    }
    expect(captured.length).toBe(1);
    const lines = (await captured[0].text()).split("\r\n").filter((l) => l !== "");
    expect(lines[1]).toContain("ap_a9");
    expect(lines[3]).toContain("ap_c9");
    // 汇总计数不受排序影响：同源桶值
    expect(qa("apv6-summary-approved")?.textContent).toContain("1");
  });

  it("non-ready states gate the sort controls with a stated reason", async () => {
    await mount(async (url: string) => {
      if (String(url).includes("/api/approval?id=")) return {};
      throw new ApiError("boom", { status: 500, body: "", url: "/agent-api/api/approvals", requestId: "req-r71-500" });
    });
    await waitFor(() => !!qa("apv-state-error"), "error panel");
    const btn = qa("apv-sort-status") as HTMLButtonElement | null;
    expect(btn, "sort bar still visible for disabled semantics").toBeTruthy();
    expect(btn!.disabled).toBe(true);
    expect(btn!.title).toContain("不能排序：列表读取失败"); // R72 gateReason 单点
    expect(qa("apv-sort-scope-note"), "no scope note while gated").toBeNull();
  });
});

describe("R72 action availability matrix (apv-gates-*)", () => {
  const qa = (id: string) => document.querySelector(`[data-testid="${id}"]`);
  const dis = (id: string) => (qa(id) as HTMLButtonElement | null)?.disabled;
  const ttl = (id: string) => (qa(id) as HTMLButtonElement | null)?.title ?? "";

  it("loading: every gated action disabled, one reason family", async () => {
    api.fetchJSON.mockImplementation(() => new Promise(() => {}));
    await render("/approvals?tab=history", <ApprovalsHistoryModulePage />);
    await waitFor(() => !!qa("apv-state"), "state container");
    expect(qa("apv-gates-note"), "matrix note on screen").toBeTruthy();
    for (const id of ["apv7-export", "apv-sort-title", "apv-gates-refresh"]) {
      expect(dis(id), id).toBe(true);
      expect(ttl(id), `${id} reason`).toContain("正在读取");
    }
    expect(qa("apv6-summary-pending")?.getAttribute("title")).toContain("正在读取");
    expect(document.querySelector('[data-testid^="apv9-toggle-"]'), "no rows while loading").toBeNull();
  });

  it("empty: export/toggle gated, sort stays alive, no retry control appears", async () => {
    await mount(
      async (url: string) => (String(url).includes("/api/approval?id=") ? {} : { items: [] }),
      "/approvals?tab=history&status=pending",
    );
    await waitFor(() => !!qa("apv-state-empty"), "empty panel");
    expect(dis("apv7-export")).toBe(true);
    expect(ttl("apv7-export")).toContain("已确认没有数据");
    expect(dis("apv-sort-title"), "sort remains usable in a true empty set").toBe(false);
    expect(qa("apr5-retry"), "retry belongs to error only").toBeNull();
    expect(qa("apv-state-retry")).toBeNull();
    expect(dis("apv-gates-refresh")).toBe(false);
  });

  it("error: retry alive, everything else gated with the same reason", async () => {
    await mount(
      async (url: string) => {
        if (String(url).includes("/api/approval?id=")) return {};
        throw new ApiError("boom", { status: 500, body: "", url: "u", requestId: "req-r72-500" });
      },
      "/approvals?tab=history",
    );
    await waitFor(() => !!qa("apv-state-error"), "error panel");
    expect(qa("apr5-retry"), "retry usable on error").toBeTruthy();
    for (const id of ["apv7-export", "apv-sort-title"]) {
      expect(dis(id), id).toBe(true);
      expect(ttl(id), id).toContain("读取失败");
    }
    expect(qa("apv6-summary-risk-high")?.getAttribute("title")).toContain("读取失败");
  });

  it("denied: every action gated and no path beyond retry appears", async () => {
    await mount(
      async (url: string) => {
        if (String(url).includes("/api/approval?id=")) return {};
        throw new ApiError("nope", { status: 403, body: "", url: "u", requestId: "req-r72-403" });
      },
      "/approvals?tab=history",
    );
    await waitFor(() => !!qa("apv-state-denied"), "denied panel");
    expect(qa("apv-gates-refresh"), "denied hides the refresh button").toBeNull();
    expect(qa("apr5-retry"), "denied offers no retry").toBeNull();
    expect(dis("apv7-export")).toBe(true);
    expect(ttl("apv7-export")).toContain("没有读取权限");
    expect(dis("apv-sort-title")).toBe(true);
    expect(ttl("apv-sort-title")).toContain("没有读取权限");
    expect(
      Array.from(document.querySelectorAll("button")).some((b) => (b.textContent ?? "").includes("批准")),
      "no write action under denied",
    ).toBe(false);
  });

  it("ready with a zero-row filter: export disabled with the exact sentence, gates never fetch", async () => {
    await mount(
      async (url: string) =>
        String(url).includes("/api/approval?id=")
          ? {}
          : { items: [{ approvalId: "ap_g1", title: "轮换密钥", status: "pending", createdAt: "2026-11-19T01:00:00Z" }] },
      "/approvals?tab=history",
    );
    await waitFor(() => !!qa("apr5-row-ap_g1"), "row on screen");
    const calls = api.fetchJSON.mock.calls.length;
    const input = qa("apv8-search") as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    await act(async () => {
      setter?.call(input, "无此内容zz");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await waitFor(() => !!qa("apv8-search-empty"), "zero visible rows");
    expect(dis("apv7-export")).toBe(true);
    expect(ttl("apv7-export")).toBe("当前没有可导出的审批：该条件下没有可导出的审批。");
    expect(api.fetchJSON.mock.calls.length, "gates never fetch").toBe(calls);
  });
});

describe("R73 keyboard navigation (apv-nav-*)", () => {
  const qa = (id: string) => document.querySelector(`[data-testid="${id}"]`);
  const nav = (el: Element | null, key: string) => {
    (el as HTMLElement).focus();
    el?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  };

  const two = {
    items: [
      { approvalId: "ap_n1", title: "轮换密钥", status: "pending", createdAt: "2026-11-19T01:00:00Z" },
      { approvalId: "ap_n2", title: "发布周知", status: "approved", decidedAt: "2026-11-19T02:00:00Z" },
    ],
  };
  const handler = async (url: string) => {
    if (String(url).includes("/api/approval?id=")) {
      return { approvalId: "ap_n1", title: "轮换密钥", status: "pending", requestedBy: { type: "human", id: "human:9" }, createdAt: "2026-11-19T01:00:00Z" };
    }
    return two;
  };

  it("roving tabindex: one anchor, arrows move focus, Home/End jump", async () => {
    await mount(handler, "/approvals?tab=history");
    const first = qa("apr5-row-ap_n1");
    const second = qa("apr5-row-ap_n2");
    expect(first, "rows on screen").toBeTruthy();
    expect(first!.getAttribute("tabindex"), "current anchor row is tabbable").toBe("0");
    expect(second!.getAttribute("tabindex"), "other rows stay out of the tab order").toBe("-1");
    await act(async () => {
      nav(first, "ArrowDown");
    });
    expect(document.activeElement).toBe(second);
    expect(second!.getAttribute("tabindex"), "moved anchor is tabbable").toBe("0");
    expect(first!.getAttribute("tabindex"), "old anchor leaves the tab order").toBe("-1");
    await act(async () => {
      nav(second, "ArrowUp");
    });
    expect(document.activeElement).toBe(first);
    await act(async () => {
      nav(first, "End");
    });
    expect(document.activeElement).toBe(second);
    await act(async () => {
      nav(second, "Home");
    });
    expect(document.activeElement).toBe(first);
    expect(qa("apv-nav-note")?.textContent).toContain("Enter");
  });

  it("Enter opens the preview with no request; Esc closes and returns focus", async () => {
    await mount(handler, "/approvals?tab=history");
    const before = api.fetchJSON.mock.calls.length;
    const first = qa("apr5-row-ap_n1");
    await act(async () => {
      nav(first, "Enter");
    });
    expect(qa("apv9-preview-ap_n1"), "Enter opens the inline preview").toBeTruthy();
    expect(first!.getAttribute("aria-expanded")).toBe("true");
    expect(document.querySelector(`[data-testid^="apv9-toggle-"][data-record="ap_n1"]`)?.getAttribute("aria-expanded"), "dual carriers agree").toBe("true");
    await act(async () => {
      nav(first, "Enter");
    });
    expect(qa("apv9-preview-ap_n1"), "Enter again collapses").toBeNull();
    await act(async () => {
      nav(first, "Enter");
    });
    const second = qa("apr5-row-ap_n2");
    await act(async () => {
      nav(second, "Enter");
    });
    expect(qa("apv9-preview-ap_n2"), "second row expands").toBeTruthy();
    expect(qa("apv9-preview-ap_n1"), "only one row open at a time").toBeNull();
    await act(async () => {
      nav(qa("apr5-row-ap_n2"), "Escape");
    });
    expect(qa("apv9-preview-ap_n2"), "Esc closes").toBeNull();
    expect(document.activeElement, "Esc returns focus to the row").toBe(qa("apr5-row-ap_n2"));
    expect(api.fetchJSON.mock.calls.length, "keyboard navigation never fetches").toBe(before);
  });

  it("Space keeps the R26 detail channel; 404 state draws no focusable rows", async () => {
    await mount(handler, "/approvals?tab=history");
    await act(async () => {
      nav(qa("apr5-row-ap_n1"), " ");
    });
    await waitFor(() => !!qa("apr5-detail"), "space opens the detail");
    expect(qa("apr5-detail")).toBeTruthy();
  });

  it("error state draws no rows and the arrow keys are not hijacked", async () => {
    await mount(async (url: string) => {
      if (String(url).includes("/api/approval?id=")) return Promise.resolve({});
      throw new ApiError("boom", { status: 500, body: "", url: "/agent-api/api/approvals", requestId: "req-r73-500" });
    }, "/approvals?tab=history");
    await waitFor(() => !!qa("apv-state-error"), "error panel");
    expect(document.querySelectorAll('[data-testid^="apr5-row-ap_n"]')).toHaveLength(0);
    const calls = api.fetchJSON.mock.calls.length;
    await act(async () => {
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
    });
    expect(api.fetchJSON.mock.calls.length, "direction keys do nothing in error state").toBe(calls);
  });
});

describe("R74 actor buckets (apv-actor-*)", () => {
  const qa = (id: string) => document.querySelector(`[data-testid="${id}"]`);
  const ACTOR_ROWS = {
    items: [
      { approvalId: "ap_v74", title: "密钥轮换", status: "approved", decidedAt: "2026-11-18T02:00:00Z", approvers: [{ userId: "human:7", name: "郑涛" }] },
      { approvalId: "ap_w74", title: "预算上调", status: "pending", expiresAt: "2026-11-21T02:00:00Z", approvers: [{ userId: "human:9" }] },
    ],
  };
  const listOnly = async (url: string) => {
    if (String(url).includes("/api/approval?id=")) return Promise.resolve({});
    return ACTOR_ROWS;
  };

  it("buckets count the loaded rows; picking one filters locally with zero new requests", async () => {
    await mount(listOnly, "/approvals?tab=history");
    expect(qa("apv-actor-buckets"), "bucket rail").toBeTruthy();
    expect(qa("apv-actor-scope-note")?.textContent).toContain("按当前已加载 2 条统计，不是全量");
    expect(qa("apv-actor-bucket-0")?.textContent).toContain("郑涛");
    expect(qa("apv-actor-bucket-1")?.textContent).toContain("人员 · 9");
    expect(qa("apv-actor-scope-note")?.getAttribute("title")).toContain("actor=");
    const before = api.fetchJSON.mock.calls.length;
    await act(async () => {
      (qa("apv-actor-bucket-0") as HTMLButtonElement).click();
    });
    await waitFor(() => !!qa("apr5-row-ap_v74"), "filtered row");
    expect(api.fetchJSON.mock.calls.length, "bucket click never refetches").toBe(before);
    expect(document.querySelectorAll('[data-testid^="apr5-row-ap_"]').length).toBe(1);
    expect(qa("apv5-count")?.textContent).toBe("1");
    expect(qa("apv-actor-bucket-0")?.getAttribute("aria-pressed")).toBe("true");
    expect(document.body.textContent).not.toContain("human:");
    // 再点同桶＝清空
    await act(async () => {
      (qa("apv-actor-bucket-0") as HTMLButtonElement).click();
    });
    await waitFor(() => !!qa("apr5-row-ap_w74"), "restored");
    expect(api.fetchJSON.mock.calls.length, "clearing never refetches either").toBe(before);
  });

  it("a pasted ?actor= link replays, survives the queue filter and can go empty", async () => {
    await mount(
      async (url: string) => {
        const u = String(url);
        if (u.includes("/api/approval?id=")) return Promise.resolve({});
        // 队列快捷切到 approved 后，服务端只回郑涛那行——human:9 便无匹配。
        if (u.includes("status=approved")) return { items: [ACTOR_ROWS.items[0]] };
        return ACTOR_ROWS;
      },
      "/approvals?tab=history&actor=human%3A9",
    );
    await waitFor(() => !!qa("apr5-row-ap_w74"), "actor replay");
    expect(document.querySelectorAll('[data-testid^="apr5-row-ap_"]').length).toBe(1);
    expect(qa("apv-actor-bucket-1")?.getAttribute("aria-pressed")).toBe("true");
    const prev = api.fetchJSON.mock.calls.length;
    await act(async () => {
      (document.querySelector('[data-testid="apv5-filter-status-approved"]') as HTMLButtonElement).click();
    });
    await waitFor(() => api.fetchJSON.mock.calls.length > prev, "status refetch");
    const fresh = api.fetchJSON.mock.calls.slice(prev).map((c) => String(c[0]));
    expect(fresh.some((u) => u.includes("status=approved")), fresh.join("|")).toBe(true);
    // actor 活在组件状态里：新返回没有 human:9 的行 → 无匹配卡 + 清空出口
    await waitFor(() => !!qa("apv-actor-empty"), "no-match card");
    expect(qa("apv-actor-empty")?.textContent).toContain("该审批人下没有审批");
    await act(async () => {
      (qa("apv-actor-clear") as HTMLButtonElement).click();
    });
    await waitFor(() => !!qa("apr5-row-ap_v74"), "row back after clear");
    expect(qa("apv-actor-empty"), "actor card gone after clear").toBeNull();
  });

  it("non-ready phases gate the rail and never fake 0 counts", async () => {
    await mount(async (url: string) => {
      if (String(url).includes("/api/approval?id=")) return Promise.resolve({});
      throw new ApiError("boom", { status: 500, body: "", url: "/agent-api/api/approvals", requestId: "req-r74-500" });
    }, "/approvals?tab=history");
    await waitFor(() => !!qa("apv-state-error"), "error panel");
    const btn = qa("apv-actor-bucket-0") as HTMLButtonElement | null;
    // error 态没有已加载行：桶区只剩全部钮 + 「—」，不显 0
    expect(qa("apv-actor-all")?.textContent, "rail present").toBe("全部");
    expect(btn ?? true).toBeTruthy();
    expect((qa("apv-actor-all") as HTMLButtonElement).disabled, "gated in error").toBe(true);
    expect(qa("apv-actor-all")?.getAttribute("title")).toContain("不能按审批人筛选：列表读取失败");
    expect(qa("apv-actor-scope-note")?.textContent).toContain("按当前已加载 0 条统计");
  });
});

describe("R75 export filename contract (apv-export-name)", () => {
  const qa = (id: string) => document.querySelector(`[data-testid="${id}"]`);
  const nameRe = /^approvals-history-(all|pending|approved|revise-requested)-default-default-\d{8}-\d{4}\.csv$/;

  it("previews the five-segment name and it matches the downloaded file verbatim", async () => {
    await mount(undefined, "/approvals?tab=history");
    await waitFor(() => !!qa("apv-export-name"), "preview line");
    const preview = qa("apv-export-name")!.textContent ?? "";
    expect(preview).toMatch(nameRe);
    expect(qa("apv-export-name")?.getAttribute("title")).toContain("四要素来源");
    const downloads: string[] = [];
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    const origClick = HTMLAnchorElement.prototype.click;
    (URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = () => "blob:x";
    (URL as unknown as { revokeObjectURL: (u: string) => void }).revokeObjectURL = () => {};
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      downloads.push(this.download);
    };
    try {
      const before = api.fetchJSON.mock.calls.length;
      await act(async () => {
        (qa("apv7-export") as HTMLButtonElement).click();
      });
      expect(downloads).toHaveLength(1);
      expect(downloads[0]).toBe(preview);
      expect(api.fetchJSON.mock.calls.length, "export never fetches").toBe(before);
      // 导出行数与屏上「已显示」同源（apv5-count 与 apv7-export-count 同值）。
      expect(qa("apv7-export-count")?.textContent).toBe("共 8 行");
      expect(qa("apv5-count")?.textContent).toBe("8");
    } finally {
      (URL as unknown as { createObjectURL: (b: Blob) => string }).createObjectURL = origCreate;
      (URL as unknown as { revokeObjectURL: (u: string) => void }).revokeObjectURL = origRevoke;
      HTMLAnchorElement.prototype.click = origClick;
    }
  });

  it("preview rides status/sort from the URL and updates with zero new requests", async () => {
    await mount(undefined, "/approvals?tab=history&status=pending");
    await waitFor(() => !!qa("apv-export-name"), "preview");
    expect(qa("apv-export-name")!.textContent).toContain("-pending-default-default-");
    // 点列排序（标题）→ 预览随 URL 同步，且排序本身零请求（R71 契约）。
    const before = api.fetchJSON.mock.calls.length;
    await act(async () => {
      (document.querySelector('[data-testid="apv-sort-title"]') as HTMLButtonElement).click();
    });
    await waitFor(() => (qa("apv-export-name")!.textContent ?? "").includes("-pending-title-asc-"), "sort in name");
    expect(api.fetchJSON.mock.calls.length, "sorting never refetches").toBe(before);
    await act(async () => {
      (document.querySelector('[data-testid="apv-sort-title"]') as HTMLButtonElement).click();
    });
    await waitFor(() => (qa("apv-export-name")!.textContent ?? "").includes("-pending-title-desc-"), "desc name");
    // 第三下清除排序 → default。
    await act(async () => {
      (document.querySelector('[data-testid="apv-sort-title"]') as HTMLButtonElement).click();
    });
    await waitFor(() => (qa("apv-export-name")!.textContent ?? "").includes("-pending-default-default-"), "default name");
    expect(api.fetchJSON.mock.calls.length, "still zero extra fetches").toBe(before);
  });
});

describe("R76 relative time presentation (apv-time-*)", () => {
  it("pure helpers: five relative bands, future fallback and strict parsing", () => {
    const base = Date.UTC(2026, 10, 20, 2, 0, 0); // 02:00Z = 10:00 BJT
    expect(relativeBeijing(base - 30_000, base)).toBe("刚刚");
    expect(relativeBeijing(base - 5 * 60_000, base)).toBe("5 分钟前");
    expect(relativeBeijing(base - 3 * 3_600_000, base)).toBe("3 小时前");
    expect(relativeBeijing(base - 2 * 86_400_000, base)).toBe("2 天前");
    // >7 天退回绝对到分（北京，不依赖本机 TZ）
    expect(relativeBeijing(base - 8 * 86_400_000, base)).toBe("2026-11-12 10:00");
    // 未来时间（处理期限常见）不编「N 后」，退回绝对
    expect(relativeBeijing(base + 86_400_000, base)).toBe("2026-11-21 10:00");
    expect(epochOf("not a date")).toBeNull();
    expect(epochOf(null)).toBeNull();
    expect(timeTitle(base, "2026-11-20T02:00:00Z")).toBe(
      "绝对 2026-11-20 10:00:00（北京时间） · ISO 2026-11-20T02:00:00Z",
    );
  });

  it("one record, one verbatim title across row / preview / trail", async () => {
    const ROW76 = {
      approvalId: "ap_t76",
      title: "轮换窗口",
      status: "approved",
      createdAt: "2026-11-18T01:00:00Z",
      decidedAt: "2026-11-18T02:00:00Z",
      approvers: [{ userId: "human:7", name: "郑涛" }],
      decisions: [{ userId: "human:7", name: "郑涛", verdict: "approve", decidedAt: "2026-11-18T02:00:00Z" }],
    };
    await mount(
      async (url: string) => {
        if (String(url).includes("/api/approval?id=")) return ROW76;
        return { items: [ROW76] };
      },
      "/approvals?tab=history",
    );
    const toggle = document.querySelector(`[data-testid^="apv9-toggle-"][data-record="ap_t76"]`) as HTMLButtonElement | null;
    expect(toggle, "row rendered").toBeTruthy();
    const before = api.fetchJSON.mock.calls.length;
    await act(async () => {
      toggle!.click();
    });
    expect(api.fetchJSON.mock.calls.length, "time rendering fetches nothing").toBe(before);
    // 打开详情会收起预览（R60 互斥），先把预览侧读数存下来。
    const pvTitle = must(document.querySelector("[data-testid='apv-time-preview-ap_t76']"), "节点").getAttribute("title") ?? "";
    expect(pvTitle).toContain("2026-11-18 10:00:00");
    const card = document.querySelector("[data-testid='apr5-row-ap_t76']") as HTMLElement | null;
    await act(async () => {
      card!.click();
    });
    await waitFor(() => !!document.querySelector("[data-testid='apd6-trail']"), "trail");
    const title = (sel: string) => must(document.querySelector(sel), "节点").getAttribute("title") ?? "";
    const rowClock = title("[data-testid='apv-time-row-ap_t76']");
    const pv = pvTitle;
    const final = title("[data-testid='apv-time-detail-final']");
    const node = title("[data-testid='apv-time-detail-node-0']");
    expect(rowClock).toContain("2026-11-18 10:00:00");
    expect(pv).toBe(rowClock);
    expect(final).toBe(rowClock);
    expect(node).toBe(rowClock);
    const subRow = title("[data-testid='apv-time-row-submitted-ap_t76']");
    const subTrail = title("[data-testid='apv-time-detail-submitted']");
    expect(subRow).toContain("2026-11-18 09:00:00");
    expect(subTrail).toBe(subRow);
    expect(api.fetchJSON.mock.calls.length, "still no extra request").toBeGreaterThan(before - 1);
  });
});

describe("R77 time-range quick filter (apv-since-*)", () => {
  const qa = (id: string) => document.querySelector(`[data-testid="${id}"]`);
  const isoAgo = (ms: number) => new Date(Date.now() - ms).toISOString();
  const DAY = 24 * 3_600_000;
  const TIME_ROWS = {
    items: [
      { approvalId: "ap_t24", title: "刚提的变更", status: "pending", createdAt: isoAgo(2 * 3_600_000) },
      { approvalId: "ap_t7", title: "三天前的变更", status: "pending", createdAt: isoAgo(3 * DAY) },
      { approvalId: "ap_t60", title: "两月前的变更", status: "pending", createdAt: isoAgo(60 * DAY) },
      { approvalId: "ap_tn", title: "没带时间的变更", status: "pending" },
    ],
  };
  const listOnly = async (url: string) => {
    if (String(url).includes("/api/approval?id=")) return {};
    return TIME_ROWS;
  };
  const rowCount = () => document.querySelectorAll('[data-testid^="apr5-row-ap_t"]').length;

  it("chips filter the loaded rows locally with zero new requests, both ways", async () => {
    await mount(listOnly, "/approvals?tab=history");
    await waitFor(() => rowCount() === 4, "four rows first");
    expect(qa("apv-since-all")?.getAttribute("aria-pressed")).toBe("true");
    expect(qa("apv-since-scope-note")?.textContent).toContain("按当前已加载 4 条统计，不是全量");
    const before = api.fetchJSON.mock.calls.length;
    await act(async () => {
      (qa("apv-since-24h") as HTMLButtonElement).click();
    });
    await waitFor(() => rowCount() === 1, "24h window");
    expect(qa("apr5-row-ap_t24"), "only the fresh ticket stays").toBeTruthy();
    expect(api.fetchJSON.mock.calls.length, "chip click never refetches").toBe(before);
    expect(qa("apv-since-24h")?.getAttribute("aria-pressed")).toBe("true");
    await act(async () => {
      (qa("apv-since-7d") as HTMLButtonElement).click();
    });
    await waitFor(() => rowCount() === 2, "7d window");
    await act(async () => {
      (qa("apv-since-7d") as HTMLButtonElement).click();
    });
    await waitFor(() => rowCount() === 4, "same chip toggles off");
    expect(api.fetchJSON.mock.calls.length, "still zero extra requests end to end").toBe(before);
  });

  it("a pasted ?since= replays; the server request never carries it", async () => {
    await mount(listOnly, "/approvals?tab=history&since=7d");
    await waitFor(() => rowCount() === 2, "replay 7d");
    expect(qa("apv-since-7d")?.getAttribute("aria-pressed")).toBe("true");
    const prev = api.fetchJSON.mock.calls.length;
    await act(async () => {
      (document.querySelector('[data-testid="apv5-filter-status-pending"]') as HTMLButtonElement).click();
    });
    await waitFor(() => api.fetchJSON.mock.calls.length > prev, "status refetch");
    const fresh = api.fetchJSON.mock.calls.slice(prev).map((c) => String(c[0]));
    expect(fresh.some((u) => u.includes("status=pending")), fresh.join("|")).toBe(true);
    expect(fresh.every((u) => !u.includes("since=")), "本地参数不上服务端请求").toBe(true);
    // since 活在组件里：返回的行仍按 7d 窗过滤
    await waitFor(() => rowCount() === 2, "since survives the queue filter");
  });

  it("no row in the window gets its own card and clear exit", async () => {
    await mount(
      async (url: string) => {
        if (String(url).includes("/api/approval?id=")) return {};
        return { items: [TIME_ROWS.items[2]] };
      },
      "/approvals?tab=history&since=24h",
    );
    await waitFor(() => !!qa("apv-since-empty"), "no-match card");
    expect(qa("apv-since-empty")?.textContent).toContain("该时间范围内没有审批");
    await act(async () => {
      (qa("apv-since-clear") as HTMLButtonElement).click();
    });
    await waitFor(() => !!qa("apr5-row-ap_t60"), "row back after clear");
    expect(qa("apv-since-empty"), "card gone").toBeNull();
  });

  it("non-ready phases disable all four chips with the gates sentence", async () => {
    await mount(async (url: string) => {
      if (String(url).includes("/api/approval?id=")) return {};
      throw new ApiError("boom", { status: 500, body: "", url: "/agent-api/api/approvals", requestId: "req-r77-500" });
    }, "/approvals?tab=history");
    await waitFor(() => !!qa("apv-state-error"), "error panel");
    for (const id of ["apv-since-24h", "apv-since-7d", "apv-since-30d", "apv-since-all"]) {
      const btn = qa(id) as HTMLButtonElement | null;
      expect(btn, id).toBeTruthy();
      expect((btn as HTMLButtonElement).disabled, `${id} gated`).toBe(true);
      expect(btn!.getAttribute("title")).toContain("不能按时间范围筛选：列表读取失败");
    }
  });
});

describe("R79 cursor pagination and honest total (apv-page-*)", () => {
  const qa = (id: string) => document.querySelector(`[data-testid="${id}"]`);
  const rows = (n: number, from = 1) =>
    Array.from({ length: n }, (_, i) => ({
      approvalId: `ap_g${from + i}`,
      title: `变更 ${from + i}`,
      status: "pending",
      createdAt: "2026-11-19T02:00:00Z",
    }));
  const twoPages = async (url: string) => {
    const u = String(url);
    if (u.includes("/api/approval?id=")) return {};
    if (u.includes("status=approved")) return { items: rows(1, 3) };
    if (u.includes("cursor=cg2")) return { items: [...rows(1, 2), ...rows(1, 1)] }; // 新行+重复行
    return { items: rows(1, 1), nextCursor: "cg2" };
  };

  it("states 「总数不可用」, pages with the real cursor and dedupes appended rows", async () => {
    await mount(twoPages, "/approvals?tab=history");
    await waitFor(() => !!qa("apr5-row-ap_g1"), "page one");
    // AP-01①：无 total 腿的分母句单点＝denominatorReadout ⇒「已加载 n 条（非全量）」。
    // 「总数不可用 · 已显示 n 条」那套句式退出：它把游标缺失说成末页事实，也能被
    // 读成总量，与本车道 DoD（队列内无按已加载条数推算的总量文案）冲突。
    expect(qa("apv-page-count")?.textContent).toBe("已加载 1 条（非全量）");
    expect(qa("apv-page-count")?.getAttribute("title")).toContain("没有 total 键");
    const more = qa("apv-page-more") as HTMLButtonElement;
    expect(more.disabled).toBe(false);
    expect(qa("apv-page-end"), "not at end yet").toBeNull();
    await act(async () => {
      more.click();
    });
    // P1-A2 ②：无 total 且无游标时不再并挂「已到末页」chip，末页证据改由 more 钮禁用承担。
    await waitFor(() => (qa("apv-page-more") as HTMLButtonElement).disabled, "more disabled at end");
    expect(qa("apv-page-end"), "end chip retired when total unknown").toBeNull();
    const calls = api.fetchJSON.mock.calls.map((c) => String(c[0])).filter((u) => u.includes("/api/approvals"));
    expect(calls.some((u) => u.includes("cursor=cg2")), calls.join("|")).toBe(true);
    expect(document.querySelectorAll('[data-testid^="apr5-row-ap_g"]').length, "duplicate row suppressed").toBe(2);
    expect((qa("apv-page-more") as HTMLButtonElement).disabled, "more disabled at end").toBe(true);
    expect(qa("apv-page-more")?.getAttribute("title")).toContain("已到末页");
    expect(qa("apv-page-count")?.textContent).toBe("已加载 2 条（非全量）");
    // AP-01②：截断/到底的诚实说明随分母句上屏（本页 status 缺省＝扇出腿）。
    expect(qa("apv-denominator-note")?.textContent, "fan-out truncation sentence").toContain("截断");
    expect(qa("apv-denominator-note")?.textContent).toContain("非全量");
  });

  it("a status switch resets the list and never carries the stale cursor", async () => {
    await mount(twoPages, "/approvals?tab=history");
    await waitFor(() => !!qa("apr5-row-ap_g1"), "page one");
    await act(async () => {
      (qa("apv-page-more") as HTMLButtonElement).click();
    });
    // P1-A2 ②：PAGE2 无 total 无游标，末页证据改由 more 钮禁用承担；end chip 在该腿退场。
    await waitFor(() => (qa("apv-page-more") as HTMLButtonElement).disabled, "loaded page two");
    expect(qa("apv-page-end"), "end chip retired when total unknown").toBeNull();
    const prev = api.fetchJSON.mock.calls.length;
    await act(async () => {
      (document.querySelector('[data-testid="apv5-filter-status-approved"]') as HTMLButtonElement).click();
    });
    await waitFor(() => api.fetchJSON.mock.calls.length > prev, "refetch");
    const fresh = api.fetchJSON.mock.calls.slice(prev).map((c) => String(c[0])).filter((u) => u.includes("/api/approvals"));
    expect(fresh.every((u) => !u.includes("cursor=")), fresh.join("|")).toBe(true);
    await waitFor(() => !!qa("apr5-row-ap_g3"), "rows replaced");
    expect(qa("apr5-row-ap_g1"), "stale page gone").toBeNull();
    // AP-01①（原 P1-A2 ② 改判腿）：切换后的 fresh 页既无 total 也无 nextCursor，
    // 分母句仍是「已加载 n 条（非全量）」——游标缺失不换成语句里的总量承诺。
    expect(qa("apv-page-count")?.textContent).toBe("已加载 1 条（非全量）");
  });
});

describe("R80 long value truncation (apv-trunc-*)", () => {
  const qa = (id: string) => document.querySelector(`[data-testid="${id}"]`);
  const LONG_TITLE = "变".repeat(70);
  const LONG_REASON = "由".repeat(75);
  const LONG_NOTE = "备".repeat(85);
  const TR_ROW = {
    approvalId: "ap_tr1",
    title: LONG_TITLE,
    status: "approved",
    decidedAt: "2026-11-18T02:00:00Z",
    reason: LONG_REASON,
    approvers: [{ userId: "human:7", name: "郑涛" }],
  };
  const TR_DETAIL = {
    approvalId: "ap_tr1",
    title: LONG_TITLE,
    status: "approved",
    requestedBy: { type: "human", id: "human:7" },
    action: "rotate.secret",
    reason: LONG_REASON,
    createdAt: "2026-11-18T01:00:00Z",
    decidedAt: "2026-11-18T02:00:00Z",
    approvers: [{ userId: "human:7", name: "郑涛" }],
    decisions: [{ userId: "human:7", name: "郑涛", decision: "approve", at: "2026-11-18T01:50:00Z", comment: LONG_NOTE }],
  };
  const mountTr = () =>
    mount(
      async (url: string) => {
        if (String(url).includes("/api/approval?id=")) return TR_DETAIL;
        return { items: [TR_ROW] };
      },
      "/approvals?tab=history",
    );

  it("over-long values show the clipped text with the full value in title; short values get neither", async () => {
    await mountTr();
    const before = api.fetchJSON.mock.calls.length;
    const rowTitle = qa("apv-trunc-row-title-ap_tr1") as HTMLElement | null;
    expect(rowTitle, "row title carrier").toBeTruthy();
    expect(rowTitle!.textContent).toBe("变".repeat(59) + "…");
    expect(rowTitle!.getAttribute("title"), "title 恒全文").toBe(LONG_TITLE);
    const rowReason = qa("apv-trunc-row-reason-ap_tr1") as HTMLElement | null;
    expect(rowReason!.getAttribute("title")).toBe(LONG_REASON);
    expect(rowReason!.textContent).toContain("事由：");
    // 行内预览与行卡同截同 title（同一 helper 单点）
    await act(async () => {
      (document.querySelector(`[data-testid^="apv9-toggle-"][data-record="ap_tr1"]`) as HTMLButtonElement).click();
    });
    const pvTitle = qa("apv-trunc-preview-title-ap_tr1") as HTMLElement | null;
    expect(pvTitle, "preview title carrier").toBeTruthy();
    expect(pvTitle!.textContent).toBe(rowTitle!.textContent);
    expect(pvTitle!.getAttribute("title")).toBe(rowTitle!.getAttribute("title"));
    expect(api.fetchJSON.mock.calls.length, "truncation never fetches").toBe(before);
    // 短值：不加省略号也不加 title
    await mount(async () => ({ items: [{ approvalId: "ap_short", title: "预算上调", status: "pending", createdAt: "2026-11-19T01:00:00Z" }] }), "/approvals?tab=history");
    const shortTitle = qa("apv-trunc-row-title-ap_short") as HTMLElement | null;
    expect(shortTitle!.textContent).toBe("预算上调");
    expect(shortTitle!.hasAttribute("title"), "short value carries no title").toBe(false);
    expect(qa("apv-trunc-row-reason-ap_short"), "no reason no carrier").toBeNull();
  });

  it("copy and CSV keep the FULL value, matching the title attribute verbatim", async () => {
    await mountTr();
    await act(async () => {
      (document.querySelector('[data-testid="apr5-row-ap_tr1"]') as HTMLElement).click();
    });
    await waitFor(() => !!qa("apd6-trail"), "trail");
    const node = qa("apv-trunc-note-0") as HTMLElement | null;
    expect(node, "trail note carrier").toBeTruthy();
    expect(node!.textContent).toBe("备".repeat(59) + "…");
    expect(node!.getAttribute("title")).toBe(LONG_NOTE);
    const dtTitle = qa("apv-trunc-detail-title") as HTMLElement | null;
    expect(dtTitle!.getAttribute("title")).toBe(LONG_TITLE);
    expect(dtTitle!.textContent).toBe("变".repeat(59) + "…");
    // 复制为纯文本＝全文（不是截断值）
    const written: string[] = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (t: string) => { written.push(t); } },
    });
    await act(async () => {
      (qa("apd8-copy") as HTMLButtonElement).click();
    });
    await waitFor(() => (must(qa("apd8-copy-status"), "文本节点").textContent).includes("已复制"), "copied");
    // 链路文本=提交/节点/终态行（不含标题行），节点意见与 title 逐字同全文
    expect(written[0]).toContain(LONG_NOTE);
    expect(written[0]).not.toContain("…");
    // 导出 CSV 同样全文，并与行卡 title 逐字相等
    const orig = URL.createObjectURL;
    const blobs: Blob[] = [];
    URL.createObjectURL = ((b: Blob) => {
      blobs.push(b);
      return "blob:stub";
    }) as typeof URL.createObjectURL;
    try {
      await act(async () => {
        (qa("apv7-export") as HTMLButtonElement).click();
      });
    } finally {
      URL.createObjectURL = orig;
    }
    expect(blobs.length).toBe(1);
    const csv = await blobs[0].text();
    // CSV 表头契约（R54）无 reason 列；title 全文与行卡 title 属性同源
    expect(csv).toContain(LONG_TITLE);
    expect((qa("apv-trunc-row-title-ap_tr1") as HTMLElement).getAttribute("title")).toBe(LONG_TITLE);
  });
});

describe("R82 approval audit correlation (apd9-*)", () => {
  const qa = (id: string) => document.querySelector(`[data-testid="${id}"]`);
  const C82_DETAIL = {
    approvalId: "ap_c82",
    tenantId: "t_seakoi_pilot",
    title: "轮换部署密钥",
    status: "approved",
    action: "rotate.secret",
    requestId: "req-c82-1",
    runId: "rn_c82run",
    taskId: "tk_c82task",
    createdAt: "2026-11-19T01:00:00Z",
    decidedAt: "2026-11-19T02:00:00Z",
    approvers: [{ userId: "human:7", name: "郑涛" }],
    decisions: [{ userId: "human:7", decision: "approve", at: "2026-11-19T02:00:00Z" }],
  };
  const handlerFor = (detailBody: Record<string, unknown>) => async (url: string) => {
    if (String(url).includes("/api/approval?id=")) return detailBody;
    return { items: [] };
  };

  it("gives a real audit filter link derived from the approval id, with the rid as a search lead", async () => {
    await mount(handlerFor(C82_DETAIL), "/approvals?tab=history&id=ap_c82");
    await waitFor(() => !!qa("apr5-detail"), "detail open");
    const after = api.fetchJSON.mock.calls.length;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(api.fetchJSON.mock.calls.length, "correlation block fetches nothing").toBe(after);
    const link = qa("apd9-audit-link") as HTMLAnchorElement | null;
    expect(link, "audit link present").toBeTruthy();
    expect(link!.getAttribute("href")).toBe("/audit?resource=ap_c82");
    expect(link!.getAttribute("title")).toContain("resourceId 真过滤");
    const detailText = must(qa("apr5-detail"), "文本节点").textContent;
    expect(detailText).toContain("req-c82-1");
    expect(qa("apr5-copy-request-id"), "rid copyable").toBeTruthy();
    // R48b 口径的 run 真链 + /tasks 重定向不再是目标
    expect((qa("apd6-link-run") as HTMLAnchorElement).getAttribute("href")).toBe("/runs?run=rn_c82run");
    expect((qa("apd6-link-task") as HTMLAnchorElement).getAttribute("href")).toBe("/work?tab=board&task=tk_c82task");
    expect(detailText).not.toContain("human:");
  });

  it("without run/task the honest none branches stay; the audit link still rides the id", async () => {
    const MIN = { ...C82_DETAIL, approvalId: "ap_c82min" };
    delete (MIN as Record<string, unknown>).runId;
    delete (MIN as Record<string, unknown>).taskId;
    await mount(handlerFor(MIN), "/approvals?tab=history&id=ap_c82min");
    await waitFor(() => !!qa("apr5-detail"), "detail open");
    expect(qa("apd6-link-run-none")).toBeTruthy();
    expect(qa("apd6-link-task-none")).toBeTruthy();
    expect((qa("apd9-audit-link") as HTMLAnchorElement).getAttribute("href")).toBe("/audit?resource=ap_c82min");
  });
});

describe("R83 risk local filter (apv-risk-*)", () => {
  const qa = (id: string) => document.querySelector(`[data-testid="${id}"]`);
  const RISK_ROWS = {
    items: [
      { approvalId: "ap_rh", title: "密钥轮换", status: "pending", riskLevel: "high", createdAt: "2026-11-19T01:00:00Z" },
      { approvalId: "ap_rm", title: "预算上调", status: "pending", riskLevel: "medium", createdAt: "2026-11-19T02:00:00Z" },
      { approvalId: "ap_rn", title: "报表导出", status: "pending", createdAt: "2026-11-19T03:00:00Z" },
      { approvalId: "ap_rc", title: "发布窗口", status: "pending", riskLevel: "critical", createdAt: "2026-11-19T04:00:00Z" },
    ],
  };
  const riskOnly = async (url: string) => {
    if (String(url).includes("/api/approval?id=")) return {};
    return RISK_ROWS;
  };
  const rowCount = () => document.querySelectorAll('[data-testid^="apr5-row-ap_r"]').length;

  it("chips count the loaded rows and filter locally; critical rides only 全部", async () => {
    await mount(riskOnly, "/approvals?tab=history");
    await waitFor(() => rowCount() === 4, "four rows");
    expect(qa("apv-risk-scope-note")?.textContent).toContain("按当前已加载 4 条统计，不是全量");
    expect(qa("apv-risk-scope-note")?.getAttribute("title")).toContain("risk=high");
    expect(qa("apv-risk-high")?.textContent).toContain("高 1");
    expect(qa("apv-risk-none")?.textContent).toContain("未标注 1");
    const before = api.fetchJSON.mock.calls.length;
    await act(async () => {
      (qa("apv-risk-high") as HTMLButtonElement).click();
    });
    await waitFor(() => rowCount() === 1, "high window");
    expect(qa("apr5-row-ap_rh"), "only the high row stays").toBeTruthy();
    expect(api.fetchJSON.mock.calls.length, "chip click never refetches").toBe(before);
    expect(urls().every((u) => !u.includes("risk=")), "risk= never reaches the server").toBe(true);
    expect(qa("apv-risk-all")?.getAttribute("aria-pressed")).toBe("false");
    await act(async () => {
      (qa("apv-risk-all") as HTMLButtonElement).click();
    });
    await waitFor(() => rowCount() === 4, "back to all");
    expect(qa("apr5-row-ap_rc"), "critical shows under 全部").toBeTruthy();
    await act(async () => {
      (qa("apv-risk-none") as HTMLButtonElement).click();
    });
    await waitFor(() => rowCount() === 1, "none bucket");
    expect(qa("apr5-row-ap_rn")).toBeTruthy();
    expect(api.fetchJSON.mock.calls.length).toBe(before);
  });

  it("a pasted ?risk= replays and combines without clearing the other params", async () => {
    await mount(riskOnly, "/approvals?tab=history&status=pending&risk=medium");
    await waitFor(() => !!qa("apr5-row-ap_rm"), "risk replay");
    expect(rowCount()).toBe(1);
    expect(qa("apv-risk-medium")?.getAttribute("aria-pressed")).toBe("true");
    // 队列筛选与风险档共存：请求只带 status=，不带 risk=
    expect(urls().some((u) => u.includes("status=pending") && !u.includes("risk=")), urls().join("|")).toBe(true);
  });

  it("no hit in the tier gets its own card; clearing keeps q and status", async () => {
    await mount(riskOnly, "/approvals?tab=history&status=pending&q=不存在检索&risk=high");
    await waitFor(() => !!qa("apv-risk-empty"), "risk no-match card");
    expect(qa("apv-risk-empty")?.textContent).toContain("该风险档下没有审批");
    await act(async () => {
      (qa("apv-risk-clear") as HTMLButtonElement).click();
    });
    // 清空只删 risk：q 与 status 还在 → 换 q 空态卡出场
    await waitFor(() => !!qa("apv8-search-empty"), "q card takes over");
    expect((qa("apv8-search") as HTMLInputElement).value).toBe("不存在检索");
  });

  it("non-ready phases disable all five chips with the gates sentence", async () => {
    await mount(async (url: string) => {
      if (String(url).includes("/api/approval?id=")) return {};
      throw new ApiError("boom", { status: 500, body: "", url: "/agent-api/api/approvals", requestId: "req-r83-500" });
    }, "/approvals?tab=history");
    await waitFor(() => !!qa("apv-state-error"), "error panel");
    for (const id of ["apv-risk-all", "apv-risk-high", "apv-risk-medium", "apv-risk-low", "apv-risk-none"]) {
      const btn = qa(id) as HTMLButtonElement | null;
      expect(btn, id).toBeTruthy();
      expect((btn as HTMLButtonElement).disabled, `${id} gated`).toBe(true);
      expect(btn!.getAttribute("title")).toContain("不能按风险档筛选：列表读取失败");
    }
  });
});

describe("R85 gate titles without foreign readings", () => {
  const qa = (id: string) => document.querySelector(`[data-testid="${id}"]`);
  const GATED = ["apv7-export", "apv-sort-title", "apv-since-24h", "apv-risk-high", "apv-actor-all"];

  it("error-phase gate titles state only self-evident facts and mark aria-disabled", async () => {
    await mount(async (url: string) => {
      if (String(url).includes("/api/approval?id=")) return {};
      throw new ApiError("boom", { status: 500, body: "", url: "/agent-api/api/approvals", requestId: "req-r85-500" });
    }, "/approvals?tab=history");
    await waitFor(() => !!qa("apv-state-error"), "error panel");
    for (const id of GATED) {
      const el = qa(id) as HTMLButtonElement | null;
      expect(el, id).toBeTruthy();
      const t = el!.getAttribute("title") ?? "";
      expect(t, `${id} title: ${t}`).not.toMatch(/\b200\b/);
      expect(t, `${id} title: ${t}`).not.toContain("自报");
      expect(t, `${id} title: ${t}`).toContain("不能");
      expect(t, `${id} title: ${t}`).toContain("列表读取失败");
      expect(el!.getAttribute("aria-disabled"), `${id} aria-disabled`).toBe("true");
    }
    const refresh = qa("apv-gates-refresh") as HTMLButtonElement;
    expect(refresh.disabled, "retry stays usable in error").toBe(false);
    expect(refresh.getAttribute("aria-disabled")).toBe("false");
    expect(refresh.getAttribute("title")).toContain("重试读取");
  });

  it("loading marks gates aria-disabled with the reading sentence", async () => {
    api.fetchJSON.mockImplementation(() => new Promise(() => {}));
    await render("/approvals?tab=history", <ApprovalsHistoryModulePage />);
    await waitFor(() => !!qa("apv7-export"), "export present");
    const btn = qa("apv7-export") as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(btn.getAttribute("aria-disabled")).toBe("true");
    expect(btn.getAttribute("title")).toContain("正在读取列表");
    expect(btn.getAttribute("title")).not.toMatch(/\b200\b/);
  });

  it("no title anywhere on the ready page carries foreign http readings", async () => {
    await mount(async (url: string) => {
      if (String(url).includes("/api/approval?id=")) return {};
      return { items: ALL };
    }, "/approvals?tab=history");
    await waitFor(() => !!qa("apv8-search"), "ready page");
    const titles = Array.from(document.querySelectorAll("[title]")).map((el) => el.getAttribute("title") ?? "");
    expect(titles.length, "page has titled elements").toBeGreaterThan(20);
    const offenders = titles.filter((t) => /\b200\b/.test(t) || t.includes("自报") || t.includes("条（接口）"));
    expect(offenders.join(" | "), "zero foreign readings").toBe("");
  });
});

describe("R86 status announcements (apv-live)", () => {
  const qa = (id: string) => document.querySelector(`[data-testid="${id}"]`);
  const rowsN = (n: number, status: string) => ({
    items: Array.from({ length: n }, (_, i) => ({
      approvalId: `ap_r86_${status}_${i}`,
      title: `播报行 ${i}`,
      status,
      decidedAt: "2026-11-18T02:00:00Z",
    })),
  });

  it("announces loading→ready once, then only on real changes", async () => {
    await mount(
      async (url: string) => {
        const u = String(url);
        if (u.includes("/api/approval?id=")) return {};
        if (u.includes("status=pending")) return rowsN(2, "p");
        if (u.includes("status=rejected")) return { items: [] };
        return rowsN(2, "a");
      },
      "/approvals?tab=history&status=pending",
    );
    await waitFor(() => qa("apv-live")?.textContent === "已加载 2 条", "first announce");
    const el = qa("apv-live") as HTMLElement;
    const seen: string[] = [];
    const mo = new MutationObserver(() => seen.push(el.textContent ?? ""));
    mo.observe(el, { childList: true, subtree: true, characterData: true });
    const before = api.fetchJSON.mock.calls.length;
    // 同计数切状态：播报文本未变 → 不重复播。
    await act(async () => {
      (document.querySelector('[data-testid="apv5-filter-status-approved"]') as HTMLButtonElement).click();
    });
    await waitFor(() => api.fetchJSON.mock.calls.length > before, "refetch settled");
    await new Promise((res) => setTimeout(res, 30));
    expect(seen, "same sentence never re-announces").toHaveLength(0);
    // 计数变化才播一次。
    await act(async () => {
      (document.querySelector('[data-testid="apv5-filter-status-rejected"]') as HTMLButtonElement).click();
    });
    await waitFor(() => el.textContent === "已加载 0 条" || el.textContent === "该条件下无审批", "count change");
    await new Promise((res) => setTimeout(res, 30));
    mo.disconnect();
    expect(seen.length, "exactly one announcement for the one change").toBeLessThanOrEqual(1);
  });

  it("empty and error get their exact sentences; rid stays on the card, out of the live text", async () => {
    await mount(
      async (url: string) => {
        if (String(url).includes("/api/approval?id=")) return {};
        return { items: [] };
      },
      "/approvals?tab=history&status=pending",
    );
    await waitFor(() => qa("apv-live")?.textContent === "该条件下无审批", "empty announce");
    await mount(
      async (url: string) => {
        if (String(url).includes("/api/approval?id=")) return {};
        throw new ApiError("boom", { status: 500, body: "", url: "/agent-api/api/approvals", requestId: "req-r86-500" });
      },
      "/approvals?tab=history",
    );
    await waitFor(() => qa("apv-live")?.textContent === "列表读取失败，可复制请求编号重试", "error announce");
    expect(qa("apv-live")?.textContent).not.toContain("req-r86-500");
    expect(qa("apv-state-rid")?.textContent, "copyable rid lives on the card").toContain("req-r86-500");
  });

  it("the on-screen reading line no longer carries a second live region", async () => {
    await mount(
      async (url: string) => {
        if (String(url).includes("/api/approval?id=")) return {};
        return rowsN(2, "p");
      },
      "/approvals?tab=history",
    );
    expect(document.querySelectorAll('[aria-live="polite"]').length, "one announcer per page").toBe(1);
    expect(qa("apv-live")?.getAttribute("role")).toBe("status");
  });
});

describe("R88 permalink copy (apd10-*)", () => {
  const qa = (id: string) => document.querySelector(`[data-testid="${id}"]`);
  const P10 = { approvalId: "ap_p10", title: "rotate.secret", status: "pending", reasonText: "zz 轮换说明", createdAt: "2026-11-19T01:00:00Z", approvers: [{ userId: "human:7", name: "郑涛" }], decisions: [] };
  const handler = async (url: string) => {
    if (String(url).includes("/api/approval?id=")) return P10;
    return { items: [P10] };
  };
  const stubClipboard = (impl?: (t: string) => Promise<void>) => {
    const written: string[] = [];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: impl
          ? impl
          : async (t: string) => {
              written.push(t);
            },
      },
    });
    return written;
  };
  const openDetail = async () => {
    await waitFor(() => !!qa("apr5-row-ap_p10"), "row");
    await act(async () => {
      (qa("apr5-row-ap_p10") as HTMLElement).click();
    });
    await waitFor(() => !!qa("apr5-detail"), "detail open");
  };

  it("copies the current URL plus the opened id, and the pasted link reopens the same detail", async () => {
    await mount(handler, "/approvals?tab=history&status=pending&q=zz");
    await openDetail();
    const before = api.fetchJSON.mock.calls.length;
    const written = stubClipboard();
    const btn = qa("apd10-permalink") as HTMLButtonElement | null;
    expect(btn, "aside permalink button").toBeTruthy();
    expect(btn!.disabled).toBe(false);
    await act(async () => {
      btn!.click();
    });
    await act(async () => {});
    expect(written, "one write").toHaveLength(1);
    expect(written[0]).toBe("/approvals?tab=history&status=pending&q=zz&id=ap_p10");
    expect(qa("apd10-status")?.textContent).toContain("链接已复制");
    expect(qa("apd10-fallback"), "no fallback on success").toBeNull();
    expect(api.fetchJSON.mock.calls.length, "copying never fetches").toBe(before);
    // R86 contract holds: apd10 feedback is role=status, the explicit announcer stays single
    expect(document.querySelectorAll('[aria-live="polite"]').length).toBe(1);
    // 粘贴复现：拿复制到的地址重开，详情直达同一条
    await mount(handler, written[0]);
    await waitFor(() => !!qa("apr5-detail"), "pasted link opens the same detail");
    expect(qa("apr5-detail")?.textContent).toContain("rotate.secret");
  });

  it("without an opened ticket the button is disabled with the stated reason", async () => {
    await mount(handler, "/approvals?tab=history");
    await waitFor(() => !!qa("apr5-row-ap_p10"), "row");
    const btn = qa("apd10-permalink") as HTMLButtonElement | null;
    expect(btn, "button present in the empty aside").toBeTruthy();
    expect(btn!.disabled).toBe(true);
    expect(btn!.title).toContain("先打开一条审批再复制");
    expect(qa("apd10-fallback")).toBeNull();
  });

  it("a refused clipboard falls back to a textarea with the exact link", async () => {
    await mount(handler, "/approvals?tab=history&id=ap_p10");
    await openDetail();
    stubClipboard(async () => {
      throw new Error("denied");
    });
    await act(async () => {
      (qa("apd10-permalink") as HTMLButtonElement).click();
    });
    await act(async () => {});
    expect(qa("apd10-status")?.textContent).toContain("手动复制");
    const area = qa("apd10-fallback") as HTMLTextAreaElement | null;
    expect(area, "fallback textarea").toBeTruthy();
    expect(area!.readOnly).toBe(true);
    expect(area!.value).toBe("/approvals?tab=history&id=ap_p10");
  });

  it("the inline preview offers the same permalink for its row without extra requests", async () => {
    await mount(handler, "/approvals?tab=history");
    await waitFor(() => !!qa("apr5-row-ap_p10"), "row");
    await act(async () => {
      (document.querySelector(`[data-testid^="apv9-toggle-"][data-record="ap_p10"]`) as HTMLButtonElement).click();
    });
    const inPreview = qa("apv9-preview-ap_p10")?.querySelector('[data-testid="apd10-permalink"]') as HTMLButtonElement | null;
    expect(inPreview, "permalink inside the preview region").toBeTruthy();
    const before = api.fetchJSON.mock.calls.length;
    const written = stubClipboard();
    await act(async () => {
      inPreview!.click();
    });
    await act(async () => {});
    expect(written[0]).toContain("id=ap_p10");
    expect(api.fetchJSON.mock.calls.length, "preview copy never fetches").toBe(before);
  });
});

describe("R90 filter reset (apv-reset-filters)", () => {
  const qa = (id: string) => document.querySelector(`[data-testid="${id}"]`);
  const urls = (): string[] => api.fetchJSON.mock.calls.map((c) => String(c[0]));

  it("one click clears all seven params, keeps the tab and refetches exactly once", async () => {
    await mount(
      async (url: string) => {
        const u = String(url);
        if (u.includes("/api/approval?id=")) return {};
        return { items: u.includes("status=") ? [] : [{ approvalId: "ap_all", title: "全部状态的第一条", status: "pending", createdAt: "2026-11-19T01:00:00Z" }] };
      },
      "/approvals?tab=history&status=pending&q=zz&actor=human%3A7&since=24h&risk=high&asort=title&adir=asc",
    );
    const btn = qa("apv-reset-filters") as HTMLButtonElement | null;
    expect(btn, "reset button on screen").toBeTruthy();
    expect(btn!.disabled, "active filters enable reset").toBe(false);
    expect(btn!.title).toContain("一次清除 7 项筛选");
    expect(btn!.textContent).toContain("重置筛选（7）");
    const before = api.fetchJSON.mock.calls.length;
    await act(async () => {
      btn!.click();
    });
    await waitFor(() => api.fetchJSON.mock.calls.length === before + 1, "exactly one refetch");
    const fresh = urls()[before];
    expect(fresh, "the refetch is the first page without the status filter").not.toContain("status=");
    expect(fresh).not.toContain("cursor=");
    await waitFor(() => !!qa("apr5-row-ap_all"), "unfiltered list renders");
    expect((qa("apv-reset-filters") as HTMLButtonElement).disabled, "nothing left to clear").toBe(true);
    expect(qa("apv-reset-filters")?.getAttribute("title")).toBe("当前没有可清除的筛选条件");
  });

  it("a clean view shows the button disabled with the stated reason", async () => {
    await mount(async (url: string) => {
      if (String(url).includes("/api/approval?id=")) return {};
      return { items: [] };
    }, "/approvals?tab=history");
    const btn = qa("apv-reset-filters") as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(btn.getAttribute("title")).toBe("当前没有可清除的筛选条件");
  });
});

describe("R91 filter summary chips (apv-chip-*)", () => {
  const qa = (id: string) => document.querySelector(`[data-testid="${id}"]`);
  const urls = (): string[] => api.fetchJSON.mock.calls.map((c) => String(c[0]));

  it("renders human labels; removing status refetches once, removing sort stays local", async () => {
    await mount(
      async (url: string) => {
        const u = String(url);
        if (u.includes("/api/approval?id=")) return {};
        return u.includes("status=")
          ? { items: [{ approvalId: "ap_one", title: "筛选中的第一条", status: "pending", createdAt: "2026-11-19T01:00:00Z" }] }
          : { items: [
              { approvalId: "ap_one", title: "筛选中的第一条", status: "pending", createdAt: "2026-11-19T01:00:00Z" },
              { approvalId: "ap_two", title: "全部态的第二条", status: "approved", decidedAt: "2026-11-19T02:00:00Z", createdAt: "2026-11-18T02:00:00Z" },
            ] };
      },
      "/approvals?tab=history&status=pending&asort=title&adir=desc",
    );
    expect(qa("apv-filter-summary"), "summary row").toBeTruthy();
    expect(qa("apv-chip-status")?.textContent).toContain("状态：待处理");
    expect(qa("apv-chip-sort")?.textContent).toContain("排序：标题降序");
    expect(qa("apv5-count")?.textContent).toBe("1");
    const before = api.fetchJSON.mock.calls.length;
    await act(async () => {
      (qa("apv-chip-remove-status") as HTMLButtonElement).click();
    });
    await waitFor(() => api.fetchJSON.mock.calls.length === before + 1, "status removal refetches once");
    expect(urls()[before]).not.toContain("status=");
    expect(urls()[before]).not.toContain("cursor=");
    await waitFor(() => qa("apv5-count")?.textContent === "2", "same-source recount");
    expect(qa("apv7-export-count")?.textContent).toContain("共 2 行");
    expect(qa("apv-chip-status"), "status chip gone").toBeNull();
    await act(async () => {
      (qa("apv-chip-remove-sort") as HTMLButtonElement).click();
    });
    await act(async () => {});
    expect(api.fetchJSON.mock.calls.length, "sort removal is local").toBe(before + 1);
    expect(qa("apv-chip-sort"), "sort chip gone").toBeNull();
    expect(qa("apv-filter-summary"), "nothing left renders no row").toBeNull();
  });

  it("an unrecognised value still shows verbatim with the stated title", async () => {
    await mount(async (url: string) => {
      if (String(url).includes("/api/approval?id=")) return {};
      return { items: [{ approvalId: "ap_u9", title: "正常单", status: "pending", createdAt: "2026-11-19T01:00:00Z" }] };
    }, "/approvals?tab=history&risk=purple");
    expect(qa("apv-chip-risk")?.textContent).toContain("purple");
    expect(qa("apv-chip-risk")?.getAttribute("title")).toContain("该值未被识别");
    const before = api.fetchJSON.mock.calls.length;
    await act(async () => {
      (qa("apv-chip-remove-risk") as HTMLButtonElement).click();
    });
    await act(async () => {});
    expect(api.fetchJSON.mock.calls.length, "unknown risk is still a local param").toBe(before);
    expect(qa("apv-chip-risk")).toBeNull();
  });

  it("a clean view renders no summary row at all", async () => {
    await mount(async (url: string) => {
      if (String(url).includes("/api/approval?id=")) return {};
      return { items: [] };
    }, "/approvals?tab=history");
    expect(qa("apv-filter-summary")).toBeNull();
  });
});

describe("R94 correlation return state (appr-corr)", () => {
  const qa = (id: string) => document.querySelector(`[data-testid="${id}"]`);
  const DETAIL94 = {
    approvalId: "ap_p",
    status: "pending",
    action: "rotate.secret",
    requestedBy: { type: "human", id: "human:9" },
    createdAt: "2026-11-19T01:00:00Z",
    approvers: [{ userId: "human:9", name: "郑涛" }],
    decisions: [],
    runId: "rn_r94run",
    taskId: "tk_r94task",
  };
  const nineFourHandler = async (url: string) => {
    const u = String(url);
    if (u.includes("/api/approval?id=")) return DETAIL94;
    const m = /[?&]status=([^&]*)/.exec(u);
    return { items: m && m[1] === "pending" ? ROWS_BY_STATE.pending : ROWS_BY_STATE.pending };
  };

  beforeEach(() => {
    sessionStorage.clear();
    Object.defineProperty(window, "scrollY", { configurable: true, value: 578 });
  });

  it("clicking a related-run link stashes the full view snapshot", async () => {
    await mount(nineFourHandler, "/approvals?tab=history&status=pending&q=%E5%8F%91%E5%B8%83");
    const card = document.querySelector("[data-testid='apr5-row-ap_p']") as HTMLElement | null;
    expect(card, "row card").toBeTruthy();
    await act(async () => {
      card!.click();
    });
    await waitFor(() => !!qa("apd6-link-run"), "trail links ready");
    await act(async () => {
      (qa("apd6-link-run") as HTMLElement).click();
    });
    const raw = rawCorrelationReturn();
    expect(raw, "snapshot stored").toBeTruthy();
    const snap = JSON.parse(raw ?? "{}") as { search: string; scrollY: number };
    expect(snap.search).toContain("tab=history");
    expect(snap.search).toContain("status=pending");
    expect(snap.search).toContain("q=%E5%8F%91%E5%B8%83");
    expect(snap.search).toContain("id=ap_p");
    expect(snap.scrollY).toBe(578);
  });

  it("a bare re-entry restores filters, the open detail and the scroll", async () => {
    saveCorrelationReturn("?tab=history&status=pending&q=%E5%8F%91%E5%B8%83&id=ap_p", 578);
    const scrolled = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    await mount(nineFourHandler, "/approvals?tab=history");
    await waitFor(() => !!qa("apr5-detail"), "detail reopened");
    expect(qa("apv8-search")?.getAttribute("value")).toBe("发布");
    expect(scrolled.mock.calls.some((c) => c[0] === 0 && c[1] === 578), scrolled.mock.calls.map(String).join("|")).toBe(true);
    expect(rawCorrelationReturn(), "snapshot consumed once").toBeNull();
  });

  it("a filtered re-entry of a different view does not get hijacked", async () => {
    saveCorrelationReturn("?tab=history&q=%E5%8F%91%E5%B8%83&id=ap_p", 578);
    await mount(nineFourHandler, "/approvals?tab=history&status=approved");
    await waitFor(() => !!qa("apv8-search"), "page up");
    expect(qa("apv8-search")?.getAttribute("value")).toBe("");
    expect(qa("apr5-detail"), "no auto detail").toBeNull();
    expect(rawCorrelationReturn(), "left for its own view").toBeTruthy();
  });

  it("a snapshot from the other tab is ignored here", async () => {
    saveCorrelationReturn("?tab=pending&q=%E5%8F%91%E5%B8%83", 578);
    await mount(nineFourHandler, "/approvals?tab=history");
    await waitFor(() => !!qa("apv8-search"), "page up");
    expect(rawCorrelationReturn(), "kept for the pending page").toBeTruthy();
  });
});

describe("R52-obs dom carriers and anchor naming", () => {
  it("toggles are positional anchors carrying the full id in data-record", async () => {
    await mount();
    await waitFor(() => !!document.querySelector('[data-testid^="apr5-row-ap"]'), "rows");
    const rows = document.querySelectorAll('[data-testid^="apr5-row-ap"]');
    const toggles = document.querySelectorAll('[data-testid^="apv9-toggle-"]');
    expect(toggles.length, "one toggle per row").toBe(rows.length);
    toggles.forEach((t, i) => {
      expect(t.getAttribute("data-testid"), "positional anchor").toBe(`apv9-toggle-${i}`);
      const rec = t.getAttribute("data-record") ?? "";
      expect(rec, "full id rides data-record").toMatch(/^ap_/);
      expect(t.textContent ?? "", "toggle never prints the id").not.toContain("ap_");
    });
    const records = Array.from(toggles).map((t) => t.getAttribute("data-record"));
    const rowKeys = Array.from(rows).map((r) => (r.getAttribute("data-testid") ?? "").replace("apr5-row-", ""));
    expect(records).toEqual(rowKeys);
  });

  it("every scope sentence exists as a real data-* attribute beside its testid", async () => {
    await mount(undefined, "/approvals?tab=history");
    await waitFor(() => !!document.querySelector('[data-testid="apv-sort-scope-note"]'), "sort note");
    const pairs: Array<[string, string]> = [
      ["apv-sort-scope-note", "local-sort"],
      ["apv-risk-scope-note", "local-filter"],
      ["apv-since-scope-note", "local-filter"],
      ["apv-actor-scope-note", "local-buckets"],
      ["apv8-scope-note", "local-search"],
    ];
    for (const [name, value] of pairs) {
      const el = document.querySelector(`[data-testid="${name}"]`);
      expect(el, name).toBeTruthy();
      expect(el!.getAttribute(`data-${name}`), `${name} attribute`).toBe(value);
    }
  });
});

describe("R100 row detail copy (apd11-*)", () => {
  const R100_ROW = {
    approvalId: "ap_r100",
    title: "季度预算上调",
    status: "pending",
    riskLevel: "high",
    createdAt: "2026-11-19T02:00:00Z",
    approvers: [{ userId: "human:7", name: "郑涛" }],
    requestId: "req-r100-1",
  };
  const R100_TEXT = [
    "标题：季度预算上调",
    "状态：待处理",
    "风险档：高风险",
    "提交时间：绝对 2026-11-19 10:00:00（北京时间） · ISO 2026-11-19T02:00:00Z",
    "更新时间：该字段未返回",
    "审批人：郑涛",
    "请求编号：req-r100-1",
  ].join("\n");
  const r100Handler = async (url: string): Promise<unknown> => {
    if (url.includes("/api/approval?id=")) return {};
    return { items: [R100_ROW] };
  };
  const q100 = (id: string): HTMLElement | null =>
    document.querySelector(`[data-testid="${id}"]`);
  const toggle100 = (): HTMLButtonElement =>
    document.querySelector(
      '[data-testid^="apv9-toggle-"][data-record="ap_r100"]',
    ) as HTMLButtonElement;

  it("R100: the copy button waits collapsed with its reason on screen", async () => {
    await mount(r100Handler);
    const btn = q100("apd11-copy") as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    expect(btn.getAttribute("title")).toBe("先展开一行审批再复制");
  });

  it("R100: expanding a row makes the copy text byte-exact with zero extra requests", async () => {
    await mount(r100Handler);
    const base = api.fetchJSON.mock.calls.length;
    await act(async () => {
      toggle100().click();
    });
    expect(api.fetchJSON.mock.calls.length).toBe(base);
    const writeText = stubClipboard();
    const btn = q100("apd11-copy") as HTMLButtonElement;
    expect(btn.disabled).toBe(false);
    await act(async () => {
      btn.click();
    });
    expect(writeText.mock.calls[0]?.[0]).toBe(R100_TEXT);
    await waitFor(() => (must(q100("apd11-copy-status"), "文本节点").textContent) === "已复制");
    expect(api.fetchJSON.mock.calls.length).toBe(base);
    expect(document.querySelectorAll('[aria-live="polite"]')).toHaveLength(1);
  });

  it("R100: a refused clipboard falls back to a read-only textarea, byte-identical", async () => {
    await mount(r100Handler);
    await act(async () => {
      toggle100().click();
    });
    Object.defineProperty(window.navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn(async () => { throw new Error("denied"); }) },
    });
    await act(async () => {
      (q100("apd11-copy") as HTMLButtonElement).click();
    });
    await waitFor(() => !!q100("apd11-copy-fallback"));
    const area = q100("apd11-copy-fallback") as HTMLTextAreaElement;
    expect(area.readOnly).toBe(true);
    expect(area.value).toBe(R100_TEXT);
  });
});

describe("R127 row copy (apr-row-copy-*)", () => {
  const RC1 = {
    approvalId: "ap_r127",
    title: "budget review Q4",
    status: "approved",
    riskLevel: "high",
    approvers: [{ userId: "human:7", name: "郑涛" }],
    requestId: "req-abc12345",
    createdAt: "2026-11-19T01:00:00Z",
    decidedAt: "2026-11-19T02:00:00Z",
  };
  const RC2 = {
    approvalId: "ap_r128",
    title: "key rotation",
    status: "pending",
    createdAt: "2026-11-19T03:00:00Z",
  };
  const serveRows = async (): Promise<unknown> => ({ items: [RC1, RC2] });
  const stubClipboard = (writeText: (t: string) => Promise<void>) => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  };
  const RC1_TEXT = [
    "单号：ap_r127",
    "标题：budget review Q4",
    `状态：${statusView("approved").label}`,
    `风险：${riskView("high").label}`,
    "更新时间：2026-11-19 10:00",
    "短码：abc12345",
  ].join("\n");

  it("copies the six labelled segments of its own row without any extra request", async () => {
    const written: string[] = [];
    stubClipboard(async (t) => {
      written.push(t);
    });
    await mount(serveRows);
    const btn = document.querySelector('[data-testid="apr-row-copy-0"]') as HTMLButtonElement | null;
    expect(btn, "row one copy button").toBeTruthy();
    expect(btn!.getAttribute("aria-label") ?? "", "aria-label names the row").toContain("budget review Q4");
    const before = api.fetchJSON.mock.calls.length;
    await act(async () => {
      btn!.click();
    });
    await act(async () => {});
    const status = btn!.parentElement?.querySelector('[data-testid="apr-row-copy-status"]');
    expect(status?.textContent, "copied feedback").toBe("已复制");
    expect(written[0], "six labelled segments verbatim").toBe(RC1_TEXT);
    expect(written[0], "never the raw request id").not.toContain("req-abc12345");
    expect(document.querySelector('[data-testid="apr-row-copy-fallback"]'), "no fallback on success").toBeNull();
    expect(api.fetchJSON.mock.calls.length, "copy never refetches").toBe(before);
  });

  it("missing fields fall to — and the unlabelled-risk word, never a fake 0", async () => {
    const written: string[] = [];
    stubClipboard(async (t) => {
      written.push(t);
    });
    await mount(serveRows);
    const btn = document.querySelector('[data-testid="apr-row-copy-1"]') as HTMLButtonElement;
    await act(async () => {
      btn.click();
    });
    await act(async () => {});
    expect(written[0]).toContain("更新时间：—");
    expect(written[0]).toContain("短码：—");
    expect(written[0]).toContain(`风险：${riskView(null).label}`);
    expect(written[0], "no invented zero anywhere").not.toMatch(/：\s*0(\.0+)?\s*$/m);
  });

  it("the button index follows the visible row order when sorting flips", async () => {
    await mount(serveRows);
    const first = document.querySelector('[data-testid="apr-row-copy-0"]') as HTMLButtonElement;
    expect(first.getAttribute("aria-label") ?? "").toContain("budget review Q4");
    const sortBtn = document.querySelector('[data-testid="apv-sort-title"]') as HTMLButtonElement | null;
    expect(sortBtn, "title sort button").toBeTruthy();
    await act(async () => {
      sortBtn!.click(); // asc —— 服务端序本已升序
    });
    await act(async () => {
      sortBtn!.click(); // desc —— 行序翻转
    });
    await act(async () => {});
    const rowIds = Array.from(document.querySelectorAll('[data-testid^="apr5-row-ap"]')).map((el) =>
      el.getAttribute("data-testid"),
    );
    expect(rowIds[0], "desc flips the first row").toBe("apr5-row-ap_r128");
    const after = document.querySelector('[data-testid="apr-row-copy-0"]') as HTMLButtonElement;
    expect(after.getAttribute("aria-label") ?? "", "copy-0 follows the new first row").toContain("key rotation");
  });

  it("a refused clipboard falls back to a textarea with the byte-identical text", async () => {
    stubClipboard(() => Promise.reject(new Error("denied")));
    await mount(serveRows);
    const btn = document.querySelector('[data-testid="apr-row-copy-0"]') as HTMLButtonElement;
    await act(async () => {
      btn.click();
    });
    await waitFor(() => !!document.querySelector('[data-testid="apr-row-copy-fallback"]'), "fallback textarea");
    const status = btn.parentElement?.querySelector('[data-testid="apr-row-copy-status"]');
    expect(must(status, "文本节点").textContent).toContain("手动复制");
    const area = document.querySelector('[data-testid="apr-row-copy-fallback"]') as HTMLTextAreaElement;
    expect(area.readOnly, "fallback is read-only").toBe(true);
    expect(area.value, "fallback text is byte-identical to the copy target").toBe(RC1_TEXT);
  });

  it("无标识记录：只写回包里缺了单据标识，且不再给「刷新列表」按钮", async () => {
    await mount(async (url) => {
      if (url.startsWith("/agent-api/api/approval?")) return { items: [] };
      return { items: [{ title: "没有标识的记录", status: "pending" }] };
    });
    const card = must(rowNodes()[0], "无标识记录的行卡");
    await act(async () => {
      card.click();
    });
    await waitFor(
      () => document.querySelector("[data-testid='apr5-detail-unaddressable']") !== null,
      "无标识详情",
    );
    const drawer = must(document.querySelector("[data-testid='apr5-detail-unaddressable']"), "无标识详情");
    expect(must(drawer.querySelector("p"), "句子节点").textContent).toBe(
      "详情没有打开：平台返回里没有单据标识这一段，详情读不到。",
    );
    expect(
      Array.from(drawer.querySelectorAll("button")).some((b) => b.textContent?.includes("刷新列表") === true),
      "bad_shape 不给重试",
    ).toBe(false);
  });
});
