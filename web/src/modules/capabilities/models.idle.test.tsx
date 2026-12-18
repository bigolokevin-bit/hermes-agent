// @vitest-environment jsdom
//
// 「平台未提供 · 有密钥未启用」卡的行为闸：
//   差值 = 供应商目录里配了密钥（/api/env 的 is_set）× 模型目录里登记了模型（/api/model/options）。
//   两个读口都读全才列清单；任一没读全就只写依赖，不列清单、也不写「没有」。
// 背景：这张卡原先在屏上写「模型目录平台未提供」「清单等模型目录接回来再列」——
// 而同一页的「可用模型」卡已经从 /api/model/options 读到真目录，两句话互相打架。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CapModelsPane } from "./ModelsPane";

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
function stub(entries: Record<string, Reply>) {
  routes.clear();
  for (const [url, value] of Object.entries(entries)) routes.set(url, value);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      const path = new URL(url, "http://x").pathname;
      const hit =
        routes.get(`${method} ${url}`) ??
        routes.get(url) ??
        routes.get(`${method} ${path}`) ??
        routes.get(path);
      if (!hit) return reply(404, { code: "console.unknown_route" });
      return reply(hit.status, hit.body);
    }),
  );
}

/** 真机 /api/env 的 provider 类目形状：两个配了密钥、一个没配。 */
function envBody() {
  return {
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
    DEEPSEEK_API_KEY: {
      is_set: true,
      redacted_value: "«redacted:sk-d...9fQ2»",
      category: "provider",
      is_password: true,
      provider: "deepseek",
      provider_label: "DeepSeek",
      provider_primary: true,
      provider_profiles: [{ provider: "deepseek", provider_label: "DeepSeek", primary: true }],
    },
    XIAOMI_API_KEY: {
      is_set: false,
      redacted_value: null,
      category: "provider",
      is_password: true,
      provider: "xiaomi",
      provider_label: "Xiaomi",
      provider_primary: true,
      provider_profiles: [{ provider: "xiaomi", provider_label: "Xiaomi", primary: true }],
    },
  };
}

function modelOptions(slugs: string[]) {
  return {
    providers: slugs.map((slug) => ({
      slug,
      name: slug,
      is_current: false,
      models: [`${slug}/model-a`],
    })),
  };
}

const BASE: Record<string, Reply> = {
  "/api/env": { status: 200, body: envBody() },
  "/api/credentials/pool": { status: 200, body: { providers: [] } },
  "/api/hermes-usage?days=1": { status: 200, body: { period_days: 1, cost: { cost_usd: null, rows: 0 } } },
  "/api/hermes-usage?days=7": { status: 200, body: { period_days: 7, cost: { cost_usd: 0, rows: 0 } } },
  "/api/hermes-usage?days=30": { status: 200, body: { period_days: 30, cost: { cost_usd: 0, rows: 0 } } },
};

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

async function mount() {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={["/capabilities"]}>
        <CapModelsPane />
      </MemoryRouter>,
    );
  });
  await act(async () => {});
  await act(async () => {});
}

const text = () => container.textContent ?? "";
const all = (sel: string) => Array.from(container.querySelectorAll<HTMLElement>(sel));

describe("平台未提供卡 · 有密钥未启用", () => {
  it("两个读口都读全：列出配了密钥但模型目录里没登记的供应商（deepseek），不列已登记的 alibaba", async () => {
    stub({ ...BASE, "/api/model/options": { status: 200, body: modelOptions(["alibaba"]) } });
    await mount();
    const idle = all('[data-testid="cap-idle-provider"]').map((node) => node.textContent ?? "");
    expect(idle).toHaveLength(1);
    expect(idle[0]).toContain("deepseek");
    expect(idle[0]).toContain("DEEPSEEK_API_KEY");
    expect(text()).not.toContain("接回来再列");
    expect(text()).not.toContain("平台未提供：模型目录这一项");
  });

  it("差集为空时说「对上了」并给出基数，不写假的 0", async () => {
    stub({ ...BASE, "/api/model/options": { status: 200, body: modelOptions(["alibaba", "deepseek"]) } });
    await mount();
    expect(all('[data-testid="cap-idle-provider"]')).toHaveLength(0);
    expect(text()).toContain("供应商目录里配了密钥的是 2 个供应商");
    expect(text()).toContain("差集为空");
  });

  it("模型目录 503 时只写依赖，不列清单也不写「没有」", async () => {
    stub({
      ...BASE,
      "/api/model/options": { status: 503, body: { detail: "Restart required: running code is older" } },
    });
    await mount();
    expect(all('[data-testid="cap-idle-provider"]')).toHaveLength(0);
    expect(text()).toContain("现在没读全，所以不列");
    expect(text()).toContain("模型目录没读到");
    expect(text()).not.toContain("差集为空");
  });
});
