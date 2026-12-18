// @vitest-environment jsdom
// 覆盖规格 Scenario: 服务端有工具组数据
// 覆盖规格 Scenario: 目录含多供应商
// 覆盖规格 Scenario: 平台返回不是预期的目录形制
// 覆盖规格 Scenario: 目录随包价目
// 覆盖规格 Scenario: 目录无随包价目
// 覆盖规格 Scenario: 目录口返回拒绝服务
// 覆盖规格 Scenario: MCP 当前没有任何服务器
// 覆盖规格 Scenario: 平台未提供的块
// 覆盖规格 Scenario: 台账未接通（当前状态）
// 覆盖规格 Scenario: 台账接通后
//
// /capabilities 四页的形制闸（骨架对齐 + 诚实读数）：
//   1. 块数与骨架一致（技能 7 / 工具 4 / 模型 6 / 平台 7）；
//   2. 每个 pane 的页头副行、表格列名与骨架逐字对齐；
//   3. 平台未提供的列写「—」，并有一条「平台未提供」说明；真读数照实上屏；
//   4. 页内不出现第二套 h1、不出现 [role=tablist]、不出现 [data-fixture]。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CapSkillsPane } from "./SkillsPane";
import { CapToolsPane } from "./ToolsPane";
import { CapModelsPane } from "./ModelsPane";
import { CapChannelsPane } from "./ChannelsPane";

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Reply = { status: number; body: unknown };

function reply(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
    headers: new Headers({ "content-type": "application/json" }),
  } as unknown as Response;
}

const routes = new Map<string, Reply>();

function stub(routeset: Record<string, Reply>) {
  routes.clear();
  for (const [url, value] of Object.entries(routeset)) routes.set(url, value);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      // 写口按「METHOD /url」注册，读口仍按裸 URL（老用例不用改）。
      const hit =
        routes.get(`${method} ${url}`) ??
        routes.get(url) ??
        routes.get(`${method} ${new URL(url, "http://x").pathname}`) ??
        routes.get(new URL(url, "http://x").pathname);
      if (!hit) return reply(404, { code: "console.unknown_route" });
      return reply(hit.status, hit.body);
    }),
  );
}

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function mount(node: React.ReactNode) {
  await act(async () => {
    root.render(<MemoryRouter initialEntries={["/capabilities"]}>{node}</MemoryRouter>);
  });
  await act(async () => {});
  await act(async () => {});
}

const q = (sel: string) => container.querySelector<HTMLElement>(sel);
const all = (sel: string) => Array.from(container.querySelectorAll<HTMLElement>(sel));
const cards = () => all(".console-card").length;
const headers = (index = 0) =>
  Array.from(container.querySelectorAll("table")[index]?.querySelectorAll("th") ?? []).map(
    (th) => th.textContent?.trim() ?? "",
  );
const text = () => container.textContent ?? "";

function shapeGuards() {
  expect(all("h1")).toHaveLength(0);
  expect(all('[role="tablist"]')).toHaveLength(0);
  expect(all("[data-fixture]")).toHaveLength(0);
}

