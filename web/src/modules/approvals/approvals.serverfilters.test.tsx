// @vitest-environment jsdom
/**
 * 2026-12 服务端过滤腿（行为契约）——BFF `/agent-api/api/approvals` 现已支持
 * q/actor/risk/since 过滤与 withTotal=1 总数腿。本件钉住待处理页的五件事：
 * ① URL 深链的 q/risk/since 变成服务端 query 参数（withTotal=1 恒随）；
 * ② 服务端 total 上屏为真总数；total 缺席/null 诚实回退「已加载 n 条（非全量）」，
 *    不造假 0、不按 rows.length 推算；
 * ③ 过滤在场时 loadMore 带同 filters + cursor；
 * ④ 切换过滤重置分页：回到第一页（无 cursor）、旧行被新过滤的行替换；
 * ⑤ 过期响应不覆盖新过滤结果（乱序回包），actor 永不进列表请求（分桶底集保持全量），
 *    过滤请求失败走既有 error/denied 三态、重试仍带同 filters。
 *
 * mock 只打在 @/lib/api 的 fetchJSON 一条缝上（形制照 ApprovalsPendingModulePage.test.tsx）。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-error";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

import ApprovalsPendingModulePage from "@/modules/approvals/ApprovalsPendingModulePage";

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
        <ApprovalsPendingModulePage />
      </MemoryRouter>,
    );
  });
  await waitFor(() => !document.querySelector(".animate-pulse"), "initial load settled");
}

const mount = async (handler: (url: string) => Promise<unknown>, entry = "/approvals?tab=pending"): Promise<void> => {
  api.fetchJSON.mockImplementation(handler);
  await render(entry);
};

const qa = (id: string): HTMLElement | null => document.querySelector(`[data-testid="${id}"]`);
const urls = (): string[] => api.fetchJSON.mock.calls.map((call) => String(call[0]));
const listUrls = (): string[] => urls().filter((u) => u.includes("/api/approvals?"));
const text = (): string => document.body.textContent ?? "";
const rowOf = (id: string, over: Record<string, unknown> = {}): Record<string, unknown> => ({
  approvalId: id,
  title: `服务端过滤单 ${id}`,
  status: "pending",
  requestedByName: "李思",
  employee: "employee:8812",
  createdAt: "2026-12-01T01:20:00Z",
  riskLevel: "high",
  ...over,
});

const openFilters = async (): Promise<void> => {
  const toggle = qa("apv-filter-toggle") as HTMLButtonElement | null;
  expect(toggle, "filter disclosure present").toBeTruthy();
  if (toggle!.getAttribute("aria-expanded") === "true") return;
  await act(async () => {
    toggle!.click();
  });
  await waitFor(() => toggle!.getAttribute("aria-expanded") === "true", "filter panel opened");
};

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

describe("2026-12 服务端过滤腿", () => {
  it("① URL 深链的 q/risk/since 全部变成服务端 query 参数（withTotal=1 恒随）", async () => {
    await mount(async () => ({ items: [rowOf("ap_dl")], total: 1 }), "/approvals?tab=pending&q=预算&risk=high&since=7d");
    const first = listUrls()[0] ?? "";
    expect(first).toContain(`q=${encodeURIComponent("预算")}`);
    expect(first).toContain("risk=high");
    // since 的 URL 形制是相对窗，服务端契约是 ISO 截止时刻：上行的是换算后的 ISO。
    expect(first).toMatch(/since=\d{4}-\d{2}-\d{2}T\d{2}(%3A|:)\d{2}(%3A|:)\d{2}/);
    expect(first).toContain("withTotal=1");
    expect(first).toContain("status=pending");
  });

  it("① actor 留在 URL 但永不进列表请求——分桶底集保持全量", async () => {
    await mount(
      async () => ({ items: [rowOf("ap_ac", { approvers: ["human:7", "human:8"] })], total: 1 }),
      "/approvals?tab=pending&actor=human%3A7",
    );
    expect(listUrls().every((u) => !u.includes("actor=")), "actor= 不上服务端请求").toBe(true);
    await openFilters();
    expect(qa("apv-actor-buckets"), "桶轨仍在（本地维）").toBeTruthy();
  });

  it("② 服务端 total 上屏为真总数；total 缺席时诚实回退，不造假 0", async () => {
    await mount(async () => ({ items: [rowOf("ap_t1"), rowOf("ap_t2")], total: 42 }));
    expect(qa("apv6-summary-scope")?.textContent).toBe("共 42 条 / 已加载 2 条");
    expect(qa("apv-page-count")?.textContent).toBe("共 42 条 / 已加载 2 条");
    expect(text()).not.toContain("非全量");

    await mount(async () => ({ items: [rowOf("ap_t1")] }));
    expect(qa("apv6-summary-scope")?.textContent).toBe("已加载 1 条（非全量）");
    expect(text(), "无 total 不报「共」").not.toContain("共 1 条");
    expect(text(), "无 total 不造假 0").not.toContain("共 0 条");
  });

  it("③ 过滤在场时 loadMore 带同 filters + cursor", async () => {
    let second = 0;
    await mount(
      async (url) => {
        if (url.includes("cursor=")) {
          second += 1;
          return { items: [rowOf("ap_p2")], total: 3 };
        }
        return { items: [rowOf("ap_p1")], nextCursor: "cur_f1", total: 3 };
      },
      "/approvals?tab=pending&risk=high",
    );
    expect(listUrls()[0]).toContain("risk=high");
    await act(async () => {
      (qa("apv-page-more") as HTMLButtonElement).click();
    });
    await waitFor(() => second === 1, "second page requested");
    const last = listUrls().at(-1) ?? "";
    expect(last).toContain("cursor=cur_f1");
    expect(last).toContain("risk=high"); // 续读带同 filters
    expect(last).toContain("withTotal=1");
    expect(text()).toContain("服务端过滤单 ap_p2");
  });

  it("④ 切换过滤重置分页：回到第一页、旧行被新过滤的行替换", async () => {
    await mount(
      async (url) => {
        if (url.includes("risk=low")) return { items: [rowOf("ap_lo", { riskLevel: "low" })], total: 1 };
        if (url.includes("cursor=")) return { items: [rowOf("ap_hi2")], total: 2 };
        return { items: [rowOf("ap_hi")], nextCursor: "cur_hi", total: 2 };
      },
      "/approvals?tab=pending&risk=high",
    );
    await act(async () => {
      (qa("apv-page-more") as HTMLButtonElement).click();
    });
    await waitFor(() => text().includes("服务端过滤单 ap_hi2"), "两页都在屏上");
    await openFilters();
    await act(async () => {
      (qa("apv-risk-low") as HTMLButtonElement).click();
    });
    await waitFor(() => !!qa("apr5-row-ap_lo"), "新过滤的行上屏");
    expect(text(), "旧过滤的行被替换，不混入").not.toContain("服务端过滤单 ap_hi");
    const last = listUrls().at(-1) ?? "";
    expect(last).toContain("risk=low");
    expect(last).not.toContain("cursor="); // 切换过滤不带走旧游标
    expect(last).toContain("withTotal=1");
  });

  it("⑤ 过期响应不覆盖新过滤结果（乱序回包）", async () => {
    const resolvers = new Map<string, (value: unknown) => void>();
    api.fetchJSON.mockImplementation(
      (url: string) =>
        new Promise((resolve) => {
          resolvers.set(String(url), resolve);
        }),
    );
    // 自定义挂载：首包故意不答（等 settle 会超时），直接拿在飞的第一个请求。
    await act(async () => {
      root?.unmount();
    });
    document.body.replaceChildren();
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => {
      root?.render(
        <MemoryRouter initialEntries={["/approvals?tab=pending"]}>
          <ApprovalsPendingModulePage />
        </MemoryRouter>,
      );
    });
    expect(listUrls()).toHaveLength(1);
    const firstUrl = listUrls()[0];
    // 第一个请求在飞时输入关键字：debounce 提交后发出第二个请求（带 q）。
    await act(async () => {
      (qa("apv-filter-toggle") as HTMLButtonElement).click();
    });
    const box = qa("apv8-search") as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(box, "甲");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await waitFor(() => listUrls().length === 2, "debounce 发出第二个请求");
    const secondUrl = listUrls()[1];
    expect(secondUrl).toContain(`q=${encodeURIComponent("甲")}`);
    // 先回新过滤（甲）的包，再回旧（无过滤）的包——旧包必须被票号机制丢弃。
    const resolveSecond = resolvers.get(secondUrl)!;
    const resolveFirst = resolvers.get(firstUrl)!;
    await act(async () => {
      resolveSecond({ items: [rowOf("ap_new")], total: 1 });
    });
    await waitFor(() => text().includes("服务端过滤单 ap_new"), "新过滤结果上屏");
    await act(async () => {
      resolveFirst({ items: [rowOf("ap_old")], total: 9 });
    });
    await act(async () => {});
    expect(text(), "旧响应不覆盖新过滤结果").toContain("服务端过滤单 ap_new");
    expect(text()).not.toContain("服务端过滤单 ap_old");
  });

  it("⑤ 过滤请求失败：error 三态照旧，重试仍带同 filters", async () => {
    let attempts = 0;
    await mount(
      async (url) => {
        attempts += 1;
        if (url.includes("risk=high")) {
          throw new ApiError("boom", { status: 500, body: "", url, requestId: "req-sf-500" });
        }
        return { items: [rowOf("ap_ok")] };
      },
      "/approvals?tab=pending&risk=high",
    );
    expect(qa("apv-state")?.getAttribute("data-phase")).toBe("error");
    expect(text()).toContain("req-sf-500");
    await act(async () => {
      (qa("apr5-retry") as HTMLButtonElement).click();
    });
    await waitFor(() => attempts === 2, "重试再发一次");
    expect(listUrls().at(-1)).toContain("risk=high"); // 重试带同 filters
    expect(listUrls().at(-1)).toContain("withTotal=1");
  });

  it("⑤ denied 三态不因过滤腿改形（403 同一具形体）", async () => {
    await mount(
      async (url) => {
        throw new ApiError("no", { status: 403, body: "", url, requestId: "req-sf-403" });
      },
      "/approvals?tab=pending&risk=medium",
    );
    expect(qa("apv-state")?.getAttribute("data-phase")).toBe("denied");
    expect(text()).toContain("暂时无法查看审批申请");
    expect(listUrls().every((u) => u.includes("risk=medium") && u.includes("withTotal=1"))).toBe(true);
  });
});