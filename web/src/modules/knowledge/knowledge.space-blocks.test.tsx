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

describe("知识空间 2.2 库明细（按空间归组 · 五列 · 空库与读失败分陈）", () => {
  const SPACES_BODY = {
    asOf: "2026-11-30T10:00:00.000Z",
    items: [
      { id: "1", name: "产品空间", libraryCount: 2, documentCount: 2, status: "ready" },
      { id: "3", name: "合同空间", documentCount: 0, status: "ready" },
    ],
  };
  const DOCS_BODY = {
    asOf: "2026-11-30T10:00:00.000Z",
    items: [
      {
        documentId: "d_a",
        fileName: "采购合同.pdf",
        spaceId: "1",
        type: "pdf",
        chunkCount: 5,
        status: "indexed",
        updatedAt: "2026-11-30T02:00:00.000Z",
      },
      { documentId: "d_b", fileName: "验收单.docx", spaceId: "1", type: "docx", status: "processing" },
      { documentId: "d_c", fileName: "无主.txt", type: "txt" },
    ],
  };

  it("按所属空间归组，五列来自同一条文档行；条目数缺就给「—」不拿大小顶", () => {
    act(() => {
      settleKnwOk("doc-search", DOCUMENTS_URL, DOCS_BODY);
    });
    draw();

    // 空间 id=1 一组 + 没有空间 id 的行归「未标注空间」一组
    expect(attr("knw5-lib-groups", "data-group-count")).toBe("2");
    expect(attr("knw5-lib-group-1", "data-row-count")).toBe("2");
    expect(attr("knw5-lib-group-__unlabeled", "data-row-count")).toBe("1");

    const head = container.querySelector('[data-testid="knw5-lib-group-1"] thead') as HTMLElement;
    expect(head.textContent).toContain("名称");
    expect(head.textContent).toContain("来源类型");
    expect(head.textContent).toContain("条目数");
    expect(head.textContent).toContain("索引状态");
    expect(head.textContent).toContain("最近更新");

    expect(text("knw5-lib-name-d_a")).toBe("采购合同.pdf");
    expect(text("knw5-lib-kind-d_a")).toBe("PDF");
    expect(text("knw5-lib-scale-d_a")).toContain("5 条");
    expect(text("knw5-lib-status-d_a")).toBe("正常");
    expect(text("knw5-lib-at-d_a")).not.toBe("—");

    // d_b 没有分块数：条目数「—」+ 原因，不拿文件大小顶
    expect(text("knw5-lib-scale-d_b")).toBe("—");
    expect(container.querySelector('[data-testid="knw5-lib-scale-d_b"]')?.getAttribute("title")).toContain("没有给出");
    expect(text("knw5-lib-status-d_b")).toBe("处理中");

    // 没有空间 id 的行归到「未标注空间」，不猜归属
    expect(text("knw5-lib-group-name-__unlabeled")).toBe("未标注空间");
  });

  it("空间台账里有、文档回包一行也没有的空间写「空库（不是读取失败）」", () => {
    act(() => {
      settleKnwOk("spaces", SPACES_URL, SPACES_BODY);
      settleKnwOk("doc-search", DOCUMENTS_URL, DOCS_BODY);
    });
    draw();

    expect(attr("knw5-lib-empty-3", "data-row-count")).toBe("0");
    expect(text("knw5-lib-empty-note-3")).toContain("空库");
    expect(text("knw5-lib-empty-note-3")).toContain("不是读取失败");
    // 有文档的空间不出空库块
    expect(container.querySelector('[data-testid="knw5-lib-empty-1"]')).toBeNull();
  });

  it("回包形状读不出明细时照实声明，不当作空库", () => {
    act(() => {
      settleKnwOk("spaces", SPACES_URL, SPACES_BODY);
      settleKnwOk("doc-search", DOCUMENTS_URL, { asOf: "2026-11-30T10:00:00.000Z", meta: { note: "shape changed" } });
    });
    draw();

    expect(text("knw5-lib-unreadable")).toContain("不当作空库");
    expect(container.querySelector('[data-testid^="knw5-lib-empty-"]')).toBeNull();
  });

  it("库明细读失败时整块写故障，不落任何空库结论", () => {
    act(() => {
      settleKnwOk("spaces", SPACES_URL, SPACES_BODY);
      settleKnwFail("doc-search", DOCUMENTS_URL, new ApiError("读不到", { status: 503, body: "upstream down", url: DOCUMENTS_URL }));
    });
    draw();

    expect(attr("knw5-block-docs", "data-state")).toBe("error");
    expect(text("knw5-block-body-docs")).toContain("这次读取没有成功");
    expect(container.querySelector('[data-testid="knw5-lib-groups"]')).toBeNull();
    expect(text("knw5-block-body-docs")).not.toContain("空库");
  });
});

