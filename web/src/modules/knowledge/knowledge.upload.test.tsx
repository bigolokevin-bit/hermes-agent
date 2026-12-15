// 知识库文件上传 / 解析 / 失败删除（BFF 三条写口 + 文件级读口）。
// 写入走原生 fetch（multipart 与 DELETE 都是 lib 全局封装不支持的形制），文件级读口也走
// 原生 fetch（同源 + cookie + 会话头），库级读口仍走 `fetchJsonStrict`。这里两路分开打桩：
// 写口断言 FormData/方法/URL，文件读口按 `items` 回答文件行。
// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-error";
import { must } from "@/test/must";

const fetchMock = vi.fn();
vi.mock("@/lib/fetchJson", () => ({
  fetchJsonStrict: (url: string) => fetchMock(url),
}));

import { failureCopy } from "@/components/console/failureCopy";
import KnowledgeModulePage from "./KnowledgeModulePage";

const SPACES = "/agent-api/api/knowledge/spaces?limit=20";
const DOCUMENTS_PLAIN = "/agent-api/api/documents?limit=50";
const FILES_URL = "/agent-api/api/knowledge/files?knowledgeId=sp_1";
const UPLOAD_URL = "/agent-api/api/knowledge/upload/sp_1";
const PROCESS_URL = "/agent-api/api/knowledge/process";

const READ_FAILED = failureCopy("read_failed").headline;
const TOO_LARGE = "文件超过 200MB，未上传（BFF 未转发）";
const FILES_NOT_YET = "上游文件列表里还没出现这个文件";
const NO_FILE_ID = "上游没给文件编号，无法删除";

type Answer = {
  ok: boolean;
  status: number;
  headers: Headers;
  text: () => Promise<string>;
};

function answer(status: number, body: unknown, requestId = "rid-w1"): Answer {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-type": "application/json", "x-console-request-id": requestId }),
    text: () => Promise.resolve(text),
  };
}

const writeMock = vi.fn();
let docs: Array<Record<string, unknown>> = [];
/** 文件级读口当前会回答的 items；每条用例自己摆。 */
let files: Array<Record<string, unknown>> = [];
let filesStatus = 200;

function wireReads() {
  fetchMock.mockImplementation((url: string) => {
    if (url === SPACES) {
      return Promise.resolve({
        asOf: "2026-11-19T08:00:00Z",
        items: [{ spaceId: "sp_1", name: "制度空间", docCount: docs.length, status: "synced" }],
      });
    }
    if (url === DOCUMENTS_PLAIN) {
      return Promise.resolve({ asOf: "2026-11-19T08:00:00Z", documents: docs });
    }
    return Promise.reject(new ApiError("这个数据接口还没有接入。", { status: 404, body: "", url, requestId: "rid-r" }));
  });
}

const fileRow = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  fileId: 11,
  fileName: "制度.pdf",
  parseStatus: 5,
  updatedAt: "2026-11-19T07:00:00Z",
  ...over,
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function flush() {
  await act(async () => {
    await new Promise((done) => setTimeout(done, 0));
  });
}

async function render() {
  act(() => root.unmount());
  root = createRoot(container);
  await act(async () => {
    root.render(
      createElement(
        MemoryRouter,
        { initialEntries: ["/knowledge?tab=spaces&panel=spaces&space=sp_1"] },
        createElement(KnowledgeModulePage),
      ),
    );
  });
  await flush();
  await flush();
}

const q = (testid: string) => document.querySelector(`[data-testid="${testid}"]`);
function nodeText(testid: string): string {
  const node = must(q(testid), testid);
  const text = node.textContent;
  return (text === null ? "" : text).replace(/\s+/g, " ").trim();
}

function writeCalls(fragment: string): unknown[][] {
  return writeMock.mock.calls.filter((call) => String(call[0]).includes(fragment));
}

function filesCalls(): unknown[][] {
  return writeMock.mock.calls.filter((call) => String(call[0]).startsWith(FILES_URL));
}

