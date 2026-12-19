// @vitest-environment jsdom
/**
 * RetentionModulePage — S10 双读 + 受门控写的诚实状态面 (ret4-*).
 *
 * The page reads BOTH /agent-api/api/audit-retention-policy and
 * /agent-api/api/audit-archives on mount; the policy answer drives the page
 * phase, the archives answer lives inside its own card. Writes go through
 * lib/gatedWrite (global fetch + console_csrf cookie): success re-reads both
 * routes, 405 latches 「本环境写口未开放」, 403/409 stay honest, and with no
 * session cookie nothing is sent at all.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-error";

import { ARCHIVES_PATH, POLICY_PATH } from "@/modules/audit/retention";

import RetentionModulePage from "./RetentionModulePage";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;

const policyStub = {
  hotDays: 90,
  archiveDays: 365,
  legalHold: false,
  configured: false,
  updatedAt: null,
  updatedBy: null,
};

const archivesStub = { items: [] as unknown[] };

function mockReads(policy: unknown, archives: unknown): void {
  api.fetchJSON.mockImplementation((path: string) => {
    if (path === POLICY_PATH) return Promise.resolve(policy);
    if (path === ARCHIVES_PATH) return Promise.resolve(archives);
    return Promise.reject(
      new ApiError("unexpected path", {
        status: 404,
        body: JSON.stringify({ code: "console.unknown_route" }),
        url: path,
      }),
    );
  });
}

function unknownRoute(path: string): ApiError {
  return new ApiError("missing route", {
    status: 404,
    body: JSON.stringify({ code: "console.unknown_route", message: "route not registered" }),
    url: path,
    requestId: "rid-404",
  });
}

function httpError(status: number, body: Record<string, unknown>, path: string): ApiError {
  return new ApiError("http failure", { status, body: JSON.stringify(body), url: path, requestId: `rid-${status}` });
}

function render(entry: string): void {
  root?.unmount();
  document.body.replaceChildren();
  const container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root?.render(
      <MemoryRouter initialEntries={[entry]}>
        <RetentionModulePage />
      </MemoryRouter>,
    );
  });
}

async function waitFor(cond: () => boolean, label: string): Promise<void> {
  const deadline = Date.now() + 3000;
  while (!cond()) {
    if (Date.now() > deadline) throw new Error(`timeout waiting for ${label}`);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }
}

function q(testId: string): Element | null {
  return document.querySelector(`[data-testid="${testId}"]`);
}

function countAll(prefix: string): number {
  return document.querySelectorAll(`[data-testid^="${prefix}"]`).length;
}

function text(): string {
  return document.body.textContent ?? "";
}

function type(input: Element | null, value: string): void {
  const el = input as HTMLInputElement | null;
  if (!el) throw new Error("input not found");
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
  act(() => {
    setter?.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function submit(formId: string): void {
  const form = document.querySelector(`form[data-testid="${formId}"]`);
  act(() => {
    form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}

function fetchReply(ok: boolean, status: number, body: Record<string, unknown>): void {
  vi.stubGlobal("fetch", vi.fn(async () => ({
    ok,
    status,
    text: async () => JSON.stringify(body),
    headers: { get: (name: string) => (name === "x-console-request-id" ? `rid-${status}` : null) },
  })));
}

beforeEach(() => {
  api.fetchJSON.mockReset();
  vi.unstubAllGlobals();
  document.cookie = "console_csrf=; Max-Age=0; path=/";
});

afterEach(() => {
  root?.unmount();
  root = null;
  document.body.replaceChildren();
});

describe("RetentionModulePage — 双读状态面", () => {
  it("configured:false 显示默认值 + 未配置标记，不冒充已保存策略", async () => {
    mockReads(policyStub, archivesStub);
    render("/system?tab=retention");
    await waitFor(() => q("ret4-policy") !== null, "policy card");
    expect(q("ret4-policy-unconfigured")).not.toBeNull();
    expect(q("ret4-policy-defaults-note")).not.toBeNull();
    expect(text()).toContain("审计保留策略已接入（服务默认值，尚未配置）");
    expect(text()).toContain("90 天");
    expect(text()).toContain("365 天");
    expect(q("ret4-archives-empty")).not.toBeNull();
  });

  it("configured:true 不显示未配置标记", async () => {
    mockReads({ ...policyStub, configured: true, updatedBy: "admin" }, archivesStub);
    render("/system?tab=retention");
    await waitFor(() => q("ret4-policy") !== null, "policy card");
    expect(q("ret4-policy-unconfigured")).toBeNull();
    expect(q("ret4-policy-defaults-note")).toBeNull();
    expect(text()).toContain("admin");
  });

  it("归档目录有行时渲染行与计数", async () => {
    mockReads(policyStub, {
      items: [
        {
          archiveId: "arc_demo",
          periodStart: "2026-01-01T00:00:00Z",
          periodEnd: "2026-01-02T00:00:00Z",
          rowCount: 2,
          fileSha256: "a".repeat(64),
          storageRef: "/tmp/arc_demo.jsonl.gz",
          createdAt: "2026-01-03T00:00:00Z",
          createdBy: "10001",
        },
      ],
    });
    render("/system?tab=retention");
    await waitFor(() => q("ret4-archive-list") !== null, "archive rows");
    expect(q("ret4-archive-id")?.textContent).toBe("arc_demo");
    expect(text()).toContain("2 行");
    expect(q("ret4-archives-empty")).toBeNull();
  });

  it("策略路由 404 unknown_route → 未接入面 + 诚实摘要，不拿 0 顶替", async () => {
    api.fetchJSON.mockImplementation((path: string) => Promise.reject(unknownRoute(path)));
    render("/system?tab=retention");
    await waitFor(() => q("ret4-unwired-areas") !== null, "unwired areas");
    expect(q("ret4-unwired-audit")).not.toBeNull();
    expect(q("ret4-unwired-runs")).not.toBeNull();
    expect(q("ret4-unwired-sessions")).not.toBeNull();
    expect(q("ret4-unwired-uploads")).not.toBeNull();
    expect(countAll("ret4-unwired-")).toBeGreaterThanOrEqual(4);
    expect(text()).toContain("审计保留策略平台未提供：这个环境没有可读的保留策略源");
    expect(q("ret4-policy")).toBeNull();
  });

  it("策略 403 → 一个统一的不可见面板，不泄露区域数据", async () => {
    api.fetchJSON.mockImplementation((path: string) =>
      Promise.reject(httpError(403, { code: "console.forbidden" }, path)),
    );
    render("/system?tab=retention");
    await waitFor(() => q("ret4-denied") !== null, "denied panel");
    expect(q("ret4-policy")).toBeNull();
    expect(text()).toContain("暂时看不到数据保留与清理");
  });

  it("策略 500 → 错误面板 + 重试真的再读一次", async () => {
    api.fetchJSON.mockImplementation((path: string) =>
      Promise.reject(httpError(500, { code: "console.internal" }, path)),
    );
    render("/system?tab=retention");
    await waitFor(() => q("ret4-error") !== null, "error panel");
    const before = api.fetchJSON.mock.calls.length;
    act(() => {
      (q("ret4-error-retry") as HTMLButtonElement | null)?.click();
    });
    await waitFor(() => api.fetchJSON.mock.calls.length > before, "retry re-read");
  });

  it("归档读口未接入时策略面照常，归档卡内联诚实未接入", async () => {
    api.fetchJSON.mockImplementation((path: string) => {
      if (path === POLICY_PATH) return Promise.resolve(policyStub);
      return Promise.reject(unknownRoute(path));
    });
    render("/system?tab=retention");
    await waitFor(() => q("ret4-archives-unwired") !== null, "archives unwired");
    expect(q("ret4-policy")).not.toBeNull();
    expect(q("ret4-archives-empty")).toBeNull();
    expect(text()).toContain("这个环境没有归档目录的数据源");
  });

  it("强制预览腿：state=loading 与 state=unwired 不发请求", async () => {
    render("/system?tab=retention&state=loading");
    expect(q("ret4-loading")).not.toBeNull();
    expect(api.fetchJSON).not.toHaveBeenCalled();
    render("/system?tab=retention&state=unwired");
    expect(q("ret4-unwired-areas")).not.toBeNull();
    expect(api.fetchJSON).not.toHaveBeenCalled();
  });
});

describe("RetentionModulePage — 受门控写", () => {
  it("保存策略成功 → 写状态 ok 并重读两条路由", async () => {
    document.cookie = "console_csrf=test-csrf-token";
    mockReads(policyStub, archivesStub);
    fetchReply(true, 200, { configured: true });
    render("/system?tab=retention");
    await waitFor(() => q("ret4-policy") !== null, "policy card");
    const before = api.fetchJSON.mock.calls.length;
    submit("ret4-policy-form");
    await waitFor(() => q("ret4-write-status")?.getAttribute("data-kind") === "ok", "write ok");
    expect(api.fetchJSON.mock.calls.length).toBeGreaterThanOrEqual(before + 2);
  });

  it("表单校验：热存天数非法时不发送", async () => {
    document.cookie = "console_csrf=test-csrf-token";
    mockReads(policyStub, archivesStub);
    fetchReply(true, 200, {});
    render("/system?tab=retention");
    await waitFor(() => q("ret4-policy-hot-input") !== null, "form seeded");
    type(q("ret4-policy-hot-input"), "0");
    submit("ret4-policy-form");
    await waitFor(() => q("ret4-policy-form-error") !== null, "validation error");
    expect(text()).toContain("热存天数要填 1 到 3650 之间的整数");
    expect(q("ret4-write-status")).toBeNull();
  });

  it("405 → 只读闩：横幅 + 表单禁用，不报告成功", async () => {
    document.cookie = "console_csrf=test-csrf-token";
    mockReads(policyStub, archivesStub);
    fetchReply(false, 405, { code: "console.read_only", message: "写入口未开放" });
    render("/system?tab=retention");
    await waitFor(() => q("ret4-policy") !== null, "policy card");
    submit("ret4-policy-form");
    await waitFor(() => q("ret4-write-readonly") !== null, "readonly banner");
    expect(q("ret4-write-status")?.getAttribute("data-kind")).toBe("readonly");
    expect((q("ret4-policy-save") as HTMLButtonElement | null)?.disabled).toBe(true);
    expect((q("ret4-archive-save") as HTMLButtonElement | null)?.disabled).toBe(true);
    expect(text()).toContain("本环境的写操作未开放");
  });

  it("403 → forbidden 诚实文案 + 服务原文", async () => {
    document.cookie = "console_csrf=test-csrf-token";
    mockReads(policyStub, archivesStub);
    fetchReply(false, 403, { code: "console.forbidden", message: "需要 audit.manage" });
    render("/system?tab=retention");
    await waitFor(() => q("ret4-policy") !== null, "policy card");
    submit("ret4-policy-form");
    await waitFor(() => q("ret4-write-status") !== null, "write status");
    expect(q("ret4-write-status")?.getAttribute("data-kind")).toBe("forbidden");
    expect(q("ret4-write-message")?.textContent).toContain("需要 audit.manage");
    expect(q("ret4-write-readonly")).toBeNull();
  });

  it("409 → conflict 法务保留文案", async () => {
    document.cookie = "console_csrf=test-csrf-token";
    mockReads(policyStub, archivesStub);
    fetchReply(false, 409, { code: "audit.legal_hold", message: "legal hold active" });
    render("/system?tab=retention");
    await waitFor(() => q("ret4-policy") !== null, "policy card");
    submit("ret4-archive-form");
    await waitFor(() => q("ret4-write-status")?.getAttribute("data-kind") === "conflict", "conflict");
    expect(text()).toContain("法务保留");
  });

  it("无会话 cookie → no_session，fetch 一次都不发", async () => {
    mockReads(policyStub, archivesStub);
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render("/system?tab=retention");
    await waitFor(() => q("ret4-policy") !== null, "policy card");
    submit("ret4-policy-form");
    await waitFor(() => q("ret4-write-status")?.getAttribute("data-kind") === "no_session", "no session");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(text()).toContain("需要登录后才能提交");
  });

  it("生成归档成功 → ok 并重读", async () => {
    document.cookie = "console_csrf=test-csrf-token";
    mockReads(policyStub, { items: [] });
    fetchReply(true, 201, { archiveId: "arc_new" });
    render("/system?tab=retention");
    await waitFor(() => q("ret4-archive-form") !== null, "archive form");
    submit("ret4-archive-form");
    await waitFor(() => q("ret4-write-status")?.getAttribute("data-kind") === "ok", "archive ok");
    expect(text()).toContain("归档已生成");
  });
});