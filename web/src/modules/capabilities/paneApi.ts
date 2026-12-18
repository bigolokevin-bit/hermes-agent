// 能力与接入（/capabilities）四页共用的读口层。
//
// 一条读口只有四种结局，页面照实呈现，不互相顶替：
//   ready    —— 200 且解析出了本次要用的形状
//   empty    —— 200，但这一份清单本来就是空的（已确认没有）
//   missing  —— 404 / 501 / 503 / 502 / 未接线信封：这一项平台未提供
//   error    —— 401、解析失败、请求被拒等，需要重试或重新登录
//
// error 里的 `stale` 是 503 + `Restart required`：读口是通的，只是后台进程还在跑
// 旧代码。重试不可能变好，唯一出路是重启进程——所以它不给重试钮，句子也不说
// 「稍后重试」（2026-12-04：模型目录就这么被顶成过一次「读不到」）。
//
// missing 与 error 都渲染成「—」+ 卡底一行平台未提供说明；工程语言（路由、状态码、
// 服务端代号）只进 title，不进句子层。任何情况下都不补 0、不补百分比、不摆示例行。
import { useCallback, useEffect, useState } from "react";
import { failureCopy } from "@/components/console/failureCopy";

export const DASH = "—";

/** 读取失败的三类：读口失败（可重试）、平台返回缺段（重试无效）、进程旧代码（重启才行）。 */
export type ReadFailure = "read_failed" | "bad_shape" | "stale";

export type Read<T> =
  | { k: "loading" }
  | { k: "empty"; asOf: string | null }
  | { k: "ready"; data: T; asOf: string | null }
  /** 真平台未提供：服务端/路由不存在。不报请求编号，也不给重试。 */
  | { k: "missing"; note: string; title: string | null; asOf: string | null }
  /** 读取失败（5xx / 超时 / 断网）或平台返回缺段；`failure` 决定是否给重试。 */
  | { k: "error"; note: string; requestId: string | null; failure: ReadFailure };

type Envelope = {
  ok: boolean;
  status: number;
  body: unknown;
  text: string;
  code: string | null;
  asOf: string | null;
  requestId: string | null;
};

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function pickCode(body: unknown): string | null {
  if (body === null || typeof body !== "object" || Array.isArray(body)) return null;
  const record = body as Record<string, unknown>;
  return str(record.code);
}

function pickAsOf(body: unknown): string | null {
  if (body === null || typeof body !== "object" || Array.isArray(body)) return null;
  return str((body as Record<string, unknown>).asOf);
}

/**
 * 同一个地址的并行请求合成一次：两个读数只是在解析同一个平台返回，
 * 不必各发一条。请求结束后立刻摘掉，重试仍会发新的请求。
 */
const inflight = new Map<string, Promise<Envelope>>();
function request(url: string): Promise<Envelope> {
  const running = inflight.get(url);
  if (running) return running;
  const pending = requestOnce(url).finally(() => {
    if (inflight.get(url) === pending) inflight.delete(url);
  });
  inflight.set(url, pending);
  return pending;
}
async function requestOnce(url: string): Promise<Envelope> {
  let response: Response;
  try {
    response = await fetch(url, {
      credentials: "include",
      mode: "same-origin",
      headers: { accept: "application/json" },
    });
  } catch {
    return { ok: false, status: 0, body: null, text: "", code: null, asOf: null, requestId: null };
  }
  const text = await response.text();
  let body: unknown = null;
  try {
    body = text.trim() ? (JSON.parse(text) as unknown) : null;
  } catch {
    body = null;
  }
  const requestId =
    response.headers.get("x-console-request-id") ?? response.headers.get("x-request-id") ?? null;
  return {
    ok: response.ok,
    status: response.status,
    body,
    text,
    code: pickCode(body),
    asOf: pickAsOf(body),
    requestId,
  };
}

/** 真平台未提供只认「路由不存在」：404 或平台返回明确说没有这条读口。5xx 属于读取失败。 */
function isNotWired(env: Envelope): boolean {
  if (env.status === 404) return true;
  return /not_wired|no_route|unknown_route|route_missing|not_found/i.test(env.code ?? "");
}

/** 503 + `Restart required`：读口是通的，是进程还在跑旧代码。重试不会变，只有重启。 */
function isStaleProcess(env: Envelope): boolean {
  if (env.status !== 503 || env.body === null || typeof env.body !== "object") return false;
  const detail = (env.body as Record<string, unknown>).detail;
  return typeof detail === "string" && /restart required/i.test(detail);
}

