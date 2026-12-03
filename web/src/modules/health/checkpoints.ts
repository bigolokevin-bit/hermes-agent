import { ApiError } from "@/lib/api-error";
import { failureCopy } from "@/components/console/failureCopy";
import { bytesToMb } from "./kpiRead";

/**
 * 健康页「检查点」KPI 的读口。
 *
 * 为什么 2026-12-04 才接上：这张页面此前把小格写成「—」并声称
 * 「检查点列表与占用：控制台还没有读口」。实测 dashboard 的
 * `GET /api/ops/checkpoints` 经 9122 同源反代 200，回
 * `{sessions:[{session,files,bytes}], total_bytes}`（`hermes_cli/web_routers/ops.py`
 * 的 `/rollback` 影子库，docstring 自述用途就是「让 UI 看出清理能腾回多少」），
 * 也就是说读口一直在，只是没人读——那句声明是假话，本文件把它改成真读数。
 *
 * 它不走 `@/lib/api` 的 fetchJSON：本页四条既有读口的调用笔数被
 * `system.time` / `SourceMatrix` / `system.window.isolation` 按笔数钉死，
 * 第五笔从那条缝里出去就会改掉它们的断言（与 `pumpStatus.ts` 同一处置）。
 * 于是这一腿自成一笔、只在自己的格子里说话，也不进读源矩阵。
 *
 * 三条纪律与 `kpiRead` 一致：读不到就是 null（渲染「—」），不补 0、不估算；
 * 形状不符按 bad_shape 的公共话术说；工程串（路由、状态码、请求编号）只进 title。
 */
export const CHECKPOINTS_PATH = "/api/ops/checkpoints";

const SESSION_HEADER = "X-Hermes-Session-Token";

export interface CheckpointKpi {
  /** 影子库里的会话数；null = 这次没读到。 */
  sessions: number | null;
  /** 占用（MB，一位小数）；null = 这次没读到。 */
  sizeMb: number | null;
  /** 没读到的原因（一句话，进 title）；有读数时 null。 */
  gap: string | null;
}

export const EMPTY_CHECKPOINT: CheckpointKpi = { sessions: null, sizeMb: null, gap: null };

type Rec = Record<string, unknown>;

function isRecord(value: unknown): value is Rec {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 回包里两段都得在才算读到：`sessions` 是数组、`total_bytes` 是有限数。 */
const BAD_SHAPE: CheckpointKpi = {
  sessions: null,
  sizeMb: null,
  gap: failureCopy("bad_shape", { segment: "sessions / total_bytes", field: "检查点数量与占用" }).headline,
};

export function readCheckpointKpi(payload: unknown): CheckpointKpi {
  if (!isRecord(payload)) return BAD_SHAPE;
  const sessions = payload.sessions;
  const totalBytes = payload.total_bytes;
  if (!Array.isArray(sessions)) return BAD_SHAPE;
  if (typeof totalBytes !== "number" || !Number.isFinite(totalBytes) || totalBytes < 0) return BAD_SHAPE;
  return { sessions: sessions.length, sizeMb: bytesToMb(totalBytes), gap: null };
}

/** 失败只说「这次没读到」：不把 500/超时/假 200 冒充成「未接入」。 */
export function checkpointFailure(error: unknown): CheckpointKpi {
  const detail = error instanceof ApiError
    ? [error.status ? `HTTP ${error.status}` : null, error.requestId ? `请求编号 ${error.requestId}` : null]
        .filter(Boolean)
        .join(" · ")
    : null;
  return {
    sessions: null,
    sizeMb: null,
    gap: error instanceof ApiError && error.status === 0
      ? `${failureCopy("timeout").headline}${detail ? `（${detail}）` : ""}`
      : `${failureCopy("read_failed").headline}${detail ? `（${detail}）` : ""}`,
  };
}

/** Reads the checkpoint store; rejects with `ApiError` carrying the raw body (same shape as pump). */
export async function loadCheckpointKpi(signal?: AbortSignal): Promise<unknown> {
  const headers = new Headers();
  const token = typeof window === "undefined" ? undefined : window.__HERMES_SESSION_TOKEN__;
  if (token) headers.set(SESSION_HEADER, token);

  let response: Response;
  try {
    response = await fetch(CHECKPOINTS_PATH, {
      headers,
      credentials: "include",
      mode: "same-origin",
      signal,
    });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === "AbortError") throw cause;
    throw new ApiError("检查点这一腿没有连上数据服务。", { status: 0, body: "", url: CHECKPOINTS_PATH });
  }

  const requestId = response.headers.get("x-console-request-id") ?? response.headers.get("x-request-id") ?? undefined;
  const text = await response.text();

  if (!response.ok) {
    throw new ApiError("这次没读到检查点。", { status: response.status, body: text, url: CHECKPOINTS_PATH, requestId });
  }

  const trimmed = text.trim();
  if (trimmed.startsWith("<")) {
    // 假 200：代理回了一页 HTML。这是「没读到」，不是「没有检查点」。
    throw new ApiError("检查点接口返回的是页面，不是数据。", {
      status: response.status,
      body: trimmed,
      url: CHECKPOINTS_PATH,
      requestId,
    });
  }

  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    throw new ApiError("检查点的内容无法解析。", {
      status: response.status,
      body: trimmed,
      url: CHECKPOINTS_PATH,
      requestId,
    });
  }
}
