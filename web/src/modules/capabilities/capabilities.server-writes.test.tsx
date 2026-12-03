// @vitest-environment jsdom
//
// console-capabilities-gates 5.2 —— MCP 服务器增删：
//   · 写口一律经 BFF 写门 `/agent-api/api/mcp/servers`（身份 + CSRF + 幂等键三关，
//     写后 BFF 回读清单校验）；POST 体 name + url|command 二选一、DELETE /{name}。
//   · 新增表单看得见将写入什么：名称 / 传输方式 / 命令或 URL，按钮旁复述；
//     空名称或空目标禁用并给原因。
//   · 删除必须二次确认，确认文案带名称与服务端当前状态，禁一键直删。
//   · 失败行内写服务端原因、清单不变，不出现「已添加 / 已删除」。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CapToolsPane } from "./ToolsPane";
import { must } from "@/test/must";

let container: HTMLDivElement;
let root: Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Reply = { status: number; body: unknown; headers?: Record<string, string> };

function reply(status: number, body: unknown, headers: Record<string, string> = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
    headers: new Headers({ "content-type": "application/json", ...headers }),
  } as unknown as Response;
}

const routes = new Map<string, Reply>();
const calls: { url: string; method: string; body: string | null; headers: Record<string, string> }[] = [];

function normalizeHeaders(headers: RequestInit["headers"]): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;
  if (headers instanceof Headers) headers.forEach((value, key) => (out[key.toLowerCase()] = value));
  else if (Array.isArray(headers)) for (const [key, value] of headers) out[String(key).toLowerCase()] = String(value);
  else for (const [key, value] of Object.entries(headers)) out[key.toLowerCase()] = String(value);
  return out;
}

function stub(routeset: Record<string, Reply>) {
  routes.clear();
  calls.length = 0;
  for (const [url, value] of Object.entries(routeset)) routes.set(url, value);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      calls.push({
        url,
        method,
        body: typeof init?.body === "string" ? init.body : null,
        headers: normalizeHeaders(init?.headers),
      });
      const hit = routes.get(`${method} ${url}`) ?? routes.get(url) ?? routes.get(`${method} ${new URL(url, "http://x").pathname}`);
      if (!hit) return reply(404, { code: "console.unknown_route" });
      return reply(hit.status, hit.body, hit.headers);
    }),
  );
}

const TOOLSETS = { status: 200, body: { items: [{ key: "web_fetch", label: "web_fetch", risk: "low", default: true }] } };
const SERVERS = {
  status: 200,
  body: {
    servers: [{ id: "srv_1", name: "notion-mcp", transport: "stdio", tools: ["search"], state: "connected" }],
  },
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

async function flush(times = 8) {
  for (let i = 0; i < times; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function mount() {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={["/capabilities"]}>
        <CapToolsPane />
      </MemoryRouter>,
    );
  });
  await flush(10);
}

const q = (sel: string) => container.querySelector<HTMLElement>(sel);
const text = (sel: string) => (must(q(sel), sel).textContent ?? "").trim();
const value = (sel: string) => (q(sel) as HTMLInputElement | null)?.value ?? "";

async function type(sel: string, next: string) {
  const node = q(sel) as HTMLInputElement | null;
  if (!node) throw new Error(`未找到 ${sel}`);
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(node, next);
    node.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await flush(4);
}

async function pick(sel: string, next: string) {
  const node = q(sel) as HTMLSelectElement | null;
  if (!node) throw new Error(`未找到 ${sel}`);
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
    setter?.call(node, next);
    node.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await flush(4);
}

