// @vitest-environment jsdom
/**
 * 配置变更提案面板（只查看历史提案半）：钉住 2026-12-17「保留纯读审计，去掉清空与写口」后的契约。
 *
 * 1) 服务端 diff 原样上屏（before/after，对象走紧凑 JSON，禁 [object Object]），
 *    拿不到 diff 写「服务端未返回 diff」，前端不自算。
 * 2) cursor 分页：有游标写「已加载 N 条（还有更多）」，加载更多带 cursor 追加；
 *    任何位置都不把本页条数说成总数。
 * 3) 空态主语跟着筛选走。
 * 4) 读失败走 failureCopy 的句子，且不冒充空态。
 * 5) 写口（提交/批准/驳回）已从 BFF 与域侧撤除：批准/驳回/提交入口一律
 *    不存在，全面板只发 GET，只读说明如实写明写口已撤除。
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
const PID = "cp_AAAA1111";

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
    return Promise.reject(new ApiError("服务暂时不可用。", { status: 502, body: "", url: u }));
  });
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.clearAllMocks();
  vi.restoreAllMocks();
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

function calls(predicate: (url: string, init?: RequestInit) => boolean) {
  return mocks.fetchJSON.mock.calls.filter(([url, init]) =>
    predicate(String(url), init as RequestInit | undefined),
  );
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

  it("⑩ 空态主语跟着筛选走：筛「待审批」为空不等于该员工没有提案", async () => {
    serve({ list: { items: [] } });
    await render();

    expect(text("edcfg-proposal-empty")).toContain("这位员工没有配置变更提案。");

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
    expect(empty).not.toContain("这位员工没有配置变更提案。");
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
    expect(
      must(node("edcfg-proposal-error").querySelector("p"), "错误正文").getAttribute("title"),
    ).toContain("agent_api.upstream_error");
    expect(has("edcfg-proposal-empty")).toBe(false);

    await click("edcfg-proposal-error-retry");
    expect(has("edcfg-proposal-empty")).toBe(true);
  });

  it("⑮ 只读面：批准/驳回/提交入口全部不存在，全面板只发 GET，只读说明如实", async () => {
    serve({ list: { items: [pending()] }, detail: { ...pending() } });
    await render();

    expect(text("edcfg-proposal-readonly-note")).toContain("只查看历史提案");
    expect(text("edcfg-proposal-readonly-note")).toContain("现在不能在页面上提交或审批");
    expect(has("edcfg-proposal-approve-0")).toBe(false);
    expect(has("edcfg-proposal-reject-0")).toBe(false);
    expect(has("edcfg-proposal-submit")).toBe(false);
    expect(has("edcfg-proposal-submit-go")).toBe(false);
    expect(has("edcfg-proposal-decision-go-0")).toBe(false);

    await click("edcfg-proposal-open-0");
    expect(has("edcfg-proposal-detail-0")).toBe(true);
    const nonGet = calls((_, init) => (init?.method ?? "GET") !== "GET");
    expect(nonGet).toHaveLength(0);
  });
});