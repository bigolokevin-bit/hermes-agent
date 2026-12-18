// @vitest-environment jsdom
// knowledge-connectors 1.1 / 1.2 / 4.2 反例：
//   1.1 连接器表六列（名称/类型/目标库/负责人/最近同步/连接状态）都从真实平台返回取，
//       上游没给目标库/负责人就写「未标注（上游无此字段）」，不拿「—」冒充 0 个库；
//   1.2 连接状态只认探测时刻与探测结果：配置写 enabled 但没有探测时刻 ⇒ 「未探测」；
//   4.2 反例腿：配置声明已启用、探测失败 ⇒ 「探测失败」+ 时刻，页面不出现「已连接」。
// 覆盖规格 Scenario: 连接器读口平台未提供
// 覆盖规格 Scenario: 探测失败与配置冲突
// 覆盖规格 Scenario: 目标库与负责人缺失
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { ApiError } from "@/lib/api-error";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fetchMock = vi.fn();
vi.mock("@/lib/fetchJson", () => ({
  fetchJsonStrict: (url: string) => fetchMock(url),
}));

import KnowledgeModulePage from "./KnowledgeModulePage";
import { must } from "@/test/must";

const TASKS = "/agent-api/api/knowledge/sources?limit=20";

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function node(testid: string): Element | null {
  return container.querySelector(`[data-testid="${testid}"]`);
}

function text(): string {
  return (container.textContent ?? "").replace(/\s+/g, " ");
}

