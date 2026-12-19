// @vitest-environment jsdom
// 工作流/助手列表的行详情（只读）：点行名发 `?assistantId=` 读取 `/agent-api/api/assistant`，
// 再点一次关闭且不发第二次请求；空串与 null 分口径（「未配置（上游空串）」vs「上游未返回」）、
// 缺数量写「未返回」绝不写 0、真 0 照常写 0；读取失败只渲染失败态并点名读口与请求编号，
// 404 如实说没有这条记录，列表刷新不重取详情。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-error";
import { failureCopy } from "@/components/console/failureCopy";
import { must, mustText } from "@/test/must";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

import { WorkflowsModulePage } from "./WorkflowsModulePage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

async function waitFor(cond: () => boolean, label = "condition"): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > 3000) throw new Error(`waitFor: ${label} never became true`);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  }
}

async function render(): Promise<void> {
  await act(async () => root?.unmount());
  document.body.replaceChildren();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(
      <MemoryRouter initialEntries={["/workflows"]}>
        <WorkflowsModulePage />
      </MemoryRouter>,
    );
  });
}

const LIST = {
  items: [
    {
      flowId: "285e7a0d-1111-4c2b-9d8e-000000000001",
      name: "L4V22B3",
      description: "",
      flowType: 5,
      flowTypeLabel: "助手",
      status: 2,
      statusLabel: "在线",
      ownerName: "opsadmin",
      updatedAt: "2026-11-14T09:29:03",
    },
    {
      flowId: "9a8b7c6d-2222-4c2b-9d8e-000000000002",
      name: "L4V22B4",
      description: "运营审批流",
      flowType: 10,
      flowTypeLabel: "工作流",
      status: 7,
      statusLabel: null,
      ownerName: "opsadmin",
      updatedAt: "2026-11-14T09:29:03",
    },
  ],
  pageSize: 20,
  hasMore: false,
  nextCursor: null,
  source: "bisheng",
};

/** The contract's own 200 answer, verbatim (JSON gives temperature 1.0 as 1). */
const DETAIL = {
  assistantId: "285e7a0d-1111-4c2b-9d8e-000000000001",
  name: "L4V22B3",
  description: "运营助手",
  status: 2,
  statusLabel: "在线",
  createdAt: "2026-11-13T21:52:26+08:00",
  updatedAt: "2026-11-14T09:29:03+08:00",
  modelName: "2",
  modelLabel: "seakoi-dashscope-llm",
  modelLabelSource: "llm_list",
  temperature: 1.0,
  maxToken: 32000,
  prompt: "Reply briefly in Chinese.",
  systemPrompt: "",
  guideWord: "",
  guideQuestionCount: 0,
  flowCount: 3,
  toolCount: 1,
  knowledgeCount: 0,
  knowledgeAuth: false,
  isShared: false,
  canShare: true,
};

/** Field nodes: a failed or pending read must leave every one out of the DOM. */
const FIELD_TESTIDS = [
  "workflows-detail-status",
  "workflows-detail-desc",
  "workflows-detail-created",
  "workflows-detail-updated",
  "workflows-detail-model",
  "workflows-detail-temperature",
  "workflows-detail-maxtoken",
  "workflows-detail-prompt",
  "workflows-detail-system-prompt",
  "workflows-detail-guide-word",
  "workflows-detail-guide-questions",
  "workflows-detail-knowledge-auth",
  "workflows-detail-shared",
  "workflows-detail-can-share",
  "workflows-detail-bindings",
  "workflows-detail-bindings-note",
];

/** Every URL the page asked for, in order. */
function urls(): string[] {
  return api.fetchJSON.mock.calls.map((call) => String(call[0]));
}

const detailCalls = (): string[] => urls().filter((url) => url.includes("/api/assistant"));

function found(testid: string): Element | null {
  return document.querySelector(`[data-testid='${testid}']`);
}

/** Positive inventory in one line: the names that are missing, expected []. */
function present(testids: string[]): string[] {
  return testids.filter((testid) => found(testid) !== null);
}

/** The names that leaked into the DOM, expected []. */
function leakedFields(): string[] {
  return present(FIELD_TESTIDS);
}

