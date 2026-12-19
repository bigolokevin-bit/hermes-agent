// @vitest-environment jsdom
// 工作流上下线（唯一写口 `POST /agent-api/api/workflow-status`）：
// 按钮只在「上游可写 + 类型有写口 + 状态码可判」时出现；
// 二次确认后才发一次 POST（带 CSRF 与 Idempotency-Key）；
// 回包 verified 才说「回读一致」，否则如实说未确认；失败上屏上游原话与码；
// 无一例在失败时出现成功字样，也无一例在没确认时连点两次。
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-error";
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

const ITEM = (over: Record<string, unknown> = {}) => ({
  flowId: "285e7a0d-1111-4c2b-9d8e-000000000001",
  name: "L4V22B3",
  description: "",
  flowType: 5,
  flowTypeLabel: "助手",
  status: 2,
  statusLabel: "在线",
  createdAt: "2026-11-13T21:52:26",
  updatedAt: "2026-11-14T09:29:03",
  ownerName: "opsadmin",
  write: true,
  versionCount: 0,
  hasVersions: false,
  ...over,
});

const page = (items: unknown) => ({ items, pageSize: 20, hasMore: false, nextCursor: null, source: "bisheng" });

/** GET → list payload; POST → the armed write answer (or rejection). */
function arm(write: unknown, items: unknown = [ITEM()]): void {
  api.fetchJSON.mockReset();
  api.fetchJSON.mockImplementation((_url: string, init?: RequestInit) => {
    if ((init?.method ?? "GET").toUpperCase() === "POST") {
      return write instanceof Error ? Promise.reject(write) : Promise.resolve(write);
    }
    return Promise.resolve(page(items));
  });
}

const posts = () =>
  api.fetchJSON.mock.calls.filter((call) => String((call[1] as RequestInit | undefined)?.method ?? "GET") === "POST");

const gets = () =>
  api.fetchJSON.mock.calls.filter((call) => String((call[1] as RequestInit | undefined)?.method ?? "GET") === "GET");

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
  await waitFor(() => document.querySelector("[data-testid='workflows-loading']") === null, "settled");
}

function row(index = 0): HTMLElement {
  return must(document.querySelectorAll<HTMLElement>("[data-testid='workflows-row']")[index], `row ${index}`);
}

async function click(el: Element | null): Promise<void> {
  await act(async () => {
    must(el as HTMLElement | null, "clickable").click();
  });
}

