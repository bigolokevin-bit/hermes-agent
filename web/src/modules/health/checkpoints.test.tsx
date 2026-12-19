// @vitest-environment jsdom
/**
 * checkpoints — 健康页「检查点」格的读口（`/api/ops/checkpoints`）。
 *
 * 钉测的是本拍修掉的那句假话：这格此前恒为「—」，口径行还说「检查点要列表接口」，
 * 而 dashboard 的 `/rollback` 影子库一直有读口（会话数 + 占用字节）。红线三条：
 * 1. 读到就上屏真实会话数与占用；
 * 2. **真零**（sessions: []，total_bytes: 0）是读数，不是缺值——不许再落回「缺值」名册；
 * 3. 读失败才是缺值：值回「—」，原因进悬停（走 failureCopy，不自写中文句）。
 *
 * 2026-12-04 第二拍补记：同一张页面顶部四格里的「更新」格也接了读口
 * （`versionCheck.ts` → `/api/hermes/update/check`），用的是同一套 mount 装置，
 * 所以它那几条页面级断言也留在这里；纯函数部分在 `versionCheck.test.ts`。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const api = vi.hoisted(() => ({ fetchJSON: vi.fn() }));
vi.mock("@/lib/api", () => ({ fetchJSON: (...args: unknown[]) => api.fetchJSON(...args) }));
vi.mock("@nous-research/ui", () => ({
  Badge: ({ children, tone, ...props }: React.HTMLAttributes<HTMLSpanElement> & { tone?: string }) => {
    void tone;
    return <span {...props}>{children}</span>;
  },
  Button: ({ children, outlined, size, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { outlined?: boolean; size?: string }) => {
    void outlined;
    void size;
    return <button {...props}>{children}</button>;
  },
  Card: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  CardContent: ({ children, ...props }: React.HTMLAttributes<HTMLDivElement>) => <div {...props}>{children}</div>,
}));
import { HealthPage } from "./HealthPage";
import { resetSourceMatrix } from "./sourceReads";
import { CHECKPOINTS_PATH, checkpointFailure, readCheckpointKpi } from "./checkpoints";
import { UPDATE_CHECK_PATH } from "./versionCheck";
import { ApiError } from "@/lib/api-error";
import { must } from "@/test/must";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LEGS = {
  health: { ok: true, asOf: "2026-11-19T06:00:00Z", sources: [{ id: "svc-a", name: "控制台服务", status: "ok", version: "4.2.1" }] },
  console: { status: "healthy", asOf: "2026-11-19T06:00:00Z" },
  runtime: { status: "healthy", asOf: "2026-11-19T06:00:00Z" },
  domain: { items: [], asOf: "2026-11-19T06:00:00Z" },
};

/** `/api/hermes/update/check` 的现网回包形状（2026-12-04 实测，dirty 构建号带 `+`）。 */
const UP_TO_DATE = {
  install_method: "git",
  current_version: "0.23.1+3472.g8592dac.dirty",
  behind: 0,
  update_available: false,
  can_apply: true,
  update_command: "hermes update",
  message: "You're on the latest version.",
};

function json(payload: unknown, status = 200): Response {
  return new Response(typeof payload === "string" ? payload : JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json", "x-console-request-id": "req-cp-1" },
  });
}

