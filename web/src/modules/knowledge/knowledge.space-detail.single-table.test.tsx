// 单库详情单表契约（Oracle 盘点 Step 3）：
// 单库详情只留下一张文件表 kn-upload-list，行来自文件级读口 /agent-api/api/knowledge/files；
// 不再发 /api/documents?spaceId=… 的库级重复读，也不再渲染 kn3-docs / knF / knE / 类型桶 / 抽屉
// 等已删除的详情表 UI。以下覆盖有文件 / 真空 / 读口失败 / malformed / attempt 语义与列表检索回归。
// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-error";

const fetchMock = vi.fn();
vi.mock("@/lib/fetchJson", () => ({
  fetchJsonStrict: (url: string) => fetchMock(url),
}));

import { failureCopy } from "@/components/console/failureCopy";
import KnowledgeModulePage from "./KnowledgeModulePage";
import { must } from "@/test/must";

const SPACES = "/agent-api/api/knowledge/spaces?limit=20";
const DOCUMENTS_PLAIN = "/agent-api/api/documents?limit=50";
const FILES_URL = "/agent-api/api/knowledge/files?knowledgeId=sp_1";
const UPLOAD_URL = "/agent-api/api/knowledge/upload/sp_1";
const PROCESS_URL = "/agent-api/api/knowledge/process";
const READ_FAILED = failureCopy("read_failed").headline;
const FILES_NOT_YET = "上游文件列表里还没出现这个文件";

type Answer = { ok: boolean; status: number; headers: Headers; text: () => Promise<string> };
function answer(status: number, body: unknown, requestId = "rid-st1"): Answer {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-type": "application/json", "x-console-request-id": requestId }),
    text: () => Promise.resolve(text),
  };
}
function LocationProbe() {
  return createElement("div", { "data-testid": "loc" }, useLocation().search);
}

const nativeFetch = vi.fn();
let filesItems: Array<Record<string, unknown>> = [];
let filesAnswer: () => Promise<Answer> = () =>
  Promise.resolve(answer(200, { items: filesItems, count: filesItems.length, source: "file_list", asOf: null }));
let processGate: Promise<Answer> | null = null;

function wireJson() {
  fetchMock.mockImplementation((url: string) => {
    if (url === SPACES) {
      return Promise.resolve({
        asOf: "2026-11-19T08:00:00Z",
        items: [{ spaceId: "sp_1", name: "制度知识库", docCount: 1, status: "synced" }],
      });
    }
    if (url === DOCUMENTS_PLAIN) return Promise.resolve({ asOf: "2026-11-19T08:00:00Z", documents: [] });
    return Promise.reject(new ApiError("这个数据接口还没有接入。", { status: 404, body: "", url, requestId: "rid-n" }));
  });
}
function wireNative() {
  nativeFetch.mockImplementation((url: string) => {
    if (url.startsWith(FILES_URL)) return filesAnswer();
    if (url === UPLOAD_URL) return Promise.resolve(answer(200, { status_code: 200, data: { file_path: "/tmp/u/制度.pdf" } }));
    if (url === PROCESS_URL) return processGate ?? Promise.resolve(answer(200, { status_code: 200 }));
    if (url.includes("/knowledge/file/")) return Promise.resolve(answer(200, {}));
    return Promise.resolve(answer(404, {}));
  });
}

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function flush() {
  await act(async () => {
    await new Promise((done) => setTimeout(done, 0));
  });
}
async function render(path = "/knowledge?tab=spaces&panel=spaces&space=sp_1") {
  act(() => root.unmount());
  root = createRoot(container);
  await act(async () => {
    root.render(
      createElement(
        MemoryRouter,
        { initialEntries: [path] },
        createElement(KnowledgeModulePage),
        createElement(LocationProbe),
      ),
    );
  });
  await flush();
  await flush();
}
const q = (testid: string) => document.querySelector(`[data-testid="${testid}"]`);
const detailTables = () => must(q("knv-spaces-detail-pane"), "knv-spaces-detail-pane").querySelectorAll("table");
const nodeText = (testid: string) => (must(q(testid), testid).textContent ?? "").replace(/\s+/g, " ").trim();
const fileRow = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  fileId: 11,
  fileName: "制度.pdf",
  parseStatus: 2,
  updatedAt: "2026-11-19T07:00:00Z",
  ...over,
});
async function chooseFile(name = "新文档.pdf") {
  const input = must(q("kn-upload-input"), "kn-upload-input") as HTMLInputElement;
  const file = new File(["hello"], name, { type: "application/pdf" });
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await flush();
  await flush();
}

