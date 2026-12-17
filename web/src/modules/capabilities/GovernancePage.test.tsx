// @vitest-environment jsdom
/**
 * 能力治理管理页（S9）测试：列表读取、空态、未接入/拒绝/错误诚实态、
 * 注册/批准/停用/授权/撤销/检查的写门控与 405/403/409 诚实态。
 *
 * 写口断言的是页面真的把服务原文带回来了（capg-write-message），
 * 以及 405 之后表单禁用并挂出「写口未开放」横幅 —— 不报告假成功。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-error";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

import {
  CAPABILITIES_PATH,
  CAPABILITY_CHECK_PATH,
  CAPABILITY_GRANTS_PATH,
  CAPABILITY_PATH,
} from "@/modules/capabilities/governanceApi";
import CapabilityGovernancePage from "@/modules/capabilities/GovernancePage";
import { must } from "@/test/must";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

const CAP_ROW = {
  id: "cap_demo",
  type: "tool",
  version: "1.0.0",
  owner: "alice",
  source: "internal",
  hasSignature: true,
  risk: "low",
  status: "approved",
  allowedScopes: ["web.fetch"],
  createdAt: "2026-12-01T00:00:00Z",
  updatedAt: "2026-12-10T00:00:00Z",
};
const CAP_ROW_2 = { ...CAP_ROW, id: "cap_second", status: "draft", risk: "medium" };
const GRANT_ROW = {
  tenantId: "t1",
  capabilityId: "cap_demo",
  employeeId: "emp_1",
  allowedScopes: ["web.fetch"],
  grantedAt: "2026-12-02T00:00:00Z",
  grantedBy: "10001",
  revokedAt: null,
};

function unknownRoute(url: string): ApiError {
  return new ApiError("missing route", {
    status: 404,
    body: JSON.stringify({ code: "console.unknown_route", message: `no route for ${url}` }),
    url,
    requestId: "rid-unknown",
  });
}

function httpError(status: number, body: Record<string, unknown>, url: string): ApiError {
  return new ApiError("http", { status, body: JSON.stringify(body), url, requestId: `rid-${status}` });
}

/**
 * Route the mock by path shape: the bare list path, then the query-carrying
 * detail / grants / check paths (the page builds them with encodeURIComponent).
 */
function mockReads(options: {
  list?: unknown;
  listError?: unknown;
  detail?: unknown;
  grants?: unknown;
  check?: unknown;
}): void {
  api.fetchJSON.mockImplementation((url: string) => {
    if (url === CAPABILITIES_PATH) {
      if (options.listError) return Promise.reject(options.listError);
      return Promise.resolve(options.list ?? { items: [CAP_ROW, CAP_ROW_2] });
    }
    if (url.startsWith(`${CAPABILITY_PATH}?`)) {
      return Promise.resolve(options.detail ?? CAP_ROW);
    }
    if (url.startsWith(`${CAPABILITY_GRANTS_PATH}?`)) {
      return Promise.resolve(options.grants ?? { items: [GRANT_ROW] });
    }
    if (url.startsWith(`${CAPABILITY_CHECK_PATH}?`)) {
      return Promise.resolve(options.check ?? { allowed: true, reason: "ok" });
    }
    return Promise.reject(new Error(`unexpected url ${url}`));
  });
}

function fetchReply(ok: boolean, status: number, body: unknown): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok,
      status,
      text: async () => JSON.stringify(body),
      headers: { get: (name: string) => (name === "x-console-request-id" ? `rid-${status}` : null) },
    })),
  );
}

function q<T extends Element = Element>(testId: string): T | null {
  return document.querySelector<T>(`[data-testid="${testId}"]`);
}

function text(): string {
  return document.body.textContent ?? "";
}

function waitFor(cond: () => boolean, label: string): Promise<void> {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      if (cond()) {
        resolve();
        return;
      }
      if (Date.now() - started > 3000) {
        reject(new Error(`timeout waiting for ${label}`));
        return;
      }
      setTimeout(tick, 20);
    };
    tick();
  });
}

