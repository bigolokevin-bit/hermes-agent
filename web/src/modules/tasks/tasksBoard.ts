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
  /**
   * 计划开始时刻（TASK@v1.1）：「最早可以开始的时间」，不是截止。
   * 域侧 task_public 只在**有值**时给这个键——键缺失就是「未设置计划时间」，
   * 不是 0、不是已到期，所以这里保持 undefined 而不是任何占位值。
   */
  plannedAt?: string;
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
    plannedAt: str(v.plannedAt),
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

/**
 * 「已指派」的悬停说明。派发链路已接通（2026-12-01 实测：open→in_progress→done
 * 由派发器认领），所以这里讲的是**派发条件**，不再说「执行体尚未接入」。
 */
export const ASSIGNED_NOT_RUNNING_TITLE =
  "已指派不等于在跑：派发条件＝已指派，且计划开始时间为空或已到（域 task_public / 派发器）";

/** 已指派且未开跑时上屏的那句说明（不只在 title 里）。 */
export const ASSIGNED_WAIT_COPY = "等派发器认领（计划时间到点或未设计划时间）";

/** 计划开始时间的「没有值」上屏话术：域侧键缺失＝未设置，绝不显示 0 或空白。 */
export const MISSING_PLANNED_COPY = "未设置计划时间";

/**
 * 计划开始时间的呈现（北京时区逐字）。三种状态互相独立：
 * 键缺失 → 「未设置计划时间」；有值但读不懂 → 点名读不懂（不假装未设置）；
 * 有值 → 「计划开始 YYYY-MM-DD HH:mm（北京时间）」。
 */
export function plannedLabel(iso?: string): string {
  if (!iso) return MISSING_PLANNED_COPY;
  if (!Number.isFinite(Date.parse(iso))) return "计划时间读不到：后台回传的值无法解析";
  return `计划开始 ${beijing(iso)}（北京时间）`;
}

/** 一次性容器与周期诉求的分工（域侧硬拒 schedule/cron/repeat/every）。 */
export const PERIODIC_ONESHOT_COPY = "任务是一次性容器；周期请建定时任务";
export const DISPATCH_CONDITION_COPY = "派发条件：已指派，且计划时间为空或已到";
export const DISPATCH_RETRY_COPY = "派发后进入运行；连续两次失败自动转『已阻塞』，等人工处理";
/** 定时任务页入口（详情与建单表单共用一个常量，避免两处各写一套路径）。 */
export const CRON_PATH = "/cron";

/**
 * datetime-local 的裸墙上时间 → 域侧要的 UTC ISO（带 `Z`）。
 * 空值返回 null：建单体里**不带**该键（带空串会被域侧判成非法形制）。
 * naive 串按本机时区解释——域侧要求带时区，所以这里必须转换后再发。
 */
export function toUtcIso(localValue?: string): string | null {
  const v = (localValue ?? "").trim();
  if (!v) return null;
  const ms = Date.parse(v);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

/** 运行面按 run 深链：/runs?run=<runId> 已被运行页支持（params.get("run")）。 */
export function runHref(runId: string): string {
  return `/runs?run=${encodeURIComponent(runId)}`;
}

/**
 * 把 progressNote 原文切成「文本 / run id」片段：`rn_` 形制的 run id
 * 要能点进运行页，其余字符逐字保留（原文不许被改写或截短）。
 */
export function progressParts(text: string): Array<{ t: "text" | "run"; v: string }> {
  const parts: Array<{ t: "text" | "run"; v: string }> = [];
  const re = /\brn_[0-9A-Za-z]+\b/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push({ t: "text", v: text.slice(last, m.index) });
    parts.push({ t: "run", v: m[0] });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ t: "text", v: text.slice(last) });
  return parts;
}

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
  if (!source) return "平台未提供";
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

/**
 * 建单必填指派：域侧 T1 缺 `assignee` 直接 400（`task.py:582`
 * `if "assignee" not in body: raise _invalid_body("assignee is required")`），
 * 而派发器的入口本就是指派——没指派对象的任务不会被认领。
 */
export const ASSIGNEE_REQUIRED_HINT = "任务必须指派给一名员工，派发器才会认领";
/** 已经发出去了却被后台按缺指派退回时，上屏的那句人话。 */
export const ASSIGNEE_REQUIRED_COPY =
  "需要先指派员工：派发器只认领已指派的任务，这条任务没有提交。";

/**
 * 建单 400 的专码话术：域侧 `task.invalid_planned_at` 与
 * `task.periodic_not_supported` 是两个不同的原因，各给一句人话——
 * 都落进「保存失败」等于让用户自己猜是时间写错还是周期不支持。
 * BFF 原样透传上游 4xx 体（apps/console/server.py `_resource_write`），
 * 所以 code 就在 ApiError.body 里；工程代号（task.*）只进 title，不上屏。
 */
export const PLANNED_AT_BAD_COPY = "计划时间格式不对：要用带时区的完整时间（例如 2026-12-01T09:00:00Z），任务没有提交。";
export const PERIODIC_REJECT_COPY = "任务只做一次性，周期请建定时任务；这条任务没有提交。";

/** 从错误体里取域侧错误代号（顶层 code，或 detail.code）；取不到不猜。 */
function domainCode(bodyText: string | null | undefined): string | null {
  if (!bodyText) return null;
  try {
    const parsed: unknown = JSON.parse(bodyText);
    if (!parsed || typeof parsed !== "object") return null;
    const rec = parsed as Record<string, unknown>;
    if (typeof rec.code === "string") return rec.code;
    const nested = rec.detail;
    if (nested && typeof nested === "object" && typeof (nested as Record<string, unknown>).code === "string") {
      return (nested as Record<string, unknown>).code as string;
    }
  } catch {
    return null;
  }
  return null;
}

/** 错误体里的原句（域侧用 message 点名是哪个字段）；取不到给空串。 */
function domainMessage(bodyText: string | null | undefined): string {
  if (!bodyText) return "";
  try {
    const parsed: unknown = JSON.parse(bodyText);
    if (parsed && typeof parsed === "object") {
      const rec = parsed as Record<string, unknown>;
      for (const key of ["message", "detail"]) {
        const v = rec[key];
        if (typeof v === "string" && v.trim()) return v;
      }
    }
  } catch {
    return "";
  }
  return "";
}

/**
 * 命中域侧专码时返回那句人话（含请求编号）；没命中返回 null，
 * 由调用方走它自己的泛化映射。绝不回显 `task.*` / `request.*` 代号。
 */
export function taskCreateCopy(
  err: unknown,
): { message: string; code: string; requestId: string | null } | null {
  const status = err instanceof ApiError ? err.status : 0;
  if (status !== 400) return null;
  const body = err instanceof ApiError ? err.body : null;
  const requestId = err instanceof ApiError ? err.requestId ?? null : null;
  const code = domainCode(body) ?? "";
  if (code === "task.invalid_planned_at") return { message: PLANNED_AT_BAD_COPY, code, requestId };
  if (code === "task.periodic_not_supported") return { message: PERIODIC_REJECT_COPY, code, requestId };
  // 缺指派走的是通用 request.invalid_body，只有 message 点名 assignee 才算这一条，
  // 别的字段问题不许套用这句（否则会误导用户去改指派）。
  if (/\bassignee\b/i.test(domainMessage(body))) {
    return { message: ASSIGNEE_REQUIRED_COPY, code: code || "request.invalid_body", requestId };
  }
  return null;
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