async function chooseFile(name = "制度.pdf") {
  const input = must(q("kn-upload-input"), "kn-upload-input") as HTMLInputElement;
  const file = new File(["hello"], name, { type: "application/pdf" });
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await flush();
  await flush();
}

async function clickNode(node: Element | null, label: string) {
  expect(node, label).toBeTruthy();
  await act(async () => {
    node?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await flush();
}

/** 写口默认回答：上传/解析成功，删除成功，其它 404。文件级读口按 `files` 回答。 */
function wireWrites() {
  writeMock.mockImplementation((url: string) => {
    if (url === UPLOAD_URL) {
      return Promise.resolve(answer(200, { status_code: 200, data: { file_path: "/tmp/u/制度.pdf" } }));
    }
    if (url === PROCESS_URL) return Promise.resolve(answer(200, { status_code: 200 }));
    if (url.startsWith(FILES_URL)) {
      if (filesStatus !== 200) return Promise.resolve(answer(filesStatus, { code: "knowledge.upstream_unreachable" }));
      return Promise.resolve(
        answer(200, { items: files, count: files.length, source: "file_list", asOf: null }),
      );
    }
    if (url.includes("/knowledge/file/")) return Promise.resolve(answer(200, {}));
    return Promise.resolve(answer(404, {}));
  });
}

describe("knowledge 上传 → 解析 → 文件级读口 → 失败删除", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    writeMock.mockReset();
    docs = [];
    files = [];
    filesStatus = 200;
    wireReads();
    wireWrites();
    vi.stubGlobal("fetch", writeMock);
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

  it("① 挂载即读文件级读口，URL 带 knowledgeId", async () => {
    await render();

    const calls = filesCalls();
    expect(calls.length).toBeGreaterThanOrEqual(1);
    expect(String(calls[0][0])).toBe(FILES_URL);
    const init = calls[0][1] as RequestInit;
    expect(init.method).toBe("GET");
    expect(init.credentials).toBe("include");
    expect(init.mode).toBe("same-origin");
    // 只读口不带 CSRF 双提交头。
    expect(new Headers(init.headers).get("X-Console-CSRF")).toBeNull();
  });

  it("② 选文件即发 multipart，字段名就是 file，URL 带 spaceId", async () => {
    await render();
    await chooseFile("制度.pdf");

    const uploads = writeCalls("/knowledge/upload/");
    expect(uploads).toHaveLength(1);
    expect(String(uploads[0][0])).toBe(UPLOAD_URL);
    const init = uploads[0][1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(init.body instanceof FormData).toBe(true);
    const form = init.body as FormData;
    expect([...form.keys()]).toEqual(["file"]);
    expect((form.get("file") as File).name).toBe("制度.pdf");
    // multipart 的 Content-Type（含 boundary）由浏览器生成，调用方不得手设。
    expect(new Headers(init.headers).get("content-type")).toBeNull();
    expect(new Headers(init.headers).get("X-Console-CSRF")).toBe("tok");

    const processes = writeCalls("/knowledge/process");
    expect(processes).toHaveLength(1);
    expect(String(processes[0][0])).toBe(PROCESS_URL);
    const body = JSON.parse(String((processes[0][1] as RequestInit).body)) as Record<string, unknown>;
    expect(body["knowledgeId"]).toBe("sp_1");
    expect(body["fileList"]).toEqual([{ filePath: "/tmp/u/制度.pdf" }]);
  });

  it("③ 读口三条 status=5 都如实显示「排队」", async () => {
    files = [
      fileRow({ fileId: 1, fileName: "a.pdf", parseStatus: 5 }),
      fileRow({ fileId: 2, fileName: "b.pdf", parseStatus: 5 }),
      fileRow({ fileId: 3, fileName: "c.pdf", parseStatus: 5 }),
    ];
    await render();

    expect(container.querySelectorAll("table")).toHaveLength(1);
    expect(q("kn-upload-list")).toBeTruthy();
    expect(q("kn-upload-files")).toBeNull();
    expect(q("kn-upload-failed-list")).toBeNull();
    expect(document.querySelectorAll('[data-testid^="kn-upload-file-row-"]')).toHaveLength(3);
    for (const index of [0, 1, 2]) {
      expect(nodeText(`kn-upload-file-status-${index}`), `status ${index}`).toBe("排队");
    }
    expect(nodeText("kn-upload-panel")).not.toContain("已入库");
  });

  it("④ 上传成功后重拉文件级读口；解析请求挂着时列表区不插行", async () => {
    const pending = deferred<Answer>();
    writeMock.mockImplementation((url: string) => {
      if (url === UPLOAD_URL) {
        return Promise.resolve(answer(200, { status_code: 200, data: { file_path: "/tmp/u/制度.pdf" } }));
      }
      if (url === PROCESS_URL) return pending.promise;
      if (url.startsWith(FILES_URL)) {
        return Promise.resolve(
          answer(200, { items: files, count: files.length, source: "file_list", asOf: null }),
        );
      }
      return Promise.resolve(answer(404, {}));
    });

    await render();
    const before = filesCalls().length;
    await chooseFile("制度.pdf");

    // 解析请求还挂着：状态只说到「正在提交解析」，列表区零行。
    expect(nodeText("kn-upload-progress")).toBe("已上传，正在提交解析：制度.pdf");
    expect(document.querySelector('[data-testid^="kn-upload-row-"]')).toBeNull();

    files = [fileRow({ fileId: 11, fileName: "制度.pdf", parseStatus: 2 })];
    await act(async () => {
      pending.resolve(answer(200, { status_code: 200 }));
      await new Promise((done) => setTimeout(done, 0));
    });
    await flush();

    // 解析成功后才重拉文件级读口，行来自这次回答（不是乐观插行）。
    expect(filesCalls().length).toBe(before + 1);
    expect(container.querySelectorAll("table")).toHaveLength(1);
    expect(document.querySelectorAll('[data-testid^="kn-upload-row-"]')).toHaveLength(0);
    expect(document.querySelectorAll('[data-testid^="kn-upload-file-row-"]')).toHaveLength(1);
    expect(nodeText("kn-upload-file-status-0")).toBe("解析成功");
  });

  it("⑤ 读口里还没出现这个文件 ⇒ 状态写「上游文件列表里还没出现这个文件」", async () => {
    files = [];
    await render();
    await chooseFile("制度.pdf");

    expect(container.querySelectorAll("table")).toHaveLength(1);
    expect(nodeText("kn-upload-status-0")).toBe(FILES_NOT_YET);
    expect(nodeText("kn-upload-panel")).not.toContain("没有解析状态");
    expect(q("kn-upload-delete-0")).toBeNull();
  });

  it("⑥ status=3 且有文件编号 ⇒ 删除钮，DELETE 用文件编号而不是库 id", async () => {
    files = [fileRow({ fileId: 5, fileName: "旧失败.pdf", parseStatus: 3 })];
    await render();

    expect(container.querySelectorAll("table")).toHaveLength(1);
    expect(nodeText("kn-upload-file-status-0")).toBe("解析失败");
    const del = must(q("kn-upload-file-delete-0"), "kn-upload-file-delete-0");
    expect(del.getAttribute("title")).toBe("解析失败：删除是唯一回滚手段，没有批量删除");

    const beforeDelete = filesCalls().length;
    await clickNode(del, "delete-by-file-id");
    const deletes = writeCalls("/knowledge/file/");
    expect(deletes).toHaveLength(1);
    // 空间文件的删除口长在库里：必须把库标识带上，否则打到旧的库级删除口
    // 会被上游判 25008（权限投影未就绪），文件永远删不掉。
    expect(String(deletes[0][0])).toBe("/agent-api/api/knowledge/file/5?spaceId=sp_1");
    expect(deletes[0][1]).toMatchObject({ method: "DELETE" });
    // 删除只重拉文件级读口，行何时消失由服务端回答决定。
    expect(filesCalls().length).toBe(beforeDelete + 1);
  });

  it("⑦ status=3 但 fileId=null ⇒ 无删除钮，并写明没有文件编号", async () => {
    files = [fileRow({ fileId: null, fileName: "无编号.pdf", parseStatus: 3 })];
    await render();

    expect(nodeText("kn-upload-file-status-0")).toBe("解析失败");
    expect(q("kn-upload-file-delete-0")).toBeNull();
    expect(nodeText("kn-upload-file-no-fileid-0")).toBe(NO_FILE_ID);
  });

  it("⑧ 文件级读口 502 ⇒ 如实说读取失败，不拿空表冒充「没有文件」", async () => {
    filesStatus = 502;
    await render();

    expect(q("kn-upload-files-error")).not.toBeNull();
    expect(nodeText("kn-upload-files-error-copy")).toBe(READ_FAILED);
    expect(container.querySelectorAll("table")).toHaveLength(0);
    expect(q("kn-upload-empty")).toBeNull();
    expect(document.body.textContent ?? "").not.toContain("共 0 个");
  });

  it("⑨ 「刷新解析状态」按钮重拉文件级读口", async () => {
    await render();
    const before = filesCalls().length;
    await clickNode(q("kn-upload-refresh-files"), "refresh-files");
    expect(filesCalls().length).toBe(before + 1);
  });

  it("⑩ 413 逐字文案 + 零解析请求", async () => {
    writeMock.mockImplementation((url: string) => {
      if (url === UPLOAD_URL) {
        return Promise.resolve(answer(413, { code: "knowledge.upload_too_large", message: "upload exceeds 209715200 bytes" }));
      }
      if (url.startsWith(FILES_URL)) {
        return Promise.resolve(answer(200, { items: [], count: 0, source: "file_list", asOf: null }));
      }
      return Promise.resolve(answer(200, {}));
    });

    await render();
    await chooseFile("大文件.pdf");

    expect(nodeText("kn-upload-error-stage")).toBe("上传失败");
    expect(nodeText("kn-upload-error-copy")).toBe(TOO_LARGE);
    expect(writeCalls("/knowledge/process")).toHaveLength(0);
    expect(document.body.textContent).toContain("文件超过 200MB，未上传（BFF 未转发）");
  });

  it("⑪ 没有 CSRF 会话就不发任何写请求，如实说需要登录", async () => {
    document.cookie = "console_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    await render();
    await chooseFile("制度.pdf");

    expect(writeCalls("/knowledge/upload/")).toHaveLength(0);
    expect(writeCalls("/knowledge/process")).toHaveLength(0);
    expect(writeCalls("/knowledge/file/")).toHaveLength(0);
    expect(nodeText("kn-upload-error-stage")).toBe("上传失败");
    expect(nodeText("kn-upload-error-copy")).toBe("需要登录后才能提交。");
    expect(document.querySelector('[data-testid^="kn-upload-row-"]')).toBeNull();
  });

  it("⑫ 未识别的状态码原样显示数字并标注", async () => {
    files = [fileRow({ fileId: 9, fileName: "制度.pdf", parseStatus: 42 })];
    await render();

    expect(nodeText("kn-upload-file-status-0")).toBe("42 · 未识别的状态码");
    expect(nodeText("kn-upload-panel")).not.toContain("已入库");
  });
  it("⑬ 读口成功且 0 文件 ⇒ 一句真空态，不是错误，也不画空表", async () => {
    files = [];
    await render();
    expect(nodeText("kn-upload-empty")).toBe("这个库还没有文件。");
    expect(container.querySelectorAll("table")).toHaveLength(0);
    expect(q("kn-upload-files-error")).toBeNull();
    expect(nodeText("kn-upload-panel")).not.toContain("读取文件列表失败");
  });
});