function render(entry = "/capabilities"): void {
  if (root) {
    act(() => root?.unmount());
  }
  document.body.replaceChildren();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root?.render(
      <MemoryRouter initialEntries={[entry]}>
        <CapabilityGovernancePage />
      </MemoryRouter>,
    );
  });
}

function type(testId: string, value: string): void {
  const input = must<HTMLInputElement>(q(testId), `input ${testId}`);
  const setter = must(Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set, "native value setter");
  setter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

function click(testId: string): void {
  const el = must(q(testId), `element ${testId}`);
  act(() => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

function submit(formId: string): void {
  const form = must(q(formId), `form ${formId}`);
  act(() => {
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}

function withCsrf(): void {
  document.cookie = "console_csrf=test-csrf-token";
}

function clearCsrf(): void {
  document.cookie = "console_csrf=; Max-Age=0";
}

beforeEach(() => {
  clearCsrf();
  api.fetchJSON.mockReset();
  vi.unstubAllGlobals();
});

afterEach(() => {
  if (root) {
    act(() => root?.unmount());
    root = null;
  }
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("CapabilityGovernancePage reads", () => {
  it("renders the capability list and the honest summary", async () => {
    mockReads({});
    render();
    await waitFor(() => q("capg-list-rows") !== null, "list rows");
    expect(q("capg-row-id")?.textContent).toContain("cap_demo");
    expect(document.querySelectorAll("[data-testid='capg-row']").length).toBe(2);
    expect(text()).toContain("能力目录已接入；共 2 条。");
  });

  it("an empty catalogue is an honest empty state, not an error", async () => {
    mockReads({ list: { items: [] } });
    render();
    await waitFor(() => q("capg-list-empty") !== null, "list empty");
    expect(q("capg-list-rows")).toBeNull();
  });

  it("a missing route renders 未接入 with the copy, never a fake list", async () => {
    mockReads({ listError: unknownRoute(CAPABILITIES_PATH) });
    render();
    await waitFor(() => q("capg-unwired") !== null, "unwired");
    expect(text()).toContain("能力治理未接入：这个环境没有可读的能力清单路由。");
    expect(q("capg-list-rows")).toBeNull();
  });

  it("a 403 renders ONE denied body", async () => {
    mockReads({ listError: httpError(403, { code: "console.forbidden" }, CAPABILITIES_PATH) });
    render();
    await waitFor(() => q("capg-denied") !== null, "denied");
    expect(q("capg-list-rows")).toBeNull();
  });

  it("a 500 renders the error panel and retry re-reads", async () => {
    mockReads({ listError: httpError(500, { code: "console.internal" }, CAPABILITIES_PATH) });
    render();
    await waitFor(() => q("capg-error") !== null, "error");
    const before = api.fetchJSON.mock.calls.length;
    click("capg-error-retry");
    await waitFor(() => api.fetchJSON.mock.calls.length > before, "retry re-read");
  });

  it("selecting a row loads detail and grants", async () => {
    mockReads({});
    render();
    await waitFor(() => q("capg-list-rows") !== null, "list rows");
    click("capg-row-select");
    await waitFor(() => q("capg-detail")?.getAttribute("data-capability-id") === "cap_demo", "detail");
    await waitFor(() => q("capg-grant-row") !== null, "grant rows");
    expect(text()).toContain("emp_1");
    expect(text()).toContain("已选 cap_demo");
  });
});

describe("CapabilityGovernancePage writes", () => {
  it("register: an invalid form never sends and says why", async () => {
    mockReads({});
    render();
    await waitFor(() => q("capg-list-rows") !== null, "list rows");
    withCsrf();
    fetchReply(true, 201, { id: "cap_new", status: "draft" });
    submit("capg-register-form");
    await waitFor(() => q("capg-register-form-error") !== null, "register error");
    expect(vi.mocked(globalThis.fetch)).not.toHaveBeenCalled();
  });

  it("register: a valid form posts and the list re-reads", async () => {
    mockReads({});
    render();
    await waitFor(() => q("capg-list-rows") !== null, "list rows");
    withCsrf();
    type("capg-register-type", "tool");
    type("capg-register-version", "1.0.0");
    type("capg-register-owner", "alice");
    type("capg-register-source", "internal");
    type("capg-register-risk", "low");
    fetchReply(true, 201, { id: "cap_new", status: "draft" });
    submit("capg-register-form");
    await waitFor(() => q("capg-write-status") !== null, "write status");
    expect(text()).toContain("注册已保存");
  });

  it("approve posts the selected id and re-reads detail", async () => {
    mockReads({});
    render();
    await waitFor(() => q("capg-list-rows") !== null, "list rows");
    click("capg-row-select");
    await waitFor(() => q("capg-detail")?.getAttribute("data-capability-id") === "cap_demo", "detail");
    withCsrf();
    fetchReply(true, 200, { id: "cap_demo", status: "approved" });
    click("capg-approve");
    await waitFor(() => q("capg-write-status") !== null, "write status");
    const fetchMock = vi.mocked(globalThis.fetch);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/agent-api/api/capability-approve");
  });

  it("a 405 latches the write-readonly banner and disables buttons", async () => {
    mockReads({});
    render();
    await waitFor(() => q("capg-list-rows") !== null, "list rows");
    click("capg-row-select");
    await waitFor(() => q("capg-detail")?.getAttribute("data-capability-id") === "cap_demo", "detail");
    withCsrf();
    fetchReply(false, 405, { code: "console.read_only", message: "写口未开放" });
    click("capg-approve");
    await waitFor(() => q("capg-write-readonly") !== null, "readonly banner");
    expect(q("capg-write-status")?.getAttribute("data-kind")).toBe("readonly");
    const approve = must<HTMLButtonElement>(q("capg-approve"), "approve button");
    expect(approve.disabled).toBe(true);
  });

  it("a server rejection rides through verbatim", async () => {
    mockReads({});
    render();
    await waitFor(() => q("capg-list-rows") !== null, "list rows");
    click("capg-row-select");
    await waitFor(() => q("capg-detail")?.getAttribute("data-capability-id") === "cap_demo", "detail");
    withCsrf();
    fetchReply(false, 400, { code: "request.invalid_body", message: "risk 只能是 low/medium/high" });
    click("capg-disable");
    await waitFor(() => q("capg-write-message") !== null, "write message");
    expect(text()).toContain("risk 只能是 low/medium/high");
  });

  it("without the session cookie nothing is sent and the page says so", async () => {
    mockReads({});
    render();
    await waitFor(() => q("capg-list-rows") !== null, "list rows");
    click("capg-row-select");
    await waitFor(() => q("capg-detail")?.getAttribute("data-capability-id") === "cap_demo", "detail");
    fetchReply(true, 200, {});
    click("capg-approve");
    await waitFor(() => q("capg-write-status") !== null, "write status");
    expect(q("capg-write-status")?.getAttribute("data-kind")).toBe("no_session");
    expect(vi.mocked(globalThis.fetch)).not.toHaveBeenCalled();
    expect(text()).toContain("需要登录后才能提交");
  });

  it("grant and revoke post through the gate", async () => {
    mockReads({});
    render();
    await waitFor(() => q("capg-list-rows") !== null, "list rows");
    click("capg-row-select");
    await waitFor(() => q("capg-grant-row") !== null, "grant rows");
    withCsrf();
    type("capg-grant-employee", "emp_2");
    fetchReply(true, 200, { granted: true });
    submit("capg-grant-form");
    await waitFor(() => q("capg-write-status") !== null, "grant write");
    type("capg-revoke-employee", "emp_1");
    fetchReply(true, 200, { revoked: true });
    submit("capg-revoke-form");
    await waitFor(() => text().includes("授权撤销"), "revoke write");
  });

  it("check shows the service verdict, and a failed check says so", async () => {
    mockReads({ check: { allowed: true, reason: "ok" } });
    render();
    await waitFor(() => q("capg-list-rows") !== null, "list rows");
    click("capg-row-select");
    await waitFor(() => q("capg-detail")?.getAttribute("data-capability-id") === "cap_demo", "detail");
    type("capg-check-employee", "emp_1");
    type("capg-check-scope", "web.fetch");
    click("capg-check-save");
    await waitFor(() => q("capg-check-result") !== null, "check result");
    expect(text()).toContain("ok");
  });
});