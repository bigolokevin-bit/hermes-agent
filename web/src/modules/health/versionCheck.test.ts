/**
 * versionCheck — 健康页「更新」格的读口（`/api/hermes/update/check`）。
 *
 * 钉测的是同源那句假话：这格此前恒为「—」，`KPI_GAP.update` 还说「上游没有可用的
 * 更新读口」，而 `hermes_cli/web_routers/actions.py:289` 的 GET 一直回
 * `{update_available, behind, current_version, can_apply}`。三条红线：
 * 1. 读到就上屏：最新 → 「已是最新」，落后 → 「有新版本」＋落后几个提交；
 * 2. 上游给的是构建号（`0.23.1+3472.g8592dac.dirty`），屏上只写到版本号，构建后缀只进悬停；
 * 3. 读失败才是缺值：走 failureCopy，不自写中文句，也不把失败说成「未接入」。
 */
import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api-error";
import { EMPTY_UPDATE, UPDATE_CHECK_PATH, readUpdateKpi, updateFailure } from "./versionCheck";

const UP_TO_DATE = {
  install_method: "git",
  current_version: "0.23.1+3472.g8592dac.dirty",
  behind: 0,
  update_available: false,
  can_apply: true,
  update_command: "hermes update",
  message: "You're on the latest version.",
};

describe("readUpdateKpi — 严格读，缺一段就是 bad_shape", () => {
  it("已是最新：available=false、behind=0，版本号去掉构建后缀", () => {
    const kpi = readUpdateKpi(UP_TO_DATE);
    expect(kpi.available).toBe(false);
    expect(kpi.behind).toBe(0);
    expect(kpi.current).toBe("0.23.1");
    expect(kpi.canApply).toBe(true);
    expect(kpi.gap).toBeNull();
  });

  it("有新版本：available=true、behind 原样", () => {
    const kpi = readUpdateKpi({ ...UP_TO_DATE, behind: 3, update_available: true });
    expect(kpi.available).toBe(true);
    expect(kpi.behind).toBe(3);
    expect(kpi.gap).toBeNull();
  });

  it("缺字段 / 类型不对 / 负数：一律 gap 非空且值为 null", () => {
    for (const payload of [
      { ...UP_TO_DATE, update_available: undefined },
      { ...UP_TO_DATE, update_available: "false" },
      { ...UP_TO_DATE, behind: undefined },
      { ...UP_TO_DATE, behind: -1 },
      { ...UP_TO_DATE, current_version: "" },
      { ...UP_TO_DATE, current_version: 42 },
      null,
      [],
      "ok",
    ]) {
      const kpi = readUpdateKpi(payload);
      expect(kpi.available, JSON.stringify(payload)).toBeNull();
      expect(kpi.behind).toBeNull();
      expect(kpi.current).toBeNull();
      expect(kpi.gap, JSON.stringify(payload)).not.toBeNull();
    }
  });

  it("空形状（没读到）不编数字", () => {
    expect(EMPTY_UPDATE.available).toBeNull();
    expect(EMPTY_UPDATE.gap).toBeNull();
  });
});

describe("updateFailure — 失败话术只走公共表", () => {
  it("status 0（没连上）说超时族，不说「未接入」", () => {
    const gap = updateFailure(new ApiError("x", { status: 0, body: "", url: UPDATE_CHECK_PATH })).gap ?? "";
    expect(gap).toContain("控制台暂时没有回应");
    expect(gap).not.toContain("平台未提供");
  });

  it("HTTP 失败说读失败族，状态码与请求编号只进括号", () => {
    const gap = updateFailure(
      new ApiError("x", { status: 503, body: "", url: UPDATE_CHECK_PATH, requestId: "req-upd-1" }),
    ).gap ?? "";
    expect(gap).toContain("这次没能读取这项数据");
    expect(gap).toContain("HTTP 503");
    expect(gap).toContain("req-upd-1");
  });

  it("非 ApiError 也说读失败，不冒成「接入缺失」", () => {
    const kpi = updateFailure(new Error("boom"));
    expect(kpi.available).toBeNull();
    expect(kpi.gap ?? "").toContain("这次没能读取这项数据");
    expect(kpi.gap ?? "").not.toContain("平台未提供");
  });
});
