// @vitest-environment jsdom
//
// console-capabilities-gates 5.3 —— 服务器行可展开工具清单：
//   · 展开只读本行 payload，不发任何额外请求；
//   · 工具名逐字来自平台返回，描述缺失写「平台没有给出描述」，不拿名称回填；
//   · `tools: []`（已确认没有）、`tools: null`（未限制）、无 tools 字段（平台未提供）三种文案互不冒充。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CapToolsPane } from "./ToolsPane";
import { must } from "@/test/must";

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Reply = { status: number; body: unknown };

const routes = new Map<string, Reply>();
const calls: { url: string; method: string }[] = [];

function stub(routeset: Record<string, Reply>) {
  routes.clear();
  calls.length = 0;
  for (const [url, value] of Object.entries(routeset)) routes.set(url, value);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      calls.push({ url, method });
      const path = new URL(url, "http://x").pathname;
      const hit = routes.get(`${method} ${url}`) ?? routes.get(url) ?? routes.get(path);
      const body = hit?.body ?? { code: "console.unknown_route" };
      const status = hit?.status ?? 404;
      return {
        ok: status >= 200 && status < 300,
        status,
        text: async () => JSON.stringify(body),
        headers: new Headers({ "content-type": "application/json" }),
      } as unknown as Response;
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

async function mount() {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={["/capabilities"]}>
        <CapToolsPane />
      </MemoryRouter>,
    );
  });
  for (let i = 0; i < 8; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

const q = (id: string) => container.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const text = (id: string) => (must(q(id), id).textContent ?? "").trim();
const click = async (id: string) => {
  const node = q(id);
  if (!node) throw new Error(`未找到 ${id}`);
  await act(async () => {
    node.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
};

const TOOLSETS = { items: [{ name: "web_fetch", description: "抓取公开网页", risk: "low" }] };

describe("服务器工具清单 5.3", () => {
  it("展开只读本行 payload：3 个工具逐字上屏，描述缺失写「平台没有给出描述」，零额外请求", async () => {
    stub({
      "/api/tools/toolsets": { status: 200, body: TOOLSETS },
      "/api/mcp/servers": {
        status: 200,
        body: {
          servers: [
            {
              name: "notion-mcp",
              transport: "stdio",
              state: "connected",
              tools: [
                { name: "search", description: "在 Notion 里搜索" },
                { name: "fetch", description: "读取页面正文" },
                { name: "append" },
              ],
            },
          ],
        },
      },
    });
    await mount();
    const before = calls.length;
    expect(q("cap-server-tools-notion-mcp")).toBeNull();
    expect(q("cap-server-toggle-notion-mcp")?.getAttribute("aria-expanded")).toBe("false");

    await click("cap-server-toggle-notion-mcp");
    await act(async () => {
      await Promise.resolve();
    });

    expect(q("cap-server-toggle-notion-mcp")?.getAttribute("aria-expanded")).toBe("true");
    expect(q("cap-server-tool-list-notion-mcp")).not.toBeNull();
    expect(text("cap-server-tools-listed-note-notion-mcp")).toContain("配置层");
    expect(text("cap-server-tools-listed-note-notion-mcp")).toContain("本页不拿配置当目录");
    expect(text("cap-server-tool-name-notion-mcp-0")).toBe("search");
    expect(text("cap-server-tool-name-notion-mcp-1")).toBe("fetch");
    expect(text("cap-server-tool-name-notion-mcp-2")).toBe("append");
    expect(text("cap-server-tool-desc-notion-mcp-0")).toBe("在 Notion 里搜索");
    expect(text("cap-server-tool-desc-notion-mcp-2")).toBe("平台没有给出描述");
    expect(calls.length).toBe(before);
  });

  it("tools: [] 写「这个服务器没有注册工具（已确认没有）」，不写平台未提供", async () => {
    stub({
      "/api/tools/toolsets": { status: 200, body: TOOLSETS },
      "/api/mcp/servers": {
        status: 200,
        body: { servers: [{ name: "empty-mcp", transport: "http", state: "connected", tools: [] }] },
      },
    });
    await mount();
    await click("cap-server-toggle-empty-mcp");
    expect(text("cap-server-tools-empty-empty-mcp")).toContain("这个服务器没有注册工具");
    expect(text("cap-server-tools-empty-empty-mcp")).toContain("已确认没有");
    expect(q("cap-server-tools-absent-empty-mcp")).toBeNull();
  });

  it("tools: null 写「未限制工具（全部可用）」，不写成已确认没有 也不写成平台未提供", async () => {
    stub({
      "/api/tools/toolsets": { status: 200, body: TOOLSETS },
      "/api/mcp/servers": {
        status: 200,
        body: { servers: [{ name: "all-mcp", transport: "stdio", state: "connected", tools: null }] },
      },
    });
    await mount();
    await click("cap-server-toggle-all-mcp");
    expect(text("cap-server-tools-all-all-mcp")).toContain("未限制工具");
    expect(q("cap-server-tools-empty-all-mcp")).toBeNull();
    expect(q("cap-server-tools-absent-all-mcp")).toBeNull();
  });

  it("没有 tools 字段写平台未提供并点名读口，不摆空清单", async () => {
    stub({
      "/api/tools/toolsets": { status: 200, body: TOOLSETS },
      "/api/mcp/servers": {
        status: 200,
        body: { servers: [{ name: "legacy-mcp", transport: "stdio", state: "connected" }] },
      },
    });
    await mount();
    await click("cap-server-toggle-legacy-mcp");
    expect(text("cap-server-tools-absent-legacy-mcp")).toContain("平台未提供");
    expect(text("cap-server-tools-absent-legacy-mcp")).toContain("服务器工具目录");
    expect(text("cap-server-tools-absent-legacy-mcp")).toContain("看不出这个服务器注册了哪些工具");
    expect(q("cap-server-tool-list-legacy-mcp")).toBeNull();
    expect(q("cap-server-tools-empty-legacy-mcp")).toBeNull();
  });

  it("已确认没有（没有服务器）时给出「没有服务器，就没有可展开的工具清单」", async () => {
    stub({
      "/api/tools/toolsets": { status: 200, body: TOOLSETS },
      "/api/mcp/servers": { status: 200, body: { servers: [] } },
    });
    await mount();
    expect(text("cap-server-tools-none")).toContain("没有服务器，就没有可展开的工具清单");
    expect(container.querySelector('[data-testid^="cap-server-toggle-"]')).toBeNull();
  });
});
