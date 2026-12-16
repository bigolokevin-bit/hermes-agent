// P2-03（Oracle pass2）——缺读口卡不拿骨架灰条把「空位」冒充成「正在加载」。
// 行为面三态分离：
// · 加载中：Surface 的真骨架（knw5-spaces-loading / .knw5-skeleton）在场；
// · 落定（带行 / 真空）：全页零 SkeletonRows 占位（.knv-skelgrid / .knv-skelcell
//   与四个 *-rows testid），缺读口卡只留逐字声明句，真空另给一句诚实空态；
// · 未选空间：静态提示在场（不是骨架也不是空态冒充）。
// 只断言行为与 DOM，不读源码。
// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import KnowledgeModulePage from "./KnowledgeModulePage";
import { must } from "@/test/must";

const fetchMock = vi.fn();
vi.mock("@/lib/fetchJson", () => ({
  fetchJsonStrict: (url: string) => fetchMock(url),
}));

const SPACES = "/agent-api/api/knowledge/spaces?limit=20";

/** 假骨架占位的全部形制：灰条网格、灰条格、以及旧版四张缺读口卡的行 testid。 */
const FAKE_PLACEHOLDERS = [
  ".knv-skelgrid",
  ".knv-skelcell",
  '[data-testid="knv-spaces-misses-rows"]',
  '[data-testid="knv-spaces-memory-rows"]',
  '[data-testid="knv-spaces-retention-rows"]',
  '[data-testid="knv-spaces-pending-rows"]',
].join(", ");

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function render(path = "/knowledge?tab=spaces") {
  act(() => root.unmount());
  root = createRoot(container);
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <KnowledgeModulePage />
      </MemoryRouter>,
    );
  });
  // 空间 → 文档清单是链式读，多放几拍让读数落定；挂起桩用例不受影响。
  for (let flush = 0; flush < 4; flush += 1) {
    await act(async () => {});
  }
}

const q = (testid: string) => container.querySelector(`[data-testid="${testid}"]`);
const txt = (el: Element | null) => (must(el, "文本节点").textContent ?? "").replace(/\s+/g, " ").trim();
const fakePlaceholders = () => container.querySelectorAll(FAKE_PLACEHOLDERS).length;

describe("P2-03: no fake skeletons outside genuine loading", () => {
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

  it("while loading the genuine skeleton renders and no diag band or fake rows appear", async () => {
    const releases: ((value: unknown) => void)[] = [];
    fetchMock.mockImplementation(() => new Promise((resolve) => { releases.push(resolve); }));
    await render();
    expect(q("knw5-spaces")?.getAttribute("data-state")).toBe("loading");
    expect(q("knw5-spaces-loading")).toBeTruthy();
    expect(container.querySelectorAll(".knw5-skeleton").length).toBeGreaterThan(0);
    expect(q("knv-spaces-diag")).toBeNull();
    expect(fakePlaceholders()).toBe(0);
    await act(async () => {
      for (const settle of releases) settle({ items: [] });
    });
    await act(async () => {});
  });

  it("ready with rows: the four unwired cards keep verbatim copy and zero skeleton placeholders", async () => {
    fetchMock.mockImplementation((url: string) =>
      url === SPACES
        ? Promise.resolve({ items: [{ spaceId: "sp_a", name: "测试空间", docCount: 1 }] })
        : Promise.resolve({ items: [] }),
    );
    await render();
    const diag = must(q("knv-spaces-diag"), "详情诊断带");
    for (const [id, copy] of [
      ["knv-spaces-misses", "问答侧没有未命中问题的读口：卡里保留问题与次数的列位，不列样例问题，也不写次数。"],
      ["knv-spaces-memory", "员工记忆不在这个页面的读面上：不展示样例记忆，也不写条数。"],
      ["knv-spaces-retention", "保留期、条数上限与过期处理都没有读口，这里只占字段位。"],
      ["knv-spaces-pending", "待确认的记忆冲突没有读口：这里保留列位，不列样例条目。"],
    ] as const) {
      expect(txt(q(id)), id).toContain(copy);
    }
    expect(diag.textContent).not.toContain("骨架");
    expect(fakePlaceholders()).toBe(0);
    // 真表照常渲染：缺读口卡清空骨架不等于主体丢行。
    expect(container.querySelectorAll('[data-testid="knw5-spaces-row"]')).toHaveLength(1);
  });

  it("completes empty: one honest empty line, static pick hint, zero skeleton placeholders", async () => {
    fetchMock.mockImplementation(() => Promise.resolve({ items: [] }));
    await render();
    expect(q("knw5-spaces")?.getAttribute("data-state")).toBe("ready");
    expect(q("knw5-spaces")?.getAttribute("data-len")).toBe("0");
    expect(txt(q("knw5-spaces-empty"))).toContain("还没有知识库");
    expect(q("knv-spaces-diag")).toBeNull();
    expect(q("knv-spaces-pick-hint")).toBeTruthy();
    expect(fakePlaceholders()).toBe(0);
  });
});