function missingTitle(env: Envelope): string | null {
  const parts = [`HTTP ${env.status}`, env.code, env.requestId ? `rid ${env.requestId}` : null].filter(
    (part): part is string => Boolean(part),
  );
  return parts.length ? parts.join(" · ") : null;
}

/**
 * 读一次并解析。四类失败互不顶替：
 *   404/明确 no-route → missing（平台未提供，不重试）
 *   503 + Restart required → error(stale)（进程旧代码，只写「重启后才有」，不给重试）
 *   5xx / 0 / 其它非 2xx → error(read_failed)（带请求编号，可重试）
 *   parse 返回 null → error(bad_shape)（平台返回缺段，重试无效）
 */
export async function readPort<T>(
  url: string,
  parse: (body: unknown) => T | null,
  port = "这份数据",
): Promise<Read<T>> {
  const env = await request(url);
  if (env.status === 401) {
    return {
      k: "error",
      note: "登录状态已失效，重新登录后再看这项数据",
      requestId: env.requestId,
      failure: "read_failed",
    };
  }
  if (!env.ok) {
    if (isStaleProcess(env)) {
      return {
        k: "error",
        note: "后台服务还在跑旧代码，这项数据要重启服务后才读得到。",
        requestId: env.requestId,
        failure: "stale",
      };
    }
    if (isNotWired(env)) {
      return {
        k: "missing",
        note: failureCopy("not_wired", { port }).headline,
        title: missingTitle(env),
        asOf: env.asOf,
      };
    }
    return {
      k: "error",
      note: failureCopy("read_failed").headline,
      requestId: env.requestId,
      failure: "read_failed",
    };
  }
  const data = parse(env.body);
  if (data === null) {
    return {
      k: "error",
      note: failureCopy("bad_shape", { segment: "清单", field: "这一项" }).headline,
      requestId: env.requestId,
      failure: "bad_shape",
    };
  }
  return { k: "ready", data, asOf: env.asOf };
}

export function usePort<T>(
  url: string,
  parse: (body: unknown) => T | null,
  isEmpty: (data: T) => boolean,
  port?: string,
): { read: Read<T>; reload: () => void; retrying: boolean } {
  const [read, setRead] = useState<Read<T>>({ k: "loading" });
  const [attempt, setAttempt] = useState(0);
  // 重试期间保留旧的失败态（不乐观清空），只把重试钮禁用。
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    let alive = true;
    void readPort(url, parse, port).then((next) => {
      if (!alive) return;
      setRead(next.k === "ready" && isEmpty(next.data) ? { k: "empty", asOf: next.asOf } : next);
      setRetrying(false);
    });
    return () => {
      alive = false;
    };
    // isEmpty/parse/port 是纯函数常量或字面量，不进依赖，避免每次渲染重读。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, attempt]);

  const reload = useCallback(() => {
    setRetrying(true);
    setAttempt((n) => n + 1);
  }, []);
  return { read, reload, retrying };
}

/* ------------------------------------------------------------------ *
 * 读数格式化：缺数就是「—」，不补零
 * ------------------------------------------------------------------ */

export function count(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? value.toLocaleString("en-US") : DASH;
}

export function usd(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? `$${value.toFixed(2)}` : DASH;
}

/** 北京时间到分钟；没有时刻就「—」，不拿页面时钟顶替。 */
export function beijingMinute(value: string | null | undefined): string {
  if (!value) return DASH;
  const at = Date.parse(value);
  if (!Number.isFinite(at)) return DASH;
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(at));
}

/** 页头右端的等宽读数：读取时刻；没有回传时刻就「—」。 */
export function asOfLabel(read: Read<unknown>): string {
  if (read.k === "ready" || read.k === "empty") return `截至 ${beijingMinute(read.asOf)}`;
  if (read.k === "missing" || read.k === "error") return "截至 —";
  return "读取中";
}

/* ------------------------------------------------------------------ *
 * 清单形状
 * ------------------------------------------------------------------ */

export function listOf(body: unknown): unknown[] | null {
  if (Array.isArray(body)) return body;
  if (body !== null && typeof body === "object") {
    const record = body as Record<string, unknown>;
    for (const key of ["items", "rows", "servers", "tools", "toolsets", "data"]) {
      const value = record[key];
      if (Array.isArray(value)) return value;
    }
  }
  return null;
}

export function recordOf(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function textOf(value: unknown): string | null {
  return str(value);
}

/** 表体唯一一行「为什么没有行」：读到了空写「已确认没有」，读不到写失败说明。 */