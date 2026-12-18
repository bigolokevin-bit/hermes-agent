// P3 — 知识页 sources / ingest-status 两口三态收敛：
//   404 not_wired 信封 ⇒ 未接通（unwired），不落空态也不落故障态；
//   5xx / 形状不对 ⇒ 故障（error），不冒充未接通；
//   200 空集 ⇒ 真的没有数据（ready + empty），不冒充未接通。
// 同时钉住 sources 文案口径（本控制台不提供连接器，外部资料走知识库导入）
// 与 ingest-status 文案点名「平台未提供」，工程句不上屏。
// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-error";
const fetchMock = vi.fn();
vi.mock("@/lib/fetchJson", () => ({
  fetchJsonStrict: (url: string) => fetchMock(url),
}));
import KnowledgeModulePage from "./KnowledgeModulePage";
import { readTasks } from "./knowledge";
import { must } from "@/test/must";
const TASKS = "/agent-api/api/knowledge/sources?limit=20";
const INGEST_STATUS = "/agent-api/api/knowledge/ingest-status?limit=20";
let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
function node(testid: string): Element | null {
  return container.querySelector(`[data-testid="${testid}"]`);
}
function envelopeError(status: number, code: string, message: string, url: string, requestId?: string): Promise<never> {
  return Promise.reject(
    new ApiError(message, {
      status,
      body: JSON.stringify({ code, message }),
      url,
      requestId,
    }),
  );
}
async function renderIngest(impl: (url: string) => Promise<unknown>) {
  fetchMock.mockReset();
  fetchMock.mockImplementation(impl);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={["/knowledge?tab=ingest"]}>
        <KnowledgeModulePage />
      </MemoryRouter>,
    );
  });
  for (let flush = 0; flush < 4; flush += 1) {
    await act(async () => {});
  }
}
beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  fetchMock.mockReset();
});
describe("P3 两口三态收敛", () => {
  it("readTasks：读不出行数组不冒充空列表，直接走失败路径", () => {
    expect(() => readTasks({ asOf: "2026-12-15T00:00:00Z", note: "no rows" })).toThrow();
    expect(readTasks({ items: [], asOf: "2026-12-15T00:00:00Z" }).rows).toEqual([]);
    expect(readTasks([{ name: "a" }]).rows).toHaveLength(1);
  });

  it("两口遇 404 not_wired 信封都落未接通态，不落空态或故障态", async () => {
    await renderIngest((url) => {
      if (url === TASKS) {
        return envelopeError(404, "knowledge.not_wired", "本环境平台未提供知识库读口", url, "rid-src-404");
      }
      if (url === INGEST_STATUS) {
        return envelopeError(
          404,
          "knowledge.read_not_wired",
          "该读口平台未提供：知识库摄取状态无可用上游端点，归 L0/BFF 读口",
          url,
          "rid-ing-404",
        );
      }
      return Promise.resolve({ items: [] });
    });
    expect(node("knw5-ingest-tasks")?.getAttribute("data-state")).toBe("unwired");
    expect(node("knw5-ingest-tasks-empty")).toBeNull();
    expect(node("knw5-ingest-tasks-error")).toBeNull();
    expect(node("knw5-ingest-tasks-retry")).not.toBeNull();
    expect(node("knw5-ingest-tasks-request-id")).not.toBeNull();
    const sourcesUnwired = must(node("knw5-ingest-tasks-unwired"), "文本节点").textContent ?? "";
    expect(sourcesUnwired).toContain("本控制台不提供连接器");
    expect(sourcesUnwired).toContain("知识库导入");

    expect(node("knw5-ingest-status")?.getAttribute("data-state")).toBe("unwired");
    expect(node("knw5-ingest-status-empty")).toBeNull();
    expect(node("knw5-ingest-status-error")).toBeNull();
    expect(node("knw5-ingest-status-retry")).not.toBeNull();
    expect(node("knw5-ingest-status-request-id")).not.toBeNull();
    const statusUnwired = must(node("knw5-ingest-status-unwired"), "文本节点").textContent ?? "";
    expect(statusUnwired).toContain("平台未提供");

    const subline = must(node("knv-sources-sub"), "文本节点").textContent ?? "";
    expect(subline).toContain("本控制台不提供连接器");
    expect(subline).toContain("知识库导入");
    const visibleCopy = `${subline} ${sourcesUnwired} ${statusUnwired}`;
    for (const banned of [
      "knowledge.not_wired",
      "knowledge.read_not_wired",
      "本环境平台未提供知识库读口",
      "无可用上游端点",
      "L0/BFF",
      "读口",
      "GAP-03",
    ]) {
      expect(visibleCopy, banned).not.toContain(banned);
    }
  });

  it("两口遇 502 都落故障态，不冒充未接通", async () => {
    await renderIngest((url) =>
      envelopeError(502, "knowledge.upstream_unreachable", "数据服务暂时没有响应，请稍后重试。", url, "rid-502"),
    );
    for (const id of ["knw5-ingest-tasks", "knw5-ingest-status"]) {
      expect(node(id)?.getAttribute("data-state")).toBe("error");
      expect(node(`${id}-error`)).not.toBeNull();
      expect(node(`${id}-unwired`)).toBeNull();
      expect(node(`${id}-empty`)).toBeNull();
    }
  });

  it("两口 200 空集都落真空集态，不冒充未接通或故障", async () => {
    await renderIngest((url) => {
      if (url === TASKS || url === INGEST_STATUS) return Promise.resolve({ items: [], asOf: "2026-12-15T00:00:00Z" });
      return Promise.resolve({ items: [] });
    });
    for (const id of ["knw5-ingest-tasks", "knw5-ingest-status"]) {
      expect(node(id)?.getAttribute("data-state")).toBe("ready");
      expect(node(id)?.getAttribute("data-len")).toBe("0");
      expect(node(`${id}-empty`)).not.toBeNull();
      expect(node(`${id}-unwired`)).toBeNull();
      expect(node(`${id}-error`)).toBeNull();
    }
  });

  it("两口 200 但无行数组落故障态，不落空态", async () => {
    await renderIngest((url) => {
      if (url === TASKS || url === INGEST_STATUS) return Promise.resolve({ asOf: "2026-12-15T00:00:00Z", note: "no rows" });
      return Promise.resolve({ items: [] });
    });
    for (const id of ["knw5-ingest-tasks", "knw5-ingest-status"]) {
      expect(node(id)?.getAttribute("data-state")).toBe("error");
      expect(node(`${id}-error`)).not.toBeNull();
      expect(node(`${id}-empty`)).toBeNull();
      expect(node(`${id}-unwired`)).toBeNull();
    }
  });
});
