/**
 * 知识库登录态（BFF 代打 Bisheng 的凭据状态）。
 *
 * 背景：凭据过期时知识页所有读口回 502 `knowledge.upstream_unreachable`，
 * 页面只显示「读取失败」，用户以为知识库坏了。这里补两个契约端点的数据源：
 *  · `GET  /agent-api/api/knowledge/auth-state` → `{ok,state:"valid"|"expired"|"unreachable",checkedAt}`
 *  · `POST /agent-api/api/knowledge/reconnect`  → `{ok,state,detail?,checkedAt}`；
 *    脚本不可用 `{ok:false,state:"unavailable",detail}`；并发 HTTP 409 `{code:"knowledge.reconnect_in_progress"}`。
 *
 * 只读不猜：auth-state 读不到（网络失败、非 2xx、形状不认识）一律当「读不到」返回 null，
 * 不阻塞页面主数据加载，仅由状态条按「页面是否出现过 upstream_unreachable」兜底。
 */
import { useSyncExternalStore } from "react";

import { ApiError } from "@/lib/api-error";

/** auth-state / 重连平台返回里的登录态枚举（不含重连专属的 unavailable）。 */
export type KnowledgeAuthState = "valid" | "expired" | "unreachable";
/** reconnect 额外能回 `unavailable`（这台机器跑不了自动重连脚本）。 */
export type ReconnectState = KnowledgeAuthState | "unavailable";

export const AUTH_STATE_URL = "/agent-api/api/knowledge/auth-state";
export const RECONNECT_URL = "/agent-api/api/knowledge/reconnect";
const RECONNECT_IN_PROGRESS_CODE = "knowledge.reconnect_in_progress";
const SESSION_HEADER = "X-Hermes-Session-Token";

/**
 * auth-state / reconnect 走原生 fetch：这两条口是登录态旁路，不进页面的读台账
 * （sourceReads 只记 spaces / documents 等主读口），也不混进各面的 fetchJsonStrict
 * 读序，免得污染「挂载读集合逐字」这类既有护栏。async 保证同步抛错也归成 rejection。
 */
async function agentFetch(url: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  const token = typeof window === "undefined" ? undefined : window.__HERMES_SESSION_TOKEN__;
  if (token) headers.set(SESSION_HEADER, token);
  return fetch(url, { headers, credentials: "include", mode: "same-origin", ...init });
}

function authStateOf(value: unknown): KnowledgeAuthState | null {
  return value === "valid" || value === "expired" || value === "unreachable" ? value : null;
}

function reconnectStateOf(value: unknown): ReconnectState | null {
  return value === "unavailable" ? value : authStateOf(value);
}

function detailOf(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

/**
 * 挂载读一次登录态。非 2xx 或形状不认识都返回 null（「读不到」）；
 * 网络/同步异常经 async 归为 rejection，由调用方吞掉，绝不因这条读而阻塞主数据。
 */
export async function readKnowledgeAuthState(): Promise<KnowledgeAuthState | null> {
  let response: Response;
  try {
    response = await agentFetch(AUTH_STATE_URL, { method: "GET" });
  } catch {
    throw new ApiError("数据服务当前不可达，请检查连接后重试。", { status: 0, body: "", url: AUTH_STATE_URL });
  }
  if (!response.ok) {
    throw new ApiError("登录态读取没有成功。", { status: response.status, body: "", url: AUTH_STATE_URL });
  }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    return null;
  }
  if (!body || typeof body !== "object") return null;
  if ((body as { ok?: unknown }).ok !== true) return null;
  return authStateOf((body as { state?: unknown }).state);
}

export type ReconnectOutcome =
  | { kind: "state"; state: ReconnectState; detail: string | null }
  | { kind: "in-progress" };

/**
 * 打一次重连。409 并发平台返回不是失败，返回 `in-progress`；2xx 带可识别的 state
 * 返回该态（含 `unavailable`）；其余（网络失败、非 2xx、形状不认识）抛 `ApiError`，
 * 由 UI 走带请求编号的失败话术。
 */
export async function reconnectKnowledge(): Promise<ReconnectOutcome> {
  let response: Response;
  try {
    response = await agentFetch(RECONNECT_URL, { method: "POST" });
  } catch {
    throw new ApiError("数据服务当前不可达，请检查连接后重试。", { status: 0, body: "", url: RECONNECT_URL });
  }

  const requestId =
    response.headers.get("x-console-request-id") ?? response.headers.get("x-request-id") ?? undefined;

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (response.status === 409) {
    const code = body && typeof body === "object" ? (body as { code?: unknown }).code : null;
    if (code === RECONNECT_IN_PROGRESS_CODE) return { kind: "in-progress" };
  }

  const state = body && typeof body === "object" ? reconnectStateOf((body as { state?: unknown }).state) : null;
  if (response.ok && state !== null) {
    return { kind: "state", state, detail: detailOf((body as { detail?: unknown }).detail) };
  }

  throw new ApiError("重连请求没有成功，请稍后重试。", {
    status: response.status,
    body: "",
    url: RECONNECT_URL,
    requestId,
  });
}

/* ------------------------------------------------------------------ *
 * 「页面已出现 knowledge.upstream_unreachable」的兜底信号。
 * auth-state 读不到时，状态条改由这条判断是否显示：只要本面当前有一条读口
 * 正以 502 upstream_unreachable 失败，就算出现过。按读口 id 记账，避免一条读
 * 成功就把另一条仍失败的 502 抹掉；恢复（该口读成功 / 台账复位 / 重连成功）时
 * 只清对应那一条。
 * ------------------------------------------------------------------ */
const unreachableReads = new Set<string>();
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

/** 由 sourceReads 在落账时上报：这条读口当前是否以 upstream_unreachable 失败。 */
export function noteUpstreamUnreachable(id: string, down: boolean): void {
  const had = unreachableReads.has(id);
  if (down === had) return;
  if (down) unreachableReads.add(id);
  else unreachableReads.delete(id);
  emit();
}

/** 清空兜底信号（重连成功、台账复位）。 */
export function resetUpstreamUnreachable(): void {
  if (unreachableReads.size === 0) return;
  unreachableReads.clear();
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function snapshot(): boolean {
  return unreachableReads.size > 0;
}

export function useUpstreamUnreachableObserved(): boolean {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
