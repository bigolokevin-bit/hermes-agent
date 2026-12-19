// @vitest-environment jsdom
// console-release-surface 3.0：发布写口 POST /agent-api/api/release/publish——
// 写门三头（x-console-write / X-Console-CSRF / Idempotency-Key）+ 唯一幂等键；
// 成功重读发布面；precheck_failed 展示 failures 不显示已上线；publish_partial /
// write_unverified 如实分支；audit.recorded=false 不假装已审计；不可发布态禁用说明。
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-error";
import { must } from "@/test/must";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

import { ApprovalsPendingModulePage } from "@/modules/approvals/ApprovalsPendingModulePage";
import { RELEASE_OVERVIEW_URL, RELEASE_PUBLISH_URL } from "@/modules/approvals/ReleaseSurface";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const EMP = "emp_AAA111";
const ENTRY = `/approvals?tab=pending&view=release&employeeId=${EMP}`;

let root: Root | null = null;

const q = (id: string) => document.querySelector(`[data-testid="${id}"]`);
const text = (id: string) => (must(q(id), id).textContent ?? "").trim();

async function render(entry: string = ENTRY): Promise<void> {
  await act(async () => {
    root?.unmount();
  });
  document.body.replaceChildren();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const page: ReactNode = <ApprovalsPendingModulePage />;
  await act(async () => {
    root?.render(<MemoryRouter initialEntries={[entry]}>{page}</MemoryRouter>);
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

async function click(id: string): Promise<void> {
  const el = q(id) as HTMLElement | null;
  expect(el).not.toBeNull();
  await act(async () => {
    el?.click();
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

// Oracle P1-③：「发布上线」先过 ConfirmDialog，确认后才发 POST。
function dialog(): HTMLElement | null {
  return document.querySelector('[role="dialog"]');
}

async function confirmPublish(): Promise<void> {
  expect(dialog(), "发布确认框应打开").not.toBeNull();
  const btn = dialog()?.querySelector("[data-confirm]") as HTMLElement | null;
  expect(btn, "确认框应有确认按钮").not.toBeNull();
  await act(async () => {
    btn?.click();
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

async function cancelPublish(): Promise<void> {
  expect(dialog(), "发布确认框应打开").not.toBeNull();
  const btn = [...(dialog()?.querySelectorAll("button") ?? [])].find(
    (button) => !button.hasAttribute("data-confirm"),
  ) as HTMLElement | undefined;
  expect(btn, "确认框应有取消按钮").not.toBeNull();
  await act(async () => {
    btn?.click();
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

function employee(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    employeeId: EMP,
    name: "王芳",
    title: "值班",
    lifecycleState: "draft",
    published: false,
    currentVersionId: "empv_2",
    currentVersionNo: 2,
    checks: [],
    targets: [],
    ...overrides,
  };
}

function serve(employees: Record<string, unknown>[], post?: (init?: RequestInit) => Promise<unknown> | unknown): void {
  api.fetchJSON.mockImplementation(async (raw: unknown, init?: RequestInit) => {
    const url = String(raw ?? "");
    if (url === RELEASE_PUBLISH_URL && init?.method === "POST") {
      if (!post) {
        return {
          ok: true,
          employeeId: EMP,
          lifecycleState: "active",
          previousLifecycleState: "draft",
          targets: [],
          checks: [],
          audit: { recorded: true, eventId: "evt_9" },
        };
      }
      return await post(init);
    }
    if (url === RELEASE_OVERVIEW_URL) {
      return { employees, releases: { state: "ok", items: [] }, asOf: "2026-12-16T02:51:04Z" };
    }
    return { items: [], nextCursor: null };
  });
}

function publishCalls(): Array<{ url: string; init?: RequestInit }> {
  return api.fetchJSON.mock.calls
    .map((call) => ({ url: String(call[0] ?? ""), init: call[1] as RequestInit | undefined }))
    .filter((call) => call.url === RELEASE_PUBLISH_URL && call.init?.method === "POST");
}

function overviewCalls(): number {
  return api.fetchJSON.mock.calls.filter((call) => String(call[0] ?? "") === RELEASE_OVERVIEW_URL).length;
}

function apiFailure(status: number, body: Record<string, unknown>, requestId?: string): ApiError {
  return new ApiError(String(body.message ?? "failed"), {
    status,
    body: JSON.stringify(body),
    url: RELEASE_PUBLISH_URL,
    requestId,
  });
}

beforeEach(() => {
  document.cookie = "console_csrf=csrf-test; path=/";
  api.fetchJSON.mockReset();
});

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  root = null;
  document.body.replaceChildren();
  document.cookie = "console_csrf=; path=/; max-age=0";
});

describe("3.0 发布写口请求形制", () => {
  it("POST 带写门三头 + 唯一幂等键 + credentials include + {employeeId} 体", async () => {
    serve([employee()]);
    await render();
    await click(`apr5-release-publish-${EMP}`);
    await confirmPublish();
    expect(publishCalls()).toHaveLength(1);
    const init = publishCalls()[0].init;
    const headers = (init?.headers ?? {}) as Record<string, string>;
    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers["x-console-write"], "显式写入意图").toBe("1");
    expect(headers["Idempotency-Key"], "幂等键唯一形制").toMatch(/^release-publish-\d+-\d+$/);
    expect(headers["X-Console-CSRF"], "CSRF 双提交").toBe("csrf-test");
    expect(init?.credentials).toBe("include");
    expect(JSON.parse(String(init?.body))).toEqual({ employeeId: EMP });
  });

  it("连发两次 ⇒ 幂等键不同（同毫秒双击不撞键）", async () => {
    serve([employee()]);
    await render();
    await click(`apr5-release-publish-${EMP}`);
    await confirmPublish();
    await click(`apr5-release-publish-${EMP}`);
    await confirmPublish();
    const calls = publishCalls();
    expect(calls).toHaveLength(2);
    const keys = calls.map((call) => ((call.init?.headers ?? {}) as Record<string, string>)["Idempotency-Key"]);
    expect(keys[0]).toMatch(/^release-publish-/);
    expect(keys[1]).not.toBe(keys[0]);
  });

  it("无 CSRF cookie ⇒ 不发送写请求，如实落「需要登录后才能提交」", async () => {
    document.cookie = "console_csrf=; path=/; max-age=0";
    serve([employee()]);
    await render();
    await click(`apr5-release-publish-${EMP}`);
    await confirmPublish();
    expect(publishCalls()).toHaveLength(0);
    expect(text(`apr5-release-publish-error-line-${EMP}`)).toBe("需要登录后才能提交。");
  });
});

describe("3.0 发布结局如实渲染", () => {
  it("成功 ⇒ 已上线票面 + 审计已记录，且重读发布面（不乐观改屏）", async () => {
    serve([employee()]);
    await render();
    const before = overviewCalls();
    await click(`apr5-release-publish-${EMP}`);
    await confirmPublish();
    expect(text(`apr5-release-publish-success-line-${EMP}`)).toContain("已上线");
    expect(text(`apr5-release-publish-success-line-${EMP}`)).toContain("草稿 → 在岗");
    expect(text(`apr5-release-publish-audit-ok-${EMP}`)).toContain("evt_9");
    expect(q(`apr5-release-publish-audit-fail-${EMP}`)).toBeNull();
    expect(overviewCalls()).toBe(before + 1);
  });

  it("audit.recorded=false ⇒ 如实提示审计上报失败及原因，不假装已审计", async () => {
    serve([employee()], () => ({
      ok: true,
      employeeId: EMP,
      lifecycleState: "active",
      previousLifecycleState: "draft",
      audit: { recorded: false, reason: "审计队列不可达" },
    }));
    await render();
    await click(`apr5-release-publish-${EMP}`);
    await confirmPublish();
    expect(text(`apr5-release-publish-audit-fail-${EMP}`)).toContain("审计上报失败");
    expect(text(`apr5-release-publish-audit-fail-${EMP}`)).toContain("审计队列不可达");
    expect(text(`apr5-release-publish-audit-fail-${EMP}`)).toContain("不假装已审计");
    expect(q(`apr5-release-publish-audit-ok-${EMP}`)).toBeNull();
  });

  it("audit 段缺失 ⇒ 写「没有回传审计结果」，不假装已审计", async () => {
    serve([employee()], () => ({
      ok: true,
      employeeId: EMP,
      lifecycleState: "active",
      previousLifecycleState: "draft",
    }));
    await render();
    await click(`apr5-release-publish-${EMP}`);
    await confirmPublish();
    expect(text(`apr5-release-publish-audit-unknown-${EMP}`)).toContain("没有回传审计结果");
    expect(q(`apr5-release-publish-audit-ok-${EMP}`)).toBeNull();
    expect(q(`apr5-release-publish-audit-fail-${EMP}`)).toBeNull();
  });

  it("409 precheck_failed ⇒ 展示 failures 三态，绝不显示已上线", async () => {
    serve([employee()], () =>
      Promise.reject(
        apiFailure(409, {
          code: "release.precheck_failed",
          message: "必过检查未全通过",
          failures: [
            { key: "model", label: "主模型路由可读", state: "fail", detail: "路由不可读" },
            { key: "budget", label: "预算有效", state: "unknown", detail: "" },
          ],
          checks: [],
          employeeId: EMP,
        }, "req-pre-1"),
      ),
    );
    await render();
    await click(`apr5-release-publish-${EMP}`);
    await confirmPublish();
    expect(q(`apr5-release-publish-success-${EMP}`)).toBeNull();
    expect(text(`apr5-release-publish-failures-line-${EMP}`)).toContain("没有上线");
    expect(text(`apr5-release-publish-failure-state-${EMP}-model`)).toBe("未通过");
    expect(text(`apr5-release-publish-failure-detail-${EMP}-model`)).toBe("路由不可读");
    expect(text(`apr5-release-publish-failure-state-${EMP}-budget`)).toBe("未能确认");
    expect(text(`apr5-release-publish-failures-${EMP}`)).toContain("release.precheck_failed");
    expect(text(`apr5-release-publish-failures-${EMP}`)).toContain("req-pre-1");
    // 检查未过不改服务端状态：不重读、不重发。
    expect(publishCalls()).toHaveLength(1);
  });

  it("409 publish_partial ⇒ 如实写「已进入待上岗但正式上线未通过」，并重读发布面", async () => {
    serve([employee()], () =>
      Promise.reject(
        apiFailure(409, {
          code: "release.publish_partial",
          message: "上游发布失败",
          lifecycleState: "onboarding",
          upstreamStatus: 502,
        }, "req-part-1"),
      ),
    );
    await render();
    const before = overviewCalls();
    await click(`apr5-release-publish-${EMP}`);
    await confirmPublish();
    expect(text(`apr5-release-publish-partial-line-${EMP}`)).toContain("待上岗");
    expect(text(`apr5-release-publish-partial-line-${EMP}`)).toContain("没有上线");
    expect(text(`apr5-release-publish-partial-msg-${EMP}`)).toBe("上游发布失败");
    expect(text(`apr5-release-publish-partial-${EMP}`)).toContain("平台状态 502");
    expect(q(`apr5-release-publish-success-${EMP}`)).toBeNull();
    expect(overviewCalls()).toBe(before + 1);
  });

  it("502 write_unverified ⇒ 上线后回读未确认，展示观察到的生命周期", async () => {
    serve([employee()], () =>
      Promise.reject(
        apiFailure(502, {
          code: "release.write_unverified",
          message: "发布后回读超时",
          observedLifecycleState: "draft",
        }, "req-unv-1"),
      ),
    );
    await render();
    const before = overviewCalls();
    await click(`apr5-release-publish-${EMP}`);
    await confirmPublish();
    expect(text(`apr5-release-publish-unverified-line-${EMP}`)).toContain("回读未确认");
    expect(text(`apr5-release-publish-unverified-observed-${EMP}`)).toContain("草稿");
    expect(text(`apr5-release-publish-unverified-${EMP}`)).toContain("req-unv-1");
    expect(q(`apr5-release-publish-success-${EMP}`)).toBeNull();
    expect(overviewCalls()).toBe(before + 1);
  });

  it("认不出的失败码 ⇒ 简洁中文 + code + rid，不上大段工程句", async () => {
    serve([employee()], () =>
      Promise.reject(apiFailure(502, { code: "console.upstream_unavailable", message: "上游 503" }, "req-up-1")),
    );
    await render();
    await click(`apr5-release-publish-${EMP}`);
    await confirmPublish();
    expect(text(`apr5-release-publish-error-line-${EMP}`)).toBe("上游 503");
    expect(text(`apr5-release-publish-error-${EMP}`)).toContain("console.upstream_unavailable");
    expect(text(`apr5-release-publish-error-${EMP}`)).toContain("req-up-1");
  });

  it("请求中 ⇒ 按钮禁用并写「正在提交发布请求」", async () => {
    let resolvePublish: ((value: unknown) => void) | null = null;
    const gate = new Promise<unknown>((resolve) => {
      resolvePublish = resolve;
    });
    serve([employee()], () => gate);
    await render();
    const button = q(`apr5-release-publish-${EMP}`) as HTMLButtonElement | null;
    expect(button).not.toBeNull();
    expect(button?.disabled).toBe(false);
    await act(async () => {
      button?.click();
    });
    await confirmPublish();
    expect(button?.disabled).toBe(true);
    expect(text(`apr5-release-publish-pending-${EMP}`)).toContain("正在提交发布请求");
    await act(async () => {
      resolvePublish?.({
        ok: true,
        employeeId: EMP,
        lifecycleState: "active",
        previousLifecycleState: "draft",
        audit: { recorded: true },
      });
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(button?.disabled).toBe(false);
    expect(text(`apr5-release-publish-success-line-${EMP}`)).toContain("已上线");
  });
});

describe("3.0 发布按钮的可点性（按服务端状态）", () => {
  it("published / active / offboarding / archived / 读不出的生命周期 ⇒ 禁用并给说明", async () => {
    const rows = [
      { id: "emp_PUB001", overrides: { published: true, lifecycleState: "active" }, note: "已上线" },
      { id: "emp_ACT001", overrides: { published: false, lifecycleState: "active" }, note: "没有生效目标" },
      { id: "emp_OFF001", overrides: { published: false, lifecycleState: "offboarding" }, note: "离职中" },
      { id: "emp_ARC001", overrides: { published: false, lifecycleState: "archived" }, note: "已归档" },
      { id: "emp_UNK001", overrides: { published: false, lifecycleState: "" }, note: "不猜能否发布" },
    ];
    api.fetchJSON.mockImplementation(async (raw: unknown) => {
      const url = String(raw ?? "");
      if (url === RELEASE_OVERVIEW_URL) {
        return {
          employees: rows.map((row) => ({
            employeeId: row.id,
            name: row.id,
            title: "",
            currentVersionId: null,
            currentVersionNo: null,
            checks: [],
            targets: [],
            ...row.overrides,
          })),
          releases: { state: "ok", items: [] },
          asOf: null,
        };
      }
      return { items: [], nextCursor: null };
    });
    await render("/approvals?tab=pending&view=release");
    for (const row of rows) {
      const button = q(`apr5-release-publish-${row.id}`) as HTMLButtonElement | null;
      expect(button, `${row.id} 应有发布按钮`).not.toBeNull();
      expect(button?.disabled, `${row.id} 应禁用`).toBe(true);
      expect(text(`apr5-release-publish-note-${row.id}`)).toContain(row.note);
    }
  });

  it("draft / onboarding / paused ⇒ 可点；员工卡与根容器沿用 min-w-0/max-w-full（375 不横溢）", async () => {
    serve([
      employee({ employeeId: "emp_D00001", lifecycleState: "draft" }),
      employee({ employeeId: "emp_O00001", lifecycleState: "onboarding" }),
      employee({ employeeId: "emp_P00001", lifecycleState: "paused" }),
    ]);
    await render("/approvals?tab=pending&view=release");
    for (const id of ["emp_D00001", "emp_O00001", "emp_P00001"]) {
      const button = q(`apr5-release-publish-${id}`) as HTMLButtonElement | null;
      expect(button?.disabled, `${id} 应可点`).toBe(false);
      expect(q(`apr5-release-publish-note-${id}`)).toBeNull();
    }
    const rootEl = q("apr5-release-surface");
    expect(rootEl?.className).toContain("min-w-0");
    expect(rootEl?.className).toContain("max-w-full");
    const card = q("apr5-release-emp-emp_D00001");
    expect(card?.className).toContain("min-w-0");
    expect(card?.className).toContain("max-w-full");
  });
});

describe("3.1 发布确认门（Oracle P1-③）", () => {
  it("点「发布上线」只开确认框，不发写请求；取消则什么都不发", async () => {
    serve([employee()]);
    await render();
    await click(`apr5-release-publish-${EMP}`);
    const dlg = dialog();
    expect(dlg, "确认框应打开").not.toBeNull();
    expect(dlg?.textContent).toContain("王芳");
    expect(dlg?.textContent).toContain("确认后才发出发布请求");
    expect(publishCalls(), "未确认前不发 POST").toHaveLength(0);
    await cancelPublish();
    expect(dialog()).toBeNull();
    expect(publishCalls()).toHaveLength(0);
  });

  it("Escape 取消发布确认，不发写请求", async () => {
    serve([employee()]);
    await render();
    await click(`apr5-release-publish-${EMP}`);
    expect(dialog()).not.toBeNull();
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(dialog()).toBeNull();
    expect(publishCalls()).toHaveLength(0);
  });

  it("确认后恰好发一次 POST，确认框关闭", async () => {
    serve([employee()]);
    await render();
    await click(`apr5-release-publish-${EMP}`);
    await confirmPublish();
    expect(dialog()).toBeNull();
    expect(publishCalls()).toHaveLength(1);
  });
});