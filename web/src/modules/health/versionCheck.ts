import { failureCopy } from "@/components/console/failureCopy";
import { kpiFailureGap, loadKpiJson } from "./probeFetch";

/**
 * 健康页「更新」KPI 的读口。
 *
 * 为什么 2026-12-04 才接上：这一格此前恒为「—」，并声称
 * 「版本更新检查：上游没有可用的更新读口」。实测 dashboard 的
 * `GET /api/hermes/update/check`（`hermes_cli/web_routers/actions.py:289`）200，
 * 回 `{install_method, current_version, behind, update_available, can_apply, message}`——
 * 读口一直在，只是没人读。同一文件里 `POST /api/hermes/update` 是**写**入口
 * （真正执行更新），本格只读检查结果，不碰写。
 *
 * 「更新」与「检查点」两格共用 `probeFetch.ts` 那一条取数腿：都不走 `@/lib/api`
 * 的 fetchJSON，故本页四条既有读口的调用笔数不受影响。
 */
export const UPDATE_CHECK_PATH = "/api/hermes/update/check";

export interface UpdateKpi {
  /** 上游是否报有新版本；null = 这次没读到。 */
  available: boolean | null;
  /** 落后多少个提交（最新时为 0）；null = 没读到。 */
  behind: number | null;
  /** 本机版本号（已去掉 `+<commit>.dirty` 这类构建后缀）；null = 没读到。 */
  current: string | null;
  /** 上游是否允许在这台机器上直接执行更新；null = 没读到。 */
  canApply: boolean | null;
  /** 没读到的原因（一句话，进 title）；有读数时 null。 */
  gap: string | null;
}

export const EMPTY_UPDATE: UpdateKpi = { available: null, behind: null, current: null, canApply: null, gap: null };

type Rec = Record<string, unknown>;

function isRecord(value: unknown): value is Rec {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** `0.23.1+3472.g8592dac.dirty` → `0.23.1`：构建后缀是工程串，不进格。 */
function plainVersion(raw: string): string {
  const cut = raw.split("+")[0];
  return cut.trim() === "" ? raw.trim() : cut.trim();
}

const BAD_SHAPE: UpdateKpi = {
  available: null,
  behind: null,
  current: null,
  canApply: null,
  gap: failureCopy("bad_shape", { segment: "update_available / behind / current_version", field: "更新状态" }).headline,
};

export function readUpdateKpi(payload: unknown): UpdateKpi {
  if (!isRecord(payload)) return BAD_SHAPE;
  const available = payload.update_available;
  const behind = payload.behind;
  const current = payload.current_version;
  if (typeof available !== "boolean") return BAD_SHAPE;
  if (typeof behind !== "number" || !Number.isFinite(behind) || behind < 0) return BAD_SHAPE;
  if (typeof current !== "string" || current.trim() === "") return BAD_SHAPE;
  const canApply = typeof payload.can_apply === "boolean" ? payload.can_apply : null;
  return { available, behind, current: plainVersion(current), canApply, gap: null };
}

/** 失败只说「这次没读到」：不把 500/超时冒充成「没有更新读口」。 */
export function updateFailure(error: unknown): UpdateKpi {
  return { available: null, behind: null, current: null, canApply: null, gap: kpiFailureGap(error) };
}

export async function loadUpdateCheck(signal?: AbortSignal): Promise<unknown> {
  return loadKpiJson(UPDATE_CHECK_PATH, "更新检查", signal);
}