describe("能力与接入 · 技能", () => {
  it("七块、副行对齐骨架；台账回传的列照实画，平台未提供的列整列不画", async () => {
    stub({
      "/api/skills": {
        status: 200,
        body: {
          items: [
            {
              skillId: "skl_1",
              name: "检索增强",
              version: "2.1.0",
              sharedCount: 6,
              scope: "tenant-shared",
              enabled: true,
            },
            {
              skillId: "skl_2",
              name: "表格计算",
              version: "0.3.0",
              sharedCount: 0,
              scope: "unused",
              enabled: false,
            },
          ],
          asOf: "2026-11-24T06:30:00Z",
        },
      },
      "/api/skill-proposals": { status: 404, body: { detail: "Not Found" } },
    });
    await mount(<CapSkillsPane />);

    expect(cards()).toBe(7);
    expect(q(".cap-sub")!.textContent).toBe("2 个本机已装 · — 个提案 · — 个可发现");
    // 骨架列序：技能 | 版本 | 来源 | 能力 | 挂载 | 7 天调用 | 状态
    // 台账回传名称、版本、共享范围、挂载与启用状态；其余三列整列不出现。
    expect(headers(0)).toEqual(["技能", "版本", "共享范围", "挂载", "状态"]);
    expect(headers(1)).toEqual([]);

    const row = all('[data-testid="cap-skill-row"]');
    expect(row).toHaveLength(2);
    const cells = Array.from(row[0]!.querySelectorAll("td")).map((td) => td.textContent?.trim());
    expect(cells).toEqual(["检索增强", "2.1.0", "团队共享", "6", "可用"]);

    // 提案端点未接线：队列里只有一行平台未提供，没有编造的提案
    expect(text()).toContain("平台未提供：提案台账这一项暂时不显示。");
    expect(text()).toContain("平台未提供：能力标签、近 7 天调用");
    shapeGuards();
  });

  it("本机技能接口形状（无版本/共享/挂载）：版本列与共享范围筛选整列不出现", async () => {
    stub({
      "/api/skills": {
        status: 200,
        body: [
          {
            name: "apple-notes",
            description: "Manage Apple Notes via memo CLI",
            category: "apple",
            locked: false,
            enabled: true,
            usage: 0,
            provenance: "bundled",
          },
          {
            name: "web-search",
            description: "Search the web",
            category: "web",
            locked: false,
            enabled: false,
            usage: 3,
            provenance: "bundled",
          },
        ],
      },
      "/api/skill-proposals": { status: 200, body: { items: [], nextCursor: null } },
    });
    await mount(<CapSkillsPane />);

    expect(q(".cap-sub")!.textContent).toBe("2 个本机已装 · 0 个提案 · — 个可发现");
    // 接口不回版本、共享范围、挂载数 ⇒ 这三列（含共享范围筛选）整列不出现，不留空列。
    expect(headers(0)).toEqual(["技能", "状态"]);
    expect(all('select[aria-label="共享范围"]')).toHaveLength(0);
    expect(all('[data-testid="cap-skill-row"]')).toHaveLength(2);
    const cells = all('[data-testid="cap-skill-row"]').flatMap((tr) =>
      Array.from(tr.querySelectorAll("td")).map((td) => td.textContent?.trim() ?? ""),
    );
    expect(cells).not.toContain("—");
    shapeGuards();
  });

  it("台账未接通（当前状态）：提案块声明平台未提供，副行计数是「—」且不出现编造的提案行", async () => {
    stub({
      "/api/skills": {
        status: 200,
        body: {
          items: [{ skillId: "skl_1", name: "检索增强", version: "2.1.0", enabled: true }],
          asOf: "2026-11-24T06:30:00Z",
        },
      },
      // 提案台账尚未指向真实服务：404 是「平台未提供」，不是「零条提案」。
      "/api/skill-proposals": { status: 404, body: { detail: "Not Found" } },
    });
    await mount(<CapSkillsPane />);
    expect(text()).toContain("平台未提供：提案台账这一项暂时不显示。");
    expect(all('[data-testid="cap-proposal-row"]'), "平台未提供不画提案行").toHaveLength(0);
    expect(all('[data-testid="cap-proposal-reason-row"]'), "平台未提供不给批准理由行").toHaveLength(0);
    expect(q(".cap-sub")!.textContent, "平台未提供计数是「—」，不是 0").toContain("— 个提案");
    expect(text(), "平台未提供不冒充已确认没有").not.toContain("已确认没有");
  });
  it("台账只回名称与版本时，其余列连表头都不出现", async () => {
    stub({
      "/api/skills": {
        status: 200,
        body: {
          items: [{ skillId: "skl_1", name: "检索增强", version: "2.1.0" }],
          asOf: "2026-11-24T06:30:00Z",
        },
      },
      "/api/skill-proposals": { status: 404, body: { detail: "Not Found" } },
    });
    await mount(<CapSkillsPane />);

    expect(headers(0)).toEqual(["技能", "版本"]);
    const cells = Array.from(
      all('[data-testid="cap-skill-row"]')[0]!.querySelectorAll("td"),
    ).map((td) => td.textContent?.trim());
    expect(cells).toEqual(["检索增强", "2.1.0"]);
  });

  it("技能台账已确认没有时写「已确认没有」而不是编一行", async () => {
    stub({
      "/api/skills": { status: 200, body: { items: [], asOf: "2026-11-24T06:30:00Z" } },
      "/api/skill-proposals": { status: 404, body: { detail: "Not Found" } },
    });
    await mount(<CapSkillsPane />);
    expect(q(".cap-sub")!.textContent).toBe("0 个本机已装 · — 个提案 · — 个可发现");
    expect(text()).toContain("技能台账里还没有技能");
    expect(cards()).toBe(7);
  });

  it("提案台账接通后按真值列行：计数一致、按提交时间倒序、无源列不出现", async () => {
    stub({
      "/api/skills": {
        status: 200,
        body: {
          items: [{ skillId: "skl_1", name: "检索增强", version: "2.1.0" }],
          asOf: "2026-11-24T06:30:00Z",
        },
      },
      // 8104 /v1/skill-proposals 的真实平台返回形状（list：items + nextCursor）
      "/api/skill-proposals": {
        status: 200,
        body: {
          items: [
            {
              proposalId: "sp_2",
              skillId: "skl_1",
              name: "检索增强",
              summary: "提高召回",
              status: "approved",
              submittedBy: { kind: "employee", id: "emp_02" },
              submittedAt: "2026-11-24T02:00:00Z",
            },
            {
              proposalId: "sp_1",
              skillId: "skl_1",
              name: "检索增强",
              summary: "收紧阈值",
              status: "pending_review",
              submittedBy: { kind: "employee", id: "emp_01" },
              submittedAt: "2026-11-25T03:00:00Z",
            },
          ],
          nextCursor: null,
        },
      },
    });
    await mount(<CapSkillsPane />);

    // 计数核对：页头副行与卡底行数都按台账真值（2 条），不是 0 也不是「—」
    expect(q(".cap-sub")!.textContent).toBe("1 个本机已装 · 2 个提案 · — 个可发现");
    expect(text()).toContain("2 条");
    // 类型、影响面服务端没有 → 两列整列不画
    // 4.1 起表尾固定多一列「操作」（批准 / 要求补充 / 驳回）。
    expect(headers(1)).toEqual(["提案", "提出人", "状态", "操作"]);

    const rows = all('[data-testid="cap-proposal-row"]');
    expect(rows).toHaveLength(2);
    const cells = Array.from(rows[0]!.querySelectorAll("td")).map((td) => td.textContent?.trim());
    // 提交时间倒序：11-25 的 pending_review 在 11-24 的 approved 之前；状态码译成中文
    // 4.1：提案格多一行审批依据（来源 / 生成 / 状态），末格是三个动作。
    expect(cells[0]).toContain("检索增强");
    expect(cells[0]).toContain("状态 待审");
    expect(cells[1]).toBe("emp_01");
    expect(cells[cells.length - 2]).toBe("待审");
    expect(cells[cells.length - 1]).toBe("批准要求补充驳回");
    shapeGuards();
  });

  it("提案台账已确认没有时写「已确认没有」并把计数记 0", async () => {
    stub({
      "/api/skills": { status: 200, body: { items: [], asOf: "2026-11-24T06:30:00Z" } },
      "/api/skill-proposals": { status: 200, body: { items: [], nextCursor: null } },
    });
    await mount(<CapSkillsPane />);
    expect(q(".cap-sub")!.textContent).toBe("0 个本机已装 · 0 个提案 · — 个可发现");
    expect(text()).toContain("提案队列是空的（已确认没有，不是读取失败）");
    expect(all('[data-testid="cap-proposal-row"]')).toHaveLength(0);
    expect(cards()).toBe(7);
  });
});

