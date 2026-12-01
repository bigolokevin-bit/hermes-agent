/**
 * Task board data layer (T14). Read-only: the BFF exposes list/detail reads;
 * no transition or drag write is attempted here, so nothing can report a
 * success the backend never confirmed.
 */
import { fetchJSON } from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import { csrfWriteHeaders } from "@/lib/csrf";
import { failureCopy } from "@/components/console/failureCopy";

export const BOARD_STATUSES = ["open", "in_progress", "blocked", "done", "cancelled"] as const;
export type BoardStatus = (typeof BOARD_STATUSES)[number];

export interface Actor {
  type?: string;
  id?: string;
  name?: string;
}

export interface TaskRow {
  taskId: string;
  title: string;
  status: string;
  priority?: string;
  assignee?: Actor | null;
  dueAt?: string;
  updatedAt?: string;
  progressNote?: string;
  /** 列表行的来源种类（manual / system …），仅用于来源筛选与计数。 */
  sourceKind?: string;
  /** 渠道来源（如 feishu）——有的回答只给 channel 不给 kind。 */
  sourceChannel?: string;
  /** 关闭时间：今日完成按它算，缺失就不计入今天。 */
  closedAt?: string;
  /** T14 R2: real cost from the API; missing stays missing ("—"), never 0. */
  cost?: number;
}

export interface TaskEvent {
  eventId?: string;
  kind?: string;
  note?: string;
  at?: string;
}

export interface TaskDetail extends TaskRow {
  /** R32: real answers may carry events; missing means "no events", never invented. */
  events?: TaskEvent[];
  description?: string;
  statusReason?: string;
  createdBy?: Actor | null;
  source?: { kind?: string; channel?: string; runId?: string } | null;
  employeeVersionRef?: string;
  relatedTaskIds?: string[];
  createdAt?: string;
  closedAt?: string;
}

export type Phase = "loading" | "ready" | "empty" | "error" | "denied";

export interface BoardState {
  phase: Phase;
  rows: TaskRow[];
  status: number;
  message: string;
  requestId: string | null;
  /** T14 R2: employee id → 姓名, read from the live directory; best-effort. */
  nameMap: Record<string, string>;
}

export const EMPTY_BOARD: BoardState = {
  phase: "loading",
  rows: [],
  status: 0,
  message: "",
  requestId: null,
  nameMap: {},
};

