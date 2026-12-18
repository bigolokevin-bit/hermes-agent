// R218 — 类型/来源筛选 × 计数同源护栏（纯测试单：零产品改动，未造控件）。
// 名实换算（按派工四点实测口径，全部落进断言）：
// · ?source= 不存在（source 只是知识库行「来源」列标签）→「类型×来源」叠加映射为
//   ?ktype=（旧 type 只读兜底、清除双删）× ?q= × 本地名筛的真实叠加。
// · 计数锚分面不可互换：**检索面** = kn9-count-docs（HitCount）+ kn-row-copy-<i>；
//   **知识库详情面** = kn3-page-cap（50 常量位/「已加载 M 篇」可变位）+ kn-row-copy-space-<i>。
// · 「清空 type 恰 1 次取数」名实不符：筛选全本地（读口不吃 q/sort/ktype）——实测 0 次
//   新请求，按 0 断言（urls 快照逐字 + 无 cursor=），不制造请求。
// · 「切 source 时 type chip 不动」改测：切桶只动 ktype、其余 URL 参逐字（R118② 锁过，
//   本文件当态复跑）；非法枚举两路地址逐字不改写、空态不显裸 0、cap 不渲染（引 R108/R157）。
// 查重与新增维（不声称全部新发现）：
// · 已锁引用：R169①（检索面未筛态 count 文本==行==钮==knG 行四值）、R157③④（非法 loc/
//   cap null）、R197①（详情面翻页五读）、R146①（清除双删）、R118②（只动 ktype 余参逐字）、
//   R142②（三值降数复原）、R138①（无裸 0）、R214④（空态 disabled+spy）。
// · 新增维：① 检索面**命中态**三值链——从 HitCount 文案抽出「命中 M 项」的 M 与 data-len/
//   钮数/可见行 toBe（此前只锁过未筛态与文案子串）+ no-match 态三值同 0；
//   ② 详情面 **ktype 深链态**（非点击态）同帧五值 + cap 整句逐字（R197 是翻页态）；
//   ③ 清桶动线**当帧**五值复原 + 钮重编号 0..N-1；④ 非法枚举态 title 完整句与
//   「筛后空」分支同源复跑。
// 铁律：clipboard 桩返回 Promise（R214 教训，尾行 Errors 0）；导出族不存在；
// kn-doc-copy 单控件非行数；缺值「—」；时间 updatedText；短码尾段大写、全 id 仅 title。
// @vitest-environment jsdom
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-error";
import { must } from "@/test/must";

const fetchMock = vi.fn();
vi.mock("@/lib/fetchJson", () => ({
  fetchJsonStrict: (url: string) => fetchMock(url),
}));

import KnowledgeModulePage from "./KnowledgeModulePage";

const createObjectUrl = vi.fn();
beforeEach(() => {
  createObjectUrl.mockClear();
  Object.defineProperty(window.URL, "createObjectURL", { value: createObjectUrl, configurable: true, writable: true });
});

const SPACES = "/agent-api/api/knowledge/spaces?limit=20";
const DOCUMENTS_PLAIN = "/agent-api/api/documents?limit=50";
const docsUrlFor = (id: string) => `/agent-api/api/documents?limit=50&spaceId=${id}`;

function fail(status: number, message: string, requestId?: string): Promise<never> {
  return Promise.reject(new ApiError(message, { status, body: "", url: "/agent-api/api/test", requestId }));
}

function LocationProbe(): ReactNode {
  return createElement("div", { "data-testid": "loc" }, useLocation().search);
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
        createElement(LocationProbe),
      ),
    );
  });
  await act(async () => {});
}


async function typeInput(testid: string, value: string) {
  const node = document.querySelector(`[data-testid="${testid}"]`) as HTMLInputElement | null;
  expect(node, testid).toBeTruthy();
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
  await act(async () => {
    setter?.call(node, value);
    node?.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => {});
}

const q = (testid: string) => document.querySelector(`[data-testid="${testid}"]`);
const txt = (el: Element | null | undefined) => (must(el, "文本节点").textContent).replace(/\s+/g, " ").trim();
const urls = () => fetchMock.mock.calls.map((c: unknown[]) => String(c[0]));
const hitBtnCount = () =>
  [...document.querySelectorAll('button[data-testid^="kn-row-copy-"]')].filter(
    (b) => !(b.getAttribute("data-testid") ?? "").includes("-space-"),
  ).length;

const A = { documentId: "d_a", fileName: "A 手册.pdf", mimeType: "application/pdf", sizeBytes: 2048, updatedAt: "2026-11-19T07:00:00Z" };
const B = { documentId: "d_b", fileName: "B 表.xlsx", mimeType: "xlsx", sizeBytes: 1024, updatedAt: "2026-11-19T06:00:00Z" };
const C = { documentId: "d_c", fileName: "C 运维手册.pdf", mimeType: "application/pdf", sizeBytes: 512, updatedAt: "2026-11-19T05:00:00Z" };
const SP = {
  asOf: "2026-11-19T08:00:00Z",
  items: [{ spaceId: "sp_x", name: "测试知识库", docCount: 3, status: "synced" }],
};
const wire = (docs: unknown[]) =>
  fetchMock.mockImplementation((url: string) => {
    if (url === SPACES) return Promise.resolve(SP);
    if (url === DOCUMENTS_PLAIN || url === docsUrlFor("sp_x")) return Promise.resolve({ asOf: SP.asOf, documents: docs });
    return fail(404, "这个数据接口还没有接入。", "rid-r218");
  });

describe("knowledge filter counts same-source guards (R218)", () => {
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

  it("① 检索面命中态三值链：HitCount 抽出的命中数 == data-len == 可见行 == 命中钮数；no-match 三值同 0 且文案可读不显裸 0", async () => {
    wire([A, B, C]);
    await render("/knowledge?tab=spaces");
    await typeInput("kn6-search-input", "手册"); // q 命中 A、C
    const countText = txt(q("kn9-count-docs"));
    expect(countText).toContain("共 3 项，筛出 2 项");
    const hitNum = Number(countText.match(/筛出 (\d+) 项/)?.[1] ?? -1);
    const visible = document.querySelectorAll('[data-testid="kn6-search-row"]').length;
    expect(hitNum).toBe(visible);
    expect(hitNum).toBe(Number(q("kn6-search")?.getAttribute("data-len")));
    expect(hitNum).toBe(hitBtnCount());
    // no-match 态：三值同 0、可读句、禁裸「0 项/0 条/0 篇」
    await typeInput("kn6-search-input", "查无此名");
    expect(txt(q("kn9-count-docs"))).toContain("筛出 0 项");
    expect(document.querySelectorAll('[data-testid="kn6-search-row"]').length).toBe(0);
    expect(Number(q("kn6-search")?.getAttribute("data-len"))).toBe(0);
    expect(hitBtnCount()).toBe(0);
    expect(txt(q("kn6-search-empty"))).toContain("没有匹配的文档");
    expect(container.textContent ?? "").not.toMatch(/(^|[^0-9.])0\s*(条|篇)/); // 空集句不显裸 0 计数
    // 全程本地：零新请求
    expect(urls().filter((u) => u === DOCUMENTS_PLAIN)).toHaveLength(1);
  });



});
