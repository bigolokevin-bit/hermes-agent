// @vitest-environment jsdom
// TaskCreateForm 契约（T-create）：提交必须走真端点
// POST /agent-api/api/tasks，带 Idempotency-Key 头（重试复用同键防双建）；
// 标题必填在前端拦截；指派同样必填（域侧 T1 缺 assignee 直接 400，派发器只认
// 已指派的任务），所以未选员工时提交按钮禁用且不发请求；
// 成功显示新编号短码并回调 onCreated；失败人话 + 可复制请求编号。
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { fetchJSON } = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON }));

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";

import { ApiError } from "@/lib/api-error";
import { pickOption } from "@/shell/selectHarness";
import { must, mustText } from "@/test/must";

import { TaskCreateForm } from "./TaskCreateForm";
import { ASSIGNEE_REQUIRED_COPY, ASSIGNEE_REQUIRED_HINT } from "./tasksBoard";

vi.mock("@nous-research/ui/ui/components/button", () => ({
  Button: ({
    children,
    ...rest
  }: React.PropsWithChildren<React.ButtonHTMLAttributes<HTMLButtonElement>>) => (
    <button {...rest}>{children}</button>
  ),
}));
vi.mock("@nous-research/ui/ui/components/card", () => ({
  Card: ({ children, ...rest }: React.PropsWithChildren<React.HTMLAttributes<HTMLDivElement>>) => (
    <div {...rest}>{children}</div>
  ),
  CardContent: ({
    children,
    ...rest
  }: React.PropsWithChildren<React.HTMLAttributes<HTMLDivElement>>) => (
    <div {...rest}>{children}</div>
  ),
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  // CSRF double-submit: give the session cookie unless a test clears it.
  document.cookie = "console_csrf=test-csrf-token; path=/";
});

afterEach(() => {
  root?.unmount();
  container.remove();
  document.body.innerHTML = "";
  document.cookie = "console_csrf=; path=/; max-age=0";
  fetchJSON.mockReset();
});

declare global {
  interface Window {
    IS_REACT_ACT_ENVIRONMENT?: boolean;
  }
}
window.IS_REACT_ACT_ENVIRONMENT = true;

function renderForm(nameMap: Record<string, string> = { emp_1a2b3c4d: "小鲤" }) {
  const onCreated = vi.fn();
  const onClose = vi.fn();
  root = createRoot(container);
  act(() => {
    root.render(
      <MemoryRouter>
        <TaskCreateForm nameMap={nameMap} onCreated={onCreated} onClose={onClose} />
      </MemoryRouter>,
    );
  });
  return { onCreated, onClose };
}

/** 建单的两项必填：标题 + 指派员工（域侧 T1 缺 assignee 直接 400）。 */
async function fillRequired(title: string) {
  setValue(
    container.querySelector<HTMLInputElement>('[data-testid="tsk4-create-title"]')!,
    title,
  );
  await pickOption("tsk4-create-assignee", "小鲤");
}

function setValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  act(() => {
    setter?.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

function submit() {
  const btn = container.querySelector<HTMLButtonElement>('[data-testid="tsk4-create-submit"]');
  if (!btn) throw new Error("submit button is missing");
  act(() => {
    btn.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

async function flush() {
  for (let i = 0; i < 4; i += 1) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

describe("TaskCreateForm (T-create)", () => {
  it("blocks empty titles client-side without hitting the endpoint", async () => {
    renderForm();
    expect(container.querySelector('[data-testid="tsk4-create-form"]')).not.toBeNull();
    // 指派已选（否则按钮本就禁用），只留标题为空——这条测的是标题必填。
    await pickOption("tsk4-create-assignee", "小鲤");
    submit();
    await flush();
    const alert = container.querySelector('[data-testid="tsk4-create-error"]');
    expect(alert?.textContent).toContain("标题是必填的");
    expect(fetchJSON).not.toHaveBeenCalled();
  });

  it("posts the contract body to /api/tasks with an idempotency key", async () => {
    fetchJSON.mockResolvedValue({ id: "tk_ABCDEF1234567890" });
    renderForm({ emp_1a2b3c4d: "小鲤" });
    setValue(
      container.querySelector<HTMLInputElement>('[data-testid="tsk4-create-title"]')!,
      "整理巡检报告",
    );
    await pickOption("tsk4-create-assignee", "小鲤");
    submit();
    await flush();

    expect(fetchJSON).toHaveBeenCalledTimes(1);
    const [url, init] = fetchJSON.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/agent-api/api/tasks");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers["content-type"]).toBe("application/json");
    expect(headers["Idempotency-Key"]).toBeTruthy();
    expect(headers["X-Console-CSRF"]).toBe("test-csrf-token");
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(body.title).toBe("整理巡检报告");
    expect(body.source).toEqual({ kind: "manual" });
    expect(body.assignee).toEqual({ type: "employee", id: "emp_1a2b3c4d" });
    expect(body).not.toHaveProperty("createdBy");
  });

  it("refuses to send the write without the session cookie", async () => {
    document.cookie = "console_csrf=; path=/; max-age=0";
    renderForm();
    await fillRequired("无会话写入");
    submit();
    await flush();
    expect(fetchJSON).not.toHaveBeenCalled();
    const err = container.querySelector('[data-testid="tsk4-create-error"]');
    expect(err?.textContent).toContain("需要登录后才能提交");
    expect(err?.textContent).toContain("请先登录");
  });

  it("maps a CSRF 403 to a plain sentence with a copyable request id", async () => {
    const { ApiError } = await import("@/lib/api-error");
    fetchJSON.mockRejectedValue(
      new ApiError("forbidden", {
        status: 403,
        body: '{"code":"console.csrf_token_mismatch","rid":"csrf-rid-77"}',
        url: "/agent-api/api/tasks",
      }),
    );
    renderForm();
    await fillRequired("过期会话写入");
    submit();
    await flush();
    const err = container.querySelector('[data-testid="tsk4-create-error"]');
    expect(err?.textContent).toContain("登录状态已过期，写入被拦下了。请重新登录后再试。");
    expect(err?.textContent).toContain("csrf-rid-77");
    expect(err?.textContent).not.toContain("console.csrf_token_mismatch");
    expect(container.querySelector('[data-testid="req-copy"]')).toBeTruthy();
  });

  it("shows the new id and opens its detail on success", async () => {
    fetchJSON.mockResolvedValue({ id: "tk_ABCDEF1234567890" });
    const { onCreated } = renderForm();
    await fillRequired("冒烟任务");
    submit();
    await flush();

    const ok = container.querySelector('[data-testid="tsk4-create-success"]');
    expect(ok?.textContent).toContain("任务已创建");
    expect(onCreated).toHaveBeenCalledWith("tk_ABCDEF1234567890");
    // 裸 id 只进 title，屏上是短码。
    const code = ok?.querySelector("code");
    expect(code?.getAttribute("title")).toBe("tk_ABCDEF1234567890");
    expect(code?.textContent).toBe("tk_ABC…7890");
    const clip = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: clip } });
    const copyBtn = ok?.querySelector<HTMLButtonElement>('[data-testid="tsk4-copy-new-id"]');
    expect(copyBtn).toBeTruthy();
    await act(async () => {
      copyBtn!.click();
    });
    expect(clip).toHaveBeenCalledWith("tk_ABCDEF1234567890");
  });

  it("honestly says so when the backend confirms without an id", async () => {
    fetchJSON.mockResolvedValue({ ok: true });
    const { onCreated } = renderForm();
    await fillRequired("无回传编号");
    submit();
    await flush();
    const ok = container.querySelector('[data-testid="tsk4-create-success"]');
    expect(ok?.textContent).toContain("没有回传任务编号");
    expect(onCreated).not.toHaveBeenCalled();
  });

  it("未选员工：提交按钮禁用、常显说明就位，点击也不发请求", async () => {
    renderForm();
    const btn = must(
      container.querySelector<HTMLButtonElement>('[data-testid="tsk4-create-submit"]'),
      "提交按钮",
    );
    // 只填标题不选员工：派发器不会认领没指派的任务，所以这条路根本不该发出去。
    setValue(
      container.querySelector<HTMLInputElement>('[data-testid="tsk4-create-title"]')!,
      "没人接的活",
    );
    expect(btn.disabled).toBe(true);
    expect(btn.getAttribute("title")).toBe(ASSIGNEE_REQUIRED_HINT);
    expect(mustText("tsk4-create-assignee-hint")).toBe(ASSIGNEE_REQUIRED_HINT);
    submit();
    await flush();
    expect(fetchJSON).toHaveBeenCalledTimes(0);
    // 选完员工就解禁，别把必填做成死按钮。
    await pickOption("tsk4-create-assignee", "小鲤");
    expect(btn.disabled).toBe(false);
  });

  it("仍被后台按缺指派打回：说「需要先指派员工」，不回落到泛化保存失败", async () => {
    fetchJSON.mockRejectedValue(
      new ApiError("bad request", {
        status: 400,
        body: '{"code":"request.invalid_body","message":"assignee is required"}',
        url: "/agent-api/api/tasks",
        requestId: "req-assignee-400",
      }),
    );
    renderForm();
    await fillRequired("并发里被改了指派");
    submit();
    await flush();
    const block = must(container.querySelector('[data-testid="tsk4-create-error"]'), "建单错误块");
    expect(block.textContent).toContain(ASSIGNEE_REQUIRED_COPY);
    expect(block.textContent).not.toContain("提交的内容后台没有接受");
    expect(block.textContent).not.toContain("assignee is required");
    expect(block.getAttribute("title")).toContain("request.invalid_body");
    expect(block.textContent).toContain("req-assignee-400");
  });

  it("shows a plain error with a copyable request id and reuses the key on retry", async () => {
    fetchJSON.mockRejectedValue(
      new ApiError("服务在处理时出了错。", {
        status: 500,
        body: "",
        url: "/agent-api/api/tasks",
        requestId: "req-77",
      }),
    );
    renderForm();
    await fillRequired("会失败的");
    submit(); // 第一次：失败但已带指派，验证错误块与请求编号。
    await flush();
    const alert = container.querySelector('[data-testid="tsk4-create-error"]');
    expect(alert?.textContent).toContain("任务没有创建成功");
    expect(alert?.textContent).toContain("req-77");
    expect(container.querySelector('[data-testid="req-copy"]')).not.toBeNull();

    submit(); // 失败重试：必须复用同一个幂等键，防双击双建。
    await flush();
    expect(fetchJSON).toHaveBeenCalledTimes(2);
    const key1 = (fetchJSON.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Record<string, string>;
    const key2 = (fetchJSON.mock.calls[1] as unknown as [string, RequestInit])[1].headers as Record<string, string>;
    expect(key2["Idempotency-Key"]).toBe(key1["Idempotency-Key"]);
  });
});