/** A field's own value node, so the label is never glued onto the reading. */
function valueOf(testid: string): string {
  const node = must(
    document.querySelector(`[data-testid='${testid}'] [data-part='value']`),
    `${testid} 的值节点`,
  );
  return (node.textContent ?? "").replace(/\s+/g, " ").trim();
}

/** The list always answers; the detail leg is whatever the case is about. */
function wireDetail(answer: (url: string) => Promise<unknown>): void {
  api.fetchJSON.mockReset();
  // 块体而非箭头：`mockReset()` 返回 mock 本身，箭头会把 mock 当成钩子的清理函数注册。
  api.fetchJSON.mockImplementation((url: string) => {
    const text = String(url);
    return text.includes("/api/assistant") ? answer(text) : Promise.resolve(LIST);
  });
}

function answers(body: unknown): (url: string) => Promise<unknown> {
  return () => Promise.resolve(body);
}

/** Click a row name and wait for that row's detail read to be spent. */
async function clickName(index = 0): Promise<number> {
  const before = detailCalls().length;
  const button = must(
    document.querySelectorAll<HTMLElement>("[data-testid='workflows-row-name']")[index],
    "行名按钮",
  );
  await act(async () => {
    button.click();
  });
  await waitFor(() => detailCalls().length === before + 1, "详情读取已发起");
  return before;
}

/** Mount, open one row, and wait for that row's detail read to settle. */
async function openDetail(body: unknown, index = 0): Promise<void> {
  wireDetail(answers(body));
  await render();
  await waitFor(() => found("workflows-loading") === null, "列表落定");
  await clickName(index);
  await waitFor(() => found("workflows-detail-loading") === null, "详情落定");
}

