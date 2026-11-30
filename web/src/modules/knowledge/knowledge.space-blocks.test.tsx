// @vitest-environment jsdom
// knowledge-space 1.1：四块常驻块位 + 每块自带状态区。
// 块位自己不请求：状态取自页面既有读取台账（sourceReads），所以这里只驱动台账。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api-error";

import { KnowledgeSpaceBlocks } from "./KnowledgeSpaceBlocks";
import { DOCUMENTS_URL, SPACES_URL } from "./knowledge";
import { resetKnwSources, settleKnwFail, settleKnwOk } from "./sourceReads";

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
      settleKnwOk("spaces", SPACES_URL, { asOf: "2026-11-19T06:05:00.000Z", items: [] });
    });
    draw();

    expect(attr("knw5-blocks", "data-block-count")).toBe("4");
    expect(attr("knw5-block-spaces", "data-state")).toBe("ok");
    expect(text("knw5-block-status-spaces")).toBe("已接入");
    expect(text("knw5-block-body-spaces")).toContain("数据截至");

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
      settleKnwOk("doc-search", DOCUMENTS_URL, { items: [] });
    });
    draw();

    expect(attr("knw5-block-spaces", "data-state")).toBe("unwired");
    expect(text("knw5-block-status-spaces")).toBe("缺读口");
    expect(text("knw5-block-body-spaces")).toContain("不拿 0 或样例顶替");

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
    expect(attr("knw5-block-spaces", "data-state")).toBe("idle");
    expect(container.querySelector('[data-testid="knw5-block-grants"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="knw5-block-memory"]')).not.toBeNull();
  });
});
