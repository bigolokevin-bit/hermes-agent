// @vitest-environment jsdom
// console-release-surface 3.0：上线前检查改为服务端权威——五项必过检查直接渲染
// GET /agent-api/api/release/overview 的 checks[]（pass/fail/unknown 三态）；
// unknown 同样阻断发布、不得显示成通过；本地预检规则退役，不做补偿/降级合并。
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-error";
import { must } from "@/test/must";

const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: api.fetchJSON }));

import { ApprovalsPendingModulePage } from "@/modules/approvals/ApprovalsPendingModulePage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const EMP = "emp_AAA111";
const ENTRY = `/approvals?tab=pending&view=release&employeeId=${EMP}`;

let root: Root | null = null;

const q = (id: string) => document.querySelector(`[data-testid="${id}"]`);
const text = (id: string) => (must(q(id), id).textContent ?? "").trim();
const attr = (id: string, name: string) => q(id)?.getAttribute(name) ?? null;

async function render(): Promise<void> {
  await act(async () => {
    root?.unmount();
  });
  document.body.replaceChildren();
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const page: ReactNode = <ApprovalsPendingModulePage />;
  await act(async () => {
    root?.render(<MemoryRouter initialEntries={[ENTRY]}>{page}</MemoryRouter>);
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

/** 服务端实测形状：五项必过检查 version/model/channel/access/budget。 */
function checks(overrides: Record<string, { state: string; detail?: string }> = {}): unknown[] {
  const base: Record<string, { state: string; detail: string }> = {
    version: { state: "pass", detail: "当前版本 v2" },
    model: { state: "pass", detail: "路由可读" },
    channel: { state: "pass", detail: "已绑定飞书" },
    access: { state: "pass", detail: "边界有效" },
    budget: { state: "pass", detail: "预算有效" },
  };
  for (const [key, patch] of Object.entries(overrides)) {
    base[key] = { state: patch.state, detail: patch.detail ?? "" };
  }
  return Object.entries(base).map(([key, value]) => ({
    key,
    label: `${key} 检查`,
    state: value.state,
    detail: value.detail,
  }));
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
    checks: checks(),
    targets: [],
    ...overrides,
  };
}

function serveOverview(overview: Record<string, unknown>): void {
  api.fetchJSON.mockImplementation(async (raw: unknown) => {
    const url = String(raw ?? "");
    if (url === "/agent-api/api/release/overview") return overview;
    return { items: [], nextCursor: null };
  });
}

beforeEach(() => {
  api.fetchJSON.mockReset();
});

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  root = null;
  document.body.replaceChildren();
});

