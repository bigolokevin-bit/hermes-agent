// 文档登记表新增「解析状态」列（2026-12-04 夜班）。
// 为什么：BFF `/api/documents` 每行已带 `parseStatus`（Bisheng file_list 的 1..7 码）
// 与 `parseStatusHint`，但登记表只画库级「状态」，文档行通常没有 → 屏上「待核实」，
// 一份上游已判「解析失败」的文档看起来像「还没核实」，用户无法据此重试。
// 本文件只锁这个列：失败码照实上屏、缺值写「列表未返回」而不是冒充成功。
// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-error";

const fetchMock = vi.fn();
vi.mock("@/modules/models/fetchJson", () => ({
  fetchJsonStrict: (url: string) => fetchMock(url),
}));

import KnowledgeModulePage from "./KnowledgeModulePage";
import { must } from "@/test/must";

const DOCUMENTS = "/agent-api/api/documents?limit=50";
const TABLE = '[data-testid="knw5-ingest-table"]';

function fail(status: number, message: string): Promise<never> {
  return Promise.reject(new ApiError(message, { status, body: "", url: "/agent-api/api/test" }));
}

const FAILED = {
  documentId: "d_failed",
  fileName: "解析失败手册.pdf",
  mimeType: "pdf",
  sizeBytes: 2048,
  updatedAt: "2026-12-04T01:00:00Z",
  parseStatus: 3,
};
const UNKNOWN = {
  documentId: "d_unknown",
  fileName: "无状态表格.xlsx",
  mimeType: "xlsx",
  sizeBytes: 1024,
  updatedAt: "2026-12-04T00:30:00Z",
};

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const txt = (el: Element | null | undefined) => (must(el, "文本节点").textContent ?? "").replace(/\s+/g, " ").trim();

async function render() {
  root = createRoot(container);
  await act(async () => {
    root.render(createElement(MemoryRouter, { initialEntries: ["/knowledge?tab=ingest"] }, createElement(KnowledgeModulePage)));
  });
  await act(async () => {});
}

const cellOf = (fileId: string) =>
  document.querySelector(`${TABLE} tr[title="${fileId}"] td[data-label="解析状态"]`);

describe("文档登记表 · 解析状态列", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    container = document.createElement("div");
    document.body.appendChild(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("表头有「解析状态」，失败码照实上屏，缺值说列表未返回", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url === DOCUMENTS) return Promise.resolve({ documents: [FAILED, UNKNOWN] });
      return fail(404, "这个数据接口还没有接入。");
    });
    await render();

    const headers = [...document.querySelectorAll(`${TABLE} thead th`)].map((th) => txt(th));
    expect(headers).toContain("解析状态");

    const failed = cellOf("d_failed");
    expect(failed, "失败行必须有解析状态格").toBeTruthy();
    expect(txt(failed)).toContain("解析失败");
    // 失败码不能被库级「待核实」顶掉：同一行的库级状态格与解析状态格是两格。
    const failedRow = must(failed!.closest("tr"), "失败行");
    expect(txt(failedRow.querySelector('td[data-label="状态"]'))).not.toContain("解析失败");

    const unknown = cellOf("d_unknown");
    expect(unknown, "无状态行也必须有格").toBeTruthy();
    expect(txt(unknown)).toContain("列表未返回");
    expect(txt(unknown)).toContain("上游没有给出这份文档的解析状态");
  });

  it("上游读失败时整表不画行，也不出现伪造的解析状态", async () => {
    fetchMock.mockImplementation(() => fail(500, "上游读取失败，请稍后重试。"));
    await render();

    expect(document.querySelector(`${TABLE} tbody tr`)).toBeNull();
    expect(document.body.textContent ?? "").not.toContain("解析成功");
  });
});
