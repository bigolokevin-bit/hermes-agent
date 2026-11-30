// @vitest-environment jsdom
// knowledge-space 1.1：四块常驻块位 + 每块自带状态区。
// 块位自己不请求：状态取自页面既有读取台账（sourceReads），所以这里只驱动台账。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-error";

import { KnowledgeSpaceBlocks } from "./KnowledgeSpaceBlocks";
import { DOCUMENTS_URL, SPACES_URL } from "./knowledge";
import { resetKnwSources, settleKnwFail, settleKnwOk } from "./sourceReads";

// 1.2 的「重试」是用户点出来的请求；这里只替 fetch 层，台账仍是真实现。
const fetchMock = vi.fn();
vi.mock("@/modules/models/fetchJson", () => ({ fetchJsonStrict: (url: string) => fetchMock(url) }));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  resetKnwSources();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  resetKnwSources();
});

function text(testid: string): string {
  return (container.querySelector(`[data-testid="${testid}"]`) as HTMLElement | null)?.textContent?.trim() ?? "";
}

function attr(testid: string, name: string): string | null {
  return container.querySelector(`[data-testid="${testid}"]`)?.getAttribute(name) ?? null;
}

function draw() {
  act(() => {
    root.render(<KnowledgeSpaceBlocks />);
  });
}

describe("知识空间四块常驻块位（1.1）", () => {
  it("四块都在屏上；读过的口写已接入，没读过的写未读取，无路由的两块声明缺读口", () => {
    act(() => {
      settleKnwOk("spaces", SPACES_URL, { asOf: "2026-11-19T06:05:00.000Z", items: [{ id: "1", name: "产品空间" }] });
    });
    draw();

    expect(attr("knw5-blocks", "data-block-count")).toBe("4");
    expect(attr("knw5-block-spaces", "data-state")).toBe("ok");
    expect(text("knw5-block-status-spaces")).toBe("已接入");
    expect(text("knw5-block-body-spaces")).toContain("数据截至");
    expect(text("knw5-block-body-spaces")).toContain("本次回包 1 条");

    expect(attr("knw5-block-docs", "data-state")).toBe("idle");
    expect(text("knw5-block-status-docs")).toBe("未读取");
    expect(text("knw5-block-body-docs")).toContain("不在这里另发一次");

    expect(attr("knw5-block-grants", "data-state")).toBe("unwired");
    expect(attr("knw5-block-port-grants", "data-port")).toBe("/api/knowledge/grants");
    expect(text("knw5-block-body-grants")).toContain("空间授权");
    expect(text("knw5-block-body-grants")).toContain("不写「全员可见」");

    expect(attr("knw5-block-memory", "data-state")).toBe("unwired");
    expect(attr("knw5-block-port-memory", "data-port")).toBe("/api/memory/entries");
    expect(text("knw5-block-body-memory")).toContain("记忆条目");
    expect(text("knw5-block-status-memory")).toBe("缺读口");
  });

  it("读口 404：块位仍在、写缺读口，原文只进 title；另一块照常已接入", () => {
    act(() => {
      settleKnwFail("spaces", SPACES_URL, new ApiError("知识空间读口不可达", { status: 404, body: "{}", url: SPACES_URL }));
      settleKnwOk("doc-search", DOCUMENTS_URL, { items: [{ id: "d1" }] });
    });
    draw();

    expect(attr("knw5-block-spaces", "data-state")).toBe("unwired");
    expect(text("knw5-block-status-spaces")).toBe("缺读口");
    expect(text("knw5-block-body-spaces")).toContain("不拿 0 或样例顶替");
    expect(container.querySelector('[data-testid="knw5-block-retry-spaces"]')).toBeNull();

    expect(attr("knw5-block-docs", "data-state")).toBe("ok");
    expect(text("knw5-block-body-docs")).toContain("读口已接通");
  });

  it("5xx：写故障并保留四块，不冒充缺读口也不冒充真零", () => {
    act(() => {
      settleKnwFail("doc-search", DOCUMENTS_URL, new ApiError("数据服务暂时没有响应", { status: 503, body: "{}", url: DOCUMENTS_URL }));
    });
    draw();

    expect(attr("knw5-block-docs", "data-state")).toBe("error");
    expect(text("knw5-block-status-docs")).toBe("故障");
    expect(text("knw5-block-body-docs")).toContain("不拿 0 或样例顶替");
    // 1.2：故障态带台账里的人话原因，并给重试
    expect(text("knw5-block-body-docs")).toContain("这次读取没有成功");
    expect(container.querySelector('[data-testid="knw5-block-retry-docs"]')).not.toBeNull();
    expect(attr("knw5-block-spaces", "data-state")).toBe("idle");
    expect(container.querySelector('[data-testid="knw5-block-grants"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="knw5-block-memory"]')).not.toBeNull();
  });
});

