import { ApiError } from "@/lib/api-error";
import { failureCopy } from "@/components/console/failureCopy";

/**
 * 健康页 KPI 的独立读共用的取数腿（检查点、更新检查各走一条）。
 *
 * 为什么不走 `@/lib/api` 的 fetchJSON：本页四条既有读口的调用笔数被
 * `system.time` / `SourceMatrix` / `system.window.isolation` 按笔数钉死，
 * 多出来的笔数从那条缝里出去就会改掉它们（与 `pumpStatus.ts` 同一处置）。
 * 于是 KPI 自己的读口自成一笔、只在自己的格子里说话，也不进读源矩阵。
 *
 * 三件事一处做掉：同源 + 会话令牌的头、**假 200 挡板**（代理回一页 HTML 时
 * 那是「没读到」，不是「没有数据」）、非 2xx 与坏 JSON 一律抛 ApiError
 * （带 HTTP 状态、请求编号与 raw body），由调用方翻成人话。
 */
const SESSION_HEADER = "X-Hermes-Session-Token";

export async function loadKpiJson(path: string, subject: string, signal?: AbortSignal): Promise<unknown> {
  const headers = new Headers();
  const token = typeof window === "undefined" ? undefined : window.__HERMES_SESSION_TOKEN__;
  if (token) headers.set(SESSION_HEADER, token);

  let response: Response;
  try {
    response = await fetch(path, { headers, credentials: "include", mode: "same-origin", signal });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === "AbortError") throw cause;
    throw new ApiError(`${subject}这一腿没有连上数据服务。`, { status: 0, body: "", url: path });
  }

  const requestId = response.headers.get("x-console-request-id") ?? response.headers.get("x-request-id") ?? undefined;
  const text = await response.text();

  if (!response.ok) {
    throw new ApiError(`这次没读到${subject}。`, { status: response.status, body: text, url: path, requestId });
  }

  const trimmed = text.trim();
  if (trimmed.startsWith("<")) {
    throw new ApiError(`${subject}接口返回的是页面，不是数据。`, {
      status: response.status,
      body: trimmed,
      url: path,
      requestId,
    });
  }

  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    throw new ApiError(`${subject}内容无法解析。`, { status: response.status, body: trimmed, url: path, requestId });
  }
}

/** 失败读 → 一句人话：超时（status 0）与非超时分开，工程串只用括号补一句。 */
export function kpiFailureGap(error: unknown): string {
  const detail = error instanceof ApiError
    ? [error.status ? `HTTP ${error.status}` : null, error.requestId ? `请求编号 ${error.requestId}` : null]
        .filter(Boolean)
        .join(" · ")
    : null;
  const headline = error instanceof ApiError && error.status === 0
    ? failureCopy("timeout").headline
    : failureCopy("read_failed").headline;
  return detail ? `${headline}（${detail}）` : headline;
}