async function click(sel: string) {
  const node = q(sel);
  if (!node) throw new Error(`未找到 ${sel}`);
  await act(async () => {
    node.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await flush(10);
}

describe("MCP 服务器 5.2：新增表单", () => {
  it("三项可见；空名称禁用并给原因；填齐后放开并在按钮旁复述将写入什么", async () => {
    stub({ "/api/tools/toolsets": TOOLSETS, "/api/mcp/servers": SERVERS });
    await mount();

    expect(q('[data-testid="cap-server-add-name"]')).not.toBeNull();
    expect(q('[data-testid="cap-server-add-transport"]')).not.toBeNull();
    expect(q('[data-testid="cap-server-add-target"]')).not.toBeNull();
    expect(q('[data-testid="cap-server-add-submit"]')?.hasAttribute("disabled")).toBe(true);
    expect(q('[data-testid="cap-server-add-submit"]')?.getAttribute("data-available")).toBe("0");
    expect(text('[data-testid="cap-server-add-hint"]')).toContain("（未填名称）");
    expect(text('[data-testid="cap-server-add-hint"]')).toContain("名称必填");

    await type('[data-testid="cap-server-add-name"]', "probe-mcp");
    expect(q('[data-testid="cap-server-add-submit"]')?.hasAttribute("disabled")).toBe(true);
    expect(text('[data-testid="cap-server-add-hint"]')).toContain("本地命令必填");

    await type('[data-testid="cap-server-add-target"]', "npx -y @scope/server");
    expect(q('[data-testid="cap-server-add-submit"]')?.hasAttribute("disabled")).toBe(false);
    expect(text('[data-testid="cap-server-add-hint"]')).toContain("将添加：probe-mcp");
    expect(text('[data-testid="cap-server-add-hint"]')).toContain("stdio 本地命令");

    await pick('[data-testid="cap-server-add-transport"]', "url");
    expect(text('[data-testid="cap-server-add-hint"]')).toContain("http / sse 远程地址");
  });

  it("提交成功：POST 体按传输方式给 command 或 url，回执带服务端已接受并按服务端重读", async () => {
    stub({
      "/api/tools/toolsets": TOOLSETS,
      "/api/mcp/servers": SERVERS,
      "POST /agent-api/api/mcp/servers": { status: 200, body: { name: "probe-mcp", transport: "stdio", source: "config" } },
    });
    await mount();
    const readsBefore = calls.filter((call) => call.method === "GET" && call.url === "/api/mcp/servers").length;

    await type('[data-testid="cap-server-add-name"]', "probe-mcp");
    await type('[data-testid="cap-server-add-target"]', "npx -y @scope/server");
    await click('[data-testid="cap-server-add-submit"]');

    const posts = calls.filter((call) => call.method === "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0].url).toBe("/agent-api/api/mcp/servers");
    // 写门四件：显式写标记、幂等键（每次唯一）、JSON 体类型；CSRF cookie 缺席时不发该头。
    expect(posts[0].headers["x-console-write"]).toBe("1");
    expect(posts[0].headers["idempotency-key"]).toMatch(/^mcp-post-[0-9a-z]+$/);
    expect(posts[0].headers["content-type"]).toBe("application/json");
    expect(JSON.parse(posts[0].body ?? "{}")).toEqual({ name: "probe-mcp", command: "npx -y @scope/server" });
    expect(q('[data-testid="cap-server-add-note"]')?.getAttribute("data-phase")).toBe("ok");
    expect(text('[data-testid="cap-server-add-note"]')).toContain("已添加：probe-mcp");
    expect(text('[data-testid="cap-server-add-note"]')).toContain("按服务端重读清单");
    expect(calls.filter((call) => call.method === "GET" && call.url === "/api/mcp/servers").length).toBeGreaterThan(
      readsBefore,
    );
    expect(value('[data-testid="cap-server-add-name"]')).toBe("");
  });

  it("提交 409：行内写服务端原因、清单不变，且不出现「已添加」", async () => {
    stub({
      "/api/tools/toolsets": TOOLSETS,
      "/api/mcp/servers": SERVERS,
      "POST /agent-api/api/mcp/servers": {
        status: 409,
        body: { detail: "Server 'probe-mcp' already exists" },
        headers: { "x-request-id": "rid-409-x" },
      },
    });
    await mount();

    await type('[data-testid="cap-server-add-name"]', "probe-mcp");
    await type('[data-testid="cap-server-add-target"]', "https://host/mcp");
    await pick('[data-testid="cap-server-add-transport"]', "url");
    await click('[data-testid="cap-server-add-submit"]');

    expect(JSON.parse(calls.filter((call) => call.method === "POST")[0].body ?? "{}")).toEqual({
      name: "probe-mcp",
      url: "https://host/mcp",
    });
    expect(q('[data-testid="cap-server-add-note"]')?.getAttribute("data-phase")).toBe("fail");
    const note = text('[data-testid="cap-server-add-note"]');
    expect(note).toContain("没有添加成功");
    expect(note).toContain("already exists");
    expect(note).toContain("清单未变，不当作已添加");
    expect(note).toContain("rid-409-x");
    expect(container.textContent ?? "").not.toContain("已添加：");
    // 表单值保留，便于改名重试。
    expect(value('[data-testid="cap-server-add-name"]')).toBe("probe-mcp");
  });
});

describe("MCP 服务器 5.2：删除二次确认", () => {
  it("点移除只出确认行（带名称与当前状态），取消不发请求", async () => {
    stub({ "/api/tools/toolsets": TOOLSETS, "/api/mcp/servers": SERVERS });
    await mount();

    await click('[data-testid="cap-server-remove-srv_1"]');
    expect(q('[data-testid="cap-server-confirm-srv_1"]')).not.toBeNull();
    const confirm = text('[data-testid="cap-server-confirm-text-srv_1"]');
    expect(confirm).toContain("确认移除 notion-mcp");
    expect(confirm).toContain("当前状态：已连接");
    expect(confirm).toContain("工具在员工侧立即不可见");

    await click('[data-testid="cap-server-confirm-no-srv_1"]');
    expect(q('[data-testid="cap-server-confirm-srv_1"]')).toBeNull();
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(0);
  });

  it("确认后 DELETE 该名称；成功写「已移除」并按服务端重读", async () => {
    stub({
      "/api/tools/toolsets": TOOLSETS,
      "/api/mcp/servers": SERVERS,
      "DELETE /agent-api/api/mcp/servers/notion-mcp": { status: 200, body: { ok: true } },
    });
    await mount();

    await click('[data-testid="cap-server-remove-srv_1"]');
    await click('[data-testid="cap-server-confirm-yes-srv_1"]');

    const deletes = calls.filter((call) => call.method === "DELETE");
    expect(deletes).toHaveLength(1);
    expect(deletes[0].url).toBe("/agent-api/api/mcp/servers/notion-mcp");
    expect(deletes[0].headers["x-console-write"]).toBe("1");
    expect(deletes[0].headers["idempotency-key"]).toMatch(/^mcp-delete-[0-9a-z]+$/);
    expect(deletes[0].headers["content-type"]).toBeUndefined();
    expect(q('[data-testid="cap-server-result-note-srv_1"]')?.getAttribute("data-phase")).toBe("ok");
    expect(text('[data-testid="cap-server-result-note-srv_1"]')).toContain("已移除：notion-mcp");
    expect(q('[data-testid="cap-server-confirm-srv_1"]')).toBeNull();
  });

  it("删除失败：写服务端原因、清单不变，不出现「已删除」", async () => {
    stub({
      "/api/tools/toolsets": TOOLSETS,
      "/api/mcp/servers": SERVERS,
      "DELETE /agent-api/api/mcp/servers/notion-mcp": { status: 404, body: { detail: "Server 'notion-mcp' not found" } },
    });
    await mount();

    await click('[data-testid="cap-server-remove-srv_1"]');
    await click('[data-testid="cap-server-confirm-yes-srv_1"]');

    expect(q('[data-testid="cap-server-result-note-srv_1"]')?.getAttribute("data-phase")).toBe("fail");
    const note = text('[data-testid="cap-server-result-note-srv_1"]');
    expect(note).toContain("没有移除成功");
    expect(note).toContain("not found");
    expect(note).toContain("清单未变，不当作已删除");
    expect(container.textContent ?? "").not.toContain("已移除：");
    // 行仍在。
    expect(container.querySelectorAll('[data-testid="cap-server-row"]').length).toBe(1);
  });
});
