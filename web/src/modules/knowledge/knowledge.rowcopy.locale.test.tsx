// R226/R227 — 类型/大小人话与复制载体同源护栏（单库详情单表后保留检索面的载体断言）。
// 载体：检索表屏上格（kn6-search-type / kn6-search-size）、行钮串（kn-row-copy-<i>）、
// 清单复制 knG 数据行；kn-doc-copy 单控件非行数。裸 MIME / 裸字节不上屏，只在 title。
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

async function clickNode(node: Element | null | undefined, label: string) {
  expect(node, label).toBeTruthy();
  await act(async () => {
    (node as Element).dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await act(async () => {});
}

const q = (testid: string) => document.querySelector(`[data-testid="${testid}"]`);
const txt = (el: Element | null | undefined) => (must(el, "文本节点").textContent).replace(/\s+/g, " ").trim();
const urls = () => fetchMock.mock.calls.map((c: unknown[]) => String(c[0]));
const hitRow = (name: string) =>
  [...document.querySelectorAll('[data-testid="kn6-search-row"]')].find((r) => (r.textContent ?? "").includes(name)) ?? null;
const dataLines = (text: string) => text.split("\n").slice(1, -1);
const clipStub = () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
  return writeText;
};

const A = { documentId: "d_a", fileName: "A 手册.pdf", mimeType: "application/pdf", sizeBytes: 2516582, updatedAt: "2026-11-19T07:10:00Z", spaceId: "sp_x", spaceName: "人事知识库" };
const X = { documentId: "d_x", fileName: "X 未知格式.bin", mimeType: "application/x-unknown-9x", sizeBytes: 987654321, updatedAt: "2026-11-19T06:10:00Z", spaceId: "sp_x", spaceName: "人事知识库" };
const M = { documentId: "d_m", fileName: "M 缺项档", updatedAt: "2026-11-19T05:10:00Z", spaceId: "sp_x", spaceName: "人事知识库" };
const SP = {
  asOf: "2026-11-19T08:00:00Z",
  items: [{ spaceId: "sp_x", name: "人事知识库", docCount: 3, status: "synced" }],
};
const wire = (documents: unknown[] = [A, X, M]) =>
  fetchMock.mockImplementation((url: string) => {
    if (url === SPACES) return Promise.resolve(SP);
    if (url === DOCUMENTS_PLAIN) return Promise.resolve({ asOf: SP.asOf, documents });
    return fail(404, "这个数据接口还没有接入。", "rid-r226");
  });

describe("knowledge type/size label parity across carriers (R226)", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it("① type/size cells, row button and knG line agree; bare MIME/bytes never render", async () => {
    const writeText = clipStub();
    wire();
    await render("/knowledge?tab=spaces");
    const rowA = hitRow("A 手册.pdf")!;
    const cellType = txt(rowA.querySelector('[data-testid="kn6-search-type"]'));
    const cellSize = txt(rowA.querySelector('[data-testid="kn6-search-size"]'));
    await clickNode(rowA.querySelector('button[data-testid^="kn-row-copy-"]:not([data-testid*="-space-"])'), "row A");
    const btnCols = String(writeText.mock.calls[0][0]).split("\n")[1].split(" | ");
    expect(btnCols[1]).toBe(cellType);
    expect(btnCols[2]).toBe(cellSize);
    expect(cellType).toBe("PDF");
    expect(cellSize).toBe("2.4 MB");
    writeText.mockClear();
    await clickNode(q("knG-copy"), "knG");
    const fA = dataLines(String(writeText.mock.calls[0][0])).find((l) => l.startsWith("A 手册.pdf"))!.split(" | ");
    expect(fA[2]).toBe(cellType);
    expect(fA[3]).toBe(cellSize);
    const rowX = hitRow("X 未知格式.bin")!;
    expect(txt(rowX.querySelector('[data-testid="kn6-search-type"]'))).toBe("其他类型");
    expect(rowX.querySelector('[data-testid="kn6-search-type"]')?.getAttribute("title")).toBe("application/x-unknown-9x");
    const bodies = txt(q("kn6-search"));
    expect(bodies).not.toMatch(/application\/[a-z0-9.+-]+/i);
    expect(bodies).not.toContain("987654321");
    expect(bodies).not.toContain("2516582");
  });

  it("② missing size/type rows render 「—」 in both carriers; page has no undefined/null", async () => {
    const writeText = clipStub();
    wire();
    await render("/knowledge?tab=spaces");
    const rowM = hitRow("M 缺项档")!;
    const cellType = txt(rowM.querySelector('[data-testid="kn6-search-type"]'));
    const cellSize = txt(rowM.querySelector('[data-testid="kn6-search-size"]'));
    expect(cellType).toBe("—");
    expect(cellSize).toBe("—");
    await clickNode(rowM.querySelector('button[data-testid^="kn-row-copy-"]:not([data-testid*="-space-"])'), "row M");
    const mBtn = String(writeText.mock.calls[0][0]).split("\n")[1].split(" | ");
    expect(mBtn[1]).toBe(cellType);
    expect(mBtn[2]).toBe(cellSize);
    writeText.mockClear();
    await clickNode(q("knG-copy"), "knG");
    const mG = dataLines(String(writeText.mock.calls[0][0])).find((l) => l.startsWith("M 缺项档"))!.split(" | ");
    expect([mG[2], mG[3]]).toEqual(["—", "—"]);
    expect(document.body.textContent ?? "").not.toMatch(/\bundefined\b|\bnull\b/);
  });

  it("③ image/* renders 图片 with no bare MIME; formatBytes boundary stays human", async () => {
    clipStub();
    const png = { documentId: "d_img", fileName: "P 截图.png", mimeType: "image/png", sizeBytes: 51200, updatedAt: "2026-11-19T04:10:00Z", spaceId: "sp_x", spaceName: "人事知识库" };
    const small = { documentId: "d_s", fileName: "S 小档.txt", mimeType: "text/plain", sizeBytes: 999, updatedAt: "2026-11-19T03:10:00Z", spaceId: "sp_x", spaceName: "人事知识库" };
    const edge = { documentId: "d_e", fileName: "E 边界档.txt", mimeType: "text/plain", sizeBytes: 1024, updatedAt: "2026-11-19T02:10:00Z", spaceId: "sp_x", spaceName: "人事知识库" };
    wire([png, small, edge]);
    await render("/knowledge?tab=spaces");
    const row = hitRow("P 截图.png")!;
    expect(txt(row.querySelector('[data-testid="kn6-search-type"]'))).toBe("图片");
    expect(row.querySelector('[data-testid="kn6-search-type"]')?.getAttribute("title")).toBe("image/png");
    expect(txt(row.querySelector('[data-testid="kn6-search-size"]'))).toBe("50.0 KB");
    const bodies = txt(q("kn6-search"));
    expect(bodies).not.toMatch(/image\/[a-z0-9.+-]+/i);
    expect(bodies).not.toContain("51200");
    expect(txt(hitRow("S 小档.txt")!.querySelector('[data-testid="kn6-search-size"]'))).toBe("999 B");
    const edgeRow = hitRow("E 边界档.txt")!;
    expect(txt(edgeRow.querySelector('[data-testid="kn6-search-size"]'))).toBe("1.0 KB");
    expect(txt(edgeRow.querySelector('[data-testid="kn6-search-type"]'))).toBe("其他类型");
    expect(edgeRow.querySelector('[data-testid="kn6-search-type"]')?.getAttribute("title")).toBe("text/plain");
    expect(bodies).not.toContain("1024");
  });

  it("④ copy churn adds zero requests and row buttons match visible rows", async () => {
    const writeText = clipStub();
    wire();
    await render("/knowledge?tab=spaces");
    const u0 = urls().slice().sort().join("|");
    await clickNode(q("knG-copy"), "knG");
    await clickNode(hitRow("A 手册.pdf")?.querySelector('button[data-testid^="kn-row-copy-"]:not([data-testid*="-space-"])'), "row A");
    expect(writeText).toHaveBeenCalledTimes(2);
    expect(urls().slice().sort().join("|")).toBe(u0);
    const rows = container.querySelectorAll('[data-testid="kn6-search-row"]').length;
    const btns = container.querySelectorAll('button[data-testid^="kn-row-copy-"]').length;
    const gLines = dataLines(String(writeText.mock.calls[0][0])).length;
    expect([rows, btns, gLines]).toEqual([3, 3, 3]);
  });
});
