/**
 * 工作流清单 — read-only door into the Bisheng upstream list.
 *
 * `GET /agent-api/api/workflows?limit=20` is served by the console BFF; the
 * upstream shape is forwarded verbatim, so every field is read defensively:
 *
 * - no `total` exists — the page never prints 「共 N 个」; when `hasMore` is
 *   true it says 「已加载 N 条（还有更多）」.
 * - `status` arrives as a raw upstream number; the BFF decodes the codes it
 *   knows (1 离线 / 2 在线) into `statusLabel`. A row shows that label, or —
 *   when it carries none — the raw number, or 「—」 when it has neither. The
 *   frontend keeps NO status code→label table of its own, the same discipline
 *   as `flowTypeLabel`: an unknown code stays visible instead of being guessed
 *   into a known bucket.
 * - `flowTypeLabel` is the same discipline, one layer up: the BFF decodes the
 *   upstream `flow_type` (5 助手 / 10 工作流 / 35 托管) and sends the label. A
 *   row shows that label, or — when it is `null`, i.e. an unknown code — the raw
 *   number. The frontend keeps NO code→label table of its own, so an unknown
 *   code stays visible instead of being guessed into a known bucket.
 * - an empty `description` is an empty description — 「无描述」, not a gap.
 * - `write` is an upstream marker; this page never writes and renders no
 *   action for it.
 * - a failed read never renders an empty list: the failure copy comes from
 *   `components/console/failureCopy.ts` and names the read port.
 */
import { ApiError } from "@/lib/api-error";
import { fetchJSON } from "@/lib/api";
import { failureCopy, type FailureKey } from "@/components/console/failureCopy";

export const WORKFLOWS_PATH = "/agent-api/api/workflows";
export const PAGE_LIMIT = 20;

/** The three `flowType` query values the BFF contract accepts (anything else 400s). */
export type WorkflowTypeFilter = "assistant" | "workflow" | "hosted";

/**
 * Filter-control options: the query value plus the label the BFF contract pairs
 * with it. These labels belong to the CONTROL only — a table cell never reads
 * this list, it reads the row's own `flowTypeLabel`.
 */
export const WORKFLOW_TYPE_FILTERS: ReadonlyArray<{ value: WorkflowTypeFilter; label: string }> = [
  { value: "assistant", label: "助手" },
  { value: "workflow", label: "工作流" },
  { value: "hosted", label: "托管" },
];

/** The select's empty value means 「no filter」; an unknown string must not reach the BFF. */
export function parseTypeFilter(value: string): WorkflowTypeFilter | null {
  const hit = WORKFLOW_TYPE_FILTERS.find((option) => option.value === value);
  return hit === undefined ? null : hit.value;
}

/** Thrown when a 2xx answer is not a workflow page; distinct from a read error. */
export class WorkflowShapeError extends Error {
  constructor(message = "workflow list answer is not a page") {
    super(message);
    this.name = "WorkflowShapeError";
  }
}

export interface WorkflowRow {
  flowId: string;
  name: string;
  description: string;
  /** Raw upstream `flow_type` number; null when the item carried no usable one. */
  flowType: number | null;
  /** Server-decoded type label; null means 「unknown code」 and is never guessed. */
  flowTypeLabel: string | null;
  status: number | null;
  /** Server-decoded status label; null means 「no label」 and is never guessed. */
  statusLabel: string | null;
  ownerName: string | null;
  updatedAt: string | null;
}