describe("知识空间 2.3 权限边界（逐空间列主体，缺读口不写全员可见）", () => {
  const SPACES_BODY = {
    asOf: "2026-11-30T10:00:00.000Z",
    items: [
      { id: "1", name: "产品空间", status: "ready" },
      { id: "2", name: "合同空间", status: "ready" },
    ],
  };

  it("有空间台账时逐空间列可读/可写主体与读取时刻，三列一律「未接入」", () => {
    act(() => {
      settleKnwOk("spaces", SPACES_URL, SPACES_BODY);
    });
    draw();

    expect(attr("knw5-grant-table", "data-auth")).toBe("unwired");
    expect(attr("knw5-grant-row-1", "data-auth")).toBe("unwired");
    expect(text("knw5-grant-space-1")).toBe("产品空间");
    expect(text("knw5-grant-read-1")).toBe("未接入");
    expect(text("knw5-grant-write-1")).toBe("未接入");
    expect(text("knw5-grant-at-1")).toBe("未接入");
    expect(attr("knw5-grant-row-2", "data-auth")).toBe("unwired");

    const head = container.querySelector('[data-testid="knw5-grant-table"] thead') as HTMLElement;
    expect(head.textContent).toContain("空间");
    expect(head.textContent).toContain("可读主体");
    expect(head.textContent).toContain("可写主体");
    expect(head.textContent).toContain("读取时刻");

    // 权限块本身仍是缺读口态，不是「已接入」
    expect(attr("knw5-block-grants", "data-state")).toBe("unwired");
  });

  it("空间台账未读时不凭想象补空间，只声明缺读口", () => {
    draw();
    expect(container.querySelector('[data-testid="knw5-grant-table"]')).toBeNull();
    expect(text("knw5-grant-nospaces")).toContain("不凭想象补空间");
    expect(attr("knw5-block-grants", "data-state")).toBe("unwired");
  });

  it("空间回包形状认不出时同样不列表，改不了「不知道谁有权」的结论", () => {
    act(() => {
      settleKnwOk("spaces", SPACES_URL, { asOf: "2026-11-30T10:00:00.000Z", meta: { note: "shape changed" } });
    });
    draw();
    expect(container.querySelector('[data-testid="knw5-grant-table"]')).toBeNull();
    expect(text("knw5-grant-nospaces")).toContain("无法列出权限边界");
    expect(attr("knw5-block-grants", "data-state")).toBe("unwired");
  });
});