describe("readCheckpointKpi — 严格读，缺一段就是 bad_shape", () => {
  it("会话数与占用都齐：原样读成数字", () => {
    const kpi = readCheckpointKpi({ sessions: [{ session: "a", files: 2, bytes: 10 }], total_bytes: 12_582_912 });
    expect(kpi.sessions).toBe(1);
    expect(kpi.sizeMb).toBe(12);
    expect(kpi.gap).toBeNull();
  });

  it("真零是真读数：空库不算缺值", () => {
    const kpi = readCheckpointKpi({ sessions: [], total_bytes: 0 });
    expect(kpi.sessions).toBe(0);
    expect(kpi.sizeMb).toBe(0);
    expect(kpi.gap).toBeNull();
  });

  it("少 total_bytes / sessions 不是数组 / 负数：一律 gap 非空且值为 null", () => {
    for (const payload of [
      { sessions: [] },
      { total_bytes: 0 },
      { sessions: "3", total_bytes: 0 },
      { sessions: [], total_bytes: -1 },
      { sessions: [], total_bytes: "12" },
      null,
      [],
    ]) {
      const kpi = readCheckpointKpi(payload);
      expect(kpi.sessions, JSON.stringify(payload)).toBeNull();
      expect(kpi.sizeMb).toBeNull();
      expect(kpi.gap, JSON.stringify(payload)).not.toBeNull();
    }
  });
});