async function renderConnectors(rows: unknown[]) {
  fetchMock.mockReset();
  fetchMock.mockImplementation((url: string) => {
    if (url === TASKS) {
      return Promise.resolve({ items: rows, asOf: "2026-12-01T02:00:00.000Z" });
    }
    return Promise.reject(new Error(`unexpected read: ${url}`));
  });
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

describe("连接器表 1.1：六列都从平台返回取", () => {
  it("给了知识库 id 与负责人就照实上屏，目标库按 space_ids 派生", async () => {
    await renderConnectors([
      {
        sourceId: "src_hr",
        name: "人事制度库",
        provider: "sharepoint",
        spaceIds: ["sp_hr", "sp_fin"],
        owner: "王芳",
        lastSyncAt: "2026-11-30T06:40:00.000Z",
      },
    ]);

    const heads = [...(container.querySelectorAll("thead th") ?? [])].map((th) => (th.textContent ?? "").trim());
    for (const head of ["连接器", "类型", "目标库", "负责人", "最近同步", "连接状态"]) {
      expect(heads, head).toContain(head);
    }
    expect(node("knw5-ingest-tasks-target")?.textContent?.trim()).toBe("知识库 sp_hr、sp_fin");
    expect(node("knw5-ingest-tasks-owner")?.textContent?.trim()).toBe("王芳");
  });

  it("上游没给目标库与负责人就写「未标注（上游无此字段）」，不拿「—」冒充 0 个库", async () => {
    await renderConnectors([{ sourceId: "src_bare", name: "工单系统接口" }]);

    expect(node("knw5-ingest-tasks-target")?.textContent?.trim()).toBe("未标注（上游无此字段）");
    expect(node("knw5-ingest-tasks-owner")?.textContent?.trim()).toBe("未标注（上游无此字段）");
    expect(text()).toContain("上游平台返回没有给目标库/知识库 id");
    expect(text()).toContain("不拿「—」冒充 0 个库");
  });
});

describe("连接状态 1.2：只认探测时刻与探测结果", () => {
  it("配置说 enabled 但没有探测时刻 ⇒ 「未探测」，不写「已连接」", async () => {
    await renderConnectors([{ sourceId: "src_on", name: "人事制度库", enabled: true, status: "active" }]);

    expect(node("knw5-ingest-tasks-conn-label")?.textContent?.trim()).toBe("未探测");
    expect(must(node("knw5-ingest-tasks-conn-state"), "文本节点").textContent).toContain("没有探测时刻");
    expect(must(node("knw5-ingest-tasks-conn-note"), "文本节点").textContent).toContain("按探测为准记为未探测");
  });

  it("有探测时刻且探测成功 ⇒ 「已连接」并带上探测时刻", async () => {
    await renderConnectors([
      {
        sourceId: "src_ok",
        name: "人事制度库",
        lastProbeAt: "2026-11-30T07:05:00.000Z",
        lastProbeResult: "ok",
      },
    ]);

    expect(node("knw5-ingest-tasks-conn-label")?.textContent?.trim()).toBe("已连接");
    expect(must(node("knw5-ingest-tasks-conn-state"), "文本节点").textContent).toContain("探测于 2026-11-30 15:05");
  });

  it("反例（4.2）：配置声明已启用、探测失败 ⇒ 「探测失败」+ 时刻 + 原因，页面不出现「已连接」", async () => {
    await renderConnectors([
      {
        sourceId: "src_bad",
        name: "人事制度库",
        enabled: true,
        lastProbeAt: "2026-11-30T07:10:00.000Z",
        lastProbeResult: "failed",
        probeError: "凭据已过期，源站拒绝连接",
      },
    ]);

    expect(node("knw5-ingest-tasks-conn-label")?.textContent?.trim()).toBe("探测失败");
    expect(must(node("knw5-ingest-tasks-conn-state"), "文本节点").textContent).toContain("探测于 2026-11-30 15:10");
    expect(must(node("knw5-ingest-tasks-conn-failure"), "文本节点").textContent).toContain("凭据已过期，源站拒绝连接");
    expect(must(node("knw5-ingest-tasks-conn-note"), "文本节点").textContent).toContain("按探测为准，不写「已连接」");
    // 反例判据：状态标签不是「已连接」——按标签判，不扫正文（note 里的否定句会误伤词表扫描）
    expect(node("knw5-ingest-tasks-conn-label")?.textContent?.trim()).not.toBe("已连接");
  });
});

// 1.3 三态文案分层：已确认没有 / 平台未提供 / 故障互不冒充，故障态带原因与重试。
// 判据只认状态机（data-state）与各自的块，不做正文词表扫描（否定句会误伤）。
describe("三态分层 1.3：已确认没有 / 平台未提供 / 故障", () => {
  const INGEST = "/agent-api/api/knowledge/ingest-status?limit=20";

  async function renderWith(impl: (url: string) => Promise<unknown>) {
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

  it("读口 404 ⇒ 平台未提供：点名读口 + 重试，不显示空表也不写 0 个源", async () => {
    await renderWith((url) =>
      Promise.reject(new ApiError("本控制台不提供连接器", { status: 404, body: "knowledge.not_wired", url })),
    );
    const card = node("knw5-ingest-tasks");
    expect(card?.getAttribute("data-state")).toBe("unwired");
    expect(must(node("knw5-ingest-tasks-unwired"), "文本节点").textContent).toContain("本控制台不提供连接器");
    expect(node("knw5-ingest-tasks-retry")).not.toBeNull();
    expect(node("knw5-ingest-tasks-empty")).toBeNull();
    expect(node("knw5-ingest-tasks-error")).toBeNull();
    expect(node("knw5-ingest-status")?.getAttribute("data-state")).toBe("unwired");
    expect(INGEST).toContain("ingest-status");
  });

  it("读口 5xx ⇒ 故障：带原因与重试，不冒充平台未提供", async () => {
    await renderWith((url) =>
      Promise.reject(
        new ApiError("数据源服务暂时没有响应，请稍后重试。", { status: 502, body: "upstream down", url }),
      ),
    );
    const card = node("knw5-ingest-tasks");
    expect(card?.getAttribute("data-state")).toBe("error");
    expect(must(node("knw5-ingest-tasks-error"), "文本节点").textContent).toContain("数据源服务暂时没有响应");
    expect(node("knw5-ingest-tasks-retry")).not.toBeNull();
    expect(node("knw5-ingest-tasks-unwired")).toBeNull();
  });

  it("读口成功但平台返回为空 ⇒ 已确认没有：说明是真空集，不是平台未提供也不是故障", async () => {
    await renderWith(() => Promise.resolve({ items: [], asOf: "2026-12-01T02:00:00.000Z" }));
    const card = node("knw5-ingest-tasks");
    expect(card?.getAttribute("data-state")).toBe("ready");
    expect(card?.getAttribute("data-len")).toBe("0");
    const emptyNote = must(node("knw5-ingest-tasks-empty"), "文本节点").textContent;
    expect(emptyNote).toContain("不等于一个源都没有");
    expect(node("knw5-ingest-tasks-unwired")).toBeNull();
    expect(node("knw5-ingest-tasks-error")).toBeNull();
  });
});

// 2.4 写口未接通：按钮常在但禁用 + 原因可见；点它不发请求，也不静默无反应。
describe("写操作 2.4：未接通就禁用并说明原因", () => {
  async function renderWith(impl: (url: string) => Promise<unknown>) {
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

  it("平台未提供态也给出禁用的写操作按钮与原因，点击不产生任何请求", async () => {
    await renderWith((url) =>
      Promise.reject(new ApiError("本控制台不提供连接器", { status: 404, body: "knowledge.not_wired", url })),
    );
    const bar = node("knv-connector-actions");
    expect(bar).not.toBeNull();
    for (const label of ["新建连接器", "测试连接", "同步"]) {
      const btn = node(`knv-connector-action-${label}`) as HTMLButtonElement | null;
      expect(btn, label).not.toBeNull();
      expect(btn?.disabled, label).toBe(true);
      expect(btn?.getAttribute("aria-disabled"), label).toBe("true");
      expect(btn?.getAttribute("title") ?? "", label).toContain("写操作未接通");
    }
    expect(must(node("knv-connector-actions-note"), "文本节点").textContent).toContain("写操作未接通");

    const before = fetchMock.mock.calls.length;
    await act(async () => {
      (node("knv-connector-action-测试连接") as HTMLButtonElement).click();
    });
    expect(fetchMock.mock.calls.length).toBe(before);
  });

  it("有行时操作列写「未接通」，不摆可点的假按钮", async () => {
    await renderWith(() =>
      Promise.resolve({
        items: [{ sourceId: "src_ops", name: "工单系统接口", owner: "王芳" }],
        asOf: "2026-12-01T02:00:00.000Z",
      }),
    );
    const cell = node("knw5-ingest-tasks-ops-src_ops");
    expect(cell?.textContent?.trim()).toBe("未接通");
    expect(cell?.querySelector("button")).toBeNull();
  });
});