describe("知识空间 2.4 记忆条目（四列表头 · 按空间过滤 · 缺读口不写 0 条）", () => {
  const SPACES_BODY = {
    asOf: "2026-11-30T10:00:00.000Z",
    items: [
      { id: "1", name: "产品空间", status: "ready" },
      { id: "2", name: "合同空间", status: "ready" },
    ],
  };

  function clickChip(testid: string): void {
    const chip = container.querySelector(`[data-testid="${testid}"]`) as HTMLElement;
    act(() => {
      chip.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
  }

  it("四列表头齐、过滤只枚举已登记空间；表体不列任何条目、计数写未接入", () => {
    act(() => {
      settleKnwOk("spaces", SPACES_URL, SPACES_BODY);
    });
    draw();

    const table = container.querySelector('[data-testid="knw5-memory-table"]') as HTMLElement;
    expect(table.getAttribute("data-auth")).toBe("unwired");
    const head = table.querySelector("thead") as HTMLElement;
    expect(head.textContent).toContain("摘要");
    expect(head.textContent).toContain("归属员工");
    expect(head.textContent).toContain("来源会话");
    expect(head.textContent).toContain("写入时刻");

    // 表体只有一行「未接入」说明，没有编出来的条目行
    expect(table.querySelectorAll("tbody tr").length).toBe(1);
    expect(text("knw5-memory-unwired")).toContain("未接入");
    expect(text("knw5-memory-unwired")).toContain("不列任何条目");

    // 过滤是按钮 chips（本页零写入口契约禁 select/textarea）
    expect(container.querySelector('[data-testid="knw5-page"] select, [data-testid="knw5-page"] textarea')).toBeNull();
    expect(attr("knw5-memory-space-all", "aria-pressed")).toBe("true");
    expect(text("knw5-memory-space-1")).toBe("产品空间");
    expect(text("knw5-memory-space-2")).toBe("合同空间");
    expect(text("knw5-memory-scope")).toBe("当前范围：全部空间");
    expect(text("knw5-memory-count")).toContain("没有回包就没有计数");

    // 块位本身仍是缺读口态
    expect(attr("knw5-block-memory", "data-state")).toBe("unwired");
  });

  it("按空间过滤：点空间 chip 后范围跟着变（读口未接入，条目数仍不编）", () => {
    act(() => {
      settleKnwOk("spaces", SPACES_URL, SPACES_BODY);
    });
    draw();

    clickChip("knw5-memory-space-2");
    expect(text("knw5-memory-scope")).toBe("当前范围：合同空间");
    expect(attr("knw5-memory-space-2", "aria-pressed")).toBe("true");
    expect(attr("knw5-memory-space-all", "aria-pressed")).toBe("false");
    expect((container.querySelector('[data-testid="knw5-memory-table"]') as HTMLElement).querySelectorAll("tbody tr").length).toBe(1);

    clickChip("knw5-memory-space-all");
    expect(text("knw5-memory-scope")).toBe("当前范围：全部空间");
  });

  it("空间台账未读时只留「全部空间」并说明不凭想象补，表头与缺读口声明照常在场", () => {
    draw();

    expect(container.querySelector('[data-testid="knw5-memory-space-1"]')).toBeNull();
    expect(text("knw5-memory-nospaces")).toContain("不凭想象补");
    expect(text("knw5-memory-scope")).toBe("当前范围：全部空间");
    expect(container.querySelector('[data-testid="knw5-memory-table"]')).not.toBeNull();
    expect(text("knw5-memory-count")).toContain("未接入");
  });
});

// 3.2 补证：请求没到服务端（status 0 / 非 ApiError）与 5xx 的原因句必须不同。
describe("知识空间 3.2 补证：断网原因句与 5xx 分陈", () => {
  it("status 0：原因写「请求没有到达服务端」，不说成读口缺失或真空集", () => {
    act(() => {
      settleKnwFail("spaces", SPACES_URL, new ApiError("网络断开", { status: 0, body: "", url: SPACES_URL }));
    });
    draw();

    const body = text("knw5-block-body-spaces");
    expect(attr("knw5-block-spaces", "data-state")).toBe("error");
    expect(body).toContain("请求没有到达服务端");
    expect(body).toContain("断网或网关不通");
    // 状态标签只能是「故障」：不许落成真空集或缺读口（原因句里的否定说明不算冒充，故只断言标签与状态）。
    expect(text("knw5-block-status-spaces")).toBe("故障");
    expect(attr("knw5-block-spaces", "data-state")).toBe("error");
    expect(attr("knw5-block-spaces", "title")).toContain("网络断开");
  });

  it("非 ApiError 抛错同样归到「请求没有到达服务端」，5xx 仍走通用故障句", () => {
    act(() => {
      settleKnwFail("spaces", SPACES_URL, new Error("fetch failed"));
    });
    draw();
    expect(text("knw5-block-body-spaces")).toContain("请求没有到达服务端");

    act(() => {
      settleKnwFail("spaces", SPACES_URL, new ApiError("数据服务暂时没有响应", { status: 502, body: "{}", url: SPACES_URL }));
    });
    draw();
    const body = text("knw5-block-body-spaces");
    expect(body).toContain("这次读取没有成功");
    expect(body).not.toContain("请求没有到达服务端");
  });
});
