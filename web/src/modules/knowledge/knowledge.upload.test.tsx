// 知识库文件上传 / 解析 / 失败删除（BFF 三条写口）。
// 写入走原生 fetch（multipart 与 DELETE 都是 lib 全局封装不支持的形制），读口仍走
// `fetchJsonStrict`。这里两路分开打桩：写口断言 FormData/方法/URL，读口返回列表行。
// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-error";
import { must } from "@/test/must";

const fetchMock = vi.fn();
vi.mock("@/modules/models/fetchJson", () => ({
  fetchJsonStrict: (url: string) => fetchMock(url),
}));

import { failureCopy } from "@/components/console/failureCopy";
import KnowledgeModulePage from "./KnowledgeModulePage";

const SPACES = "/agent-api/api/knowledge/spaces?limit=20";
const DOCUMENTS_PLAIN = "/agent-api/api/documents?limit=50";
const docsUrlFor = (id: string) => `/agent-api/api/documents?limit=50&spaceId=${id}`;
const UPLOAD_URL = "/agent-api/api/knowledge/upload/sp_1";
const PROCESS_URL = "/agent-api/api/knowledge/process";

const READ_FAILED = failureCopy("read_failed").headline;
const TOO_LARGE = "文件超过 200MB，未上传（BFF 未转发）";

type WriteAnswer = {
  ok: boolean;
  status: number;
  headers: Headers;
  text: () => Promise<string>;
};