describe("能力与接入 · 工具与 MCP", () => {
  it("四块、副行对齐骨架；服务端不可达时不摆空表，只写平台未提供", async () => {
    stub({
      "/api/tools/toolsets": { status: 502, body: { code: "console.upstream_unavailable" } },
      "/api/mcp/servers": { status: 404, body: { code: "mcp.read_not_wired" } },
    });
    await mount(<CapToolsPane />);

    expect(cards()).toBe(4);
    expect(q(".cap-sub")!.textContent).toBe("— 个内置工具 · — 个 MCP 服务器 · 授权数未提供");
    expect(all("table")).toHaveLength(0);
    expect(text()).toContain("这次没能读取这项数据，请稍后重试。");
    expect(text()).toContain("平台未提供：还没有可审批的服务器、出站范围与请求人");
    shapeGuards();
  });

  it("模型口 503 restart-required 时呈现故障，不把「读不到」写成 0 个模型", async () => {
    stub({
      "/api/model/options": {
        status: 503,
        body: { detail: "Restart required: This process is running code from 2f012ea06c but the checkout has moved on" },
      },
    });
    await mount(<CapModelsPane />);

    // 卡组仍在（不整页抹掉），但计数位必须是「—」而不是 0。
    expect(cards()).toBe(9);
    const sub = q(".cap-sub")!.textContent ?? "";
    expect(sub).toContain("—");
    expect(sub).not.toContain("0 个可用模型");
    // 故障要如实上屏，且不能伪装成「未接线 / 空集」。
    expect(text()).toContain("平台未提供");
    // 503 的真因是进程跑旧代码：点名真因，并且不给一个永远不会变的重试钮。
    expect(text()).toContain("后台服务还在跑旧代码");
    expect(text()).not.toContain("这次没能读取这项数据");
    expect(all('[data-testid="cap-read-retry"]')).toHaveLength(0);
  });

  it("工具登记回数时按读口裁列：沙箱与 7 天调用没有源就不画", async () => {
    stub({
      "/api/tools/toolsets": {
        status: 200,
        body: {
          items: [
            { name: "web_fetch", description: "抓取公开网页", risk: "low", default: true },
            { name: "shell", description: "执行命令", risk: "high", default: false },
          ],
          asOf: "2026-11-24T06:30:00Z",
        },
      },
      "/api/mcp/servers": {
        status: 200,
        body: {
          servers: [{ id: "srv_1", name: "notion-mcp", transport: "stdio", tools: ["search"], state: "connected" }],
          asOf: "2026-11-24T06:30:00Z",
        },
      },
    });
    await mount(<CapToolsPane />);

    expect(q(".cap-sub")!.textContent).toBe("2 个内置工具 · 1 个 MCP 服务器 · 授权数未提供");
    expect(headers(0)).toEqual(["工具", "作用", "风险", "默认"]);
    // 5.2：服务器卡加了「操作」列（移除），表头随之多一列。
    expect(headers(1)).toEqual(["名称", "传输", "工具", "状态", "操作"]);
    const toolRow = Array.from(
      all('[data-testid="cap-tool-row"]')[0]!.querySelectorAll("td"),
    ).map((td) => td.textContent?.trim());
    expect(toolRow).toEqual(["web_fetch", "抓取公开网页", "低", "开"]);
    const serverRow = Array.from(
      all('[data-testid="cap-server-row"]')[0]!.querySelectorAll("td"),
    ).map((td) => td.textContent?.trim());
    // 5.3：操作列多出「展开工具」，与「移除」同格。
    expect(serverRow.slice(0, 4)).toEqual(["notion-mcp", "stdio", "1", "已连接"]);
    expect(serverRow[4]).toContain("展开工具");
    expect(serverRow[4]).toContain("移除");
    shapeGuards();
  });
});

