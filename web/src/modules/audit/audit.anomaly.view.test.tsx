// @vitest-environment jsdom
/**
 * console-capabilities-gates 1.1：异常视图（只按 outcome 派生）—— 派生公式与视图骨架。
 *
 * 这里锁的四件事：
 * 1) 分母只算「本次读取到、且有可识别 outcome」的调用；denied/failure 才进分子。
 * 2) 缺 outcome / outcome=unknown 不进分母，界面必须点名条数，不当作成功也不当作异常。
 * 3) 读失败与真零分开：读失败不出现计数条，真零写「真零，不是读不到」。
 * 4) 「最近拦截」恒缺读口声明，不写 0 拦截。
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";

const { fetchJSON } = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON }));
import { ApiError } from "@/lib/api-error";
import { AnomalyView } from "./AnomalyView";
import { must } from "@/test/must";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | null = null;
let root: Root | null = null;

async function flush(times = 8): Promise<void> {
  for (let i = 0; i < times; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function open(path = "/audit?anomaly=1"): Promise<void> {
  if (root !== null) {
    act(() => root?.unmount());
    root = null;
  }
  container = document.createElement("div");
  document.body.appendChild(container);
  const mounting = container;
  root = createRoot(mounting);
  act(() => {
    root?.render(
      <MemoryRouter initialEntries={[path]}>
        <AnomalyView />
      </MemoryRouter>,
    );
  });
  await flush(10);
}

function q(testid: string): HTMLElement | null {
  return (container?.querySelector(`[data-testid="${testid}"]`) as HTMLElement | null) ?? null;
}

function text(testid: string): string {
  return must(q(testid), "文本节点").textContent?.trim();
}

function event(over: Record<string, unknown>): Record<string, unknown> {
  return {
    eventId: "ev_ANOM",
    occurredAt: "2026-12-01T10:00:00.000Z",
    actor: { type: "system", id: "employee-api" },
    action: "employee.lifecycle.denied",
    resource: { type: "employee", id: "emp_1" },
    outcome: "denied",
    decision: "deny",
    ...over,
  };
}

beforeEach(() => {
  fetchJSON.mockReset();
});

afterEach(() => {
  if (root !== null) act(() => root?.unmount());
  root = null;
  container?.remove();
  container = null;
});

describe("异常视图 1.1：outcome 派生", () => {
  it("分母只算有 outcome 的调用，缺字段单独点名且不进分子", async () => {
    fetchJSON.mockResolvedValue({
      events: [
        event({ eventId: "ev_1", outcome: "success" }),
        event({ eventId: "ev_2", outcome: "denied" }),
        event({ eventId: "ev_3", outcome: "failure", error: { code: "employee.transition_guard_failed" } }),
        event({ eventId: "ev_4", outcome: undefined, decided: undefined }),
      ],
    });
    await open();

    expect(text("cg1-count-denominator")).toContain("3 条");
    expect(text("cg1-count-anomalies")).toBe("异常 2 条");
    expect(text("cg1-count-denied")).toBe("denied 1");
    expect(text("cg1-count-failure")).toBe("failure 1");
    expect(text("cg1-count-rate")).toContain("66.7%");
    expect(text("cg1-count-skipped")).toContain("另有 1 条未计入");
    expect(text("cg1-count-skipped")).toContain("缺 outcome 1 条");

    expect(q("cg1-row-0")).not.toBeNull();
    expect(q("cg1-row-1")).not.toBeNull();
    expect(q("cg1-row-2")).toBeNull();
    // 缺 outcome 的那条不出现在异常清单里
    expect(text("cg1-list")).not.toContain("ev_4");
    // 原因取 error.code
    expect(text("cg1-reason-0") + text("cg1-reason-1")).toContain("employee.transition_guard_failed");
  });

  it("outcome=unknown 不算异常也不算成功，界面点名取值", async () => {
    fetchJSON.mockResolvedValue({
      events: [event({ outcome: "success" }), event({ eventId: "ev_u", outcome: "unknown" })],
    });
    await open();
    expect(text("cg1-count-denominator")).toContain("1 条");
    expect(text("cg1-count-anomalies")).toBe("异常 0 条");
    expect(text("cg1-count-skipped")).toContain("outcome 为其它取值 1 条");
    expect(text("cg1-count-skipped")).toContain("unknown");
    expect(text("cg1-empty")).toContain("确认为 0");
  });

  it("读失败不出现计数条，只给原因与重试", async () => {
    fetchJSON.mockRejectedValue(new ApiError("审计读口返回 502", { status: 502, body: "upstream", url: "/agent-api/api/audit" }));
    await open();
    expect(q("cg1-fail")).not.toBeNull();
    expect(text("cg1-fail")).toContain("502");
    expect(q("cg1-retry")).not.toBeNull();
    expect(q("cg1-counts")).toBeNull();
    expect(text("cg1-fail")).toContain("这不是「零条异常」");
  });

  it("403 走未开放声明，不写 0", async () => {
    fetchJSON.mockRejectedValue(new ApiError("denied", { status: 403, body: "audit.denied", url: "/agent-api/api/audit" }));
    await open();
    expect(q("cg1-denied")).not.toBeNull();
    expect(q("cg1-counts")).toBeNull();
    expect(text("cg1-denied")).toContain("不写 0");
  });

  it("最近拦截恒声明缺读口；窗口 chip 与过滤缺失说明在", async () => {
    fetchJSON.mockResolvedValue({ events: [] });
    await open("/audit?anomaly=1&window=30d");
    expect(text("cg1-recent-missing")).toContain("缺数据源");
    expect(text("cg1-recent-missing")).toContain("不写 0 拦截");
    expect(q("cg1-window-30d")?.getAttribute("aria-current")).toBe("true");
    expect(text("cg1-filters-missing")).toContain("员工与能力两个过滤维度没有数据源");
    expect(q("cg1-classification")?.getAttribute("data-classification")).toBe("missing");
    expect(text("cg1-declaration")).toBe("本环境没有异常分类能力");
    expect(fetchJSON.mock.calls[0]?.[0]).toContain("/agent-api/api/audit?");
    expect(String(fetchJSON.mock.calls[0]?.[0])).toContain("limit=200");
  });
});

describe("异常视图 1.3：分类能力缺失写成块级结论，并跟着回包走", () => {
  it("没有分类字段时：标题是块级结论 + 三行可核对证据（列出实际字段名）", async () => {
    fetchJSON.mockResolvedValue({
      events: [event({ eventId: "ev_1", outcome: "success" }), event({ eventId: "ev_2" })],
    });
    await open();
    const block = q("cg1-classification");
    expect(block?.getAttribute("data-classification")).toBe("missing");
    expect(text("cg1-declaration")).toBe("本环境没有异常分类能力");

    const fields = text("cg1-evidence-fields");
    expect(fields).toContain("outcome");
    expect(fields).toContain("decision");
    expect(fields).toContain("action");
    expect(fields).toContain("其中没有 category / severity 这类分类字段");

    expect(text("cg1-evidence-derivation")).toContain("只按 outcome 派生");
    expect(text("cg1-evidence-unavailable")).toContain("整块不提供");
    expect(text("cg1-evidence-unavailable")).toContain("不是「即将上线」");

    // 「上游没这个字段」与「有字段但这次为空」必须分开说，不糊成一句。
    const diff = text("cg1-classification-diff");
    expect(diff).toContain("平台没有提供这个字段");
    expect(diff).toContain("取到空值");
    expect(diff).toContain("按确认为 0 处理");
    expect(q("cg1-classification-found")).toBeNull();
  });

  it("回包里出现 severity（取值为 null）即撤掉声明，改提示另开 change 接入", async () => {
    fetchJSON.mockResolvedValue({
      events: [event({ eventId: "ev_1", outcome: "denied" }), event({ eventId: "ev_2", severity: null })],
    });
    await open();
    expect(q("cg1-classification")).toBeNull();
    const found = q("cg1-classification-found");
    expect(found?.getAttribute("data-classification")).toBe("provided");
    expect(text("cg1-declaration")).toContain("平台已提供分类字段");
    expect(text("cg1-declaration")).toContain("severity");
    expect(text("cg1-classification-next")).toContain("另开 change 接入");
    // 只撤声明，不实现分类 UI。
    expect(text("cg1-classification-next")).toContain("仍只按 outcome 派生");
    expect(text("cg1-classification-diff")).toContain("不是「平台没有提供这个字段」");
  });

  it("字段存在但这次取值为空串，也按「有这个字段」处理（不是真空集声明）", async () => {
    fetchJSON.mockResolvedValue({ events: [event({ eventId: "ev_1", severity: "" })] });
    await open();
    expect(q("cg1-classification")).toBeNull();
    expect(text("cg1-declaration")).toContain("severity");
  });

  it("category 也算分类字段，不只认 severity", async () => {
    fetchJSON.mockResolvedValue({ events: [event({ eventId: "ev_1", category: "policy" })] });
    await open();
    expect(q("cg1-classification")).toBeNull();
    expect(text("cg1-declaration")).toContain("category");
  });
});