function answer(status: number, body: unknown, requestId = "rid-w1"): WriteAnswer {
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

function wireReads() {
  fetchMock.mockImplementation((url: string) => {
    if (url === SPACES) {
      return Promise.resolve({
        asOf: "2026-11-19T08:00:00Z",
        items: [{ spaceId: "sp_1", name: "制度空间", docCount: docs.length, status: "synced" }],
      });
    }
    if (url === DOCUMENTS_PLAIN || url === docsUrlFor("sp_1")) {
      return Promise.resolve({ asOf: "2026-11-19T08:00:00Z", documents: docs });
    }
    return Promise.reject(new ApiError("这个数据接口还没有接入。", { status: 404, body: "", url, requestId: "rid-r" }));
  });
}

const doc = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  documentId: "f1",
  fileName: "制度.pdf",
  mimeType: "pdf",
  sizeBytes: 2048,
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

describe("knowledge 上传 → 解析 → 失败删除（BFF 写口）", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    writeMock.mockReset();
    docs = [];
    wireReads();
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

  it("① 选文件即发 multipart，字段名就是 file，URL 带 spaceId", async () => {
    writeMock.mockImplementation((url: string) => {
      if (url === UPLOAD_URL) {
        return Promise.resolve(answer(200, { status_code: 200, status_message: "ok", data: { file_path: "/tmp/u/制度.pdf" } }));
      }
      if (url === PROCESS_URL) return Promise.resolve(answer(200, { status_code: 200 }));
      return Promise.resolve(answer(404, {}));
    });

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
    const file = form.get("file") as File;
    expect(file.name).toBe("制度.pdf");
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

  it("② 上传 500 只说上传失败，不发解析请求，也不在列表区留行", async () => {
    writeMock.mockImplementation((url: string) => {
      if (url === UPLOAD_URL) return Promise.resolve(answer(500, { code: "internal" }, "rid-up-500"));
      return Promise.resolve(answer(200, {}));
    });

    await render();
    await chooseFile("制度.pdf");

    expect(nodeText("kn-upload-error-stage")).toBe("上传失败");
    expect(nodeText("kn-upload-error-copy")).toBe(READ_FAILED);
    expect(nodeText("kn-upload-error-rid")).toBe("请求编号：rid-up-500");
    expect(writeCalls("/knowledge/process")).toHaveLength(0);
    // 上传没成 = 列表区什么都不出现（既无行，也无「已上传」note）
    expect(document.querySelector('[data-testid^="kn-upload-row-"]')).toBeNull();
    expect(document.querySelector('[data-testid^="kn-upload-note-"]')).toBeNull();
  });

  it("③ 上传成功但解析 400：行状态写「解析请求被拒」，该行可删", async () => {
    writeMock.mockImplementation((url: string) => {
      if (url === UPLOAD_URL) {
        return Promise.resolve(answer(200, { status_code: 200, data: { file_path: "/tmp/u/制度.pdf" } }));
      }
      if (url === PROCESS_URL) return Promise.resolve(answer(400, { code: "required_field" }, "rid-proc-400"));
      return Promise.resolve(answer(200, {}));
    });
    // 文件上传成功就已在上游落盘：重拉列表能读到它（status 1 处理中）。
    docs = [doc({ status: 1 })];

    await render();
    await chooseFile("制度.pdf");

    expect(nodeText("kn-upload-error-stage")).toBe("解析请求被拒");
    expect(nodeText("kn-upload-error-copy")).toBe(READ_FAILED);
    expect(nodeText("kn-upload-error-rid")).toBe("请求编号：rid-proc-400");
    // 写了「解析请求被拒」这一行（来自重拉的列表行，而不是本地乐观行）。
    expect(document.querySelectorAll('[data-testid^="kn-upload-row-"]')).toHaveLength(1);
    expect(nodeText("kn-upload-status-0")).toBe("解析请求被拒");
    const del = must(q("kn-upload-delete-0"), "kn-upload-delete-0");
    expect(del.getAttribute("title")).toBe("上传成功但解析失败：删除是唯一回滚手段，没有批量删除");
    expect(del.textContent).toContain("删除该文件");
  });

  it("④ 解析成功 → 重拉列表；重拉回来之前列表区不插行", async () => {
    const pending = deferred<WriteAnswer>();
    writeMock.mockImplementation((url: string) => {
      if (url === UPLOAD_URL) {
        return Promise.resolve(answer(200, { status_code: 200, data: { file_path: "/tmp/u/制度.pdf" } }));
      }
      if (url === PROCESS_URL) return pending.promise;
      return Promise.resolve(answer(200, {}));
    });

    await render();
    const readsBefore = fetchMock.mock.calls.filter((call) => call[0] === docsUrlFor("sp_1")).length;

    const input = must(q("kn-upload-input"), "kn-upload-input") as HTMLInputElement;
    Object.defineProperty(input, "files", {
      value: [new File(["hello"], "制度.pdf", { type: "application/pdf" })],
      configurable: true,
    });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await flush();

    // 解析请求还挂着：状态只说到「正在提交解析」，列表区零行。
    expect(nodeText("kn-upload-progress")).toBe("已上传，正在提交解析：制度.pdf");
    expect(document.querySelector('[data-testid^="kn-upload-row-"]')).toBeNull();

    docs = [doc({ status: 2 })];
    await act(async () => {
      pending.resolve(answer(200, { status_code: 200 }));
      await new Promise((done) => setTimeout(done, 0));
    });
    await flush();

    // 解析成功后才重拉，行只来自这次读口回答。
    const readsAfter = fetchMock.mock.calls.filter((call) => call[0] === docsUrlFor("sp_1")).length;
    expect(readsAfter).toBe(readsBefore + 1);
    expect(document.querySelectorAll('[data-testid^="kn-upload-row-"]')).toHaveLength(1);
    expect(nodeText("kn-upload-status-0")).toBe("解析成功");
    // 页面文件表（kn3）没有被本地插进第二行：读口只给了一行。
    expect(document.querySelectorAll('[data-testid="kn3-docs-row"]')).toHaveLength(1);
  });

  it("⑤ status 3 行才给删除钮；删除失败行留着，删除成功后才消失且再拉列表", async () => {
    let deleteStatus = 500;
    writeMock.mockImplementation((url: string) => {
      if (url === UPLOAD_URL) {
        return Promise.resolve(answer(200, { status_code: 200, data: { file_path: "/tmp/u/制度.pdf" } }));
      }
      if (url === PROCESS_URL) return Promise.resolve(answer(200, { status_code: 200 }));
      if (url.includes("/knowledge/file/")) {
        return Promise.resolve(answer(deleteStatus, deleteStatus === 200 ? {} : { code: "internal" }, "rid-del"));
      }
      return Promise.resolve(answer(404, {}));
    });
    docs = [doc({ status: 3 })];

    await render();
    await chooseFile("制度.pdf");
    expect(nodeText("kn-upload-status-0")).toBe("解析失败");
    const del = must(q("kn-upload-delete-0"), "kn-upload-delete-0");
    expect(del.getAttribute("title")).toBe("上传成功但解析失败：删除是唯一回滚手段，没有批量删除");

    const readsBefore = fetchMock.mock.calls.filter((call) => call[0] === docsUrlFor("sp_1")).length;

    // 删除 500：行必须留着，并单独说删除失败。
    await clickNode(del, "delete-fail");
    expect(writeCalls("/knowledge/file/")).toHaveLength(1);
    expect(writeCalls("/knowledge/file/")[0][1]).toMatchObject({ method: "DELETE" });
    expect(document.querySelector('[data-testid="kn-upload-row-0"]')).not.toBeNull();
    expect(nodeText("kn-upload-error-stage")).toBe("删除失败");
    expect(fetchMock.mock.calls.filter((call) => call[0] === docsUrlFor("sp_1")).length).toBe(readsBefore);

    // 删除 200：先从服务端删掉，再重拉；列表回答里没有它了，行才消失。
    deleteStatus = 200;
    docs = [];
    await clickNode(must(q("kn-upload-delete-0"), "kn-upload-delete-0"), "delete-ok");
    expect(document.querySelector('[data-testid^="kn-upload-row-"]')).toBeNull();
    expect(fetchMock.mock.calls.filter((call) => call[0] === docsUrlFor("sp_1")).length).toBe(readsBefore + 1);
  });

  it("⑥ status 5 排队 / 6 超 24h / 7 内容违规各自如实，且都不写「已入库」", async () => {
    for (const [code, copy] of [
      [5, "排队"],
      [6, "超 24h 未解析"],
      [7, "内容违规"],
    ] as const) {
      writeMock.mockReset();
      writeMock.mockImplementation((url: string) => {
        if (url === UPLOAD_URL) {
          return Promise.resolve(answer(200, { status_code: 200, data: { file_path: "/tmp/u/制度.pdf" } }));
        }
        if (url === PROCESS_URL) return Promise.resolve(answer(200, { status_code: 200 }));
        return Promise.resolve(answer(200, {}));
      });
      docs = [doc({ status: code })];
      wireReads();
      await render();
      await chooseFile("制度.pdf");
      expect(nodeText("kn-upload-status-0"), `status ${code}`).toBe(copy);
      expect(nodeText("kn-upload-panel")).not.toContain("已入库");
    }
  });

  it("⑦ 413 逐字文案 + 零解析请求", async () => {
    writeMock.mockImplementation((url: string) => {
      if (url === UPLOAD_URL) {
        return Promise.resolve(answer(413, { code: "knowledge.upload_too_large", message: "upload exceeds 209715200 bytes" }));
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

  it("⑧ 未识别的状态码原样显示数字并标注", async () => {
    writeMock.mockImplementation((url: string) => {
      if (url === UPLOAD_URL) {
        return Promise.resolve(answer(200, { status_code: 200, data: { file_path: "/tmp/u/制度.pdf" } }));
      }
      if (url === PROCESS_URL) return Promise.resolve(answer(200, { status_code: 200 }));
      return Promise.resolve(answer(200, {}));
    });
    docs = [doc({ status: 42 })];

    await render();
    await chooseFile("制度.pdf");

    expect(nodeText("kn-upload-status-0")).toBe("42 · 未识别的状态码");
    expect(nodeText("kn-upload-panel")).not.toContain("已入库");
  });

  it("⑨ 没有 CSRF 会话就不发任何写请求，如实说需要登录", async () => {
    document.cookie = "console_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    writeMock.mockImplementation(() => Promise.resolve(answer(200, {})));

    await render();
    await chooseFile("制度.pdf");

    expect(writeCalls("/knowledge/upload/")).toHaveLength(0);
    expect(writeCalls("/knowledge/process")).toHaveLength(0);
    expect(writeCalls("/knowledge/file/")).toHaveLength(0);
    expect(nodeText("kn-upload-error-stage")).toBe("上传失败");
    expect(nodeText("kn-upload-error-copy")).toBe("需要登录后才能提交。");
    expect(document.querySelector('[data-testid^="kn-upload-row-"]')).toBeNull();
  });

  it("⑩ 列表里既有的解析失败行也能删：删除成功后重拉，行随读口消失", async () => {
    writeMock.mockImplementation((url: string) => {
      if (url.includes("/knowledge/file/")) return Promise.resolve(answer(200, {}));
      return Promise.resolve(answer(404, {}));
    });
    docs = [doc({ documentId: "old_fail", fileName: "旧失败.pdf", status: 3 })];

    await render();
    expect(nodeText("kn-upload-failed-status-0")).toBe("解析失败");
    const del = must(q("kn-upload-failed-delete-0"), "kn-upload-failed-delete-0");
    expect(del.getAttribute("title")).toBe("上传成功但解析失败：删除是唯一回滚手段，没有批量删除");

    const readsBefore = fetchMock.mock.calls.filter((call) => call[0] === docsUrlFor("sp_1")).length;
    docs = [];
    await clickNode(del, "delete-failed-row");

    expect(String(writeCalls("/knowledge/file/")[0][0])).toContain("old_fail");
    expect(document.querySelector('[data-testid="kn-upload-failed-row-0"]')).toBeNull();
    expect(fetchMock.mock.calls.filter((call) => call[0] === docsUrlFor("sp_1")).length).toBe(readsBefore + 1);
  });
});
