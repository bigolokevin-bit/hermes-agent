/**
 * Gated write sender for BFF write endpoints (the S9/S10 write family and
 * anything else behind the console write gate).
 *
 * Every write must carry the gate's four pieces: same-origin CSRF double
 * submit (`X-Console-CSRF` echoed from the `console_csrf` cookie), the
 * `X-Console-Write` marker, an `Idempotency-Key`, and a JSON body. When the
 * session cookie is absent we never send the write — the caller shows the
 * honest 需要登录 state instead (see lib/csrf.ts).
 *
 * Outcomes are honest by construction: the server's own message/detail/code
 * rides through verbatim, never paraphrased; 405 maps to `readonly` (the
 * deployment's write flag is off), 403 to `forbidden`, 409 to `conflict`.
 */
import { csrfWriteHeaders, NOT_LOGGED_IN_COPY } from "./csrf";

export type WriteKind =
  | "ok"
  | "no_session"
  | "readonly"
  | "forbidden"
  | "conflict"
  | "http"
  | "network";

export interface WriteOutcome {
  ok: boolean;
  kind: WriteKind;
  /** 0 when the request never reached the service. */
  status: number;
  /** The envelope code (`console.read_only` …), when the body carries one. */
  code: string | null;
  /** The server's own sentence, verbatim; null on success. */
  message: string | null;
  requestId: string | null;
  /** Parsed body on success (null when the reply carried none). */
  payload: unknown;
}

let writeSeq = 0;

function recordOf(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function textOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export async function gatedWrite(
  path: string,
  method: "POST" | "PUT" | "DELETE",
  body: unknown,
  keyPrefix: string,
): Promise<WriteOutcome> {
  const csrf = csrfWriteHeaders();
  if (!csrf) {
    return {
      ok: false,
      kind: "no_session",
      status: 0,
      code: null,
      message: NOT_LOGGED_IN_COPY,
      requestId: null,
      payload: null,
    };
  }
  writeSeq += 1;
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-console-write": "1",
    "idempotency-key": `${keyPrefix}-${Date.now().toString(36)}-${writeSeq}`,
    ...csrf,
  };
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      credentials: "include",
      mode: "same-origin",
      headers,
      body: method === "DELETE" ? undefined : JSON.stringify(body ?? {}),
    });
  } catch {
    return {
      ok: false,
      kind: "network",
      status: 0,
      code: null,
      message: "请求没有到达控制台服务（网络或网关不通），这次修改没有保存。",
      requestId: null,
      payload: null,
    };
  }
  const text = await response.text();
  let parsed: unknown = null;
  if (text.trim()) {
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      parsed = null;
    }
  }
  const rec = recordOf(parsed);
  const requestId =
    response.headers.get("x-console-request-id") ??
    response.headers.get("x-request-id") ??
    null;
  const code = textOf(rec?.code);
  const message =
    textOf(rec?.message) ?? textOf(rec?.detail) ?? code ?? (response.ok ? null : `HTTP ${response.status}`);
  if (response.ok) {
    return { ok: true, kind: "ok", status: response.status, code, message: null, requestId, payload: parsed };
  }
  const kind: WriteKind =
    response.status === 405 ? "readonly" : response.status === 403 ? "forbidden" : response.status === 409 ? "conflict" : "http";
  return { ok: false, kind, status: response.status, code, message, requestId, payload: parsed };
}