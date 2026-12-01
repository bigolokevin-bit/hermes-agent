import { ApiError } from "@/lib/api-error";

export type Rec = Record<string, unknown>;

// ── 取值 helper（纯函数，模块作用域，引用稳定） ───────────────────────────

export function isRecord(v: unknown): v is Rec {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function pickStr(obj: Rec, keys: string[]): string | null {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === "string" && v.trim()) return v.trim();
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
  }
  return null;
}

function toNum(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") {
    const t = v.trim();
    if (!t) return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

// R5 item 7: one money format for the whole console — the same USD formatter
// RunsPage/ApprovalsPage use ($1,234.56, two decimals, locale grouping).
const USD = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** 金额（美元）：缺失 → 「未计价」；真实 0 → $0.00。绝不把缺失当成 0。 */
export function money(value: unknown): string {
  let raw = value;
  if (isRecord(raw)) {
    raw = raw.amount ?? raw.total ?? raw.cost ?? raw.value ?? raw.spent ?? null;
  }
  const n = toNum(raw);
  if (n === null) return "未计价";
  return USD.format(n);
}



/** 计数：缺失 → 「—」；真实 0 → 「0」。 */
export function countDash(value: unknown): string {
  const n = toNum(value);
  if (n === null) return "—";
  return String(n);
}

const BEIJING = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** ISO 字符串或 epoch（秒/毫秒）→ 「YYYY-MM-DD HH:mm」（北京时间）；不可解析 → 「—」。 */
export function beijing(value: unknown): string {
  if (value == null || value === "") return "—";
  let ms: number | null = null;
  if (typeof value === "number") {
    ms = value > 1e11 ? value : value * 1000;
  } else if (typeof value === "string") {
    const s = value.trim();
    if (/^\d{9,}$/.test(s)) {
      const n = Number(s);
      ms = n > 1e11 ? n : n * 1000;
    } else {
      const parsed = Date.parse(s);
      ms = Number.isNaN(parsed) ? null : parsed;
    }
  }
  if (ms === null || !Number.isFinite(ms) || ms <= 0) return "—";
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return "—";
  const at = (t: Intl.DateTimeFormatPartTypes) =>
    BEIJING.formatToParts(d).find((p) => p.type === t)?.value ?? "";
  const [y, mo, da, hh, mi] = [at("year"), at("month"), at("day"), at("hour"), at("minute")];
  if (!y || !mo || !da) return "—";
  return `${y}-${mo}-${da} ${hh}:${mi}`;
}

// ── 身份：屏幕上永不出现 emp_ / employee: / human: 原值 ───────────────────

function last4(raw: string): string {
  const tail = raw.includes(":") ? raw.slice(raw.lastIndexOf(":") + 1) : raw;
  const compact = tail.replace(/[^0-9A-Za-z]/g, "");
  return compact.slice(-4) || "————";
}

// R5 item 6: same-name employees need disambiguation — 「姓名 · 8位短码」
// (first 8 alphanumeric chars of the id, uppercased; never a bare emp_ id).
function short8(raw: string): string {
  let tail = raw.includes(":") ? raw.slice(raw.lastIndexOf(":") + 1) : raw;
  tail = tail.replace(/^[A-Za-z]{2,8}[_-]/, ""); // emp_ / agent_ / run_ 前缀
  const compact = tail.replace(/[^0-9A-Za-z]/g, "").toUpperCase();
  return compact.slice(0, 8) || "--------";
}

function kindLabel(raw: string): string {
  if (/^human:/i.test(raw) || /^user:/i.test(raw)) return "人员";
  if (/^team:/i.test(raw) || /^group:/i.test(raw)) return "团队";
  return "员工";
}

/** 只把「像标识符」的值改写成 员工·末4位；可读名称（如 "alice"、"李工"）原样返回。 */
function looksLikeId(v: string): boolean {
  if (/^[A-Za-z][\w-]*:/.test(v)) return true; // employee:…, human:…, agent:…
  if (/^(emp|agent|user|human|team|group|run|task|sess|audit|evt)[_-]/i.test(v)) return true;
  if (v.length >= 10 && /^[0-9a-fA-F][0-9a-fA-F_-]+$/.test(v)) return true; // uuid / 哈希
  return false;
}

/** 标识 → 「员工 · 末4位」。空/无效 → null（由调用方决定「未指派」还是「—」）。 */
export function refLabel(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  if (!v || v === "null" || v === "undefined") return null;
  return looksLikeId(v) ? `${kindLabel(v)} · ${last4(v)}` : v;
}

/** 名字 → 「姓名 · 8位短码」；无名字退到「员工 · 8位短码」；都没有 → 「—」。原始 id 只进 title。 */
export function displayName(
  name: string | null,
  id: string | null,
): { text: string; raw: string | null } {
  if (name && id) return { text: `${name} · ${short8(id)}`, raw: id };
  if (name) return { text: name, raw: null };
  if (id) {
    const ref = refLabel(id);
    if (ref && looksLikeId(id)) return { text: `${kindLabel(id)} · ${short8(id)}`, raw: id };
    if (ref) return { text: ref, raw: id };
  }
  return { text: "—", raw: null };
}

export function idOf(obj: Rec): string | null {
  return pickStr(obj, ["employeeId", "id", "employee_id", "emp_id", "agent_id", "user_id", "key"]);
}

export function nameOf(obj: Rec): string | null {
  return pickStr(obj, ["name", "display_name", "full_name", "label", "title", "nickname"]);
}

// ── 状态枚举 → 中文徽标（未知值不臆测，渲染「—」） ────────────────────────

export type Tone = "default" | "secondary" | "success" | "warning" | "destructive" | "outline";
export type StatusHit = { label: string; tone: Tone };

// R5 item 5: the authoritative field is the API lifecycle (lifecycleState),
// not a generic status blob. Unknown lifecycle values must read 「待核实」 —
// never a guess, and not a bare dash either.
export const LIFECYCLE: Record<string, StatusHit> = {
  active: { label: "在岗", tone: "success" },
  online: { label: "在岗", tone: "success" },
  running: { label: "在岗", tone: "success" },
  enabled: { label: "在岗", tone: "success" },
  onboarding: { label: "试用", tone: "warning" },
  draft: { label: "试用", tone: "warning" },
  paused: { label: "已停用", tone: "secondary" },
  suspended: { label: "已停用", tone: "secondary" },
  disabled: { label: "已停用", tone: "secondary" },
  stopped: { label: "已停用", tone: "secondary" },
  retired: { label: "已停用", tone: "secondary" },
  offboarding: { label: "离职中", tone: "warning" },
  archived: { label: "已归档", tone: "secondary" },
};

/** lifecycle 真值优先，再退到旧 status/state 字段。 */
export function lifecycleOf(row: Rec): unknown {
  return row.lifecycleState ?? row.lifecycle_state ?? row.lifecycle ?? row.status ?? row.state ?? row.presence ?? row.presence_state;
}

export const WORK: Record<string, StatusHit> = {
  queued: { label: "待处理", tone: "secondary" },
  pending: { label: "待处理", tone: "secondary" },
  scheduled: { label: "待处理", tone: "secondary" },
  open: { label: "待处理", tone: "secondary" },
  running: { label: "进行中", tone: "success" },
  in_progress: { label: "进行中", tone: "success" },
  started: { label: "进行中", tone: "success" },
  active: { label: "进行中", tone: "success" },
  completed: { label: "已完成", tone: "success" },
  succeeded: { label: "已完成", tone: "success" },
  success: { label: "已完成", tone: "success" },
  ok: { label: "已完成", tone: "success" },
  done: { label: "已完成", tone: "success" },
  closed: { label: "已完成", tone: "success" },
  failed: { label: "失败", tone: "destructive" },
  error: { label: "失败", tone: "destructive" },
  timeout: { label: "超时", tone: "destructive" },
  cancelled: { label: "已取消", tone: "secondary" },
  canceled: { label: "已取消", tone: "secondary" },
  aborted: { label: "已中止", tone: "warning" },
  paused: { label: "已暂停", tone: "warning" },
  waiting: { label: "等待中", tone: "warning" },
  blocked: { label: "已阻塞", tone: "warning" },
};

export function statusHit(value: unknown, table: Record<string, StatusHit>): StatusHit | null {
  if (typeof value !== "string" || !value.trim()) return null;
  return table[value.trim().toLowerCase()] ?? null;
}

// ── 错误：还原成人话 + 信封里带就提取请求编号 ─────────────────────────────

export function errStatus(err: unknown): number {
  return err instanceof ApiError ? err.status : 0;
}

/** 去掉句首可能被拼进来的 HTTP 码，屏上不留裸数字码（码只进 title/aria）。 */
export function humanize(err: unknown): string {
  let msg = err instanceof Error ? err.message || err.name : String(err);
  msg = msg.replace(/^\s*(?:HTTP\s*)?\d{3}\s*[:：-]\s*/i, "").trim();
  return msg || "服务返回了一个未识别的错误。";
}

export function requestIdOf(err: unknown): string | null {
  if (err instanceof ApiError && err.requestId) return err.requestId;
  const body = err instanceof ApiError ? err.body : "";
  if (!body.trim().startsWith("{")) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  const KEYS = [
    "request_id",
    "requestId",
    "x-request-id",
    "x_request_id",
    "trace_id",
    "traceId",
    "correlation_id",
    "correlationId",
  ];
  const scan = (o: unknown, depth: number): string | null => {
    if (depth > 2 || !isRecord(o)) return null;
    for (const k of KEYS) {
      const v = o[k];
      if (typeof v === "string" && v.trim()) return v.trim();
      if (typeof v === "number" && Number.isFinite(v)) return String(v);
    }
    for (const k of ["detail", "error", "meta", "context", "data"]) {
      const nested = scan(o[k], depth + 1);
      if (nested) return nested;
    }
    return null;
  };
  return scan(parsed, 0);
}

/**
 * 兼容裸数组 / {employees} / {items} / {results} / {data} / {rows} / {matrix} 等信封。
 * 单层 { "<id>": {...} } 矩阵形状时把信封键存进 _key：行内没有 string id 时，
 * 详情入口靠它（R7.1 item 4）。
 */
export function asRows(raw: unknown): Rec[] {
  if (Array.isArray(raw)) return raw.filter(isRecord);
  if (isRecord(raw)) {
    for (const k of ["employees", "items", "results", "data", "rows", "list", "matrix", "members", "runs", "tasks", "audit", "sessions", "events"]) {
      const v = raw[k];
      if (Array.isArray(v)) return v.filter(isRecord);
    }
    // 单层 { <id>: {...} } 矩阵形状
    const entries = Object.entries(raw);
    if (entries.length > 0 && entries.every(([, v]) => isRecord(v))) {
      return entries.map(([key, v]) => ({ ...(v as Rec), _key: key }));
    }
  }
  return [];
}

// ── 取数状态机 ───────────────────────────────────────────────────────────

export type BlockState<T> =
  | { k: "loading" }
  | { k: "ready"; data: T }
  | { k: "error"; status: number; message: string; requestId: string | null };