describe("能力与接入 · 模型与单价", () => {
  const liveStubs = {
    "/api/model/options": {
      status: 200,
      body: {
        items: [
          {
            id: "qwen3-max", name: "qwen3-max", provider: "dashscope", context_window: 131072, status: "ok",

          },
        ],
      },
    },
    "/api/models/pricing": { status: 404, body: { code: "models.pricing_not_wired" } },
    "/api/hermes-usage?days=1": {
      status: 200,
      body: { period_days: 1, cost: { cost_usd: null, rows: 0 }, by_model: null },
    },
    "/api/hermes-usage?days=7": {
      status: 200,
      body: { period_days: 7, cost: { cost_usd: 0.9, rows: 12 }, by_model: null },
    },
    "/api/hermes-usage?days=30": {
      status: 200,
      body: { period_days: 30, cost: { cost_usd: 1.27, rows: 85 }, by_model: null },
    },
  };

  /** 与 parity-probe 同一口径的破折号计数（— / 平台未提供 / 待核实）。 */
  // 破折号计数只数「—」与「待核实」：这是「没读到却画了占位」的信号。
  // 「平台未提供：<项>这一项暂时不显示。」是统一后的缺值声明，每条对应一个没接上的读口，
  // 由 missingCount() 单独计数并按现测值作上限：数量随缺口走，不许再涨。
  function dashCount(): number {
    const t = text();
    return (t.match(/—/g) ?? []).length + (t.match(/待核实/g) ?? []).length;
  }
  function missingCount(): number {
    return (text().match(/平台未提供/g) ?? []).length;
  }

  it("九块（首块是接入模型供应商写口，次块是正在服务的凭据池，第六块是本机模型只读卡）；价目未接线时单价整列不画、缺列在卡底可用性点名，真读数照实上屏", async () => {
    stub({
      ...liveStubs,
      "/api/env": {
        status: 200,
        body: {
          DASHSCOPE_API_KEY: {
            is_set: true,
            redacted_value: "«redacted:sk-w...ufVG»",
            category: "provider",
            is_password: true,
            provider: "alibaba",
            provider_label: "Qwen Cloud",
            provider_primary: true,
            provider_profiles: [{ provider: "alibaba", provider_label: "Qwen Cloud", primary: true }],
          },
        },
      },
      "/api/config": { status: 200, body: { model: "qwen-plus", fallback_providers: [] } },
      "/api/model/info": { status: 200, body: { model: "qwen-plus", provider: "alibaba-cn" } },
      "/api/credentials/pool": { status: 200, body: { providers: [] } },
      "/api/providers/custom-endpoints": { status: 200, body: { endpoints: [], current: null } },
    });
    await mount(<CapModelsPane />);

    // 2026-12-04：卡组多了「本机模型」只读卡（/api/local-models/{status,hardware,catalog} 三腿），8 → 9。
    expect(cards()).toBe(9);
    expect(q(".cap-sub")!.textContent).toBe("1 个可用模型 · — 条单价");
    // 台账回了名称/供应商/上下文/状态；输入、输出、7 天调用整列无读口，不画。
    expect(headers(0)).toEqual(["模型", "Provider", "上下文", "状态"]);
    // 价目零行：保留骨架表头同序（含来源列；写口「编辑」在卡底点名）。
    // 表序 2026-12-04 起：0 可用模型 / 1 本机模型 / 2 当前单价（本机模型卡插在第三块之后）。
    expect(headers(2)).toEqual([
      "供应商",
      "模型",
      "输入 $/1M",
      "输出 $/1M",
      "货币",
      "生效日期",
      "版本",
      "来源",
    ]);
    const modelCells = Array.from(
      all('[data-testid="cap-model-row"]')[0]!.querySelectorAll("td"),
    ).map((td) => td.textContent?.trim());
    expect(modelCells).toEqual(["qwen3-max", "dashscope", "128k", "可用"]);

    expect(text()).toContain("数据可用性");
    expect(text()).toContain("列「输入 $/1M」");
    expect(text()).toContain("列「7 天调用」");
    expect(text()).toContain("$1.27");
    expect(text()).toContain("近 24 小时");
    expect(text()).toContain("无行");
    expect(dashCount()).toBeLessThanOrEqual(8);
    // 缺值声明一条对一个没接上的读口（现测 9 条：7 条读口声明 + 卡名 + 对账原因），只许减不许增。
    expect(missingCount()).toBeLessThanOrEqual(9);
    shapeGuards();
  });

  it("模型目录平台未提供时保留骨架表头 + 一行声明，不抹掉整表", async () => {
    stub({
      ...liveStubs,
      "/api/model/options": { status: 404, body: { code: "console.unknown_route" } },
    });
    await mount(<CapModelsPane />);

    expect(headers(0)).toEqual([
      "模型",
      "Provider",
      "上下文",
      "输入 $/1M",
      "输出 $/1M",
      "7 天调用",
      "状态",
    ]);
    expect(all('[data-testid="cap-model-row"]')).toHaveLength(0);
    expect(text()).toContain("平台未提供：模型目录这一项暂时不显示。");
    expect(dashCount()).toBeLessThanOrEqual(8);
    // 模型目录与会话价目都 404 时，每块各自声明一次（现测 16 条），只许减不许增。
    expect(missingCount()).toBeLessThanOrEqual(16);
  });
});

