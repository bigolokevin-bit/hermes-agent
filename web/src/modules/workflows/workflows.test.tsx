// @vitest-environment jsdom
// 工作流只读页：BFF `/agent-api/api/workflows?limit=20`、hasMore 无 total 文案、
// 502 走 failureCopy 并点名读口、status 列优先服务端 statusLabel（缺标签回原码）；
// 空描述「无描述」、375 无固定宽；
// 类型列只用服务端 flowTypeLabel（未知码回原码），flowType 筛选走服务端且空态如实。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-error";
import { failureCopy } from "@/components/console/failureCopy";
import { pickOption, selectValue } from "@/shell/selectHarness";
import { must, mustText } from "@/test/must";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

import { WorkflowsModulePage } from "./WorkflowsModulePage";
import { readWorkflowPage } from "./workflows";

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

async function render(): Promise<void> {
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <MemoryRouter initialEntries={["/workflows"]}>
        <WorkflowsModulePage />
      </MemoryRouter>,
    );
  });
}

async function mount(payload: unknown): Promise<void> {
  api.fetchJSON.mockReset();
  api.fetchJSON.mockResolvedValue(payload);
  await render();
  await waitFor(() => document.querySelector("[data-testid='workflows-loading']") === null, "settled");
}

/** Every URL the page asked for, in order. */
function urls(): string[] {
  return api.fetchJSON.mock.calls.map((call) => String(call[0]));
}

/** URL-aware resolved-value stub, for reads whose answer depends on the query. */
function routeBy(answers: (url: string) => unknown): void {
  api.fetchJSON.mockReset();
  api.fetchJSON.mockImplementation((url: string) => Promise.resolve(answers(url)));
}

/** Choose a ConsoleSelect option and wait for the read it starts to settle. */
async function pickType(label: string): Promise<void> {
  const before = api.fetchJSON.mock.calls.length;
  await pickOption("workflows-type-filter", label);
  await waitFor(() => api.fetchJSON.mock.calls.length === before + 1, `${label} 的读取已发起`);
  await waitFor(() => document.querySelector("[data-testid='workflows-loading']") === null, "筛选后落定");
}

const ITEMS = [
  {
    flowId: "285e7a0d-1111-4c2b-9d8e-000000000001",
    name: "L4V22B3",
    description: "",
    flowType: 5,
    status: 2,
    statusLabel: "在线",
    createdAt: "2026-11-13T21:52:26",
    updatedAt: "2026-11-14T09:29:03",
    ownerName: "opsadmin",
    write: true,
    versionCount: 0,
    hasVersions: false,
  },
  {
    flowId: "9a8b7c6d-2222-4c2b-9d8e-000000000002",
    name: "L4V22B4",
    description: "运营审批流",
    flowType: 5,
    status: 7,
    statusLabel: null,
    createdAt: "2026-11-13T21:52:26",
    updatedAt: "2026-11-14T09:29:03",
    ownerName: "opsadmin",
    write: false,
    versionCount: 2,
    hasVersions: true,
  },
];

const page = (hasMore: boolean, items: unknown = ITEMS) => ({
  items,
  pageSize: 20,
  hasMore,
  nextCursor: hasMore ? "cursor-2" : null,
  source: "bisheng",
});