describe("3.0 服务端权威检查", () => {
  it("五项必过检查逐项渲染：pass/fail/unknown 三态徽章与 detail 都来自服务端", async () => {
    serveOverview({
      employees: [employee({ checks: checks({ model: { state: "fail", detail: "主模型路由不可读" } }) })],
      releases: { state: "ok", items: [] },
      asOf: "2026-12-16T02:51:04Z",
    });
    await render();
    for (const key of ["version", "model", "channel", "access", "budget"]) {
      expect(q(`apr5-release-check-${EMP}-${key}`)).not.toBeNull();
    }
    expect(attr(`apr5-release-check-${EMP}-version`, "data-check")).toBe("pass");
    expect(text(`apr5-release-check-state-${EMP}-version`)).toBe("通过");
    expect(attr(`apr5-release-check-${EMP}-model`, "data-check")).toBe("fail");
    expect(text(`apr5-release-check-state-${EMP}-model`)).toBe("未通过");
    expect(text(`apr5-release-check-detail-${EMP}-model`)).toBe("主模型路由不可读");
    // 有 fail ⇒ 结论必须说会被拒绝，不得说「都已通过」。
    expect(text(`apr5-release-checks-verdict-${EMP}`)).toContain("会被服务端拒绝");
    expect(text(`apr5-release-checks-verdict-${EMP}`)).not.toContain("都已通过");
    // 本地预检规则退役：结论只认服务端 checks，不再出现旧本地规则的「工位」判据
    //（employee-versions/effective-config 的读口属回滚面板的另一条腿，与此无关）。
    expect(text(`apr5-release-checks-verdict-${EMP}`)).not.toContain("工位");
  });

  it("unknown 阻断且显示为「未能确认」：不冒充通过，结论写明会阻断上线", async () => {
    serveOverview({
      employees: [employee({ checks: checks({ channel: { state: "unknown", detail: "渠道读口超时" } }) })],
      releases: { state: "ok", items: [] },
      asOf: "2026-12-16T02:51:04Z",
    });
    await render();
    expect(attr(`apr5-release-check-${EMP}-channel`, "data-check")).toBe("unknown");
    expect(text(`apr5-release-check-state-${EMP}-channel`)).toBe("未能确认");
    expect(text(`apr5-release-check-state-${EMP}-channel`)).not.toContain("通过");
    const verdict = text(`apr5-release-checks-verdict-${EMP}`);
    expect(verdict).toContain("未能确认");
    expect(verdict).toContain("阻断");
    expect(verdict).not.toContain("都已通过");
  });

  it("全 pass ⇒ 结论写「服务端仍会复验」，不写「本地已保证」", async () => {
    serveOverview({
      employees: [employee({ lifecycleState: "onboarding" })],
      releases: { state: "ok", items: [] },
      asOf: "2026-12-16T02:51:04Z",
    });
    await render();
    expect(text(`apr5-release-checks-verdict-${EMP}`)).toContain("服务端仍会复验");
  });

  it("服务端没回检查项 ⇒ 不拿「没有检查」当作「通过」", async () => {
    serveOverview({
      employees: [employee({ checks: [] })],
      releases: { state: "ok", items: [] },
      asOf: "2026-12-16T02:51:04Z",
    });
    await render();
    const verdict = text(`apr5-release-checks-verdict-${EMP}`);
    expect(verdict).toContain("没有检查");
    expect(verdict).not.toContain("都已通过");
  });

  it("overview 读失败（502）⇒ 失败态如实展示，不渲染空检查冒充通过", async () => {
    api.fetchJSON.mockImplementation(async (raw: unknown) => {
      const url = String(raw ?? "");
      if (url === "/agent-api/api/release/overview") {
        throw new ApiError("网关没能连上后端服务。", {
          status: 502,
          body: JSON.stringify({ code: "console.upstream_unavailable", message: "upstream 503" }),
          url,
          requestId: "req-rel-502",
        });
      }
      return { items: [], nextCursor: null };
    });
    await render();
    expect(q("apr5-release-overview-fail")).not.toBeNull();
    expect(attr("apr5-release-overview-fail", "data-fail-kind")).toBe("error");
    expect(q(`apr5-release-check-${EMP}-version`)).toBeNull();
    expect(q("apr5-release-checks-verdict")).toBeNull();
  });

  it("overview 401 ⇒ 登录态失败句，不冒充空数据", async () => {
    api.fetchJSON.mockImplementation(async (raw: unknown) => {
      const url = String(raw ?? "");
      if (url === "/agent-api/api/release/overview") {
        throw new ApiError("重新登录后回到这个页面，即可继续查看。", { status: 401, body: "", url });
      }
      return { items: [], nextCursor: null };
    });
    await render();
    expect(attr("apr5-release-overview-fail", "data-fail-kind")).toBe("login");
    expect(text("apr5-release-overview-fail")).toContain("需重新登录");
  });

  it("overview 回包缺 employees 形 ⇒ 空员工如实提示；releases 缺形按读不到降级", async () => {
    api.fetchJSON.mockImplementation(async (raw: unknown) => {
      const url = String(raw ?? "");
      if (url === "/agent-api/api/release/overview") return { items: [], nextCursor: null };
      return { items: [], nextCursor: null };
    });
    await render();
    expect(q("apr5-release-overview-empty")).not.toBeNull();
    // 员工卡不渲染（没有员工行），也就没有假装出来的检查项。
    expect(q(`apr5-release-emp-${EMP}`)).toBeNull();
  });

  it("overview 回包根本不是对象 ⇒ 落失败态，不渲染半套页面", async () => {
    api.fetchJSON.mockImplementation(async (raw: unknown) => {
      const url = String(raw ?? "");
      if (url === "/agent-api/api/release/overview") return "not-a-json-object";
      return { items: [], nextCursor: null };
    });
    await render();
    expect(q("apr5-release-overview-fail")).not.toBeNull();
    expect(text("apr5-release-overview-fail")).toContain("接口返回里没有可解析的发布面数据");
    expect(q("apr5-release-overview-empty")).toBeNull();
  });

  it("加载中 ⇒ 加载态 testid 在屏，不提前渲染结论", async () => {
    api.fetchJSON.mockImplementation(() => new Promise(() => {}) as Promise<unknown>);
    await render();
    expect(q("apr5-release-overview-loading")).not.toBeNull();
    expect(q("apr5-release-overview-fail")).toBeNull();
  });
});