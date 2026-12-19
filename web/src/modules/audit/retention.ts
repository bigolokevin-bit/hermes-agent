/**
 * retention surface data layer — 数据保留与清理（/system?tab=retention）.
 *
 * S10 wiring (BFF-ROUTE-MATRIX rows 36-43): the audit-domain retention reads
 * and writes now exist.
 *   GET  /agent-api/api/audit-retention-policy -> RetentionPolicy
 *   PUT  /agent-api/api/audit-retention-policy {hotDays, archiveDays?, legalHold?}
 *   GET  /agent-api/api/audit-archives         -> {items: ArchiveRow[]}
 *   POST /agent-api/api/audit-archives         {maxRows?}  (409 while legalHold)
 * Reads need `audit.manage`; writes pass the console write gate (CSRF /
 * Idempotency-Key / X-Console-Write / Content-Type). When the deployment's
 * write flag is off the BFF answers 405 `console.read_only` — that is an
 * honest 「本环境写口未开放」 state, never a fake success.
 *
 * A policy the service has not configured yet comes back with its default
 * values and `configured:false`; the page shows the defaults but says they
 * are not a saved policy. A field the answer did not carry stays `—` (never
 * 0). A route that is missing (404 `console.unknown_route`) is 未接入, not a
 * denial; any other 403/404 is the shared denied body.
 *
 * The runs / sessions / uploads areas have NO retention route on this BFF —
 * they stay honestly 未接入 with their reason; the page never invents days
 * or occupancy for them.
 */
import { ApiError } from "@/lib/api-error";
import { gatedWrite, type WriteOutcome } from "@/lib/gatedWrite";

/** S10 reads and writes, as routed by the BFF. */
export const POLICY_PATH = "/agent-api/api/audit-retention-policy";
export const ARCHIVES_PATH = "/agent-api/api/audit-archives";

/** The legacy single-path constant; kept so old pins fail loudly, not silently. */
export const RETENTION_PATH = "/agent-api/api/retention";

/** The gap ledger id for the still-unwired areas; it only ever rides in a `title`. */
export const GAP = "GAP-13";

export const FIELD_REASON = "服务没有给出这一项，本页不替它猜，也不记作 0。";

export const UNCONFIGURED_NOTE =
  "服务还没有保存过保留策略：下面显示的是服务默认值，不是你或管理员定下的策略。";

/** Areas this BFF has no retention route for; they stay honestly 未接入. */
export const UNWIRED_AREAS: readonly { key: string; label: string; reason: string }[] = [
  {
    key: "runs",
    label: "运行记录",
    reason: "服务只提供审计域的保留策略与归档，运行记录没有保留数据源，这一块按平台未提供记，不填默认值。",
  },
  {
    key: "sessions",
    label: "会话日志",
    reason: "服务只提供审计域的保留策略与归档，会话日志没有保留数据源，这一块按平台未提供记，不填默认值。",
  },
  {
    key: "uploads",
    label: "上传物",
    reason: "服务只提供审计域的保留策略与归档，上传物没有保留数据源，这一块按平台未提供记，不填默认值。",
  },
];