describe("知识空间 1.2 三态互不冒充 + 故障可重试", () => {
  it("同屏三态各归各位：真空集 / 缺读口 / 故障，文案互不借用", () => {
    act(() => {
      settleKnwOk("spaces", SPACES_URL, { asOf: "2026-11-19T06:05:00.000Z", items: [] });
      settleKnwFail(
        "doc-search",
        DOCUMENTS_URL,
        new ApiError("数据服务暂时没有响应", { status: 503, body: "{}", url: DOCUMENTS_URL }),
      );
    });
    draw();

    expect(attr("knw5-block-spaces", "data-state")).toBe("empty");
    expect(text("knw5-block-status-spaces")).toBe("真空集");
    expect(text("knw5-block-body-spaces")).toContain("回包 0 条");
    expect(text("knw5-block-body-spaces")).toContain("不是缺读口，也不是故障");

    expect(attr("knw5-block-docs", "data-state")).toBe("error");
    expect(text("knw5-block-status-docs")).toBe("故障");
    expect(text("knw5-block-body-docs")).not.toContain("真空集");

    expect(attr("knw5-block-grants", "data-state")).toBe("unwired");
    expect(text("knw5-block-status-grants")).toBe("缺读口");
    expect(text("knw5-block-body-grants")).not.toContain("真空集");
    expect(text("knw5-block-body-grants")).not.toContain("故障");
  });

  it("点「重试」才发请求：重读同一条读口，结果回写台账，块位随之刷新", async () => {
    act(() => {
      settleKnwFail(
        "spaces",
        SPACES_URL,
        new ApiError("数据服务暂时没有响应", { status: 503, body: "{}", url: SPACES_URL }),
      );
    });
    fetchMock.mockResolvedValueOnce({ asOf: "2026-11-30T14:00:00.000Z", items: [{ id: "1" }] });
    draw();

    const retry = container.querySelector('[data-testid="knw5-block-retry-spaces"]') as HTMLButtonElement;
    expect(retry).not.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled(); // 渲染≠请求

    await act(async () => {
      retry.click();
    });

    expect(fetchMock).toHaveBeenCalledWith(SPACES_URL);
    expect(attr("knw5-block-spaces", "data-state")).toBe("ok");
    expect(text("knw5-block-body-spaces")).toContain("本次回包 1 条");
    expect(container.querySelector('[data-testid="knw5-block-retry-spaces"]')).toBeNull();
  });

  it("形状不认识（行数组缺失）只写已接入，不当 0 条真空集", () => {
    act(() => {
      settleKnwOk("spaces", SPACES_URL, { asOf: "2026-11-19T06:05:00.000Z", meta: { note: "no rows" } });
    });
    draw();

    expect(attr("knw5-block-spaces", "data-state")).toBe("ok");
    expect(text("knw5-block-status-spaces")).toBe("已接入");
    expect(text("knw5-block-body-spaces")).not.toContain("真空集");
    expect(text("knw5-block-body-spaces")).not.toContain("本次回包");
  });
});

describe("知识空间 2.1 空间瓦片（空间名 / 库数 / 条目数 / 索引状态 + 同源核对）", () => {
  const SPACES_BODY = {
    asOf: "2026-11-30T10:00:00.000Z",
    items: [
      { id: "1", name: "产品空间", libraryCount: 3, documentCount: 12, status: "ready" },
      { id: "2", name: "合同空间", documentCount: 0, status: "pending" },
    ],
  };
  const DOCS_BODY = {
    asOf: "2026-11-30T10:00:00.000Z",
    items: [
      { documentId: "d_a", fileName: "a.pdf", spaceId: "1" },
      { documentId: "d_b", fileName: "b.pdf", spaceId: "1" },
      { documentId: "d_c", fileName: "c.pdf", spaceId: "1", },
    ],
  };

  it("瓦片逐空间列名/库数/条目数/索引状态；上游没给库数写「—」不拿条目数顶", () => {
    act(() => {
      settleKnwOk("spaces", SPACES_URL, SPACES_BODY);
      settleKnwOk("doc-search", DOCUMENTS_URL, DOCS_BODY);
    });
    draw();

    expect(attr("knw5-space-tiles", "data-tile-count")).toBe("2");
    expect(text("knw5-space-tile-name-1")).toBe("产品空间");
    expect(text("knw5-space-tile-libs-1")).toBe("3");
    expect(text("knw5-space-tile-entries-1")).toContain("12");
    expect(text("knw5-space-tile-status-1")).not.toBe("");
    expect(text("knw5-space-tile-libs-2")).toBe("—");
    expect(container.querySelector('[data-testid="knw5-space-tile-libs-2"]')?.getAttribute("title")).toContain("没有给出");
  });

  it("库数与库明细行数同源核对：一致写一致，不一致照实写", () => {
    act(() => {
      settleKnwOk("spaces", SPACES_URL, SPACES_BODY);
      settleKnwOk("doc-search", DOCUMENTS_URL, DOCS_BODY);
    });
    draw();
    expect(attr("knw5-space-tile-1", "data-check")).toBe("match");
    expect(text("knw5-space-tile-check-1")).toContain("一致");

    act(() => root.unmount());
    resetKnwSources();
    root = createRoot(container);
    act(() => {
      settleKnwOk("spaces", SPACES_URL, { asOf: "2026-11-30T10:00:00.000Z", items: [{ id: "1", name: "产品空间", libraryCount: 9 }] });
      settleKnwOk("doc-search", DOCUMENTS_URL, DOCS_BODY);
    });
    draw();
    expect(attr("knw5-space-tile-1", "data-check")).toBe("diff");
    expect(text("knw5-space-tile-check-1")).toContain("不一致");
    expect(text("knw5-space-tile-check-1")).toContain("9");
    expect(text("knw5-space-tile-check-1")).toContain("3");
  });

  it("库明细未读取时核对写「无法核对」，不冒充一致", () => {
    act(() => {
      settleKnwOk("spaces", SPACES_URL, SPACES_BODY);
    });
    draw();
    expect(attr("knw5-space-tile-1", "data-check")).toBe("unknown");
    expect(text("knw5-space-tile-check-1")).toContain("无法核对");
  });
});
