// 库级管理（建库 / 改名 / 删库）的写契约：写的是哪条路径、带什么体、成功后谁被通知。
// 只断言「真的发出去了什么」与「屏上说了什么」，不做渲染快照。
// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { KnowledgeSpaceCreate, KnowledgeSpaceManage } from "./KnowledgeSpaceAdmin";

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

type Answer = {
  ok: boolean;
  status: number;
  headers: Headers;
  text: () => Promise<string>;
};

function answer(status: number, body: unknown, requestId = "rid-s1"): Answer {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({
      "content-type": "application/json",
      "x-console-request-id": requestId,
    }),
    text: () => Promise.resolve(text),
  };
}

let container: HTMLDivElement;
let root: Root | null = null;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function flush() {
  await act(async () => {
    await new Promise((done) => setTimeout(done, 0));
  });
  await act(async () => {});
}

async function mount(element: ReturnType<typeof createElement>) {
  if (root) act(() => root!.unmount());
  const next = createRoot(container);
  root = next;
  await act(async () => {
    next.render(element);
  });
  await flush();
}

const q = (testid: string) => document.querySelector(`[data-testid="${testid}"]`) as HTMLElement | null;

async function click(testid: string) {
  const el = q(testid);
  expect(el, testid).toBeTruthy();
  await act(async () => {
    el?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await flush();
}

async function typeIn(testid: string, value: string, submit = false) {
  const el = q(testid) as HTMLInputElement | HTMLTextAreaElement | null;
  expect(el, testid).toBeTruthy();
  await act(async () => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    setter?.call(el, value);
    el?.dispatchEvent(new Event("input", { bubbles: true }));
    if (submit) el?.closest("form")?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  await flush();
}

beforeEach(() => {
  document.cookie = "console_csrf=tok";
  fetchMock.mockReset();
  container = document.createElement("div");
  document.body.appendChild(container);
});

afterEach(() => {
  if (root) act(() => root!.unmount());
  container.remove();
  document.cookie = "console_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
});

describe("建库", () => {
  it("发出 POST /knowledge/spaces，带上库名与说明，成功后把新 id 交回去", async () => {
    fetchMock.mockResolvedValue(answer(200, { status_code: 200, data: { id: 11 } }));
    const created = vi.fn();
    await mount(createElement(KnowledgeSpaceCreate, { onCreated: created }));

    await click("kn-space-create-open");
    await typeIn("kn-space-create-name", "制度库");
    await typeIn("kn-space-create-desc", "给新人看的制度");
    await typeIn("kn-space-create-name", "制度库", true);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/agent-api/api/knowledge/spaces");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ name: "制度库", description: "给新人看的制度" });
    expect(created).toHaveBeenCalledWith("11");
    expect(q("kn-space-admin-ok")?.textContent ?? "").toContain("已创建");
  });

  it("上游拒绝时照实说失败、带错误码与请求号，不交出 id", async () => {
    fetchMock.mockResolvedValue(
      answer(400, { code: "knowledge.upstream_rejected", message: "不为空" }, "rid-x1"),
    );
    const created = vi.fn();
    await mount(createElement(KnowledgeSpaceCreate, { onCreated: created }));

    await click("kn-space-create-open");
    await typeIn("kn-space-create-name", "空库");
    await typeIn("kn-space-create-name", "空库", true);

    const text = q("kn-space-admin-error")?.textContent ?? "";
    expect(text).toContain("knowledge.upstream_rejected");
    expect(text).toContain("rid-x1");
    expect(created).not.toHaveBeenCalled();
  });

  it("没登录（没有 CSRF cookie）时不发请求，直接说需要登录", async () => {
    document.cookie = "console_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    const created = vi.fn();
    await mount(createElement(KnowledgeSpaceCreate, { onCreated: created }));

    await click("kn-space-create-open");
    await typeIn("kn-space-create-name", "制度库");
    await typeIn("kn-space-create-name", "制度库", true);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(q("kn-space-admin-error")?.textContent ?? "").toContain("登录");
  });

  it("建库是一个对话框：打开后焦点落在库名上，打开按钮还在原位", async () => {
    const created = vi.fn();
    await mount(createElement(KnowledgeSpaceCreate, { onCreated: created }));

    await click("kn-space-create-open");

    const dialog = document.querySelector('[role="dialog"]') as HTMLElement | null;
    expect(dialog).toBeTruthy();
    expect(dialog?.getAttribute("aria-modal")).toBe("true");
    expect(document.activeElement).toBe(q("kn-space-create-name"));
    expect(q("kn-space-create-open")).toBeTruthy();
  });

  it("按 Esc 关掉对话框，并把焦点还给打开它的按钮", async () => {
    const created = vi.fn();
    await mount(createElement(KnowledgeSpaceCreate, { onCreated: created }));

    await click("kn-space-create-open");
    expect(q("kn-space-create-form")).toBeTruthy();

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await flush();

    expect(q("kn-space-create-form")).toBeNull();
    expect(document.activeElement).toBe(q("kn-space-create-open"));
  });

  it("上游没给库 id 时留在列表重新读取，不假装已经进库", async () => {
    fetchMock.mockResolvedValue(answer(200, { status_code: 200, data: { name: "无编号库" } }));
    const created = vi.fn();
    await mount(createElement(KnowledgeSpaceCreate, { onCreated: created }));

    await click("kn-space-create-open");
    await typeIn("kn-space-create-name", "无编号库");
    await typeIn("kn-space-create-name", "无编号库", true);

    expect(created).toHaveBeenCalledWith(null);
    const text = q("kn-space-admin-ok")?.textContent ?? "";
    expect(text).toContain("正在重新读取");
    expect(text).not.toContain("正在进入");
    expect(q("kn-space-create-form")).toBeNull();
  });
});

describe("改名与删库", () => {
  const manage = (over: Record<string, unknown> = {}) =>
    createElement(KnowledgeSpaceManage, {
      spaceId: "11",
      spaceName: "制度库",
      onChanged: vi.fn(),
      onDeleted: vi.fn(),
      ...over,
    });

  it("改名打 PUT /knowledge/spaces/11 并重新读取", async () => {
    fetchMock.mockResolvedValue(answer(200, { status_code: 200, data: { id: 11 } }));
    const onChanged = vi.fn();
    await mount(manage({ onChanged }));

    await click("kn-space-rename-open");
    await typeIn("kn-space-rename-name", "新制度库");
    await typeIn("kn-space-rename-name", "新制度库", true);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/agent-api/api/knowledge/spaces/11");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(String(init.body))).toEqual({ name: "新制度库" });
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("删库必须先把库名打对，确认后才 DELETE 并回到列表", async () => {
    fetchMock.mockResolvedValue(answer(200, { status_code: 200, data: null }));
    const onDeleted = vi.fn();
    await mount(manage({ onDeleted }));

    await click("kn-space-delete-open");
    const submit = q("kn-space-delete-submit") as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    await typeIn("kn-space-delete-name", "制度");
    expect((q("kn-space-delete-submit") as HTMLButtonElement).disabled).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();

    await typeIn("kn-space-delete-name", "制度库");
    expect((q("kn-space-delete-submit") as HTMLButtonElement).disabled).toBe(false);
    await click("kn-space-delete-submit");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/agent-api/api/knowledge/spaces/11");
    expect(init.method).toBe("DELETE");
    expect(onDeleted).toHaveBeenCalledTimes(1);
  });

  it("确认文案明说会连文档一起删、无法撤销", async () => {
    await mount(manage());
    await click("kn-space-delete-open");
    const text = q("kn-space-delete-confirm")?.textContent ?? "";
    expect(text).toContain("文档");
    expect(text).toContain("无法撤销");
  });
});