export interface WorkflowPage {
  rows: WorkflowRow[];
  hasMore: boolean;
  pageSize: number | null;
  nextCursor: string | null;
  source: string | null;
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Strip control characters before a value reaches the DOM; trim ends. */
function cleanText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  // eslint-disable-next-line no-control-regex -- 有意枚举控制字符：值落 DOM 前必须清洗
  const stripped = value.replace(/[\u0000-\u001f\u007f]/g, " ").trim();
  return stripped === "" ? null : stripped;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** The workflow id shortened for the table cell (full id stays in `title`). */
export function flowIdShort(flowId: string): string {
  const trimmed = flowId.trim();
  return trimmed === "" ? "—" : trimmed.slice(0, 8);
}

/** Empty is empty: 「无描述」 is a statement about the field, not a gap. */
export function descriptionText(value: string): string {
  return value.trim() === "" ? "无描述" : value;
}

/**
 * Status column, same shape as `typeText`: the label comes from the backend
 * when it sends a non-empty one, otherwise the raw code prints as-is, and a
 * row with neither reads 「—」. No 1/2→中文 table lives here — the server owns
 * that mapping, and a second copy would drift.
 */
export function statusText(row: Pick<WorkflowRow, "status" | "statusLabel">): string {
  if (row.statusLabel !== null && row.statusLabel !== "") return row.statusLabel;
  if (row.status !== null) return String(row.status);
  return "—";
}

/**
 * Type column. The upstream table mixes assistants (5) and workflows (10), so a
 * row without a type reads as the wrong thing. The label comes from the backend
 * when it sends one; this module never maps codes to Chinese labels — that
 * would be a second source of truth next to the server's own table.
 */
/**
 * 上游把助手与工作流放在同一张表，但控制台只接了助手详情读口
 * (`/api/v1/assistant/info`)。只有 flow_type 5 有详情可读；其余（含 null、
 * 未知码、工作流 10、托管 35）一律如实说读口未接入——不拿助手读口去猜，
 * 也不把「这个口没有」说成「上游没有这条记录」。
 */
export function detailRoute(row: Pick<WorkflowRow, "flowType">): "assistant" | "unsupported" {
  return row.flowType === 5 ? "assistant" : "unsupported";
}

export function typeText(row: Pick<WorkflowRow, "flowType" | "flowTypeLabel">): string {
  if (row.flowTypeLabel !== null) return row.flowTypeLabel;
  if (row.flowType !== null) return String(row.flowType);
  return "—";
}

/**
 * Pager copy. There is no total upstream, so the sentence only counts what
 * this page actually loaded and says whether more exists.
 */
export function pageNote(count: number, hasMore: boolean): string {
  return hasMore ? `已加载 ${count} 条（还有更多）` : `已加载 ${count} 条`;
}

function parseRow(item: unknown): WorkflowRow {
  const rec = record(item);
  if (rec === null) throw new WorkflowShapeError("workflow item is not an object");
  const flowId = cleanText(rec.flowId) ?? "";
  return {
    flowId,
    name: cleanText(rec.name) ?? "—",
    description: cleanText(rec.description) ?? "",
    status: numberOrNull(rec.status),
    statusLabel: typeof rec.statusLabel === "string" ? rec.statusLabel : null,
    ownerName: cleanText(rec.ownerName),
    updatedAt: cleanText(rec.updatedAt),
    flowType: numberOrNull(rec.flowType),
    flowTypeLabel: cleanText(rec.flowTypeLabel),
  };
}

export function readWorkflowPage(payload: unknown): WorkflowPage {
  const body = record(payload);
  if (body === null || !Array.isArray(body.items)) {
    throw new WorkflowShapeError("workflow page has no items array");
  }
  const rows = body.items.map(parseRow);
  return {
    rows,
    hasMore: body.hasMore === true,
    pageSize: numberOrNull(body.pageSize),
    nextCursor: cleanText(body.nextCursor),
    source: cleanText(body.source),
  };
}

/**
 * The list query. `limit` always rides along; `flowType` is appended only when a
 * filter is chosen, so the unfiltered read stays exactly
 * `/agent-api/api/workflows?limit=20`.
 */
export function workflowsQuery(limit: number = PAGE_LIMIT, flowType?: WorkflowTypeFilter | null): string {
  return `${WORKFLOWS_PATH}?limit=${limit}${flowType ? `&flowType=${flowType}` : ""}`;
}

export async function fetchWorkflows(
  limit: number = PAGE_LIMIT,
  flowType?: WorkflowTypeFilter | null,
): Promise<WorkflowPage> {
  return readWorkflowPage(await fetchJSON<unknown>(workflowsQuery(limit, flowType)));
}

export interface FailureInfo {
  status: number;
  requestId: string | null;
  technical: string | null;
}

export function failureInfo(err: unknown): FailureInfo {
  if (err instanceof ApiError) {
    return { status: err.status, requestId: err.requestId ?? null, technical: err.details };
  }
  return {
    status: -1,
    requestId: null,
    technical: err instanceof Error ? err.message : String(err),
  };
}

export interface WorkflowsFailure {
  /** Sentence layer, from the shared failure-key table. */
  headline: string;
  /** Which read port failed — rendered next to the sentence, always literal. */
  port: string;
  status: number;
  requestId: string | null;
  technical: string | null;
}

/**
 * ── Row detail: `GET /agent-api/api/assistant?assistantId=<id>` ──────────────
 *
 * The BFF forwards one assistant record verbatim. Same honesty discipline as the
 * list, with one extra rule: **absent is not empty**. `null` means the upstream
 * never sent the field (「上游未返回」); `""` means it sent an empty value
 * (「无描述」/「未配置」). Neither is ever rendered as 0, and a number that is
 * missing never becomes 「流程 0」.
 */
export const ASSISTANT_PATH = "/agent-api/api/assistant";

/** What a field reads when the upstream did not send it at all. */
export const DETAIL_MISSING = "上游未返回";

/** Thrown when a 2xx answer is not an assistant record; distinct from a read error. */
export class AssistantShapeError extends Error {
  constructor(message = "assistant answer is not a record") {
    super(message);
    this.name = "AssistantShapeError";
  }
}

/**
 * Only the fields the panel shows. `guideWord`, `guideQuestionCount`,
 * `knowledgeAuth`, `isShared`, `canShare` ride in the contract but have no
 * display rule, so they are deliberately not parsed — nothing renders a value
 * no rule asked for.
 */
export interface AssistantDetail {
  assistantId: string;
  name: string | null;
  /** `null` = field absent; `""` = upstream says it is empty. */
  description: string | null;
  status: number | null;
  statusLabel: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  modelName: string | null;
  temperature: number | null;
  maxToken: number | null;
  prompt: string | null;
  systemPrompt: string | null;
  flowCount: number | null;
  toolCount: number | null;
  knowledgeCount: number | null;
}

/** Kept for the DOM: C0 controls except tab/CR/LF go, newlines survive `<pre>`. */
function bodyText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  // eslint-disable-next-line no-control-regex -- 有意枚举控制字符：除 tab/CR/LF 一律清洗
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ").replace(/\r\n?/g, "\n");
}