function record(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function str(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

function actor(v: unknown): Actor | null {
  if (!record(v)) return null;
  return { type: str(v.type), id: str(v.id), name: str(v.name) ?? str(v.displayName) ?? str(v.display_name) };
}

function num(v: unknown): number | undefined {
  if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
  if (typeof v === "string" && v.trim()) {
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

export function normalizeTask(v: unknown): TaskRow | null {
  if (!record(v)) return null;
  const taskId = str(v.taskId) ?? str(v.id);
  const title = str(v.title);
  if (!taskId || !title) return null;
  return {
    taskId,
    title,
    status: str(v.status) ?? "open",
    priority: str(v.priority),
    assignee: actor(v.assignee),
    dueAt: str(v.dueAt),
    updatedAt: str(v.updatedAt),
    progressNote: str(v.progressNote),
    sourceKind: record(v.source) ? str(v.source.kind) : undefined,
    sourceChannel: record(v.source) ? str(v.source.channel) : undefined,
    closedAt: str(v.closedAt),
    cost: num(v.cost ?? v.cost_usd ?? v.costUsd ?? v.spend),
  };
}

export function normalizeDetail(v: unknown): TaskDetail | null {
  const base = normalizeTask(v);
  if (!base || !record(v)) return null;
  const source = record(v.source)
    ? {
        kind: str(v.source.kind),
        channel: str(v.source.channel),
        runId: str(v.source.runId),
      }
    : null;
  return {
    events: Array.isArray(v.events)
      ? (v.events as unknown[]).map((raw) => {
          const ev = (raw ?? {}) as Record<string, unknown>;
          return {
            eventId: str(ev.eventId ?? ev.id),
            kind: str(ev.kind ?? ev.type ?? ev.action),
            note: str(ev.note ?? ev.message ?? ev.summary),
            at: str(ev.at ?? ev.createdAt ?? ev.created_at ?? ev.occurredAt),
          };
        })
      : undefined,

    ...base,
    description: str(v.description),
    statusReason: str(v.statusReason),
    createdBy: actor(v.createdBy),
    source,
    employeeVersionRef: str(v.employeeVersionRef),
    relatedTaskIds: Array.isArray(v.relatedTaskIds)
      ? v.relatedTaskIds.filter((x): x is string => typeof x === "string")
      : [],
    createdAt: str(v.createdAt),
    closedAt: str(v.closedAt),
  };
}

export function rowsFrom(body: unknown): TaskRow[] {
  if (!record(body) || !Array.isArray(body.items)) return [];
  return body.items.map(normalizeTask).filter((x): x is TaskRow => x !== null);
}

export type ErrorInfo = { status: number; message: string; requestId: string | null };

/** Human Chinese copy; HTTP codes and raw bodies never reach the screen. */
export function errorInfo(err: unknown): ErrorInfo {
  const status = err instanceof ApiError ? err.status : 0;
  const requestId = err instanceof ApiError ? err.requestId ?? null : null;
  if (status === 401) return { status, message: "登录状态已过期，请重新登录后再刷新。", requestId };
  if (status === 403 || status === 404) {
    return { status, message: failureCopy("forbidden").headline, requestId };
  }
  if (status === 0) return { status, message: "当前网络不可达，请检查连接后重试。", requestId };
  if (status === 429) return { status, message: "请求太频繁，请稍后再试。", requestId };
  if (status >= 500) return { status, message: "任务服务暂时没有响应，请稍后重试。", requestId };
  return { status, message: failureCopy("read_failed").headline, requestId };
}

/** T14 R2: best-effort 员工 id → 姓名 from the live matrix directory. */
export function collectNames(body: unknown): Record<string, string> {
  const map: Record<string, string> = {};
  const add = (rec: Record<string, unknown>) => {
    const id = str(rec.employeeId) ?? str(rec.employee_id) ?? str(rec.id) ?? str(rec.agent);
    const name = str(rec.name) ?? str(rec.displayName) ?? str(rec.display_name);
    if (id && name && /^(emp|agent)[_-]/i.test(id)) map[id] = name;
  };
  if (Array.isArray(body)) {
    for (const r of body) if (record(r)) add(r);
  } else if (record(body)) {
    const items = Array.isArray(body.items)
      ? body.items
      : Array.isArray(body.data)
        ? body.data
        : Object.values(body);
    for (const r of items) if (record(r)) add(r);
  }
  return map;
}

export async function loadBoard(assignee?: string | null): Promise<BoardState> {
  try {
    const [bodies, directory] = await Promise.all([
      Promise.all(
        BOARD_STATUSES.map((status) =>
          fetchJSON<unknown>(
            `/agent-api/api/tasks?status=${status}&limit=50${assignee ? `&assignee=${encodeURIComponent(assignee)}` : ""}`,
          ),
        ),
      ),
      fetchJSON<unknown>("/agent-api/api/matrix").catch(() => null),
    ]);
    const seen = new Set<string>();
    const rows: TaskRow[] = [];
    for (const body of bodies) {
      for (const row of rowsFrom(body)) {
        if (seen.has(row.taskId)) continue;
        seen.add(row.taskId);
        rows.push(row);
      }
    }
    return {
      phase: rows.length ? "ready" : "empty",
      rows,
      status: 200,
      message: "",
      requestId: null,
      nameMap: directory === null ? {} : collectNames(directory),
    };
  } catch (err) {
    const info = errorInfo(err);
    return {
      phase: info.status === 403 || info.status === 404 ? "denied" : "error",
      rows: [],
      status: info.status,
      message: info.message,
      requestId: info.requestId,
      nameMap: {},
    };
  }
}

/** P2: while a filter view is active the five-column board is not rendered,
 * but the directory leg still loads so assignee labels stay real names. */
export async function loadNamesOnly(): Promise<BoardState> {
  try {
    const directory = await fetchJSON<unknown>("/agent-api/api/matrix");
    return {
      phase: "ready",
      rows: [],
      status: 200,
      message: "",
      requestId: null,
      nameMap: collectNames(directory),
    };
  } catch {
    return { phase: "ready", rows: [], status: 200, message: "", requestId: null, nameMap: {} };
  }
}

export async function loadDetail(taskId: string): Promise<TaskDetail> {
  const body = await fetchJSON<unknown>(
    `/agent-api/api/task-detail?id=${encodeURIComponent(taskId)}`,
  );
  const detail = normalizeDetail(body);
  if (!detail) throw new ApiError("任务详情形状不完整", { status: 502, body: "", url: "task-detail" });
  return detail;
}

/* ── formatting ─────────────────────────────────────────────────────── */

const BEIJING = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function beijing(iso?: string): string {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  const d = new Date(ms);
  const at = (t: Intl.DateTimeFormatPartTypes) =>
    BEIJING.formatToParts(d).find((p) => p.type === t)?.value ?? "";
  const [y, mo, da, hh, mi] = [at("year"), at("month"), at("day"), at("hour"), at("minute")];
  return y && mo && da ? `${y}-${mo}-${da} ${hh}:${mi}` : "—";
}

/** 「已指派」的悬停说明：指派不等于开跑，这句话是当前唯一讲真相的地方。 */
export const ASSIGNED_NOT_RUNNING_TITLE =
  "任务已指派给员工，但执行体尚未接入：指派不会让任务自动开始";

export function statusLabel(value: string, assignee?: Actor | null): string {
  switch (value) {
    // status=open 只说明「还没开始」：有指派对象就如实叫「已指派」，
    // 不再把已指派的任务说成「待分配」（用户投诉的根因）。
    case "open": return assignee?.id ? "已指派" : "待分配";
    case "in_progress": return "进行中";
    case "blocked": return "阻塞";
    case "done": return "已完成";
    case "cancelled": return "已取消";
    // T14 R2: an API status we do not recognise is 待核实, never a guess.
    default: return "待核实";
  }
}

/** 行内状态 chip 的悬停说明；只有「已指派」需要解释，其余返回 undefined。 */
export function statusLabelTitle(value: string, assignee?: Actor | null): string | undefined {
  return value === "open" && assignee?.id ? ASSIGNED_NOT_RUNNING_TITLE : undefined;
}

/** 按状态值（不看具体某一行）的标签：open 是「未开始」，不是「待分配」。 */
export function statusValueLabel(value: string): string {
  return value === "open" ? "未开始" : statusLabel(value);
}

export function priorityLabel(value?: string): { text: string; tone: "warning" | "outline" | "secondary" } {
  switch (value) {
    case "high": return { text: "高优先级", tone: "warning" };
    case "normal": return { text: "普通", tone: "secondary" };
    case "low": return { text: "低优先级", tone: "outline" };
    default: return { text: "未定级", tone: "outline" };
  }
}

/** 8 位短码：去前缀取字母数字前 8 位大写（全站消歧口径，T14 R2）。 */
export function short8(id: string): string {
  const bare = id.replace(/^[^:]*:/, "").replace(/^[A-Za-z]{2,8}[_-]/, "");
  const alnum = bare.replace(/[^0-9A-Za-z]/g, "").toUpperCase();
  return alnum.slice(0, 8) || "—";
}

/** 「姓名 · 8位短码」；无姓名时「员工 · 8位短码」——永不裸 emp_ id。 */
export function employeeLabel(id?: string, name?: string): string {
  if (name && name.trim()) {
    return id ? `${name.trim()} · ${short8(id)}` : name.trim();
  }
  if (!id) return "未指派";
  return `员工 · ${short8(id)}`;
}

export function actorLabel(
  actorValue: Actor | null | undefined,
  nameMap?: Record<string, string>,
): string {
  if (!actorValue?.id) return "未指派";
  const known = nameMap?.[actorValue.id];
  const name = actorValue.name ?? known;
  if (actorValue.type === "human" || /^human:/i.test(actorValue.id) || /^user:/i.test(actorValue.id)) {
    // 真人同样带短码，同名可区分；有名字就用名字。
    return name && known ? `${name} · ${short8(actorValue.id)}` : name ? `${name} · ${short8(actorValue.id)}` : `人员 · ${short8(actorValue.id)}`;
  }
  return employeeLabel(actorValue.id, name);
}

/** 金额（美元）：真实 0 → $0.00；缺失 → 「—」，绝不假零。 */
const USD_FMT = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function money(value: number | undefined | null): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return USD_FMT.format(value);
}

export function sourceLabel(source: TaskDetail["source"]): string {
  // 缺来源写「未接入」并给原因（详情字段带 title），不是沉默的破折号。
  if (!source) return "未接入";
  if (source.kind === "manual") return "人工创建";
  const channel = source.channel === "feishu" ? "飞书" : source.channel;
  return channel ? `渠道 · ${channel}` : "渠道";
}

export function shortRef(id: string): string {
  const bare = id.replace(/^[^:]*:/, "");
  return bare.length > 12 ? `${bare.slice(0, 6)}…${bare.slice(-4)}` : bare;
}
/** Detail errors use the same Chinese copy and request id as the board. */
export const detailError = errorInfo;

/* ------------------------------------------------------------------ *
 * 写口：改派（只改 assignee）与取消（状态机到 cancelled）
 * ------------------------------------------------------------------ */

/** 写请求头：与 TaskCreateForm 同一套（CSRF 双提交 + 幂等键），没有会话就不发。 */
function writeHeaders(): Record<string, string> {
  const csrf = csrfWriteHeaders();
  if (!csrf) {
    throw new ApiError("需要登录后才能提交。", { status: 401, body: "", url: "console-csrf" });
  }
  return {
    "content-type": "application/json",
    ...csrf,
    "Idempotency-Key": crypto.randomUUID(),
  };
}

/** 改派：BFF `POST /api/task-assign`（id + employeeId，只改 assignee 不动状态）。 */
export async function assignTask(taskId: string, employeeId: string): Promise<void> {
  await fetchJSON<unknown>("/agent-api/api/task-assign", {
    method: "POST",
    headers: writeHeaders(),
    body: JSON.stringify({ id: taskId, employeeId }),
  });
}

/** 取消：BFF `POST /api/task-cancel`（id，走状态机到 cancelled）。 */
export async function cancelTask(taskId: string): Promise<void> {
  await fetchJSON<unknown>("/agent-api/api/task-cancel", {
    method: "POST",
    headers: writeHeaders(),
    body: JSON.stringify({ id: taskId }),
  });
}

export interface TaskActionFailure {
  message: string;
  requestId: string | null;
}

/** 写失败的行内说明：409 是状态机拒绝（服务端状态没变），都附请求编号。 */
export function actionFailure(err: unknown): TaskActionFailure {
  const status = err instanceof ApiError ? err.status : 0;
  const requestId = err instanceof ApiError ? err.requestId ?? null : null;
  if (status === 409) return { message: "当前状态不允许该操作", requestId };
  if (status === 401) return { message: "需要重新登录后才能改派或取消。", requestId };
  return { message: "操作没有成功。", requestId };
}

/* ------------------------------------------------------------------ *
 * P2: filtered list + real cursor paging (single-query leg)
 * ------------------------------------------------------------------ */

export type FilterParams = { status: string | null; assignee: string | null; cursor: string | null };

export interface FilterResult {
  phase: "ready" | "error" | "denied";
  rows: TaskRow[];
  nextCursor: string | null;
  status: number;
  message: string;
  requestId: string | null;
}

/** One real BFF query for the filter view: status/assignee/cursor are passed
 * through exactly as the BFF whitelist accepts them. */
export async function loadFiltered(f: FilterParams): Promise<FilterResult> {
  const qs = new URLSearchParams({ limit: "50" });
  if (f.status && f.status !== "all") qs.set("status", f.status);
  if (f.assignee) qs.set("assignee", f.assignee);
  if (f.cursor) qs.set("cursor", f.cursor);
  try {
    const body = await fetchJSON<unknown>(`/agent-api/api/tasks?${qs.toString()}`);
    const rec = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
    const nextRaw = rec.nextCursor ?? rec.next_cursor;
    const next = typeof nextRaw === "string" && nextRaw.trim() ? nextRaw.trim() : null;
    return {
      phase: "ready",
      rows: rowsFrom(body),
      nextCursor: next,
      status: 200,
      message: "",
      requestId: null,
    };
  } catch (err: unknown) {
    const info = errorInfo(err);
    return {
      phase: info.status === 403 || info.status === 404 ? "denied" : "error",
      rows: [],
      nextCursor: null,
      status: info.status,
      message: info.message,
      requestId: info.requestId,
    };
  }
}
