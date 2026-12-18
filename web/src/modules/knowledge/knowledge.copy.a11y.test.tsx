// R167 — 知识复制控件的键盘与焦点护栏（纯测试单：禁改产品；缺属性只记缺口）。
// 单库详情改为单表后，保留检索面/列表面的复制控件断言：
// 原生 BUTTON、键盘不重复触发、一键一次复制、每面一个播报器、拒写兜底与空行 disabled。
// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-error";

const fetchMock = vi.fn();
vi.mock("@/lib/fetchJson", () => ({
  fetchJsonStrict: (url: string) => fetchMock(url),
}));

import KnowledgeModulePage from "./KnowledgeModulePage";
import { must } from "@/test/must";

const SPACES = "/agent-api/api/knowledge/spaces?limit=20";
const DOCUMENTS_PLAIN = "/agent-api/api/documents?limit=50";

function fail(status: number, message: string, requestId?: string): Promise<never> {
  return Promise.reject(new ApiError(message, { status, body: "", url: "/agent-api/api/test", requestId }));
}

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function render(path = "/knowledge") {
  act(() => root.unmount());
  root = createRoot(container);
  await act(async () => {
    root.render(
      createElement(
        MemoryRouter,
        { initialEntries: [path] },
        createElement(KnowledgeModulePage),
      ),
    );
  });
  await act(async () => {});
}

const btn = (testid: string) => document.querySelector(`button[data-testid="${testid}"]`) as HTMLButtonElement | null;
const anyEl = (testid: string) => document.querySelector(`[data-testid="${testid}"]`);
const urls = () => fetchMock.mock.calls.map((c: unknown[]) => String(c[0]));

async function fireClick(node: Element | null, label: string) {
  expect(node, label).toBeTruthy();
  await act(async () => {
    node?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await act(async () => {});
}

const A = { documentId: "d_a", fileName: "A 手册.pdf", mimeType: "pdf", sizeBytes: 2048, updatedAt: "2026-11-19T07:00:00Z" };
const B = { documentId: "d_b", fileName: "B 表.xlsx", mimeType: "xlsx", sizeBytes: 1024, updatedAt: "2026-11-19T06:00:00Z" };
const EMPTY = { mimeType: "pdf", sizeBytes: 9 }; // 无名无标识
const SP = {
  asOf: "2026-11-19T08:00:00Z",
  items: [{ spaceId: "sp_x", name: "测试知识库", docCount: 2, status: "synced" }],
};
const wire = () =>
  fetchMock.mockImplementation((url: string) => {
    if (url === SPACES) return Promise.resolve(SP);
    if (url === DOCUMENTS_PLAIN) return Promise.resolve({ asOf: SP.asOf, documents: [A, B, EMPTY] });
    return fail(404, "这个数据接口还没有接入。", "rid-r167");
  });

describe("knowledge copy controls keyboard & focus guards (R167, tests only)", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("① copy affordances are native BUTTONs reachable by Tab; keydown does not double-fire; click copies exactly once with zero requests", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    wire();
    await render("/knowledge?tab=spaces");
    const searchBtn = btn("kn-row-copy-0")!;
    const listBtn = btn("knI-copy")!;
    const hitsBtn = btn("knG-copy")!;
    expect(searchBtn.tagName).toBe("BUTTON");
    expect(searchBtn.disabled).toBe(false);
    expect(searchBtn.tabIndex).toBeGreaterThanOrEqual(0);
    expect(searchBtn.getAttribute("type")).toBe("button");
    expect(listBtn.tagName).toBe("BUTTON");
    expect(hitsBtn.tagName).toBe("BUTTON");
    const c0 = urls().length;
    searchBtn.focus();
    for (const key of ["Enter", " "]) {
      await act(async () => {
        searchBtn.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
      });
    }
    expect(writeText).not.toHaveBeenCalled();
    await fireClick(searchBtn, "kn-row-copy-0");
    expect(writeText).toHaveBeenCalledTimes(1);
    await fireClick(listBtn, "knI-copy");
    expect(writeText).toHaveBeenCalledTimes(2);
    await fireClick(hitsBtn, "knG-copy");
    expect(writeText).toHaveBeenCalledTimes(3);
    expect(urls().length).toBe(c0);
  });

  it("② success reads out 已复制 once on the clicked face's status; each face owns exactly one live region for copy", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    wire();
    await render("/knowledge?tab=spaces");
    expect(document.querySelectorAll('[data-testid="kn-row-copy-status"]').length).toBe(1);
    expect(document.querySelectorAll('[data-testid="knI-copy-status"]').length).toBe(1);
    expect(document.querySelectorAll('[data-testid="knG-copy-status"]').length).toBe(1);
    const rowStatus = anyEl("kn-row-copy-status")!;
    expect(rowStatus.getAttribute("role")).toBe("status");
    expect(rowStatus.getAttribute("aria-live")).toBe("polite");
    expect((rowStatus.textContent ?? "").trim()).toBe("");
    await fireClick(btn("kn-row-copy-0"), "search copy");
    await act(async () => {});
    expect((must(anyEl("kn-row-copy-status"), "文本节点").textContent).trim()).toBe("已复制");
    expect((must(anyEl("knI-copy-status"), "文本节点").textContent).trim()).toBe("");
    await fireClick(btn("knI-copy"), "list copy");
    await act(async () => {});
    expect((must(anyEl("knI-copy-status"), "文本节点").textContent).trim()).toContain("已复制");
  });

  it("③ rejection fallback: read-only focusable textarea whose value is byte-equal to the delivered text", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("denied"));
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    wire();
    await render("/knowledge?tab=spaces");
    await fireClick(btn("kn-row-copy-0"), "search copy (reject)");
    await act(async () => {});
    const ta = document.querySelector('[data-testid="kn-row-copy-fallback"]') as HTMLTextAreaElement | null;
    expect(ta).toBeTruthy();
    expect(ta?.tagName).toBe("TEXTAREA");
    expect(ta?.readOnly).toBe(true);
    expect(ta?.tabIndex).toBeGreaterThanOrEqual(0);
    expect(ta?.value.split("\n")[1]).toContain("A 手册.pdf");
    expect(ta?.value).toBe(String(writeText.mock.calls[0][0]));
    expect((must(anyEl("kn-row-copy-status"), "文本节点").textContent)).toContain("剪贴板没接受");
  });

  it("④ uncopyable row: button is native-disabled (thus out of the tab order per UA), with the verbatim honest title", async () => {
    const writeText = vi.fn();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    wire();
    await render("/knowledge?tab=spaces");
    const emptySearch = btn("kn-row-copy-2");
    expect(emptySearch).toBeTruthy();
    expect(emptySearch?.disabled).toBe(true);
    expect(emptySearch?.getAttribute("title")).toBe("这一行没有可复制的文档内容：文档名与标识都没给出。");
    await fireClick(emptySearch, "disabled search copy");
    expect(writeText).not.toHaveBeenCalled();
  });
});