export function readAssistantDetail(payload: unknown): AssistantDetail {
  const body = record(payload);
  if (body === null) throw new AssistantShapeError("assistant answer is not an object");
  return {
    assistantId: cleanText(body.assistantId) ?? "",
    name: cleanText(body.name),
    description: bodyText(body.description),
    status: numberOrNull(body.status),
    statusLabel: typeof body.statusLabel === "string" ? body.statusLabel : null,
    createdAt: cleanText(body.createdAt),
    updatedAt: cleanText(body.updatedAt),
    // `modelName` is an upstream id ("2"), not a human label: it prints verbatim.
    modelName: cleanText(body.modelName),
    temperature: numberOrNull(body.temperature),
    maxToken: numberOrNull(body.maxToken),
    prompt: bodyText(body.prompt),
    systemPrompt: bodyText(body.systemPrompt),
    flowCount: numberOrNull(body.flowCount),
    toolCount: numberOrNull(body.toolCount),
    knowledgeCount: numberOrNull(body.knowledgeCount),
  };
}

/** The detail query. The id is URL-encoded so it stays one query value. */
export function assistantDetailQuery(assistantId: string): string {
  return `${ASSISTANT_PATH}?assistantId=${encodeURIComponent(assistantId.trim())}`;
}

export async function fetchAssistantDetail(assistantId: string): Promise<AssistantDetail> {
  return readAssistantDetail(await fetchJSON<unknown>(assistantDetailQuery(assistantId)));
}

/** Short fields: a real value verbatim, otherwise the honest statement of the gap. */
export function detailText(value: string | null, emptyCopy?: string): string {
  if (value === null) return DETAIL_MISSING;
  if (emptyCopy !== undefined && value.trim() === "") return emptyCopy;
  return value;
}