// 块体而非箭头：`mockReset()` 返回 mock 本身，箭头会把 mock 当成钩子的清理函数
// 注册，vitest 随后在收尾时零参调用它 —— 于是每次都会多出一条 `fetchJSON()` 假读数。
beforeEach(() => {
  api.fetchJSON.mockReset();
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

describe("workflows row detail", () => {
  it("① clicking the row name reads /api/assistant?assistantId= and shows name, status, description verbatim", async () => {
    await openDetail(DETAIL);
    expect(detailCalls()).toEqual([
      "/agent-api/api/assistant?assistantId=285e7a0d-1111-4c2b-9d8e-000000000001",
    ]);
    expect(found("workflows-detail")).not.toBeNull();
    expect(mustText("workflows-detail-title", document.body)).toContain("L4V22B3");
    expect(mustText("workflows-detail-desc", document.body)).toContain("运营助手");
    expect(valueOf("workflows-detail-desc")).toBe("运营助手");
    expect(valueOf("workflows-detail-status")).toBe("在线");
    // the raw code stays hidden once the server sent a label
    expect(valueOf("workflows-detail-status")).not.toContain("2");
    expect(valueOf("workflows-detail-created")).toBe("2026-11-13 21:52（北京时间）");
    expect(valueOf("workflows-detail-updated")).toBe("2026-11-14 09:29（北京时间）");
    expect(valueOf("workflows-detail-model")).toBe("seakoi-dashscope-llm");
    expect(valueOf("workflows-detail-temperature")).toBe("1");
    expect(valueOf("workflows-detail-maxtoken")).toBe("32000");
    expect(valueOf("workflows-detail-prompt")).toBe("Reply briefly in Chinese.");
    expect(valueOf("workflows-detail-system-prompt")).toBe("未配置");
    // 上游确实给了这几项，就必须上屏；缺失说未返回，不当 false。
    expect(valueOf("workflows-detail-guide-word")).toBe("未设置");
    expect(valueOf("workflows-detail-guide-questions")).toBe("0");
    expect(valueOf("workflows-detail-knowledge-auth")).toBe("不需要鉴权");
    expect(valueOf("workflows-detail-shared")).toBe("未共享");
    expect(valueOf("workflows-detail-can-share")).toBe("允许共享");
    expect(valueOf("workflows-detail-bindings")).toBe("流程 3 · 工具 1 · 知识库 0");
    expect(mustText("workflows-detail-bindings-note", document.body)).toBe("平台只给数量，不返回逐项标题");
  });

  it("①b every required testid is on the card once the record is ready", async () => {
    await openDetail(DETAIL);
    const ready = ["workflows-detail", "workflows-detail-title", ...FIELD_TESTIDS, "workflows-detail-close"];
    expect(present(ready)).toEqual(ready);
  });

  it("② a second click on the same name closes the card and spends no second read", async () => {
    await openDetail(DETAIL);
    const button = must(
      document.querySelectorAll<HTMLElement>("[data-testid='workflows-row-name']")[0],
      "行名按钮",
    );
    await act(async () => {
      button.click();
    });
    await waitFor(() => found("workflows-detail") === null, "详情已收起");
    expect(detailCalls()).toHaveLength(1);
    expect(found("workflows-detail-title")).toBeNull();
    expect(found("workflows-detail-desc")).toBeNull();
  });

  it("②b the 收起 button closes it too, and the read is dropped rather than cached", async () => {
    await openDetail(DETAIL);
    const close = must(document.querySelector<HTMLElement>("[data-testid='workflows-detail-close']"), "收起按钮");
    await act(async () => {
      close.click();
    });
    await waitFor(() => found("workflows-detail") === null, "详情已收起");
    // reopening reads the record again instead of replaying cached fields
    await clickName(0);
    await waitFor(() => found("workflows-detail-loading") === null, "第二次详情落定");
    expect(detailCalls()).toHaveLength(2);
    expect(valueOf("workflows-detail-desc")).toBe("运营助手");
  });

  it("③ an empty description reads 「无描述」; a null one reads 「上游未返回」", async () => {
    await openDetail({ ...DETAIL, description: "" });
    expect(valueOf("workflows-detail-desc")).toBe("无描述");
    await openDetail({ ...DETAIL, description: null });
    expect(valueOf("workflows-detail-desc")).toBe("平台未返回");
    expect(valueOf("workflows-detail-desc")).not.toBe("无描述");
  });

  it("④ an empty prompt reads 「未配置（上游空串）」 and renders no empty <pre>", async () => {
    await openDetail({ ...DETAIL, prompt: "", systemPrompt: "" });
    expect(valueOf("workflows-detail-prompt")).toBe("未配置（平台空串）");
    expect(document.querySelector("[data-testid='workflows-detail-prompt']")).not.toBeNull();
    expect(document.querySelector("[data-testid='workflows-detail-prompt'] pre")).toBeNull();
    expect(valueOf("workflows-detail-system-prompt")).toBe("未配置");
    expect(document.querySelector("[data-testid='workflows-detail-system-prompt'] pre")).toBeNull();
    expect(document.querySelectorAll("[data-testid='workflows-detail-prompt'] pre")).toHaveLength(0);
  });

  it("④b a real prompt keeps its newlines in a wrapping pre that cannot force a 375 overflow", async () => {
    await openDetail({ ...DETAIL, prompt: "第一行\n第二行 verylongtokenthatmustnotescapeitscontainer" });
    const pre = must(document.querySelector("[data-testid='workflows-detail-prompt'] pre"), "prompt pre");
    expect(pre.textContent).toBe("第一行\n第二行 verylongtokenthatmustnotescapeitscontainer");
    const classes = must(pre, "prompt pre").className;
    for (const needed of ["whitespace-pre-wrap", "break-words", "min-w-0", "max-w-full"]) {
      expect(classes).toContain(needed);
    }
    expect(classes).not.toMatch(/\b(?:w|min-w|max-w)-\[\d+(?:px|rem)\]/);
    const fixed = [...must(document.querySelector("[data-testid='workflows-detail']"), "详情卡").querySelectorAll("*")].filter(
      (node) => /\b(?:w|min-w|max-w)-\[\d+(?:px|rem)\]/.test(node.getAttribute("class") ?? ""),
    );
    expect(fixed).toEqual([]);
  });

  it("⑤ a null flowCount reads 「未返回」 and never 「流程 0」; an upstream 0 still reads 0", async () => {
    await openDetail({ ...DETAIL, flowCount: null });
    const line = valueOf("workflows-detail-bindings");
    expect(line).toBe("流程 未返回 · 工具 1 · 知识库 0");
    expect(line).not.toContain("流程 0");
    expect(mustText("workflows-detail-bindings-note", document.body)).toBe("平台只给数量，不返回逐项标题");
  });

  it("⑥ a 502 names /api/assistant with the request id and renders no field at all", async () => {
    wireDetail((url) =>
      Promise.reject(
        new ApiError("upstream unreachable", {
          status: 502,
          body: '{"code":"assistant.upstream_unreachable"}',
          url,
          requestId: "req-detail-502",
        }),
      ),
    );
    await render();
    await waitFor(() => found("workflows-loading") === null, "列表落定");
    await clickName(0);
    await waitFor(() => found("workflows-detail-error") !== null, "详情失败态出现");

    expect(mustText("workflows-detail-error-headline", document.body)).toBe(failureCopy("read_failed").headline);
    expect(mustText("workflows-detail-error-port", document.body)).toContain("/api/assistant");
    expect(mustText("workflows-detail-error", document.body)).toContain("req-detail-502");
    expect(leakedFields()).toEqual([]);
    // only the detail failed: the list rows stay readable
    expect(document.querySelectorAll("[data-testid='workflows-row']")).toHaveLength(2);
  });

  it("⑦ a 404 says the upstream has no such record, and still renders no field", async () => {
    wireDetail((url) =>
      Promise.reject(
        new ApiError("not found", {
          status: 404,
          body: '{"code":"assistant.not_found"}',
          url,
          requestId: "req-detail-404",
        }),
      ),
    );
    await render();
    await waitFor(() => found("workflows-loading") === null, "列表落定");
    await clickName(0);
    await waitFor(() => found("workflows-detail-error") !== null, "详情失败态出现");
    expect(mustText("workflows-detail-error-headline", document.body)).toContain("平台没有这条记录");
    expect(mustText("workflows-detail-error", document.body)).toContain("/api/assistant");
    expect(leakedFields()).toEqual([]);
  });

  it("⑧ null model / temperature / maxToken each read 「上游未返回」, never 0 and never a guess", async () => {
    await openDetail({ ...DETAIL, modelName: null, modelLabel: null, modelLabelSource: "unavailable", temperature: null, maxToken: null });
    expect(valueOf("workflows-detail-model")).toBe("平台未返回");
    expect(valueOf("workflows-detail-temperature")).toBe("平台未返回");
    expect(valueOf("workflows-detail-maxtoken")).toBe("平台未返回");
    const card = mustText("workflows-detail", document.body);
    expect(card).not.toContain("温度 0");
    expect(card).not.toContain("默认");
  });

  it("⑧b a status with no server label prints the raw code and says the server gave none", async () => {
    await openDetail({ ...DETAIL, status: 7, statusLabel: null });
    expect(valueOf("workflows-detail-status")).toBe("7（服务端未给标签）");
    await openDetail({ ...DETAIL, status: null, statusLabel: null });
    expect(valueOf("workflows-detail-status")).toBe("平台未返回");
  });

  it("⑰ 开场白有值照实显示；鉴权/共享为 null 时读「上游未返回」而不是 false", async () => {
    await openDetail({
      ...DETAIL,
      guideWord: "你好，我是补证助理。",
      guideQuestionCount: null,
      knowledgeAuth: null,
      isShared: true,
      canShare: null,
    });
    expect(valueOf("workflows-detail-guide-word")).toBe("你好，我是补证助理。");
    expect(valueOf("workflows-detail-guide-questions")).toBe("平台未返回");
    expect(valueOf("workflows-detail-knowledge-auth")).toBe("平台未返回");
    expect(valueOf("workflows-detail-shared")).toBe("已共享");
    expect(valueOf("workflows-detail-can-share")).toBe("平台未返回");
    // 字段名不许上屏
    const card = mustText("workflows-detail", document.body);
    for (const raw of ["guideWord", "knowledgeAuth", "isShared", "canShare"]) {
      expect(card).not.toContain(raw);
    }
  });

  it("⑨ a pending read shows 「读取中…」 and no field", async () => {
    wireDetail(() => new Promise(() => {}));
    await render();
    await waitFor(() => found("workflows-loading") === null, "列表落定");
    await clickName(0);
    expect(found("workflows-detail")).not.toBeNull();
    expect(mustText("workflow-detail-loading", document.body)).toBe("读取中…");
    expect(mustText("workflows-detail-loading", document.body)).toContain("读取中…");
    expect(leakedFields()).toEqual([]);
  });

  it("⑩ refreshing the list neither re-spends the detail read nor closes the card", async () => {
    await openDetail(DETAIL);
    expect(detailCalls()).toHaveLength(1);
    const refresh = must(document.querySelector<HTMLElement>("[data-testid='workflows-refresh']"), "列表重新读取");
    await act(async () => {
      refresh.click();
    });
    await waitFor(() => urls().filter((url) => url.includes("/api/workflows")).length === 2, "列表已重读");
    await waitFor(() => found("workflows-loading") === null, "列表落定");
    expect(detailCalls()).toHaveLength(1);
    expect(found("workflows-detail")).not.toBeNull();
    expect(valueOf("workflows-detail-desc")).toBe("运营助手");
  });

  it("⑭ 模型编号解析不到名字时照实留编号并说明，不冒充模型名", async () => {
    await openDetail({ ...DETAIL, modelLabel: null, modelLabelSource: "not_found" });
    expect(valueOf("workflows-detail-model")).toBe("2（模型清单里没有这个编号）");
  });

  it("⑮ 模型清单取不到时整体仍成功，只把这一格说成无法解析", async () => {
    await openDetail({ ...DETAIL, modelLabel: null, modelLabelSource: "unavailable" });
    expect(valueOf("workflows-detail-model")).toBe("2（模型清单未取到，无法解析名称）");
    expect(found("workflows-detail-error")).toBeNull();
  });

  it("⑯ 来源字段缺失或坏形按「无法解析」处理，不当作已解析", async () => {
    await openDetail({ ...DETAIL, modelLabel: null, modelLabelSource: "weird" });
    expect(valueOf("workflows-detail-model")).toBe("2（模型清单未取到，无法解析名称）");
  });

  it("⑪ a non-object 200 answer is a shape failure, not an empty record", async () => {
    await openDetail("不是对象");
    expect(mustText("workflows-detail-error-headline", document.body)).toBe(
      failureCopy("bad_shape", { segment: "助手记录", field: "详情" }).headline,
    );
    expect(leakedFields()).toEqual([]);
  });
});

/**
 * 列表夹具第二行是 `flowType: 10`（工作流）。控制台只有助手详情读口，
 * 所以点它必须「零请求 + 如实说未接入」——拿助手口去试会渲染成
 * 「上游没有这条记录」，那是把缺读口说成数据不存在。
 */
describe("workflows row detail — non-assistant rows", () => {
  it("⑫ a workflow row (flowType 10) opens no detail read and says the read口 is unconnected", async () => {
    wireDetail(answers(DETAIL));
    await render();
    await waitFor(() => found("workflows-loading") === null, "列表落定");
    const button = must(
      document.querySelectorAll<HTMLElement>("[data-testid='workflows-row-name']")[1],
      "第二行行名按钮",
    );
    await act(async () => {
      button.click();
    });
    await waitFor(() => found("workflows-detail-unsupported") !== null, "未接入说明已出现");
    expect(detailCalls()).toEqual([]);
    expect(found("workflows-detail")).toBeNull();
    expect(found("workflows-detail-error")).toBeNull();
    const note = mustText("workflows-detail-unsupported-note", document.body);
    expect(note).toContain("只接了助手详情数据源");
    expect(note).toContain("不把平台未提供说成记录不存在");
    expect(note).not.toContain("没有这条记录（可能已删除）");
  });

  it("⑬ the unsupported card still closes and spends no read", async () => {
    wireDetail(answers(DETAIL));
    await render();
    await waitFor(() => found("workflows-loading") === null, "列表落定");
    const button = must(
      document.querySelectorAll<HTMLElement>("[data-testid='workflows-row-name']")[1],
      "第二行行名按钮",
    );
    await act(async () => {
      button.click();
    });
    await waitFor(() => found("workflows-detail-unsupported") !== null, "未接入说明已出现");
    const close = must(found("workflows-detail-close"), "收起按钮") as HTMLElement;
    await act(async () => {
      close.click();
    });
    await waitFor(() => found("workflows-detail-unsupported") === null, "说明已收起");
    expect(detailCalls()).toEqual([]);
  });
});