// 块体而非箭头：`mockReset()` 返回 mock 本身，箭头会把 mock 当成钩子的清理函数
// 注册，vitest 随后在收尾时零参调用它 —— 于是每次都会多出一条 `fetchJSON()` 假读数。
beforeEach(() => {
  api.fetchJSON.mockReset();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

describe("workflows read", () => {
  it("asks the BFF route with limit=20 and renders name + first 8 chars of flowId", async () => {
    await mount(page(false));
    expect(api.fetchJSON).toHaveBeenCalledWith("/agent-api/api/workflows?limit=20");
    expect(document.querySelectorAll("[data-testid='workflows-row']")).toHaveLength(2);
    const first = mustText("workflows-row", document.body);
    expect(first).toContain("L4V22B3");
    expect(first).toContain("285e7a0d");
    expect(first).not.toContain("285e7a0d-1111-4c2b");
  });

  it("hasMore=true reads 「已加载 N 条（还有更多）」 and never prints a total", async () => {
    await mount(page(true));
    expect(mustText("workflows-status-line", document.body)).toBe("已加载 2 条（还有更多）");
    const text = document.body.textContent;
    expect(text).not.toMatch(/共\s*\d+\s*个/);
  });

  it("hasMore=false says 「已加载 N 条」 without the more-hint", async () => {
    await mount(page(false));
    const line = mustText("workflows-status-line", document.body);
    expect(line).toBe("已加载 2 条");
    expect(line).not.toContain("还有更多");
  });

  it("502 goes through failureCopy, names the read port, and never shows the empty list", async () => {
    api.fetchJSON.mockReset();
    api.fetchJSON.mockImplementation((url?: string) => {
      if (!url) return Promise.resolve({});
      return Promise.reject(
        new ApiError("upstream unreachable", {
          status: 502,
          body: '{"code":"workflow.upstream_unreachable"}',
          url,
        }),
      );
    });
    await render();
    await waitFor(() => document.querySelector("[data-testid='workflows-error']") !== null, "error shown");

    const headline = failureCopy("read_failed").headline;
    expect(mustText("workflows-error-headline", document.body)).toBe(headline);
    expect(mustText("workflows-error-port", document.body)).toContain("/api/workflows");
    expect(document.querySelector("[data-testid='workflows-empty']")).toBeNull();
    expect(document.querySelector("[data-testid='workflows-table-wrap']")).toBeNull();
    expect(document.body.textContent).not.toContain("没有工作流");
  });

  it("shows the server's status label and prints an unknown code as the raw number", async () => {
    await mount(page(false));
    const statuses = [...document.querySelectorAll("[data-testid='workflows-status']")].map(
      (node) => must(node, "workflows-status").textContent,
    );
    // 「在线」 rides in on the BFF's statusLabel — the raw 2 must not leak;
    // 7 is an unknown code with a null label, so it prints as-is.
    expect(statuses).toEqual(["在线", "7"]);
    expect(statuses[0]).not.toContain("2");
    const header = must(
      document.querySelector("th[title='上游 status：服务端给出标签时显示标签，否则显示原始码']"),
      "status column header title",
    );
    expect(header.textContent).toBe("状态");
    const text = document.body.textContent;
    for (const label of ["已发布", "草稿", "运行中"]) expect(text).not.toContain(label);
  });

  it("prints the raw code when the server sends an empty statusLabel", async () => {
    await mount(page(false, [{ ...ITEMS[0], status: 2, statusLabel: "" }]));
    const cell = must(
      document.querySelector("[data-testid='workflows-status']"),
      "status cell with an empty label",
    ).textContent;
    expect(cell).toBe("2");
  });

  it("reads 「—」 when the row carries neither a label nor a code", async () => {
    await mount(page(false, [{ ...ITEMS[1], status: null, statusLabel: null }]));
    const cell = must(
      document.querySelector("[data-testid='workflows-status']"),
      "status cell with no label and no code",
    ).textContent;
    expect(cell).toBe("—");
  });

  it("renders an empty description as 「无描述」, keeping a real one verbatim", async () => {
    await mount(page(false));
    const cells = [...document.querySelectorAll("[data-testid='workflows-description']")].map(
      (node) => must(node, "workflows-description").textContent,
    );
    expect(cells).toEqual(["无描述", "运营审批流"]);
  });

  it("shows the server's flow-type label when the backend sends one", async () => {
await mount(
page(false, [
{
...ITEMS[0],
flowTypeLabel: "助手",
},
]),
);
const cells = [...document.querySelectorAll("[data-testid='workflows-flow-type']")].map(
(node) => must(node, "workflows-flow-type").textContent,
);
expect(cells).toEqual(["助手"]);
});

it("prints the raw flow_type number when no label is sent, and never invents one", async () => {
await mount(page(false));
const cells = [...document.querySelectorAll("[data-testid='workflows-flow-type']")].map(
(node) => must(node, "workflows-flow-type").textContent,
);
// Fixtures carry flowType 5 and no flowTypeLabel: the page prints 5.
expect(cells).toEqual(["5", "5"]);
const tableText = mustText("workflows-table-wrap", document.body);
for (const label of ["助手", "工作流", "托管"]) expect(tableText).not.toContain(label);
const header = must(
document.querySelector("th[title='上游 flow_type：服务端给出标签时显示标签，否则显示原始码']"),
"flow type column header title",
);
expect(header.textContent).toBe("类型");
});

it("keeps the page and list at fluid width (no fixed-width classes) for 375", async () => {
    await mount(page(false));
    const pageEl = must(document.querySelector("[data-testid='workflows-page']"), "workflows-page");
    expect(pageEl.className).toContain("min-w-0");
    expect(pageEl.className).toContain("w-full");
    expect(pageEl.className).toContain("max-w-full");
    const wrap = must(document.querySelector("[data-testid='workflows-table-wrap']"), "table wrap");
    expect(wrap.className).toContain("overflow-x-auto");
    const table = must(wrap.querySelector("table"), "workflows table");
    expect(table.className).not.toMatch(/\bw-\[[^\]]+\]/);
    const fixed = [...pageEl.querySelectorAll("*")].filter((node) =>
      /\b(?:w|min-w|max-w)-\[\d+(?:px|rem)\]/.test(node.className),
    );
    expect(fixed).toEqual([]);
  });

  it("sends no flowType until a filter is picked, then re-reads with it", async () => {
    await mount(page(false));
    expect(urls()).toEqual(["/agent-api/api/workflows?limit=20"]);
    await pickType("助手");
    expect(urls()).toEqual([
      "/agent-api/api/workflows?limit=20",
      "/agent-api/api/workflows?limit=20&flowType=assistant",
    ]);
    expect(selectValue("workflows-type-filter")).toBe("assistant");
  });

  it("goes back to the unfiltered query when the filter returns to 全部", async () => {
    await mount(page(false));
    await pickType("工作流");
    await pickType("全部");
    expect(urls()[urls().length - 1]).toBe("/agent-api/api/workflows?limit=20");
  });

  it("shows the server's 助手 label in the type cell and keeps 5 out of it", async () => {
    await mount(page(false, ITEMS.map((item) => ({ ...item, flowTypeLabel: "助手" }))));
    const cells = [...document.querySelectorAll("[data-testid='workflows-flow-type']")].map(
      (node) => must(node, "workflows-flow-type").textContent,
    );
    expect(cells).toEqual(["助手", "助手"]);
    expect(cells).not.toContain("5");
  });

  it("prints an unknown code as the raw number when the server sends a null label", async () => {
    await mount(page(false, [{ ...ITEMS[0], flowType: 99, flowTypeLabel: null }]));
    const cell = must(
      document.querySelector("[data-testid='workflows-flow-type']"),
      "type cell for an unknown code",
    ).textContent;
    expect(cell).toBe("99");
    expect(mustText("workflows-table-wrap", document.body)).not.toMatch(/助手|工作流|托管/);
  });

  it("keeps flowTypeLabel null in the parsed row instead of an empty string", () => {
    expect(readWorkflowPage(page(false, [{ ...ITEMS[0], flowTypeLabel: null }])).rows[0]).toMatchObject({
      flowType: 5,
      flowTypeLabel: null,
    });
    expect(readWorkflowPage(page(false, [ITEMS[0]])).rows[0].flowTypeLabel).toBeNull();
  });

  it("keeps statusLabel null in the parsed row instead of an empty string", () => {
    expect(readWorkflowPage(page(false, [{ ...ITEMS[0], statusLabel: null }])).rows[0]).toMatchObject({
      status: 2,
      statusLabel: null,
    });
    // a missing key reads as null too, never as 「在线」 leaking from the fixture
    expect(readWorkflowPage(page(false, [{ ...ITEMS[0], statusLabel: undefined }])).rows[0].statusLabel).toBeNull();
    expect(readWorkflowPage(page(false, [ITEMS[0]])).rows[0].statusLabel).toBe("在线");
  });

  it("says the upstream returned nothing of that type when a filtered read is empty", async () => {
    routeBy((url) => (url.includes("flowType=") ? page(false, []) : page(false)));
    await render();
    await waitFor(() => document.querySelector("[data-testid='workflows-loading']") === null, "settled");
    await pickType("托管");
    expect(mustText("workflows-empty-headline", document.body)).toBe("上游未返回该类型的条目");
    expect(mustText("workflows-status-line", document.body)).toBe("读取成功，上游未返回该类型的条目");
    expect(mustText("workflows-empty", document.body)).not.toContain("服务已响应，没有工作流");
    expect(must(document.querySelector("[data-testid='workflows-reload']"), "空态重新读取")).toBeTruthy();
  });

  it("keeps the retry button on a failed filtered read and retries with the filter", async () => {
    const fail = (url?: string) =>
      Promise.reject(
        new ApiError("upstream unreachable", {
          status: 502,
          body: '{"code":"workflow.upstream_unreachable"}',
          url: url ?? "",
        }),
      );
    api.fetchJSON.mockReset();
    api.fetchJSON.mockImplementation((url?: string) => fail(url));
    await render();
    await waitFor(() => document.querySelector("[data-testid='workflows-error']") !== null, "error shown");
    await pickType("助手");
    await waitFor(() => document.querySelector("[data-testid='workflows-error']") !== null, "error stays");
    const retry = must(document.querySelector("[data-testid='workflows-retry']"), "失败态重试按钮");
    const before = api.fetchJSON.mock.calls.length;
    await act(async () => {
      (retry as HTMLElement).click();
    });
    await waitFor(() => api.fetchJSON.mock.calls.length > before, "重试再读一次");
    expect(urls()[urls().length - 1]).toBe("/agent-api/api/workflows?limit=20&flowType=assistant");
  });
});

describe("workflows paging", () => {
  it("hasMore=false hides the paging control entirely", async () => {
    await mount(page(false));
    expect(document.querySelector("[data-testid='workflows-load-more']")).toBeNull();
    expect(document.querySelector("[data-testid='workflows-more-no-cursor']")).toBeNull();
  });

  it("loads the next page with the server's cursor, appends, and never repeats a flowId", async () => {
    const second = {
      flowId: "33333333-3333-4c2b-9d8e-000000000003",
      name: "第二页的行",
      description: "",
      flowType: 5,
      status: 2,
      statusLabel: "在线",
      createdAt: "2026-11-13T21:52:26",
      updatedAt: "2026-11-14T09:29:03",
      ownerName: "opsadmin",
      write: false,
      versionCount: 0,
      hasVersions: false,
    };
    routeBy((url) =>
      url.includes("cursor=cursor-2")
        ? { items: [ITEMS[0], second], pageSize: 20, hasMore: false, nextCursor: null, source: "bisheng" }
        : page(true),
    );
    await render();
    await waitFor(() => document.querySelector("[data-testid='workflows-loading']") === null, "首屏落定");
    const more = must(document.querySelector("[data-testid='workflows-load-more']"), "加载下一页按钮");
    expect((more as HTMLElement).textContent).toContain("每页 20 条");
    await act(async () => {
      (more as HTMLElement).click();
    });
    await waitFor(() => urls()[urls().length - 1].includes("cursor=cursor-2"), "第二页请求带上游标");
    await waitFor(() => document.querySelectorAll("[data-testid='workflows-row']").length === 3, "追加后三行");
    expect(urls()[urls().length - 1]).toBe("/agent-api/api/workflows?limit=20&cursor=cursor-2");
    expect(mustText("workflows-status-line", document.body)).toBe("已加载 3 条");
    const names = mustText("workflows-table-wrap", document.body);
    expect(names.match(/L4V22B3/g)).toHaveLength(1);
    expect(document.querySelector("[data-testid='workflows-load-more']")).toBeNull();
  });

  it("a failed next page keeps the rows already read and names the request", async () => {
    routeBy((url) =>
      url.includes("cursor=cursor-2")
        ? Promise.reject(new ApiError("502: request.upstream", { status: 502, body: "{\"code\":\"request.upstream\"}", url }))
        : page(true),
    );
    await render();
    await waitFor(() => document.querySelector("[data-testid='workflows-loading']") === null, "首屏落定");
    const more = must(document.querySelector("[data-testid='workflows-load-more']"), "加载下一页按钮");
    await act(async () => {
      (more as HTMLElement).click();
    });
    await waitFor(() => document.querySelector("[data-testid='workflows-more-error']") !== null, "追加失败上屏");
    expect(document.querySelectorAll("[data-testid='workflows-row']")).toHaveLength(2);
    const copy = mustText("workflows-more-error", document.body);
    expect(copy.length).toBeGreaterThan(0);
    expect(must(document.querySelector("[data-testid='workflows-load-more']"), "按钮仍在")).not.toBeNull();
  });

  it("hasMore without a cursor explains instead of requesting page one again", async () => {
    await mount({ items: ITEMS, pageSize: 20, hasMore: true, nextCursor: null, source: "bisheng" });
    expect(document.querySelector("[data-testid='workflows-load-more']")).toBeNull();
    expect(mustText("workflows-more-no-cursor", document.body)).toContain("没有给出下一页的游标");
    expect(urls()).toHaveLength(1);
  });
});