/**
 * Status line: the server's label only. With no label the raw code stays visible
 * and says so — this module keeps no code→label table of its own.
 */
export function detailStatusText(row: Pick<AssistantDetail, "status" | "statusLabel">): string {
  if (row.statusLabel !== null && row.statusLabel !== "") return row.statusLabel;
  if (row.status !== null) return `${row.status}（服务端未给标签）`;
  return DETAIL_MISSING;
}

/**
 * Timestamps arrive as `2026-11-14T09:29:03+08:00`. Only the minutes are cut;
 * a string without that +08:00 offset prints verbatim and is labelled 「上游原文」
 * instead of being asserted to be Beijing time.
 */
export function detailTimeText(value: string | null): string {
  if (value === null) return DETAIL_MISSING;
  const trimmed = value.trim();
  const hit = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}):\d{2}(?:\.\d+)?\+08:00$/.exec(trimmed);
  if (hit !== null) return `${hit[1]} ${hit[2]}（北京时间）`;
  return `${trimmed}（上游原文，未带 +08:00 偏移）`;
}

/** Numbers are printed as-is; a missing one is never 0. */
export function detailNumber(value: number | null): string {
  return value === null ? DETAIL_MISSING : String(value);
}

/** Either a body to render in `<pre>`, or the sentence that replaces it. */
export type DetailBody = { kind: "body"; text: string } | { kind: "note"; text: string };

/**
 * Prompt fields. `""` is 「未配置」 — the upstream says there is none — while
 * `null` is 「上游未返回」; an empty one renders no `<pre>` at all.
 */
export function detailPrompt(value: string | null, emptyCopy: string): DetailBody {
  if (value === null) return { kind: "note", text: DETAIL_MISSING };
  if (value.trim() === "") return { kind: "note", text: emptyCopy };
  return { kind: "body", text: value };
}

/**
 * Binding counts. The upstream sends numbers only, never per-item titles, so a
 * null slot reads 「未返回」 rather than 0 — and the panel says the titles are
 * not in the answer at all.
 */
export function detailBindings(row: Pick<AssistantDetail, "flowCount" | "toolCount" | "knowledgeCount">): string {
  const slot = (n: number | null) => (n === null ? "未返回" : String(n));
  return `流程 ${slot(row.flowCount)} · 工具 ${slot(row.toolCount)} · 知识库 ${slot(row.knowledgeCount)}`;
}

export interface DetailFailure {
  /** Sentence layer, from the shared failure-key table (404 is its own truth). */
  headline: string;
  /** Which read port failed — rendered next to the sentence, always literal. */
  port: string;
  status: number;
  requestId: string | null;
  technical: string | null;
}

/** 404 says the record is gone; a bad body says the shape drifted; all else is read_failed. */
export function detailFailure(err: unknown, info: FailureInfo = failureInfo(err)): DetailFailure {
  let headline: string;
  if (info.status === 404) headline = "上游没有这条记录（可能已删除）。";
  else if (err instanceof AssistantShapeError) headline = failureCopy("bad_shape", { segment: "助手记录", field: "详情" }).headline;
  else headline = failureCopy("read_failed").headline;
  return {
    headline,
    port: ASSISTANT_PATH,
    status: info.status,
    requestId: info.requestId,
    technical: info.technical,
  };
}

/** Failure key per status: 401/403/404 are one neutral body; a bad body is bad_shape. */
export function readFailure(err: unknown, info: FailureInfo = failureInfo(err)): WorkflowsFailure {
  let key: FailureKey = "read_failed";
  if (err instanceof WorkflowShapeError) key = "bad_shape";
  else if (info.status === 401 || info.status === 403 || info.status === 404) key = "forbidden";
  const copy = failureCopy(key, { subject: "工作流清单", segment: "items", field: "工作流" });
  return {
    headline: copy.headline,
    port: WORKFLOWS_PATH,
    status: info.status,
    requestId: info.requestId,
    technical: info.technical,
  };
}
