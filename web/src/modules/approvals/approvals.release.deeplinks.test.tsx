// @vitest-environment jsdom
// console-release-surface 1.2：深链两种形制（hash `#/approvals?...` 与 pathname `/approvals?...`）
// 必须落到同一上线面。历史上深链空白就是栽在只验了 pathname，hash 那条仍落上游默认页。
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

import { ApprovalsPendingModulePage } from "@/modules/approvals/ApprovalsPendingModulePage";
import { resolveHashTarget } from "@/shell/bridge";
import { must } from "@/test/must";

const AUTH = new Set([
  "/", "/sessions", "/files", "/analytics", "/models", "/logs", "/cron",
  "/skills", "/plugins", "/mcp", "/pairing", "/channels", "/webhooks",
  "/system", "/profiles", "/profiles/new", "/config", "/env", "/docs",
  "/employees", "/employees/:employeeId", "/approvals", "/runs",
]);

const HASH_FORM = "#/approvals?tab=pending&view=release";
const PATH_FORM = "/approvals?tab=pending&view=release";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let requests: string[] = [];

async function render(entry: string, page: ReactNode): Promise<void> {
  await act(async () => {
    root?.unmount();
  });
  document.body.replaceChildren();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<MemoryRouter initialEntries={[entry]}>{page}</MemoryRouter>);
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

const q = (id: string) => document.querySelector(`[data-testid="${id}"]`);

beforeEach(() => {
  requests = [];
  api.fetchJSON.mockReset();
  api.fetchJSON.mockImplementation(async (url: string) => {
    requests.push(url);
    return { items: [], nextCursor: null };
  });
});

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  root = null;
  document.body.replaceChildren();
});

/** 三条件（总控口径）：①上线面在 ②待处理卡不在 ③无失败兜底渲染 */
function expectReleaseSurface(): void {
  expect(q("apr5-release-surface")).not.toBeNull();
  expect(q("apr5-page-pending")).toBeNull();
  expect(document.querySelector('[data-testid="apr5-release-surface"] [role="alert"]')).toBeNull();
  expect(document.querySelector(".knw5-error")).toBeNull();
  // wave-4F：发布面有一枚来源状态标签，未接线时它是「未接」而不是报错块。
  expect(q("apr5-release-source-chip")).not.toBeNull();
}

describe("console-release-surface 1.2：深链两种形制同一上线面", () => {
  it("hash 形制经 route 表解析到与 pathname 形制相同的落点", () => {
    const viaHash = resolveHashTarget(HASH_FORM, AUTH);
    const viaPath = resolveHashTarget(PATH_FORM, AUTH);
    expect(`${viaHash.pathname}${viaHash.search}`).toBe(`${viaPath.pathname}${viaPath.search}`);
    expect(viaHash.pathname).toBe("/approvals");
    expect(new URLSearchParams(viaHash.search).get("view")).toBe("release");
    expect(new URLSearchParams(viaHash.search).get("tab")).toBe("pending");
  });

  it("hash 形制渲染上线面（不是待处理队列）", async () => {
    const t = resolveHashTarget(HASH_FORM, AUTH);
    await render(`${t.pathname}${t.search}`, <ApprovalsPendingModulePage />);
    expectReleaseSurface();
    expect((must(q("apr5-release-title"), "文本节点").textContent).trim()).toBe("对外上线");
  });

  it("pathname 形制渲染上线面（同一判据）", async () => {
    await render(PATH_FORM, <ApprovalsPendingModulePage />);
    expectReleaseSurface();
  });

  it("两种形制都不靠失败兜底：只发页面既有审批读口 + 服务端发布面读口，且没有任何错误态渲染", async () => {
    // 页面既有读口（与「待处理」同源）+ 3.0 起上线面读服务端权威发布面
    // （GET /agent-api/api/release/overview）。2.2 时这里还是按员工扫审计口，
    // 3.0 起审计扫描退役，employees 台账读口也随 usePrecheck/useEmployees 一起退役。
    const EXISTING = new Set([
      "/agent-api/api/approvals?status=pending&limit=50&withTotal=1",
      "/agent-api/api/approval-stats",
      "/agent-api/api/approvals?limit=50",
      "/agent-api/api/release/overview",
    ]);
    const hashTarget = resolveHashTarget(HASH_FORM, AUTH);
    for (const entry of [PATH_FORM, `${hashTarget.pathname}${hashTarget.search}`]) {
      requests = [];
      await render(entry, <ApprovalsPendingModulePage />);
      expect(requests.every((url) => EXISTING.has(url))).toBe(true);
      expect(requests.length).toBe(EXISTING.size);
      expectReleaseSurface();
    }
  });
});