describe("checkpoints 页面集成 — 格子读的是真读口", () => {
  let container: HTMLDivElement;
  let root: Root;
  const cpFetch = vi.fn();

  beforeEach(() => {
    resetSourceMatrix();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    api.fetchJSON.mockReset();
    api.fetchJSON.mockImplementation(async (url: unknown) => {
      const at = String(url);
      if (at.includes("/api/health")) return LEGS.health;
      if (at.includes("/__health-probe__")) return LEGS.console;
      if (at.includes("/api/hermes-summary")) return LEGS.runtime;
      if (at.includes("/api/skills")) return LEGS.domain;
      return {};
    });
    cpFetch.mockReset();
    cpFetch.mockImplementation(async (url: unknown) => {
      const at = String(url);
      if (at === CHECKPOINTS_PATH) return json({ sessions: [], total_bytes: 0 });
      if (at === UPDATE_CHECK_PATH) return json(UP_TO_DATE);
      return json({ code: "console.unknown_route" }, 404);
    });
    vi.stubGlobal("fetch", cpFetch);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  function q<T extends HTMLElement = HTMLElement>(testid: string): T | null {
    return container.querySelector<T>(`[data-testid='${testid}']`);
  }

  async function mount(): Promise<void> {
    await act(async () => {
      root.render(<HealthPage />);
    });
    for (let i = 0; i < 200 && q("hlt5-kpi-checkpoint")?.textContent === "—"; i += 1) {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
      });
    }
  }

  it("有会话：格子上屏「N 个会话」＋占用，口径行不再点名检查点", async () => {
    cpFetch.mockImplementation(async (url: unknown) =>
      String(url) === CHECKPOINTS_PATH
        ? json({ sessions: [{ session: "a", files: 2, bytes: 1 }, { session: "b", files: 1, bytes: 2 }], total_bytes: 12_582_912 })
        : json(UP_TO_DATE),
    );
    await mount();
    expect(cpFetch.mock.calls.map((call) => String(call[0]))).toContain(CHECKPOINTS_PATH);
    expect(must(q("hlt5-kpi-checkpoint"), "检查点格").textContent).toBe("2 个会话");
    expect(must(q("hlt5-kpi-checkpoint"), "检查点格").parentElement?.textContent).toContain("占用 12 MB");
    expect(must(q("hlt5-caliber"), "口径行").textContent).not.toContain("检查点");
  });

  it("真零：写「0 个会话」而不是缺值", async () => {
    await mount();
    expect(must(q("hlt5-kpi-checkpoint"), "检查点格").textContent).toBe("0 个会话");
    expect(must(q("hlt5-caliber"), "口径行").textContent).not.toContain("检查点");
  });

  it("更新格读 /api/hermes/update/check：已是最新就写「已是最新」＋本机版本，口径行不点名更新", async () => {
    await mount();
    expect(cpFetch.mock.calls.map((call) => String(call[0]))).toContain(UPDATE_CHECK_PATH);
    expect(must(q("hlt5-kpi-update"), "更新格").textContent).toBe("已是最新");
    expect(must(q("hlt5-kpi-update"), "更新格").parentElement?.textContent).toContain("本机 0.23.1");
    const gap = must(container.querySelector(".hlt5-caliber-gap"), "缺值悬停");
    expect(gap.textContent ?? "", "缺值名册里不该有更新").not.toContain("更新");
  });

  it("更新格在落后时就写「有新版本」＋落后几个提交", async () => {
    cpFetch.mockImplementation(async (url: unknown) =>
      String(url) === CHECKPOINTS_PATH
        ? json({ sessions: [], total_bytes: 0 })
        : json({ ...UP_TO_DATE, behind: 3, update_available: true }),
    );
    await mount();
    expect(must(q("hlt5-kpi-update"), "更新格").textContent).toBe("有新版本");
    expect(must(q("hlt5-kpi-update"), "更新格").parentElement?.textContent).toContain("落后 3 个提交");
  });

  it("更新读失败：值回「—」，口径行点名更新", async () => {
    cpFetch.mockImplementation(async (url: unknown) =>
      String(url) === CHECKPOINTS_PATH
        ? json({ sessions: [], total_bytes: 0 })
        : json({ detail: "boom" }, 503),
    );
    await mount();
    expect(must(q("hlt5-kpi-update"), "更新格").textContent).toBe("—");
    expect(must(q("hlt5-caliber"), "口径行").textContent).toContain("更新");
  });

  it("读失败：值回「—」，口径行点名检查点，真因进悬停（不提「未接入」）", async () => {
    cpFetch.mockImplementation(async () => json({ detail: "boom" }, 500));
    await mount();
    expect(must(q("hlt5-kpi-checkpoint"), "检查点格").textContent).toBe("—");
    expect(must(q("hlt5-caliber"), "口径行").textContent).toContain("检查点");
    const gap = must(container.querySelector(".hlt5-caliber-gap"), "缺值悬停");
    expect(gap.getAttribute("title") ?? "").toContain("检查点格没有值");
    expect(gap.getAttribute("title") ?? "").toContain("HTTP 500");
  });

  it("假 200 的 HTML：也算读不到，不冒充「0 个会话」", async () => {
    cpFetch.mockImplementation(async () => new Response("<html><body>gateway</body></html>", {
      status: 200,
      headers: { "content-type": "text/html" },
    }));
    await mount();
    expect(must(q("hlt5-kpi-checkpoint"), "检查点格").textContent).toBe("—");
    expect(must(q("hlt5-caliber"), "口径行").textContent).toContain("检查点");
  });

  it("预览态不发检查点请求", async () => {
    window.history.replaceState({}, "", "/system?tab=health&state=empty");
    await act(async () => {
      root.render(<HealthPage />);
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(cpFetch.mock.calls, "预览态不发起检查点读取").toHaveLength(0);
    window.history.replaceState({}, "", "/system?tab=health");
  });
});

describe("checkpointFailure — 失败话术只走公共表", () => {
  it("status 0（没连上）说超时族，不说「未接入」", () => {
    const gap = checkpointFailure(new ApiError("x", { status: 0, body: "", url: CHECKPOINTS_PATH })).gap ?? "";
    expect(gap).toContain("控制台暂时没有回应");
    expect(gap).not.toContain("平台未提供");
  });

  it("HTTP 失败说读失败族，状态码与请求编号只进括号", () => {
    const gap = checkpointFailure(
      new ApiError("x", { status: 502, body: "", url: CHECKPOINTS_PATH, requestId: "req-9" }),
    ).gap ?? "";
    expect(gap).toContain("这次没能读取这项数据");
    expect(gap).toContain("HTTP 502");
    expect(gap).toContain("req-9");
  });

  it("非 ApiError 也说读失败，不冒成「接入缺失」", () => {
    const kpi = checkpointFailure(new Error("boom"));
    expect(kpi.sessions).toBeNull();
    expect(kpi.sizeMb).toBeNull();
    expect(kpi.gap ?? "").toContain("这次没能读取这项数据");
    expect(kpi.gap ?? "").not.toContain("平台未提供");
  });
});
