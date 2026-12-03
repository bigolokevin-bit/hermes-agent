// @vitest-environment jsdom
/**
 * 配置变更提案面板：逐条钉住任务单的硬要求。
 *
 * 1) 服务端 diff 原样上屏（before/after，对象走紧凑 JSON，禁 [object Object]），
 *    拿不到 diff 写「服务端未返回 diff」，前端不自算。
 * 2) cursor 分页：有游标写「已加载 N 条（还有更多）」，加载更多带 cursor 追加；
 *    任何位置都不把本页条数说成总数。
 * 3) 批准 409 employee.proposal_not_pending 原样上屏，零成功字样。
 * 4) 提权错误 employee.version_requires_approval 点名 approvalRef。
 * 5) 批准成功文案钉「已创建新版本，按 effectiveFrom 生效」，并重读列表与生效配置。
 * 6) 驳回必填理由，请求体字段名逐字 decisionNote。
 * 7) 从本页提交提案只发完整的 budget 三键 + changeNote + basedOnVersionId。
 * 8) 读失败走 failureCopy 的句子，且不冒充空态。
 */
import { act } from "react";
import type { ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ fetchJSON: vi.fn() }));

vi.mock("@/lib/api", () => ({ fetchJSON: mocks.fetchJSON }));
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

import { ApiError } from "@/lib/api-error";
import { failureCopy } from "@/components/console/failureCopy";
import { must, mustText } from "@/test/must";
import { ConfigProposalSection } from "@/modules/employee-detail/ConfigProposalSection";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const EMP = "emp_A3F1B2C4D5E6";
const LIST_PREFIX = "/agent-api/api/config-proposals";
const APPROVE_URL = "/agent-api/api/config-proposal-approve";
const REJECT_URL = "/agent-api/api/config-proposal-reject";
const PID = "cp_AAAA1111";

const VERSION_ROW = {
  id: "empv_9",
  versionNo: 9,
  budget: { dailyTokens: 100000, monthlyCostUsd: 10, perRunMaxUsd: 0.5 },
  effectiveFrom: "2026-12-02T00:00:00Z",
};

function pending(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    proposalId: PID,
    status: "pending",
    changeNote: "把月预算上限提到 20 美元",
    changes: ["budget"],
    diff: {
      budget: {
        before: { dailyTokens: 100000, monthlyCostUsd: 10, perRunMaxUsd: 0.5 },
        after: { dailyTokens: 100000, monthlyCostUsd: 20, perRunMaxUsd: 0.5 },
      },
    },
    basedOnVersionId: "empv_9",
    proposedBy: "emp_helper_01",
    createdAt: "2026-12-02T03:00:00Z",
    ...over,
  };
}

type ServeOptions = {
  list?: unknown;
  listSecond?: unknown;
  listThird?: unknown;
  detail?: unknown;
  approve?: (body: Record<string, unknown>) => Promise<unknown>;
  reject?: (body: Record<string, unknown>) => Promise<unknown>;
  create?: (body: Record<string, unknown>) => Promise<unknown>;
};

function serve(opts: ServeOptions = {}) {
  let listCalls = 0;
  mocks.fetchJSON.mockImplementation((url: string, init?: RequestInit) => {
    const u = String(url);
    const method = init?.method ?? "GET";
    if (method === "GET" && u.startsWith(LIST_PREFIX)) {
      listCalls += 1;
      const payload =
        listCalls === 1
          ? (opts.list ?? { items: [] })
          : listCalls === 2
            ? (opts.listSecond ?? opts.list ?? { items: [] })
            : (opts.listThird ?? opts.listSecond ?? opts.list ?? { items: [] });
      return payload instanceof Error ? Promise.reject(payload) : Promise.resolve(payload);
    }
    if (method === "GET" && u.startsWith("/agent-api/api/config-proposal?")) {
      return Promise.resolve(opts.detail ?? { ...pending() });
    }
    if (method === "GET" && u.startsWith("/agent-api/api/effective-config")) {
      return Promise.resolve({ version: { ...VERSION_ROW } });
    }
    if (method === "POST" && u === APPROVE_URL) {
      return (opts.approve ?? (() => Promise.resolve({})))(JSON.parse(String(init?.body)));
    }
    if (method === "POST" && u === REJECT_URL) {
      return (opts.reject ?? (() => Promise.resolve({})))(JSON.parse(String(init?.body)));
    }
    if (method === "POST" && u === LIST_PREFIX) {
      return (opts.create ?? (() => Promise.resolve({ proposalId: "cp_NEW", status: "pending" })))(
        JSON.parse(String(init?.body)),
      );
    }
    return Promise.reject(new ApiError("服务暂时不可用。", { status: 502, body: "", url: u }));
  });
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  document.cookie = "console_csrf=csrf-test; path=/";
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  document.cookie = "console_csrf=; path=/; max-age=0";
});