describe("workflows write", () => {
  beforeEach(() => {
    api.fetchJSON.mockReset();
    document.cookie = "console_csrf=csrf-test; path=/";
  });
  afterEach(() => {
    act(() => root?.unmount());
    root = null;
    document.body.replaceChildren();
    document.cookie = "console_csrf=; path=/; max-age=0";
  });

  it("offers 下线 on a writable online assistant and asks before writing", async () => {
    arm({});
    await render();
    const ask = row().querySelector("[data-testid='workflows-write-ask']");
    expect(ask?.textContent).toBe("下线");
    await click(ask);
    expect(mustText("workflows-write-confirm-ask", row())).toContain("确认下线「L4V22B3」？");
    expect(posts()).toHaveLength(0);
  });

  it("cancel closes the confirmation without writing", async () => {
    arm({});
    await render();
    await click(row().querySelector("[data-testid='workflows-write-ask']"));
    await click(row().querySelector("[data-testid='workflows-write-cancel']"));
    expect(row().querySelector("[data-testid='workflows-write-confirm-ask']")).toBeNull();
    expect(posts()).toHaveLength(0);
  });

  it("confirm posts once with the row target and reports the read-back", async () => {
    arm({
      flowId: "285e7a0d-1111-4c2b-9d8e-000000000001",
      flowType: 5,
      requestedStatus: 1,
      requestedLabel: "离线",
      status: 1,
      statusLabel: "离线",
      verified: true,
      verifyNote: null,
    });
    await render();
    const before = gets().length;
    await click(row().querySelector("[data-testid='workflows-write-ask']"));
    await click(row().querySelector("[data-testid='workflows-write-confirm']"));
    await waitFor(() => document.querySelector("[data-testid='workflows-write-note']") !== null, "note");

    const sent = posts();
    expect(sent).toHaveLength(1);
    expect(String(sent[0][0])).toBe("/agent-api/api/workflow-status");
    expect(JSON.parse(String((sent[0][1] as RequestInit).body))).toEqual({
      flowId: "285e7a0d-1111-4c2b-9d8e-000000000001",
      flowType: 5,
      status: "offline",
    });
    const headers = (sent[0][1] as RequestInit).headers as Record<string, string>;
    expect(headers["X-Console-CSRF"]).toBe("csrf-test");
    expect(headers["Idempotency-Key"]).toBeTruthy();

    const note = document.querySelector("[data-testid='workflows-write-note']");
    expect(note?.getAttribute("data-kind")).toBe("ok");
    const text = mustText("workflows-write-note-text");
    expect(text).toContain("已下线并回读一致");
    expect(text).toContain("「离线」");
    // 列表重读：失败或成功都要以清单为准，不是靠措辞。
    expect(gets().length).toBeGreaterThan(before);
  });

  it("reports an unconfirmed read-back instead of a success sentence", async () => {
    arm({
      flowId: "285e7a0d-1111-4c2b-9d8e-000000000001",
      flowType: 5,
      requestedStatus: 1,
      requestedLabel: "离线",
      status: 2,
      statusLabel: "在线",
      verified: false,
      verifyNote: "回读到 status=2（在线），与目标 1 不一致",
    });
    await render();
    await click(row().querySelector("[data-testid='workflows-write-ask']"));
    await click(row().querySelector("[data-testid='workflows-write-confirm']"));
    await waitFor(() => document.querySelector("[data-testid='workflows-write-note']") !== null, "note");

    const note = document.querySelector("[data-testid='workflows-write-note']");
    expect(note?.getAttribute("data-kind")).toBe("unverified");
    const text = mustText("workflows-write-note-text");
    expect(text).toContain("回读未确认");
    expect(text).toContain("与目标 1 不一致");
    expect(text).not.toContain("回读一致");
    expect(text).not.toContain("已下线");
  });

  it("shows the upstream refusal with its code and never claims success", async () => {
    arm(
      new ApiError("write refused", {
        status: 403,
        body: JSON.stringify({ code: "workflow.forbidden", message: "无权限" }),
        url: "/agent-api/api/workflow-status",
      }),
    );
    await render();
    await click(row().querySelector("[data-testid='workflows-write-ask']"));
    await click(row().querySelector("[data-testid='workflows-write-confirm']"));
    await waitFor(() => document.querySelector("[data-testid='workflows-write-note']") !== null, "note");

    const note = document.querySelector("[data-testid='workflows-write-note']");
    expect(note?.getAttribute("data-kind")).toBe("error");
    expect(mustText("workflows-write-note-text")).toContain("没有这条的上下线权限");
    expect(mustText("workflows-write-note-detail")).toContain("code=workflow.forbidden");
    const all = document.body.textContent ?? "";
    expect(all).not.toContain("已下线");
    expect(all).not.toContain("回读一致");
  });

  it("sends nothing when there is no write session (no CSRF cookie)", async () => {
    document.cookie = "console_csrf=; path=/; max-age=0";
    arm({});
    await render();
    await click(row().querySelector("[data-testid='workflows-write-ask']"));
    await click(row().querySelector("[data-testid='workflows-write-confirm']"));
    await waitFor(() => document.querySelector("[data-testid='workflows-write-note']") !== null, "note");
    expect(posts()).toHaveLength(0);
    expect(mustText("workflows-write-note-text")).toContain("需要登录后才能切换上下线");
  });

  it("renders the reason instead of a button on rows the upstream marks unwritable", async () => {
    arm({}, [ITEM({ write: false })]);
    await render();
    expect(row().querySelector("[data-testid='workflows-write-ask']")).toBeNull();
    expect(mustText("workflows-write-blocked", row())).toBe("平台标记这条不可写");
  });

  it("refuses hosted rows: no write port, no button", async () => {
    arm({}, [ITEM({ flowType: 35, flowTypeLabel: "托管", write: true })]);
    await render();
    expect(row().querySelector("[data-testid='workflows-write-ask']")).toBeNull();
    expect(mustText("workflows-write-blocked", row())).toBe("这类记录没有上下线写操作");
  });

  it("refuses rows whose status code cannot be read (no direction to guess)", async () => {
    arm({}, [ITEM({ status: 7, statusLabel: null })]);
    await render();
    expect(row().querySelector("[data-testid='workflows-write-ask']")).toBeNull();
    expect(mustText("workflows-write-blocked", row())).toContain("无法判断切换方向");
  });
});