export interface RetentionPolicy {
  /** Hot (online) retention days; null when the answer did not carry it. */
  hotDays: number | null;
  /** Archive retention days; null when absent. */
  archiveDays: number | null;
  /** Legal hold flag; null when the answer did not carry it. */
  legalHold: boolean | null;
  /** False (or null) → the service shows defaults, not a saved policy. */
  configured: boolean | null;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface ArchiveRow {
  archiveId: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  rowCount: number | null;
  fileSha256: string | null;
  storageRef: string | null;
  createdAt: string | null;
  createdBy: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
  }
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function numeric(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Read a policy answer defensively. `null` only when the payload is not an
 * object at all (a shape failure the page shows as an error, not as a policy).
 */
export function readPolicy(payload: unknown): RetentionPolicy | null {
  if (!isRecord(payload)) return null;
  return {
    hotDays: numeric(payload.hotDays),
    archiveDays: numeric(payload.archiveDays),
    legalHold: typeof payload.legalHold === "boolean" ? payload.legalHold : null,
    configured: typeof payload.configured === "boolean" ? payload.configured : null,
    updatedAt: text(payload.updatedAt),
    updatedBy: text(payload.updatedBy),
  };
}

/** Read an archives answer defensively; `null` when `items` is not a list. */
export function readArchives(payload: unknown): ArchiveRow[] | null {
  if (!isRecord(payload)) return null;
  const items = payload.items;
  if (!Array.isArray(items)) return null;
  return items.map((item) => {
    const rec = isRecord(item) ? item : {};
    return {
      archiveId: text(rec.archiveId),
      periodStart: text(rec.periodStart),
      periodEnd: text(rec.periodEnd),
      rowCount: numeric(rec.rowCount),
      fileSha256: text(rec.fileSha256),
      storageRef: text(rec.storageRef),
      createdAt: text(rec.createdAt),
      createdBy: text(rec.createdBy),
    };
  });
}

/** The error code inside a BFF failure body, when it carries one. */
export function codeOf(err: unknown): string | null {
  if (!(err instanceof ApiError)) return null;
  try {
    const parsed: unknown = JSON.parse(err.body);
    if (isRecord(parsed)) return text(parsed.code);
  } catch {
    return null;
  }
  return null;
}

export type ProbeKind = "unwired" | "denied" | "error";

export interface ProbeOutcome {
  kind: ProbeKind;
  status: number;
  requestId: string | null;
  technical: string | null;
  /** The envelope code (`console.unknown_route` …) — for the disclosure only. */
  code: string | null;
}

/**
 * What a read failure means for this page.
 * - `console.unknown_route` 404: this deployment has no retention route → 未接入.
 * - any other 403/404: not reachable for this account → ONE denied body.
 * - everything else: a real failure, with its own sentence and trace id.
 */
export function probeOf(err: unknown): ProbeOutcome {
  if (err instanceof ApiError) {
    const status = err.status;
    const code = codeOf(err);
    const requestId = err.requestId ?? null;
    const technical = err.details;
    if (status === 404 && code === "console.unknown_route") return { kind: "unwired", status, requestId, technical, code };
    if (status === 403 || status === 404) return { kind: "denied", status, requestId, technical, code };
    return { kind: "error", status, requestId, technical, code };
  }
  return {
    kind: "error",
    status: -1,
    requestId: null,
    technical: err instanceof Error ? err.message : String(err),
    code: null,
  };
}

/** The sentence an error panel owes a person. No HTTP code, no wire field name. */
export function failureSentence(status: number): string {
  if (status === 0) return "连不上控制台服务，这一页的保留信息没有读到。请确认服务已经启动，然后重试。";
  if (status === 401) return "登录状态已经失效，请刷新页面重新登录后再看这一页。";
  if (status === 429) return "请求太频繁了，请稍等一会儿再重试。";
  if (status >= 500) return "控制台服务在处理这次读取时出了错，保留信息没有拿到，请稍后重试。";
  if (status === 400) return "这次读取的参数没有被服务接受，保留信息没有拿到。请重试一次。";
  return "保留策略这次没有读出来，请稍后重试。";
}

/**
 * The sentence a WRITE owes a person. The server's own message rides through
 * verbatim on top of this; 405 is an honest 「写口未开放」, never a retry hint.
 */
export function writeFailureSentence(outcome: WriteOutcome): string {
  switch (outcome.kind) {
    case "no_session":
      return "需要登录后才能提交：这次没有保存任何修改。";
    case "readonly":
      return "本环境的写操作未开放（控制台处于只读模式），这次修改没有保存。";
    case "forbidden":
      return "你没有执行这次修改的权限，这次没有保存任何修改；需要时请联系工作区管理员。";
    case "conflict":
      return "服务拒绝了这次归档：法务保留（legal hold）生效期间不允许归档。这次没有生成归档。";
    case "network":
      return "请求没有到达控制台服务（网络或网关不通），这次修改没有保存。";
    default:
      return "这次修改没有被服务接受，没有保存。";
  }
}

/** Beijing wall clock to the minute, or null when the instant cannot be read. */
export function beijingMinute(value: string | null | undefined): string | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  try {
    return new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(ms));
  } catch {
    return null;
  }
}

/**
 * Validate the policy-edit form the way the BFF validator will
 * (`_validate_audit_retention_policy_put`): hotDays required int 1..3650;
 * archiveDays optional int with hot ≤ archive ≤ 36500. Returns an honest
 * sentence, or null when the form may be sent.
 */
export function policyFormError(hotDaysRaw: string, archiveDaysRaw: string): string | null {
  const hot = Number(hotDaysRaw.trim());
  if (!Number.isInteger(hot) || hot < 1 || hot > 3650) {
    return "热存天数要填 1 到 3650 之间的整数。";
  }
  const archiveTrimmed = archiveDaysRaw.trim();
  if (archiveTrimmed === "") return null;
  const archive = Number(archiveTrimmed);
  if (!Number.isInteger(archive) || archive < 1 || archive > 36500) {
    return "归档天数要填 1 到 36500 之间的整数，或者留空。";
  }
  if (archive < hot) return "归档天数不能小于热存天数。";
  return null;
}

/** Validate the archive-create form (maxRows optional, 1..100000). */
export function archiveFormError(maxRowsRaw: string): string | null {
  const trimmed = maxRowsRaw.trim();
  if (trimmed === "") return null;
  const n = Number(trimmed);
  if (!Number.isInteger(n) || n < 1 || n > 100000) {
    return "归档行数上限要填 1 到 100000 之间的整数，或者留空用服务默认。";
  }
  return null;
}

/** PUT the policy through the write gate. */
export function savePolicy(body: { hotDays: number; archiveDays?: number; legalHold?: boolean }): Promise<WriteOutcome> {
  return gatedWrite(POLICY_PATH, "PUT", body, "retention-policy");
}

/** POST a new archive through the write gate; 409 while legalHold is on. */
export function createArchive(maxRows?: number): Promise<WriteOutcome> {
  return gatedWrite(ARCHIVES_PATH, "POST", maxRows === undefined ? {} : { maxRows }, "audit-archive");
}