async function settle(times = 6) {
  for (let i = 0; i < times; i += 1) await act(async () => {});
}

async function render() {
  await act(async () => {
    root.render(<ConfigProposalSection empId={EMP} />);
  });
  await settle();
}

function node(testid: string): HTMLElement {
  return must(container.querySelector<HTMLElement>(`[data-testid='${testid}']`), testid);
}

function text(testid: string): string {
  return mustText(testid, container);
}

function has(testid: string): boolean {
  return container.querySelector(`[data-testid='${testid}']`) !== null;
}

async function click(testid: string) {
  const el = must(container.querySelector<HTMLElement>(`[data-testid='${testid}']`), testid);
  await act(async () => {
    el.click();
  });
  await settle();
}

async function type(testid: string, value: string) {
  const el = must(
    container.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[data-testid='${testid}']`),
    testid,
  );
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(proto.prototype, "value")!.set!;
  await act(async () => {
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settle(2);
}

function calls(predicate: (url: string, init?: RequestInit) => boolean) {
  return mocks.fetchJSON.mock.calls.filter(([url, init]) =>
    predicate(String(url), init as RequestInit | undefined),
  );
}

function postedBody(url: string): Record<string, unknown> {
  const call = calls((u, init) => u === url && init?.method === "POST")[0];
  const init = must(call, `POST ${url}`)[1] as RequestInit;
  return JSON.parse(String(init.body));
}

describe("ConfigProposalSection", () => {
  it("① 服务端 diff 原样上屏（对象走紧凑 JSON，禁 [object Object]）", async () => {
    serve({ list: { items: [pending()] }, detail: { ...pending() } });
    await render();

    await click("edcfg-proposal-open-0");
    expect(text("edcfg-proposal-diff-field-0-0")).toBe("预算");
    expect(text("edcfg-proposal-diff-before-0-0")).toBe(
      '{"dailyTokens":100000,"monthlyCostUsd":10,"perRunMaxUsd":0.5}',
    );
    expect(text("edcfg-proposal-diff-after-0-0")).toBe(
      '{"dailyTokens":100000,"monthlyCostUsd":20,"perRunMaxUsd":0.5}',
    );
    expect(text("edcfg-proposal-detail-0")).not.toContain("[object Object]");
    // 待审提案没有「生成版本」这一行——不许提前摆一个空指针。
    expect(has("edcfg-proposal-result-version-0")).toBe(false);
  });

  it("⑨ 服务端没给 diff：只写「服务端未返回 diff」，不自算", async () => {
    serve({ list: { items: [pending({ diff: undefined })] }, detail: { proposalId: PID } });
    await render();

    await click("edcfg-proposal-open-0");
    expect(text("edcfg-proposal-no-diff-0")).toContain("服务端未返回 diff");
    expect(has("edcfg-proposal-diff-0")).toBe(false);
  });

  it("⑨b 已批准的提案详情点名自己生成的版本（resultVersionId 回读）", async () => {
    const row = pending({ status: "approved", resultVersionId: "empv_77" });
    serve({ list: { items: [row] }, detail: { ...row } });
    await render();

    await click("edcfg-proposal-open-0");
    expect(text("edcfg-proposal-result-version-0")).toContain("empv_77");
    expect(text("edcfg-proposal-result-version-0")).toContain("服务端回读");
  });

  it("⑨c 已批准但没有回传生成版本号：明说没有，不拿别的版本冒充", async () => {
    const row = pending({ status: "approved" });
    serve({ list: { items: [row] }, detail: { ...row } });
    await render();

    await click("edcfg-proposal-open-0");
    expect(text("edcfg-proposal-result-version-0")).toContain("没有回传生成版本号");
    expect(text("edcfg-proposal-result-version-0")).not.toMatch(/empv_/);
  });

  it("② cursor 分页：有游标写「还有更多」，加载更多带 cursor，绝不说成总数", async () => {
    serve({
      list: { items: [pending(), pending({ proposalId: "cp_B2" })], nextCursor: "c1" },
      listSecond: { items: [pending({ proposalId: "cp_C3" })], nextCursor: null },
    });
    await render();

    expect(text("edcfg-proposal-count")).toBe("已加载 2 条（还有更多）");
    expect(text("edcfg-proposal-count")).not.toMatch(/共\s*\d+\s*条/);

    await click("edcfg-proposal-more");
    const pageCalls = calls((u) => u.startsWith(LIST_PREFIX));
    expect(String(pageCalls[1]![0])).toContain("cursor=c1");
    expect(text("edcfg-proposal-count")).toBe("已加载 3 条");
    expect(has("edcfg-proposal-row-2")).toBe(true);
    expect(text("edcfg-proposal-count")).not.toMatch(/共\s*\d+\s*条/);
  });

  it("③ 批准遇 409 proposal_not_pending：原样上屏，零成功字样", async () => {
    serve({
      list: { items: [pending()] },
      approve: () =>
        Promise.reject(
          new ApiError("config proposal is not pending", {
            status: 409,
            body: '{"code":"employee.proposal_not_pending","message":"config proposal is not pending"}',
            url: APPROVE_URL,
            requestId: "req-409",
          }),
        ),
    });
    await render();

    await click("edcfg-proposal-approve-0");
    await click("edcfg-proposal-decision-go-0");

    const notice = text("edcfg-proposal-notice-0");
    expect(notice).toContain("employee.proposal_not_pending");
    expect(notice).not.toContain("已创建新版本");
    expect(notice).not.toContain("已批准");
    const whole = text("edcfg-proposal-panel");
    expect(whole).not.toContain("已创建新版本");
  });

  it("③b 批准遇 409 proposal_conflict_base_version：点名冲突字段，零成功字样", async () => {
  serve({
    list: { items: [pending()] },
    approve: () =>
      Promise.reject(
        new ApiError("config proposal base version is stale for: jobDescription", {
          status: 409,
          body: '{"code":"employee.proposal_conflict_base_version","message":"config proposal base version is stale for: jobDescription","details":{"conflicts":["jobDescription"],"baseVersionId":"empv_1","currentVersionId":"empv_2"}}',
          url: APPROVE_URL,
          requestId: "req-409-b",
        }),
      ),
  });
  await render();

  await click("edcfg-proposal-approve-0");
  await click("edcfg-proposal-decision-go-0");

  const notice = text("edcfg-proposal-notice-0");
  expect(notice).toContain("岗位说明");
  expect(notice).toContain("employee.proposal_conflict_base_version");
  expect(notice).not.toContain("已创建新版本");
  expect(text("edcfg-proposal-panel")).not.toContain("已创建新版本");
});

it("④ 提权错误 employee.version_requires_approval：点名 approvalRef", async () => {
    serve({
      list: { items: [pending()] },
      approve: () =>
        Promise.reject(
          new ApiError("grant escalation requires approvalRef", {
            status: 409,
            body: '{"code":"employee.version_requires_approval"}',
            url: APPROVE_URL,
          }),
        ),
    });
    await render();

    await click("edcfg-proposal-approve-0");
    await click("edcfg-proposal-decision-go-0");

    const notice = text("edcfg-proposal-notice-0");
    expect(notice).toContain("approvalRef");
    expect(notice).toContain("employee.version_requires_approval");
  });

  it("⑤ 批准成功：文案钉 effectiveFrom，重读列表与生效配置，不做乐观更新", async () => {
    serve({
      list: { items: [pending()] },
      listSecond: { items: [pending({ status: "approved" })] },
      approve: () => Promise.resolve({ proposalId: PID, status: "approved", versionId: "empv_10", effectiveFrom: "2026-12-04T00:00:00Z" }),
    });
    await render();

    await click("edcfg-proposal-approve-0");
    await type("edcfg-proposal-approval-ref", "OA-2026-77");
    await click("edcfg-proposal-decision-go-0");

    expect(postedBody(APPROVE_URL)).toEqual({ employeeId: EMP, proposalId: PID, approvalRef: "OA-2026-77" });
    expect(postedBody(APPROVE_URL)).not.toHaveProperty("effectiveFrom");
    expect(text("edcfg-proposal-notice-0")).toContain("已创建新版本，按 effectiveFrom 生效");
    expect(text("edcfg-proposal-notice-0")).toContain("empv_10");
    expect(text("edcfg-proposal-notice-0")).toContain("2026-12-04 08:00");
    // 列表被重读（第二次 GET），状态以重读为准。
    expect(calls((u, init) => u.startsWith(LIST_PREFIX) && (init?.method ?? "GET") === "GET").length).toBeGreaterThanOrEqual(2);
    expect(text("edcfg-proposal-status-0")).toBe("已批准");
    // 生效配置也被重读一次。
    expect(calls((u) => u.startsWith("/agent-api/api/effective-config")).length).toBeGreaterThanOrEqual(1);
  });

  it("⑬ 批准成功但列表重读仍是「待审批」：成功条降级为待核实，不诱使二次提交", async () => {
  serve({
    list: { items: [pending()] },
    // 服务端说批准成功，但重读回来的这行仍是 pending —— 两句话冲突时以列表为准。
    listSecond: { items: [pending()] },
    approve: () =>
      Promise.resolve({ proposalId: PID, status: "approved", versionId: "empv_10", effectiveFrom: "2026-12-04T00:00:00Z" }),
  });
  await render();

  await click("edcfg-proposal-approve-0");
  await type("edcfg-proposal-approval-ref", "OA-2026-99");
  await click("edcfg-proposal-decision-go-0");

  const notice = text("edcfg-proposal-notice-0");
  expect(notice).toContain("仍显示为「待审批」");
  expect(notice).not.toContain("已创建新版本");
  expect(node("edcfg-proposal-notice-0").dataset.kind).toBe("error");
  // 列表也如实仍是待审批，不把本地状态改写成已批准。
  expect(text("edcfg-proposal-status-0")).toBe("待审批");
});

it("⑪ 重读生效配置会把「当前 vN」与本次生成的 versionId 比对，不留给读者猜", async () => {
    serve({
      list: { items: [pending()] },
      listSecond: { items: [pending({ status: "approved" })] },
      approve: () =>
        Promise.resolve({ proposalId: PID, status: "approved", versionId: VERSION_ROW.id }),
    });
    await render();
    await click("edcfg-proposal-approve-0");
    await type("edcfg-proposal-approval-ref", "OA-2026-88");
    await click("edcfg-proposal-decision-go-0");
    expect(text("edcfg-proposal-reread-0")).toContain(`当前 v${VERSION_ROW.versionNo}`);
    expect(text("edcfg-proposal-reread-0")).toContain("即本次生成的版本");
  });

  it("⑫ 生效版本不是刚生成的那一版时，明说不是，不冒充已生效", async () => {
    serve({
      list: { items: [pending()] },
      listSecond: { items: [pending({ status: "approved" })] },
      approve: () =>
        Promise.resolve({ proposalId: PID, status: "approved", versionId: "empv_10" }),
    });
    await render();
    await click("edcfg-proposal-approve-0");
    await type("edcfg-proposal-approval-ref", "OA-2026-89");
    await click("edcfg-proposal-decision-go-0");
    const reread = text("edcfg-proposal-reread-0");
    expect(reread).toContain("不是本次生成的版本");
    expect(reread).not.toContain("即本次生成的版本");
  });

  it("⑥ 驳回必填理由；有理由时发 decisionNote 并重读", async () => {
    serve({ list: { items: [pending()] }, listSecond: { items: [pending({ status: "rejected" })] } });
    await render();

    await click("edcfg-proposal-reject-0");
    await click("edcfg-proposal-decision-go-0");
    expect(calls((u, init) => u === REJECT_URL && init?.method === "POST")).toHaveLength(0);
    expect(text("edcfg-proposal-notice-0")).toContain("驳回需要填写理由");

    await type("edcfg-proposal-reject-note", "  依据不足，先补充审批材料  ");
    await click("edcfg-proposal-decision-go-0");
    expect(postedBody(REJECT_URL)).toEqual({
      employeeId: EMP,
      proposalId: PID,
      decisionNote: "依据不足，先补充审批材料",
    });
    expect(text("edcfg-proposal-notice-0")).toContain("已驳回");
    expect(text("edcfg-proposal-status-0")).toBe("已驳回");
  });

  it("⑦ 从本页提交：预算三键齐全 + changeNote + basedOnVersionId；无说明不提交", async () => {
    serve({ list: { items: [] } });
    await render();

    await type("edcfg-proposal-submit-budget", "20");
    await click("edcfg-proposal-submit-go");
    expect(calls((u, init) => u === LIST_PREFIX && init?.method === "POST")).toHaveLength(0);
    expect(text("edcfg-proposal-submit-error")).toContain("changeNote 必填");

    await type("edcfg-proposal-submit-note", "四季度预算调整为 20 美元");
    await click("edcfg-proposal-submit-go");
    const body = postedBody(LIST_PREFIX);
    expect(body).toEqual({
      employeeId: EMP,
      payload: { budget: { dailyTokens: 100000, monthlyCostUsd: 20, perRunMaxUsd: 0.5 } },
      changeNote: "四季度预算调整为 20 美元",
      basedOnVersionId: "empv_9",
    });
    expect(text("edcfg-proposal-submit-ok")).toContain("等待审批");
  });

  it("⑩ 空态主语跟着筛选走：筛「待审批」为空不等于该员工没有提案", async () => {
    serve({ list: { items: [] } });
    await render();

    expect(text("edcfg-proposal-empty")).toContain("该员工暂无配置变更提案。");

    const select = must(
      container.querySelector<HTMLSelectElement>("[data-testid='edcfg-proposal-filter']"),
      "edcfg-proposal-filter",
    );
    await act(async () => {
      select.value = "pending";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await settle();

    const empty = text("edcfg-proposal-empty");
    expect(empty).toContain("当前筛选（待审批）下没有提案。");
    expect(empty).toContain("切到「全部状态」");
    expect(empty).not.toContain("该员工暂无配置变更提案。");
  });

  it("⑧ 读失败：走 failureCopy 的句子并给重试，不冒充空态", async () => {
    serve({
      list: new ApiError("The Hermes service hit an internal error.", {
        status: 500,
        body: '{"code":"agent_api.upstream_error"}',
        url: LIST_PREFIX,
        requestId: "req-500",
      }),
      listSecond: { items: [] },
    });
    await render();

    expect(text("edcfg-proposal-error")).toContain(failureCopy("read_failed").headline);
    expect(text("edcfg-proposal-error")).not.toMatch(/code|agent_api\.upstream_error/);
    expect(must(node("edcfg-proposal-error").querySelector("p"), "错误正文").getAttribute("title")).toContain(
      "agent_api.upstream_error",
    );
    expect(has("edcfg-proposal-empty")).toBe(false);

    await click("edcfg-proposal-error-retry");
    expect(has("edcfg-proposal-empty")).toBe(true);
  });

  it("⑭ 刷新按已加载条数取回：翻到第二页再批准，列表不缩回第一页", async () => {
    const page1 = Array.from({ length: 20 }, (_, i) => pending({ proposalId: `cp_${i}` }));
    const page2 = Array.from({ length: 20 }, (_, i) => pending({ proposalId: `cp_${i + 20}` }));
    const refreshed = [
      pending({ proposalId: "cp_0", status: "approved" }),
      ...page1.slice(1),
      ...page2,
    ];
    serve({
      list: { items: page1, nextCursor: "c1" },
      listSecond: { items: page2, nextCursor: null },
      listThird: { items: refreshed, nextCursor: null },
      approve: () =>
        Promise.resolve({ proposalId: "cp_0", status: "approved", versionId: "empv_10", effectiveFrom: "2026-12-04T00:00:00Z" }),
    });
    await render();
    expect(has("edcfg-proposal-row-19")).toBe(true);
    expect(has("edcfg-proposal-row-20")).toBe(false);

    await click("edcfg-proposal-more");
    expect(has("edcfg-proposal-row-39")).toBe(true);

    await click("edcfg-proposal-approve-0");
    await type("edcfg-proposal-approval-ref", "OA-2026-78");
    await click("edcfg-proposal-decision-go-0");
    await settle(12);

    const listUrls = calls((url) => url.startsWith(LIST_PREFIX)).map(([url]) => String(url));
    expect(listUrls[listUrls.length - 1]).toContain("limit=40");
    expect(has("edcfg-proposal-row-39")).toBe(true);
    expect(text("edcfg-proposal-status-0")).toBe("已批准");
  });
});
