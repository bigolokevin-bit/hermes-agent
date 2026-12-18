// @vitest-environment jsdom
//
// console-capabilities-gates 3.1：已连接清单（网关运行摘要）与可接入清单
// （渠道目录）做集合互斥，且已连接侧必须带三件证据：平台名 / 服务端 state 原文 /
// 采集时刻。目录状态值不认识时单列，不归到任何一边。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CapChannelsPane, splitPlatforms, type CatalogRow } from "./ChannelsPane";
import { must } from "@/test/must";

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Reply = { status: number; body: unknown };

const routes = new Map<string, Reply>();

function reply(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
    headers: new Headers({ "content-type": "application/json" }),
  } as unknown as Response;
}

function stub(routeset: Record<string, Reply>) {
  routes.clear();
  for (const [url, value] of Object.entries(routeset)) routes.set(url, value);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      const hit = routes.get(url) ?? routes.get(new URL(url, "http://x").pathname);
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

const q = (id: string) => container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
const text = (id: string) => (must(q(id), id).textContent ?? "").trim();

async function render() {
  await act(async () => {
    root.render(
      <MemoryRouter>
        <CapChannelsPane />
      </MemoryRouter>,
    );
  });
  for (let i = 0; i < 10; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

const SUMMARY = {
  gateway: {
    updated_at: "2026-12-01T02:30:00Z",
    platforms: {
      feishu: { state: "connected", needs_attention: false },
      api_server: { state: "connected", needs_attention: false },
    },
  },
};

const CATALOG = {
  platforms: [
    { id: "feishu", name: "飞书", state: "connected" },
    { id: "telegram", name: "Telegram", state: "disabled" },
    { id: "quantum", name: "Quantum", state: "quantum_entangled" },
  ],
};

describe("平台接入状态 3.1：两份清单集合互斥", () => {
  it("解析层：以连接明细扣除目录，未识别状态单列", () => {
    const gateway = [
      { key: "feishu", name: "飞书", connected: true as boolean | null, stateRaw: "connected" },
      { key: "api_server", name: "API 服务", connected: true as boolean | null, stateRaw: "connected" },
      { key: "slack", name: "Slack", connected: false as boolean | null, stateRaw: "disconnected" },
    ];
    const catalog: CatalogRow[] = [
      { id: "feishu", name: "飞书", stateRaw: "connected", description: null },
      { id: "telegram", name: "Telegram", stateRaw: "disabled", description: null },
      { id: "quantum", name: "Quantum", stateRaw: "quantum_entangled", description: null },
    ];
    const split = splitPlatforms(gateway, catalog);
    expect(split.connected.map((row) => row.key)).toEqual(["feishu", "api_server"]);
    expect(split.connectable.map((row) => row.id)).toEqual(["telegram"]);
    expect(split.unknownState.map((row) => row.id)).toEqual(["quantum"]);
    // 互斥：可接入侧不含任何已连接平台。
    const connectedKeys = new Set(split.connected.map((row) => row.key));
    expect(split.connectable.some((row) => connectedKeys.has(row.id))).toBe(false);
  });

  it("目录说 connected 但连接明细没报：以连接明细为准，记可接入", () => {
    const split = splitPlatforms(
      [{ key: "api_server", name: "API 服务", connected: true, stateRaw: "connected" }],
      [{ id: "feishu", name: "飞书", stateRaw: "connected", description: null }],
    );
    expect(split.connected.map((row) => row.key)).toEqual(["api_server"]);
    expect(split.connectable.map((row) => row.id)).toEqual(["feishu"]);
  });

  it("上屏：已连接瓷片带状态原文与采集时刻，飞书只出现在已连接侧", async () => {
    stub({
      "/api/hermes-summary": { status: 200, body: SUMMARY },
      "/api/messaging/platforms": { status: 200, body: CATALOG },
    });
    await render();

    // 三件证据：平台名 / 服务端状态原文 / 采集时刻。
    expect(text("cap-channel-state-feishu")).toContain("connected");
    expect(text("cap-channel-at-feishu")).toContain("01/12 10:30");
    expect(text("cap-channel-state-api_server")).toContain("connected");

    // 可接入侧：telegram 出现且写「可接入，尚未连接」。
    expect(text("cap-channel-connectable-telegram")).toContain("Telegram");
    expect(text("cap-channel-connectable-telegram")).toContain("可接入，尚未连接");
    expect(q("cap-channel-connectable-telegram")?.getAttribute("data-state")).toBe("disabled");

    // 互斥：飞书不出现在可接入清单里。
    expect(q("cap-channel-connectable-feishu")).toBeNull();

    // 未识别状态单列，不归边。
    expect(text("cap-channel-unknown-quantum")).toContain("服务端返回了未识别的状态：quantum_entangled");
    expect(q("cap-channel-connectable-quantum")).toBeNull();
    expect(text("cap-channel-connectable-count")).toContain("1 个可接入");
  });

  it("目录读口 404 时只出有证据的已连接侧，另一半写明平台未提供", async () => {
    stub({ "/api/hermes-summary": { status: 200, body: SUMMARY } });
    await render();
    expect(text("cap-channel-state-feishu")).toContain("connected");
    expect(text("cap-channel-connectable-gap")).toContain("平台未提供");
    expect(q("cap-channel-connectable")).toBeNull();
    expect(q("cap-channel-connectable-count")).toBeNull();
  });
});

// 3.2：两份清单不一致时以连接明细为准，且同屏看得到两个来源各自的读数与时刻。
describe("平台接入状态 3.2：不一致分支与两个读取时刻", () => {
  const SUMMARY_WITH_EXTRA = {
    gateway: {
      updated_at: "2026-12-01T02:30:00Z",
      platforms: {
        feishu: { state: "connected", needs_attention: false },
        // 明细有、目录没有。
        slack_gateway: { state: "connected", needs_attention: false },
      },
    },
  };
  const CATALOG_CONFLICT = {
    platforms: [
      // 目录没收录 slack_gateway。
      { id: "feishu", name: "飞书", state: "connected" },
      // 目录说 connected、明细没报。
      { id: "telegram", name: "Telegram", state: "connected" },
    ],
  };

  it("解析层：明细多出的平台与目录虚报的平台被分开记", () => {
    const split = splitPlatforms(
      [
        { key: "feishu", name: "飞书", connected: true, stateRaw: "connected" },
        { key: "slack_gateway", name: "Slack", connected: true, stateRaw: "connected" },
      ],
      [
        { id: "feishu", name: "飞书", stateRaw: "connected", description: null },
        { id: "telegram", name: "Telegram", stateRaw: "connected", description: null },
      ],
    );
    expect(split.gatewayOnly.map((row) => row.key)).toEqual(["slack_gateway"]);
    expect(split.catalogConnectedOnly.map((row) => row.id)).toEqual(["telegram"]);
  });

  it("上屏：两种不一致各用各的话，冲突处写「以明细为准」，并同屏给两个时刻", async () => {
    stub({
      "/api/hermes-summary": { status: 200, body: SUMMARY_WITH_EXTRA },
      "/api/messaging/platforms": { status: 200, body: CATALOG_CONFLICT },
    });
    await render();

    // 明细有、目录没有。
    expect(text("cap-channel-notincatalog-slack_gateway")).toContain("目录未收录");
    // 目录说 connected、明细没报。
    expect(text("cap-channel-conflict-telegram")).toContain("目录说 connected，明细未上报连接");
    expect(text("cap-channel-conflict-telegram")).toContain("可接入，尚未连接");
    expect(text("cap-channel-connectable-telegram")).toContain("可接入，尚未连接");
    // 两句文案不同，不许合并成「状态未知」。
    expect(text("cap-channel-conflict-telegram")).not.toContain("状态未知");

    // 判定权在明细。
    expect(q("cap-channel-source")?.getAttribute("data-authority")).toBe("gateway");
    expect(q("cap-channel-source")?.getAttribute("data-conflicts")).toBe("1");
    expect(q("cap-channel-source")?.getAttribute("data-gateway-only")).toBe("1");
    expect(text("cap-channel-source-authority")).toContain("以连接明细为准");

    // 两个来源各自的时刻：明细=采集时刻，目录=读取于（不是生成于）。
    expect(text("cap-channel-source-gateway-at")).toContain("01/12 10:30");
    expect(text("cap-channel-source-catalog-at")).toContain("读取时刻，不是服务端生成时刻");
  });

  it("明细缺 updated_at 时写「服务端未提供采集时刻」，不拿页面时钟顶替", async () => {
    stub({
      "/api/hermes-summary": { status: 200, body: { gateway: { platforms: { feishu: { state: "connected" } } } } },
      "/api/messaging/platforms": { status: 200, body: { platforms: [{ id: "feishu", name: "飞书", state: "connected" }] } },
    });
    await render();
    expect(text("cap-channel-source-gateway-at")).toContain("服务端未提供采集时刻");
  });
});

// 2026-12-04：渠道目录已回 `enabled`/`configured`/`env_vars[].is_set`，
// 「平台凭据」与「凭证明细」不再整卡/整列写「平台未提供」。只显示是否已设置，
// 明文永不上屏；未启用平台不点名。
const CATALOG_CREDENTIALS = {
  platforms: [
    {
      id: "feishu",
      name: "飞书",
      state: "connected",
      enabled: true,
      configured: true,
      env_vars: [
        { key: "FEISHU_APP_ID", required: true, is_set: true, prompt: "Feishu App ID" },
        { key: "FEISHU_APP_SECRET", required: true, is_set: true, prompt: "Feishu App Secret" },
      ],
    },
    {
      id: "telegram",
      name: "Telegram",
      state: "disabled",
      enabled: false,
      configured: false,
      env_vars: [{ key: "TELEGRAM_BOT_TOKEN", required: true, is_set: false, prompt: "Telegram bot token" }],
    },
    {
      id: "slack",
      name: "Slack",
      state: "disabled",
      enabled: false,
      configured: false,
      env_vars: [],
    },
  ],
};

describe("平台凭据真读数（2026-12-04）", () => {
  it("已启用平台的凭据状态上屏：只写是否已设置，未启用平台不点名", async () => {
    stub({
      "/api/hermes-summary": { status: 200, body: SUMMARY },
      "/api/messaging/platforms": { status: 200, body: CATALOG_CREDENTIALS },
    });
    await render();
    expect(text("cap-credential-feishu")).toContain("已配置");
    expect(text("cap-credential-feishu")).toContain("2/2 已设置");
    expect(text("cap-credential-others")).toContain("另有 2 个未启用的平台");
    expect(q("cap-credential-telegram")).toBeNull();
    expect(q("cap-credential-slack")).toBeNull();
    // 凭证明细表为已启用平台填真读数；其余列仍无读口写 —。
    expect(q("cap-credential-row-feishu")?.textContent).toContain("2/2 已设置");
    expect(q("cap-credential-row-telegram")).toBeNull();
    const body = container.textContent ?? "";
    expect(body).not.toContain("FEISHU_APP_SECRET");
    expect(body).not.toContain("sk-");
  });

  it("缺必需凭据时点名缺失项（人话名称），不把未设置并进未知", async () => {
    stub({
      "/api/hermes-summary": { status: 200, body: { gateway: { platforms: { telegram: { state: "connected" } } } } },
      "/api/messaging/platforms": {
        status: 200,
        body: {
          platforms: [
            {
              id: "telegram",
              name: "Telegram",
              state: "connected",
              enabled: true,
              configured: false,
              env_vars: [{ key: "TELEGRAM_BOT_TOKEN", required: true, is_set: false, prompt: "Telegram bot token" }],
            },
          ],
        },
      },
    });
    await render();
    expect(text("cap-credential-telegram")).toContain("未配置");
    expect(text("cap-credential-telegram")).toContain("0/1 已设置");
    expect(text("cap-credential-telegram")).toContain("缺 Telegram bot token");
  });

  it("目录回 enabled 但缺 is_set 时写状态未知，不判成未设置", async () => {
    stub({
      "/api/hermes-summary": { status: 200, body: { gateway: { platforms: { feishu: { state: "connected" } } } } },
      "/api/messaging/platforms": {
        status: 200,
        body: {
          platforms: [
            {
              id: "feishu",
              name: "飞书",
              state: "connected",
              enabled: true,
              configured: null,
              env_vars: [{ key: "FEISHU_APP_ID", required: true, prompt: "Feishu App ID" }],
            },
          ],
        },
      },
    });
    await render();
    expect(text("cap-credential-feishu")).toContain("配置状态未知");
    expect(text("cap-credential-feishu")).toContain("1 项状态未知");
  });
});