describe("能力与接入 · 模型凭据写口", () => {
  const credStubs = {
    "/api/credentials/pool": {
      status: 200,
      body: {
        providers: [
          {
            provider: "alibaba",
            entries: [
              {
                index: 1,
                id: "c99691",
                label: "DASHSCOPE_API_KEY",
                auth_type: "api_key",
                source: "env:DASHSCOPE_API_KEY",
                priority: 0,
                last_status: null,
                request_count: 1,
                token_preview: "sk-w...ufVG",
                has_refresh: false,
              },
              {
                index: 2,
                id: "a1b2c3",
                label: "主账号",
                auth_type: "api_key",
                source: "manual",
                priority: 1,
                last_status: "exhausted",
                request_count: 7,
                token_preview: "sk-w...9f2Q",
                has_refresh: false,
              },
            ],
          },
        ],
      },
    },
    "/api/config": { status: 200, body: { model: "qwen-plus" } },
    "/api/env": {
      status: 200,
      body: { DASHSCOPE_API_KEY: { provider: "alibaba", provider_primary: true, is_password: true } },
    },
  };

  const calls = () =>
    (fetch as unknown as { mock: { calls: Array<[string, RequestInit | undefined]> } }).mock.calls;

  function click(label: string) {
    const button = all("button")
      .map((node) => node as HTMLButtonElement)
      .find((node) => (node.textContent ?? "").trim() === label && !node.disabled);
    expect(button, `找不到可点的按钮：${label}`).toBeTruthy();
    button!.click();
  }

  function typeInto(selector: string, value: string) {
    const input = q(selector) as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }

  it("凭据池真读数上屏：只显示脱敏预览，last_status 为空写「—」，页面没有明文 key", async () => {
    stub(credStubs);
    await mount(<CapModelsPane />);

    const rows = all('[data-testid="cap-cred-row"]');
    expect(rows).toHaveLength(2);
    const first = rows[0]!.textContent ?? "";
    expect(first).toContain("alibaba");
    expect(first).toContain("DASHSCOPE_API_KEY");
    expect(first).toContain("sk-w...ufVG");
    expect(first).toContain("env:DASHSCOPE_API_KEY");
    expect(first).toContain("优先级 0");
    expect(first).toContain("请求 1");
    // last_status 为 null 就是「—」，不能写「正常」。
    expect(first).toContain("状态 —");
    expect(rows[1]!.textContent).toContain("状态 已耗尽");
    // 默认模型是真读数，写口在手：第 3 步常驻「模型名」输入框（旧卡是先点「修改」
    // 才展开输入框；现在填 key 与填模型名在同一趟里完成，少一次点击）。
    expect(text()).toContain("qwen-plus");
    expect(q('.cap-prov-sec input[placeholder="qwen-plus"]')).toBeTruthy();
    // 写口是真能用的，不是摆设：填了模型名，「保存模型」就可点。
    typeInto('.cap-prov-sec input[placeholder="qwen-plus"]', "qwen3-max");
    await act(async () => {});
    expect(
      all("button").some(
        (node) => (node.textContent ?? "").trim() === "保存模型" && !(node as HTMLButtonElement).disabled,
      ),
    ).toBe(true);
    expect(text()).not.toMatch(/sk-[A-Za-z0-9]{8,}/);
    shapeGuards();
  });

  it("保存成功：回读到新条目后才清空 key，结论用回读的预览", async () => {
    const poolBody = credStubs["/api/credentials/pool"].body as {
      providers: Array<{ provider: string; entries: unknown[] }>;
    };
    const before = poolBody;
    const after = {
      providers: [
        {
          provider: "alibaba",
          entries: [
            ...(poolBody.providers[0]?.entries ?? []),
            {
              index: 3,
              id: "new001",
              label: "主账号",
              auth_type: "api_key",
              source: "manual",
              priority: 1,
              last_status: null,
              request_count: 0,
              token_preview: "sk-w...NEW3",
              has_refresh: false,
            },
          ],
        },
      ],
    };
    let poolReads = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();
        if (url === "/api/credentials/pool" && method === "GET") {
          poolReads += 1;
          return reply(200, poolReads === 1 ? before : after);
        }
        if (url === "/api/credentials/pool" && method === "POST") {
          return reply(200, { ok: true, provider: "alibaba", count: 3 });
        }
        const hit = credStubs[url as keyof typeof credStubs];
        if (hit) return reply(hit.status, hit.body);
        return reply(404, { code: "console.unknown_route" });
      }),
    );
    await mount(<CapModelsPane />);

    typeInto('input[placeholder="alibaba"]', "alibaba");
    typeInto('input[type="password"]', "sk-ws-SECRET-123456");
    await act(async () => {});
    click("保存");
    await act(async () => {});
    await act(async () => {});

    expect(text()).toContain("已写入并回读");
    expect(text()).toContain("sk-w...NEW3");
    expect((q('input[type="password"]') as HTMLInputElement).value).toBe("");
    const post = calls().find(([url, init]) => String(url) === "/api/credentials/pool" && init?.method === "POST");
    expect(post).toBeTruthy();
    expect(JSON.parse(String(post![1]!.body))).toEqual({
      provider: "alibaba",
      api_key: "sk-ws-SECRET-123456",
    });
    expect(all('[data-testid="cap-cred-row"]')).toHaveLength(3);
    shapeGuards();
  });

  it("保存失败：服务端 detail 原文上屏（不提「保存失败」），且不回显明文 key", async () => {
    stub({
      ...credStubs,
      "POST /api/credentials/pool": {
        status: 422,
        body: { detail: [{ loc: ["body", "provider"], msg: "Field required", type: "missing" }] },
      },
    });
    await mount(<CapModelsPane />);

    typeInto('input[placeholder="alibaba"]', "alibaba");
    typeInto('input[type="password"]', "sk-ws-SECRET-123456");
    await act(async () => {});
    click("保存");
    await act(async () => {});
    await act(async () => {});

    expect(text()).toContain("Field required");
    expect(text()).toContain("HTTP 422");
    expect(text()).not.toContain("保存失败");
    expect(text()).not.toContain("sk-ws-SECRET-123456");
    expect(text()).not.toContain("已写入凭据池");
  });

  it("删除是二次确认：先点「删除」不发请求，点「确认删除」才发 DELETE 并重读", async () => {
    stub({
      ...credStubs,
      "DELETE /api/credentials/pool/alibaba/1": {
        status: 200,
        body: { ok: true, provider: "alibaba", count: 1, cleaned: [], hints: [] },
      },
    });
    await mount(<CapModelsPane />);

    const deletes = () => calls().filter(([, init]) => init?.method === "DELETE");
    expect(deletes()).toHaveLength(0);

    click("删除");
    await act(async () => {});
    expect(text()).toContain("确认删除");
    expect(deletes()).toHaveLength(0);

    click("确认删除");
    await act(async () => {});
    await act(async () => {});
    expect(deletes()).toHaveLength(1);
    expect(String(deletes()[0]![0])).toBe("/api/credentials/pool/alibaba/1");
    // 回读仍能读到这一条 ⇒ 结论必须是「删除未生效」，不能说已删除。
    expect(text()).toContain("删除未生效：alibaba 的第 1 条仍在池里");
  });
});

