// @vitest-environment jsdom
/**
 * 凭据池写入以回读为准（审计 2026-12-02 P0-4）：
 * POST 返回 200 只说明服务端接受了写请求；结论必须来自随后 GET /api/credentials/pool
 * 的真回读。回读失败或池里没出现新条目时不许说「已写入」，也不许清空明文输入。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CredentialPoolCard, type CredentialRow } from "./credentials";
import type { Read } from "./paneApi";
import type { ProviderEntry } from "./providerAccess";
import { must } from "@/test/must";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

type Reply = { status: number; body: unknown; requestId?: string };

function reply({ status, body, requestId }: Reply): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(
      requestId
        ? { "content-type": "application/json", "x-request-id": requestId }
        : { "content-type": "application/json" },
    ),
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
  } as unknown as Response;
}

const INITIAL_ROWS: CredentialRow[] = [
  {
    provider: "alibaba",
    index: 1,
    label: "DASHSCOPE_API_KEY",
    source: "env:DASHSCOPE_API_KEY",
    priority: 0,
    lastStatus: null,
    requestCount: 1,
    tokenPreview: "sk-w...ufVG",
  },
];

function readyRead(rows: CredentialRow[]): Read<CredentialRow[]> {
  return { k: "ready", data: rows, asOf: null };
}

function mount() {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  const read = readyRead(INITIAL_ROWS);
  const env: Read<ProviderEntry[]> = { k: "ready", data: [], asOf: null };
  act(() => {
    root.render(<CredentialPoolCard read={read} reload={() => {}} env={env} />);
  });
}

function stubFetch(reads: Reply[], post: Reply) {
  let index = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      if (url === "/api/credentials/pool" && method === "GET") {
        const current = reads[Math.min(index, reads.length - 1)];
        index += 1;
        return reply(current);
      }
      if (url === "/api/credentials/pool" && method === "POST") return reply(post);
      return reply({ status: 404, body: { code: "console.unknown_route" } });
    }),
  );
}

function typeInto(selector: string, value: string) {
  const field = document.querySelector(selector) as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  setter.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

async function save() {
  const button = Array.from(document.querySelectorAll("button")).find(
    (node) => (node.textContent ?? "").trim() === "保存",
  ) as HTMLButtonElement;
  button.click();
  await act(async () => {});
  await act(async () => {});
}

function noteText(): string {
  return must(document.querySelector('[role="status"]'), "note").textContent ?? "";
}

beforeEach(() => {
  document.body.replaceChildren();
});

afterEach(() => {
  act(() => root?.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("凭据池写入以回读为准（P0-4）", () => {
  it("回读失败：显示失败与请求编号，不说已写入，明文输入仍在", async () => {
    stubFetch(
      [{ status: 200, body: { broken: true }, requestId: "req-cred-1" }],
      { status: 200, body: { ok: true, provider: "alibaba", count: 2 } },
    );
    mount();
    typeInto('input[placeholder="alibaba"]', "alibaba");
    typeInto('input[type="password"]', "sk-ws-SECRET-123456");
    await act(async () => {});
    await save();

    expect(noteText()).toContain("回读凭据池失败");
    expect(noteText()).toContain("req-cred-1");
    expect(noteText()).not.toContain("已写入并回读");
    expect((document.querySelector('input[type="password"]') as HTMLInputElement).value).toBe(
      "sk-ws-SECRET-123456",
    );
  });

  it("回读成功但池里没有新条目：写 200 不等于落地，输入不被清空", async () => {
    stubFetch(
      [
        {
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
                ],
              },
            ],
          },
        },
      ],
      { status: 200, body: { ok: true, provider: "alibaba", count: 2 } },
    );
    mount();
    typeInto('input[placeholder="alibaba"]', "alibaba");
    typeInto('input[type="password"]', "sk-ws-SECRET-123456");
    await act(async () => {});
    await save();

    expect(noteText()).toContain("没出现");
    expect(noteText()).not.toContain("已写入并回读");
    expect((document.querySelector('input[type="password"]') as HTMLInputElement).value).toBe(
      "sk-ws-SECRET-123456",
    );
  });

  it("回读到了这一条：结论用回读预览，输入此时才清空", async () => {
    stubFetch(
      [
        {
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
                    id: "n3w001",
                    label: "主账号",
                    auth_type: "api_key",
                    source: "manual",
                    priority: 1,
                    last_status: null,
                    request_count: 0,
                    token_preview: "sk-w...READ",
                    has_refresh: false,
                  },
                ],
              },
            ],
          },
        },
      ],
      { status: 200, body: { ok: true, provider: "alibaba", count: 2 } },
    );
    mount();
    typeInto('input[placeholder="alibaba"]', "alibaba");
    typeInto('input[type="password"]', "sk-ws-SECRET-123456");
    await act(async () => {});
    await save();

    expect(noteText()).toContain("已写入并回读：alibaba 第 2 条（sk-w...READ）");
    expect(noteText()).not.toContain("CRET");
    expect((document.querySelector('input[type="password"]') as HTMLInputElement).value).toBe("");
  });
});

describe("凭据池删除以回读为准（P2-2）", () => {
  function stubDelete(readsAfter: CredentialRow[][]) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? "GET").toUpperCase();
        if (url === "/api/credentials/pool" && method === "GET") {
          // 挂载时用传入的 read，不发请求；这里只会被删除后的回读调用。
          const rows = readsAfter[Math.min(readsAfter.length - 1, 0)];
          return reply({ status: 200, body: { providers: [{ provider: "alibaba", entries: rows.map(toEntry) }] } });
        }
        if (url === "/api/credentials/pool/alibaba/1" && method === "DELETE") {
          return reply({ status: 200, body: { ok: true }, requestId: "req-del-1" });
        }
        return reply({ status: 404, body: { code: "console.unknown_route" } });
      }),
    );
  }

  function toEntry(row: CredentialRow) {
    return {
      index: row.index,
      id: `c${row.index}`,
      label: row.label,
      auth_type: "api_key",
      source: row.source,
      priority: row.priority,
      last_status: row.lastStatus,
      request_count: row.requestCount,
      token_preview: row.tokenPreview,
      has_refresh: false,
    };
  }

  function buttonByText(label: string): HTMLButtonElement {
    const node = Array.from(document.querySelectorAll("button")).find(
      (el) => (el.textContent ?? "").trim() === label,
    ) as HTMLButtonElement | undefined;
    return must(node, `按钮 ${label}`);
  }

  async function deleteFirst() {
    buttonByText("删除").click();
    await act(async () => {});
    buttonByText("确认删除").click();
    await act(async () => {});
    await act(async () => {});
  }

  it("回读里条目仍在：报「删除未生效」+ 请求编号，不说已删除", async () => {
    stubDelete([[INITIAL_ROWS[0]]]);
    mount();
    await deleteFirst();
    expect(noteText()).toContain("删除未生效");
    expect(noteText()).toContain("req-del-1");
    expect(noteText()).not.toContain("已删除");
  });

  it("回读里条目真的消失：才说已删除", async () => {
    stubDelete([[]]);
    mount();
    await deleteFirst();
    expect(noteText()).toContain("已删除 alibaba 的第 1 条凭据");
    expect(noteText()).not.toContain("删除未生效");
  });
});