describe("knowledge space detail — single file table contract", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    nativeFetch.mockReset();
    filesItems = [];
    filesAnswer = () =>
      Promise.resolve(answer(200, { items: filesItems, count: filesItems.length, source: "file_list", asOf: null }));
    processGate = null;
    wireJson();
    wireNative();
    vi.stubGlobal("fetch", nativeFetch);
    document.cookie = "console_csrf=tok";
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
    document.cookie = "console_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  });

  it("① 有文件：单库详情只渲染一张通过文件读口的表，列齐全，行/解析状态/删除钮同源", async () => {
    filesItems = [
      fileRow({ fileId: 1, fileName: "制度.pdf", parseStatus: 2 }),
      fileRow({ fileId: 2, fileName: "坏档.pdf", parseStatus: 3 }),
    ];
    await render();

    expect(detailTables()).toHaveLength(1);
    const table = must(q("kn-upload-list"), "kn-upload-list");
    expect(table.querySelectorAll("thead th").length).toBe(3);
    expect([...table.querySelectorAll("thead th")].map((th) => (th.textContent ?? "").trim())).toEqual([
      "文件名",
      "解析状态",
      "操作",
    ]);
    expect(q("kn-upload-files")).toBeNull();
    expect(q("kn-upload-failed-list")).toBeNull();
    expect(document.querySelectorAll('[data-testid^="kn-upload-file-row-"]')).toHaveLength(2);
    expect(nodeText("kn-upload-file-status-0")).toBe("解析成功");
    expect(nodeText("kn-upload-file-status-1")).toBe("解析失败");
    expect(q("kn-upload-file-delete-0")).toBeNull();
    const del = must(q("kn-upload-file-delete-1"), "kn-upload-file-delete-1");
    expect(del.getAttribute("title")).toBe("解析失败：删除是唯一回滚手段，没有批量删除");
    // 页面不再发 /api/documents?spaceId=… 的库级重复读
    const urls = fetchMock.mock.calls.map((c: unknown[]) => String(c[0]));
    expect(urls.some((u) => u.includes("spaceId="))).toBe(false);
    expect(urls).toContain(SPACES);
    // 没有已删除的详情表 UI 残留
    for (const gone of ["kn3-docs", "knF-row", "knE-page-bar", "kn-type-row", "kn-doc-preview"]) {
      expect(q(gone), gone).toBeNull();
    }
  });

  it("① 真空：读口成功且 0 文件给一句真空态，不画表也不是错误", async () => {
    filesItems = [];
    await render();
    expect(detailTables()).toHaveLength(0);
    expect(nodeText("kn-upload-empty")).toBe("这个库还没有文件。");
    expect(q("kn-upload-list")).toBeNull();
    expect(q("kn-upload-files-error")).toBeNull();
  });

  it("① 读口失败：502 落错误态，不画空表冒充「没有文件」", async () => {
    filesAnswer = () => Promise.resolve(answer(502, { code: "knowledge.upstream_unreachable" }));
    await render();
    expect(detailTables()).toHaveLength(0);
    expect(q("kn-upload-list")).toBeNull();
    expect(q("kn-upload-empty")).toBeNull();
    expect(q("kn-upload-files-error")).not.toBeNull();
    expect(nodeText("kn-upload-files-error-copy")).toBe(READ_FAILED);
  });

  it("③ 读口 malformed：缺 items 数组也落错误态，不冒充空表", async () => {
    filesAnswer = () => Promise.resolve(answer(200, { items: "not-an-array" }));
    await render();
    expect(detailTables()).toHaveLength(0);
    expect(q("kn-upload-empty")).toBeNull();
    expect(q("kn-upload-files-error")).not.toBeNull();
    expect(nodeText("kn-upload-files-error-copy")).toBe(READ_FAILED);
  });

  it("② attempt 语义保留：解析中不插行；读口未出现时单表给 FILES_NOT_YET，行仍以读口为准", async () => {
    filesItems = [];
    let releaseProcess: (value: Answer) => void = () => {};
    processGate = new Promise<Answer>((resolve) => {
      releaseProcess = resolve;
    });
    await render();
    await chooseFile("制度.pdf");
    // 解析请求挂着：不乐观插行
    expect(q("kn-upload-progress")).toBeTruthy();
    expect(container.querySelectorAll('[data-testid^="kn-upload-row-"]')).toHaveLength(0);
    // 提交解析完成，但文件读口仍没有它 ⇒ 单表出现 attempt 行，状态 FILES_NOT_YET
    await act(async () => {
      releaseProcess(answer(200, { status_code: 200 }));
      await new Promise((done) => setTimeout(done, 0));
    });
    await flush();
    expect(detailTables()).toHaveLength(1);
    expect(q("kn-upload-row-0")).toBeTruthy();
    expect(nodeText("kn-upload-status-0")).toBe(FILES_NOT_YET);
    expect(q("kn-upload-delete-0")).toBeNull();
  });

  it("④ 列表面与检索面回归：/knowledge 正常渲染库列表与文档名搜索命中，不发文件读口", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url === SPACES) {
        return Promise.resolve({
          asOf: "2026-11-19T08:00:00Z",
          items: [
            { spaceId: "sp_1", name: "制度知识库", docCount: 2, status: "synced" },
            { spaceId: "sp_2", name: "财务知识库", docCount: 1, status: "synced" },
          ],
        });
      }
      if (url === DOCUMENTS_PLAIN) {
        return Promise.resolve({
          asOf: "2026-11-19T08:00:00Z",
          documents: [{ documentId: "d1", fileName: "员工手册.pdf", spaceId: "sp_1", spaceName: "制度知识库" }],
        });
      }
      return Promise.reject(new ApiError("这个数据接口还没有接入。", { status: 404, body: "", url, requestId: "rid-x" }));
    });
    await render("/knowledge?tab=spaces");
    expect(container.querySelectorAll('[data-testid="knw5-spaces-row"]')).toHaveLength(2);
    expect(container.querySelectorAll('[data-testid="kn6-search-row"]')).toHaveLength(1);
    expect(q("kn-upload-list")).toBeNull();
    expect(nativeFetch.mock.calls.filter((c) => String(c[0]).includes("/knowledge/files"))).toHaveLength(0);
  });
});