describe("能力与接入 · 平台接入", () => {
  /** 与 parity-probe 同一口径的破折号计数。 */
  // 破折号计数只数「—」与「待核实」：这是「没读到却画了占位」的信号。
  // 「平台未提供：<项>这一项暂时不显示。」是统一后的缺值声明，每条对应一个没接上的读口，
  // 由 missingCount() 单独计数并按现测值作上限：数量随缺口走，不许再涨。
  function dashCount(): number {
    const t = text();
    return (t.match(/—/g) ?? []).length + (t.match(/待核实/g) ?? []).length;
  }
  it("七块；瓷片只画网关真报的平台，无读口的列整列不填、在卡底点名", async () => {
    stub({
      "/api/hermes-summary": {
        status: 200,
        body: {
          gateway: {
            state: "running",
            updated_at: "2026-11-24T06:28:57Z",
            platforms: {
              api_server: { state: "connected", needs_attention: false },
              feishu: { state: "connected", needs_attention: false },
            },
          },
        },
      },
    });
    await mount(<CapChannelsPane />);

    expect(cards()).toBe(7);
    expect(q(".cap-sub")!.textContent).toBe(
      "网关级凭证与运行状态 · 员工侧绑定在「员工配置 · 通信与身份」",
    );
    expect(all(".cap-readout")[0]!.textContent).toBe("平台 2 · 已连接 2");

    // 瓷片只画真平台，状态与更新时刻都是网关真读数。
    const tiles = all('[data-testid="cap-channel-row"]');
    expect(tiles).toHaveLength(2);
    expect(tiles.map((tile) => tile.querySelector(".cap-tile-name")!.textContent)).toEqual([
      "API 服务",
      "飞书",
    ]);
    expect(tiles[0]!.textContent).toContain("已连接");
    expect(tiles[0]!.textContent).not.toContain("—");

    // 凭证明细：目录未读到时除平台名外整列无读数 ⇒ 骨架表头 + 一行声明，缺列卡底点名。
    expect(headers(0)).toEqual(["平台", "凭证", "模式", "限流 / 分钟", "最近调用", "操作"]);
    expect(text()).toContain("列「凭证」");
    expect(all("table")[0]!.querySelectorAll("tbody tr")).toHaveLength(1);
    expect(text()).toContain("5 项缺口");
    // 拦截明细同样保留骨架表头。
    expect(headers(1)).toEqual(["时间", "员工", "动作", "对象", "原因", "结果"]);

    expect(dashCount()).toBeLessThanOrEqual(8);
    shapeGuards();
  });
});
describe("能力与接入 · 目录形制（providers[] 摊平与价目同源）", () => {
  const withProviders = {
    providers: [
      {
        slug: "dashscope",
        name: "Qwen Cloud",
        is_current: true,
        models: ["qwen3-max", "qwen-plus"],
        pricing: { "qwen3-max": { input: "$6.40", output: "$32.00" } },
      },
      { slug: "openai", name: "OpenAI", models: ["gpt-x"] },
    ],
    asOf: "2026-11-24T06:30:00Z",
  };

  it("providers[] 多供应商：逐供应商摊平、每行带归属、计数等于行数、价目同源上屏", async () => {
    stub({ "/api/model/options": { status: 200, body: withProviders } });
    await mount(<CapModelsPane />);

    expect(q(".cap-sub")!.textContent).toBe("3 个可用模型 · 1 条单价");
    expect(headers(0)).toEqual(["模型", "Provider", "输入 $/1M", "输出 $/1M", "状态"]);
    const cellsOf = (tr: HTMLElement) =>
      [...tr.querySelectorAll("td")].map((td) => td.textContent?.trim());
    const rows = all('[data-testid="cap-model-row"]').map(cellsOf);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toEqual(["qwen3-max", "dashscope", "$6.40", "$32.00", "当前默认"]);
    expect(rows[2]).toEqual(["gpt-x", "openai", "—", "—", "—"]);

    const priceRow = all('[data-testid="cap-price-row"]');
    expect(priceRow).toHaveLength(1);
    expect(cellsOf(priceRow[0]!).slice(0, 4)).toEqual(["dashscope", "qwen3-max", "$6.40", "$32.00"]);
    shapeGuards();
  });

  it("providers 条目没有价目映射：不画单价列、价目表零行、卡底点名未接线，不编价目", async () => {
    stub({
      "/api/model/options": { status: 200, body: { providers: [{ slug: "solo", models: ["m1"] }] } },
    });
    await mount(<CapModelsPane />);

    expect(q(".cap-sub")!.textContent).toBe("1 个可用模型 · 0 条单价");
    expect(headers(0)).toEqual(["模型", "Provider"]);
    expect(all('[data-testid="cap-price-row"]')).toHaveLength(0);
    expect(text()).toContain("列「输入 $/1M」");
    expect(text()).toContain("价目读数未接线");
  });

  it("平台返回既无 providers 也无清单数组：判形制不可解析，不猜键、不落 0 个模型", async () => {
    stub({ "/api/model/options": { status: 200, body: { unexpected: true } } });
    await mount(<CapModelsPane />);

    expect(q(".cap-sub")!.textContent).not.toContain("0 个可用模型");
    expect(q(".cap-sub")!.textContent).toContain("—");
    expect(text()).toContain("平台返回里没有清单这一段，这一项读不到。");
    expect(headers(0)).toContain("模型");
    expect(all('[data-testid="cap-model-row"]')).toHaveLength(0);
  });

  it("MCP 读口成功返回空集：写「已确认没有，不是读取失败」，不冒充平台未提供", async () => {
    stub({
      "/api/tools/toolsets": { status: 200, body: { toolsets: [] } },
      "/api/mcp/servers": { status: 200, body: { servers: [] } },
    });
    await mount(<CapToolsPane />);

    expect(q(".cap-sub")!.textContent).toBe("0 个内置工具 · 0 个 MCP 服务器 · 授权数未提供");
    expect(text()).toContain("服务器清单是空的（已确认没有，不是读取失败）");
    expect(text()).not.toContain("正在读取 MCP 服务器…");
    shapeGuards();
  });
});
