// @vitest-environment jsdom
// 工作流只读页：BFF `/agent-api/api/workflows?limit=20`、hasMore 无 total 文案、
// 502 走 failureCopy 并点名读口、status 原样数字、空描述「无描述」、375 无固定宽。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-error";
import { failureCopy } from "@/components/console/failureCopy";
import { must, mustText } from "@/test/must";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

import { WorkflowsModulePage } from "./WorkflowsModulePage";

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

const ITEMS = [
  {
    flowId: "285e7a0d-1111-4c2b-9d8e-000000000001",
    name: "L4V22B3",
    description: "",
    flowType: 5,
    status: 2,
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
    createdAt: "2026-11-13T21:52:26",
    updatedAt: "2026-11-14T09:29:03",
    ownerName: "opsadmin",
    write: false,
    versionCount: 2,
    hasVersions: true,
  },
];

const page = (hasMore: boolean) => ({
  items: ITEMS,
  pageSize: 20,
  hasMore,
  nextCursor: hasMore ? "cursor-2" : null,
  source: "bisheng",
});

beforeEach(() => api.fetchJSON.mockReset());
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

  it("prints the raw upstream status number and invents no status label", async () => {
    await mount(page(false));
    const statuses = [...document.querySelectorAll("[data-testid='workflows-status']")].map(
      (node) => must(node, "workflows-status").textContent,
    );
    expect(statuses).toEqual(["2", "7"]);
    const header = must(
      document.querySelector("th[title='上游状态码，语义未接入']"),
      "status column header title",
    );
    expect(header.textContent).toBe("状态");
    const text = document.body.textContent;
    for (const label of ["已发布", "草稿", "运行中"]) expect(text).not.toContain(label);
  });

  it("renders an empty description as 「无描述」, keeping a real one verbatim", async () => {
    await mount(page(false));
    const cells = [...document.querySelectorAll("[data-testid='workflows-description']")].map(
      (node) => must(node, "workflows-description").textContent,
    );
    expect(cells).toEqual(["无描述", "运营审批流"]);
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
});
