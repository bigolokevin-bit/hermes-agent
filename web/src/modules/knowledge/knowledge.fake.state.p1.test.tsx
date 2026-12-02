// @vitest-environment jsdom
/**
 * 2026-12-02 假状态审计 P1-6 / P1-7：
 *  - P1-6：连接器头部的四个数只是**已加载行**的前端 filter 结果。有游标就追到取尽
 *    （或页面上限），取尽写「已取尽」，没取尽写「本页已加载 … 还有更多未取」；
 *  - P1-7：`scanned` 缺失是「不知道」，不是「扫了 0 条」；被扫描上限截断时必须带上限
 *    与未覆盖条数。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-error";

const fetchMock = vi.fn();
vi.mock("@/modules/models/fetchJson", () => ({
  fetchJsonStrict: (url: string) => fetchMock(url),
}));

import KnowledgeModulePage, { sessionScanScope } from "./KnowledgeModulePage";
import type { CitationRow, SurfaceValue } from "./knowledge";
import { must } from "@/test/must";

const TASKS = "/agent-api/api/knowledge/sources?limit=20";
const TASKS_P2 = "/agent-api/api/knowledge/sources?limit=20&cursor=c2";

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function base(): SurfaceValue<CitationRow> {
  return { rows: [], stamp: null, stampReason: null, scanned: null };
}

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

describe("P1-7 会话扫描范围读数", () => {
  it("scanned 缺失：写「没有回报扫描条数」，不写「已扫描 0 条」", () => {
    const text = sessionScanScope({ ...base(), scanned: null, skippedSessions: 2 });
    expect(text).toContain("本次读取没有回报扫描条数");
    expect(text).not.toContain("已扫描 0 条");
    expect(text).toContain("另有 2 条缺消息计数未纳入");
  });

  it("被扫描上限截断：带上限与未覆盖条数", () => {
    const text = sessionScanScope({
      ...base(),
      scanned: 40,
      skippedSessions: 0,
      scanLimit: { limit: 10, excluded: 38 },
    });
    expect(text).toContain("已扫描 40 条");
    expect(text).toContain("上限 10");
    expect(text).toContain("未覆盖全部会话");
    expect(text).toContain("另有 38 条超出上限未扫描");
  });
});

function rejectOthers(url: string): Promise<never> {
  return Promise.reject(
    new ApiError("这个数据接口还没有接入。", { status: 404, body: "", url, requestId: "rid-p1" }),
  );
}

async function renderSources() {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={["/knowledge?tab=ingest"]}>
        <KnowledgeModulePage />
      </MemoryRouter>,
    );
  });
  for (let flush = 0; flush < 6; flush += 1) {
    await act(async () => {});
  }
}

function sourcesHead(): string {
  return must(container.querySelector('[data-testid="knv-sources-sub"]'), "连接器副行").textContent ?? "";
}

describe("P1-6 连接器头部只报已加载范围", () => {
  it("追游标取尽：写「已取尽」并给全量行数", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url === TASKS) {
        return Promise.resolve({
          items: [{ id: "c1", name: "连接器一", status: "正常" }],
          nextCursor: "c2",
        });
      }
      if (url === TASKS_P2) {
        return Promise.resolve({
          items: [{ id: "c2", name: "连接器二", status: "正常" }],
          nextCursor: null,
        });
      }
      return rejectOthers(url);
    });
    await renderSources();
    const head = sourcesHead();
    expect(head).toContain("已取尽 2 个连接器");
    expect(head).not.toContain("还有更多未取");
  });

  it("游标一直说有下一页：不冒充全集，写「本页已加载 … 还有更多未取」", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url.startsWith("/agent-api/api/knowledge/sources")) {
        return Promise.resolve({
          items: [{ id: `c-${url}`, name: "连接器", status: "正常" }],
          nextCursor: "c2",
        });
      }
      return rejectOthers(url);
    });
    await renderSources();
    const head = sourcesHead();
    expect(head).toContain("本页已加载");
    expect(head).toContain("还有更多未取");
    expect(head).not.toContain("已取尽");
  });

  it("信封没有游标字段：只写「本页已加载」，不猜还有没有下一页", async () => {
    fetchMock.mockImplementation((url: string) => {
      if (url === TASKS) {
        return Promise.resolve({ items: [{ id: "c1", name: "连接器一", status: "正常" }] });
      }
      return rejectOthers(url);
    });
    await renderSources();
    const head = sourcesHead();
    expect(head).toContain("本页已加载 1 个连接器");
    expect(head).not.toContain("已取尽");
    expect(head).not.toContain("还有更多未取");
  });
});
