// @vitest-environment jsdom
/**
 * 侧栏「模型路由」卡的读数（modelRoute）：
 * ① `/api/model/info` 的形状 → 卡片状态（有 provider / 只有模型名 / 没回传）；
 * ② 上下文窗口只认接口给的数，缺了写 `—`，不拿默认值填；
 * ③ 钩子走同一个读口，读失败如实报状态与原因，不预填一个模型；
 * ④ 员工编号映射不出档案名时不发请求（unmapped）。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/api", () => ({ fetchJSON: vi.fn() }));
import { fetchJSON } from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import { failureCopy } from "@/components/console/failureCopy";
import {
  MODEL_ROUTE_EMPTY,
  MODEL_ROUTE_UNMAPPED,
  modelRouteLabel,
  modelRouteOf,
  useModelRoute,
} from "@/modules/employee-detail/modelRoute";

describe("modelRouteOf — /api/model/info 回包 → 卡片状态", () => {
  it("有 provider：主值写 provider/model，上下文窗口取 effective_context_length", () => {
    const route = modelRouteOf({
      model: "qwen3.8-flash",
      provider: "alibaba-token-plan-cn",
      auto_context_length: 900,
      config_context_length: 0,
      effective_context_length: 1000000,
    });
    expect(route.phase).toBe("ready");
    expect(modelRouteLabel(route)).toBe("alibaba-token-plan-cn/qwen3.8-flash");
    expect(route.phase === "ready" ? route.contextTokens : null).toBe(1000000);
  });

  it("只有模型名：原样写模型名，不补 provider", () => {
    const route = modelRouteOf({ model: "qwen3.8-flash" });
    expect(modelRouteLabel(route)).toBe("qwen3.8-flash");
  });

  it("上下文窗口按 effective → auto → config 回退；都不是正数就 null（不填默认值）", () => {
    const auto = modelRouteOf({ model: "m", auto_context_length: 4096, config_context_length: 8192 });
    expect(auto.phase === "ready" ? auto.contextTokens : null).toBe(4096);
    const configOnly = modelRouteOf({ model: "m", config_context_length: 8192 });
    expect(configOnly.phase === "ready" ? configOnly.contextTokens : null).toBe(8192);
    const none = modelRouteOf({ model: "m", effective_context_length: 0, auto_context_length: -1 });
    expect(none.phase === "ready" ? none.contextTokens : null).toBe(null);
  });

  it("没有 model（或形状不认识）就是「没回传」，不猜一个默认模型", () => {
    for (const body of [{}, null, [], { model: "   " }, { provider: "x" }]) {
      const route = modelRouteOf(body);
      expect(route.phase).toBe("empty");
      expect(route.reason).toBe(MODEL_ROUTE_EMPTY);
      expect(modelRouteLabel(route)).toBe("");
    }
  });
});

describe("useModelRoute — 侧栏卡读同一读口", () => {
  let container: HTMLDivElement;
  let root: Root;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

  function Probe({ employeeId }: { employeeId: string }) {
    const route = useModelRoute(employeeId);
    return (
      <div data-testid="probe">
        {route.phase}|{modelRouteLabel(route)}|{route.phase === "ready" ? String(route.contextTokens) : ""}|
        {route.reason ?? ""}
      </div>
    );
  }

  async function settle() {
    await act(async () => {
      await Promise.resolve();
    });
    await act(async () => {
      await Promise.resolve();
    });
  }

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.mocked(fetchJSON).mockReset();
  });

  it("读到了：主值与上下文窗口上屏，且打的是该档案的读口", async () => {
    vi.mocked(fetchJSON).mockResolvedValue({ model: "qwen3.8-flash", provider: "alibaba-token-plan-cn", effective_context_length: 1000000 } as never);
    act(() => root.render(<Probe employeeId="emp_86A81CE8FF6F42E187BCF2B540" />));
    await settle();
    expect(container.textContent).toContain("ready|alibaba-token-plan-cn/qwen3.8-flash|1000000|");
    expect(vi.mocked(fetchJSON).mock.calls[0][0]).toBe("/api/model/info?profile=emp-86a81ce8");
  });

  it("读失败：状态是 failed，原因带上游码与话，不预填模型", async () => {
    vi.mocked(fetchJSON).mockRejectedValue(new ApiError("profile not found", { status: 404, body: "{}", url: "/api/model/info" }));
    act(() => root.render(<Probe employeeId="emp_86A81CE8FF6F42E187BCF2B540" />));
    await settle();
    expect(container.textContent).toContain("failed|");
    expect(container.textContent).toContain(failureCopy("read_failed").headline);
    expect(container.textContent).toContain("404 · profile not found");
  });

  it("回包没有模型：empty + 固定原因，不发第二个请求", async () => {
    vi.mocked(fetchJSON).mockResolvedValue({} as never);
    act(() => root.render(<Probe employeeId="emp_86A81CE8FF6F42E187BCF2B540" />));
    await settle();
    expect(container.textContent).toContain(`empty|||${MODEL_ROUTE_EMPTY}`);
    expect(vi.mocked(fetchJSON)).toHaveBeenCalledTimes(1);
  });

  it("映射不出档案名：unmapped，不发请求", async () => {
    act(() => root.render(<Probe employeeId="" />));
    await settle();
    expect(container.textContent).toContain(`unmapped|||${MODEL_ROUTE_UNMAPPED}`);
    expect(vi.mocked(fetchJSON)).not.toHaveBeenCalled();
  });
});
