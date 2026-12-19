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
 * - `write` is an upstream marker: the row action (上线/下线) is rendered only
 *   when it is `true`. It is not a permission answer — the upstream write port
 *   decides publish/unpublish at the moment of the call, and its refusal is
 *   shown verbatim (see `workflowWriteFailure`).
 * - a failed read never renders an empty list: the failure copy comes from
 *   `components/console/failureCopy.ts` and names the read port.
 */
import { ApiError } from "@/lib/api-error";
import { fetchJSON } from "@/lib/api";
import { csrfWriteHeaders } from "@/lib/csrf";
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
  /**
   * Upstream `write` marker. Only a literal `true` turns on the row action;
   * anything else (absent, false, non-boolean) leaves it off, so an unknown
   * answer never becomes a button that fails.
   */
  write: boolean;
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

/** 只认真正的布尔；缺失或坏形（"true"、1）一律 null —— 不把未知当 false。 */
function flagOrNull(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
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
    write: rec.write === true,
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
 * filter is chosen, so the unfiltered first read stays exactly
 * `/agent-api/api/workflows?limit=20`. `cursor` rides only when the user asked
 * for the next page — an opaque token from the previous response.
 */
export function workflowsQuery(
  limit: number = PAGE_LIMIT,
  flowType?: WorkflowTypeFilter | null,
  cursor?: string | null,
): string {
  const base = `${WORKFLOWS_PATH}?limit=${limit}${flowType ? `&flowType=${flowType}` : ""}`;
  return cursor === undefined || cursor === null || cursor === ""
    ? base
    : `${base}&cursor=${encodeURIComponent(cursor)}`;
}

export async function fetchWorkflows(
  limit: number = PAGE_LIMIT,
  flowType?: WorkflowTypeFilter | null,
  cursor: string | null = null,
): Promise<WorkflowPage> {
  return readWorkflowPage(await fetchJSON<unknown>(workflowsQuery(limit, flowType, cursor)));
}

/**
 * Append a next page to what is already on screen, keeping first-seen order.
 * Upstream is keyset-paged, but a row can still repeat across pages when the
 * table changes mid-paging; the same flowId must never render twice.
 */
export function appendWorkflowRows(current: WorkflowRow[], next: WorkflowRow[]): WorkflowRow[] {
  const seen = new Set(current.map((row) => row.flowId));
  const merged = [...current];
  for (const row of next) {
    if (seen.has(row.flowId)) continue;
    seen.add(row.flowId);
    merged.push(row);
  }
  return merged;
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
export const DETAIL_MISSING = "平台未返回";

/** Thrown when a 2xx answer is not an assistant record; distinct from a read error. */
export class AssistantShapeError extends Error {
  constructor(message = "assistant answer is not a record") {
    super(message);
    this.name = "AssistantShapeError";
  }
}

export type ModelLabelSource = "llm_list" | "not_found" | "no_model" | "unavailable";

/**
 * Only the fields the panel shows. 开场白 / 引导问题 / 知识库鉴权 / 共享态
 * 也在这里解析，因为上游确实提供了它们（BFF 契约已带），而「拿得到却不显示」
 * 会让用户以为助手没有开场白或没有鉴权设置。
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
  /** 上游 `model_name` 是编号（如 "2"）；BFF 把它解析成模型名，解析不到就是 null。 */
  modelLabel: string | null;
  modelLabelSource: ModelLabelSource;
  temperature: number | null;
  maxToken: number | null;
  prompt: string | null;
  systemPrompt: string | null;
  flowCount: number | null;
  toolCount: number | null;
  knowledgeCount: number | null;
  /** 开场白；`null` = 上游没给（「上游未返回」），`""` = 上游给了空串（「未设置」）。 */
  guideWord: string | null;
  guideQuestionCount: number | null;
  /** 知识库是否需要鉴权；`null` = 上游没给（读「上游未返回」，不当 false）。 */
  knowledgeAuth: boolean | null;
  isShared: boolean | null;
  canShare: boolean | null;
}

const MODEL_LABEL_SOURCES: readonly ModelLabelSource[] = ["llm_list", "not_found", "no_model", "unavailable"];

/** 只认这四个值；缺失或坏形 ⇒ `unavailable`（不把未知当「已解析」）。 */
function modelLabelSourceOf(value: unknown): ModelLabelSource {
  return typeof value === "string" && (MODEL_LABEL_SOURCES as readonly string[]).includes(value)
    ? (value as ModelLabelSource)
    : "unavailable";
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
    modelLabel: cleanText(body.modelLabel),
    modelLabelSource: modelLabelSourceOf(body.modelLabelSource),
    temperature: numberOrNull(body.temperature),
    maxToken: numberOrNull(body.maxToken),
    prompt: bodyText(body.prompt),
    systemPrompt: bodyText(body.systemPrompt),
    flowCount: numberOrNull(body.flowCount),
    toolCount: numberOrNull(body.toolCount),
    knowledgeCount: numberOrNull(body.knowledgeCount),
    guideWord: bodyText(body.guideWord),
    guideQuestionCount: numberOrNull(body.guideQuestionCount),
    knowledgeAuth: flagOrNull(body.knowledgeAuth),
    isShared: flagOrNull(body.isShared),
    canShare: flagOrNull(body.canShare),
  };
}

/** 布尔字段的三态文案：null 说「上游未返回」，true/false 各给一句中文，绝不当 0/false 猜。 */
export function detailFlag(value: boolean | null, yes: string, no: string): string {
  return value === null ? DETAIL_MISSING : value ? yes : no;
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
  return `${trimmed}（平台原文，未带 +08:00 偏移）`;
}

/**
 * 模型这一格：优先服务端解析出的名字；解析不到时把上游编号照实留在屏上，
 * 并说明为什么没有名字——不拿编号冒充模型名，也不留空。
 */
export function detailModelText(row: Pick<AssistantDetail, "modelName" | "modelLabel" | "modelLabelSource">): string {
  if (row.modelLabel !== null && row.modelLabel.trim() !== "") return row.modelLabel;
  const raw = row.modelName;
  if (raw === null || raw.trim() === "") {
    return row.modelLabelSource === "no_model" ? "未设置模型" : DETAIL_MISSING;
  }
  if (row.modelLabelSource === "unavailable") return `${raw}（模型清单未取到，无法解析名称）`;
  if (row.modelLabelSource === "not_found") return `${raw}（模型清单里没有这个编号）`;
  return raw;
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
  if (info.status === 404) headline = "平台没有这条记录（可能已删除）。";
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

/**
 * ── Write: `POST /agent-api/api/workflow-status` ─────────────────────────────
 *
 * 上下线不是「本地改个字段」：BFF 先读管理租户、再按 `flowType` 走上游写口
 * （助手走 `/assistant/status`，工作流走 `versions` + `PATCH /workflow/status`，
 * 托管没有写口），写完**回读一次**再把 `verified` 一起回来。所以这里只有两种
 * 输出：「已提交并回读一致」或「已提交，回读未确认（读数）」——没有第三种
 * 乐观措辞，也不在提交成功时自己宣布状态。
 *
 * 只有 `row.write === true` 的行才渲染按钮。`write` 是上游「可写应用」标记，
 * **不是** publish 权限；权限由上游写口在下单时判，被拒就照原话上屏
 * （`workflowWriteFailure`），不预先替用户下结论。
 *
 * 无 CSRF cookie 时**一个字节都不发**：`WorkflowWriteUnavailableError` 直接
 * 让调用方显示「需要登录」，而不是发出去换一个 401。
 */
export const WORKFLOW_STATUS_PATH = "/agent-api/api/workflow-status";

export type WorkflowStatusTarget = "online" | "offline";

/** 按钮与确认行上的动作词，唯一的 1/2 语义在服务端，这里只是动词。 */
export function statusTargetLabel(target: WorkflowStatusTarget): string {
  return target === "online" ? "上线" : "下线";
}

/**
 * The one status transition a row's current code allows. `null` when the code is
 * absent or unknown — the page then offers no button at all, because picking a
 * direction from a code we cannot read would be a guess, not an action.
 */
export function nextStatusTarget(row: Pick<WorkflowRow, "status">): WorkflowStatusTarget | null {
  if (row.status === 1) return "online";
  if (row.status === 2) return "offline";
  return null;
}

/**
 * Why a row gets no button — the sentence the cell renders instead. `null` means
 * the row may be switched. Order matters: the upstream marker first (it is the
 * upstream's own statement), then the type gate, then an unreadable status.
 */
export function writeBlockedReason(row: Pick<WorkflowRow, "write" | "flowType" | "status">): string | null {
  if (row.write !== true) return "平台标记这条不可写";
  if (row.flowType !== 5 && row.flowType !== 10) return "这类记录没有上下线写操作";
  if (nextStatusTarget(row) === null) return "平台没给可用状态码，无法判断切换方向";
  return null;
}

/** 没有写入会话（无 CSRF cookie）。调用方必须显示这句，绝不发写。 */
export class WorkflowWriteUnavailableError extends Error {
  constructor() {
    super("需要登录后才能切换上下线。当前没有可用的写入会话，请先登录。");
    this.name = "WorkflowWriteUnavailableError";
  }
}

/** Thrown when a 2xx write answer is not the status record; distinct from a write error. */
export class WorkflowStatusShapeError extends Error {
  constructor(message = "workflow status answer is not a record") {
    super(message);
    this.name = "WorkflowStatusShapeError";
  }
}

export interface WorkflowStatusAnswer {
  flowId: string;
  flowType: number | null;
  /** What this call asked for (server echo), and what it then read back. */
  requestedStatus: number | null;
  requestedLabel: string | null;
  status: number | null;
  statusLabel: string | null;
  /** True only when the read-back equals the target; never assumed. */
  verified: boolean;
  /** Why the read-back does not confirm the target (upstream reading verbatim). */
  verifyNote: string | null;
}

export function readWorkflowStatusAnswer(payload: unknown): WorkflowStatusAnswer {
  const body = record(payload);
  if (body === null) throw new WorkflowStatusShapeError("workflow status answer is not an object");
  return {
    flowId: cleanText(body.flowId) ?? "",
    flowType: numberOrNull(body.flowType),
    requestedStatus: numberOrNull(body.requestedStatus),
    requestedLabel: cleanText(body.requestedLabel),
    status: numberOrNull(body.status),
    statusLabel: cleanText(body.statusLabel),
    verified: body.verified === true,
    verifyNote: cleanText(body.verifyNote),
  };
}

/** One key per click: the BFF logs it, and a retried click is its own attempt. */
function writeKey(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi !== undefined && typeof cryptoApi.randomUUID === "function") return cryptoApi.randomUUID();
  return `wf-status-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/**
 * Switch one row online/offline. `flowType` is required: the server routes on it
 * and refuses to guess, so a row without a usable type never offers the action.
 */
export async function setWorkflowStatus(input: {
  flowId: string;
  flowType: number;
  status: WorkflowStatusTarget;
}): Promise<WorkflowStatusAnswer> {
  const csrf = csrfWriteHeaders();
  if (csrf === null) throw new WorkflowWriteUnavailableError();
  const answer = await fetchJSON<unknown>(WORKFLOW_STATUS_PATH, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "Idempotency-Key": writeKey(),
      ...csrf,
    },
    body: JSON.stringify({ flowId: input.flowId, flowType: input.flowType, status: input.status }),
  });
  return readWorkflowStatusAnswer(answer);
}

export interface WorkflowWriteFailure {
  /** Sentence layer only — no route, no status code, no upstream jargon. */
  headline: string;
  status: number;
  code: string | null;
  requestId: string | null;
  technical: string | null;
  /** The upstream `{http, biz}` pair when the server sent one. */
  upstream: string | null;
}

/**
 * 一句一码。写失败没有 `failureCopy` 的键可用（那七个键都是读侧口径），所以
 * 这里自建一张表；未收录的码落一句保守的通用句，绝不改写成「成功」或「没改动」
 * ——502 那种情况确实可能在写入之后才失败。
 */
const WRITE_FAILURE_SENTENCES: Readonly<Record<string, string>> = {
  "console.unauthenticated": "需要登录后才能切换上下线，这次没有改动。",
  "console.forbidden": "当前账号没有写入权限，这次没有改动。",
  "console.csrf_origin": "安全校验拦下了这次写入（来源不符），没有改动。",
  "console.csrf_token_mismatch": "安全校验拦下了这次写入（令牌不符），请刷新页面后重试。",
  "workflow.tenant_unresolved": "服务端读不到本次管理租户，这次没有发出写请求。",
  "workflow.tenant_required": "平台要求先选定管理租户，这次没有改动。",
  "workflow.tenant_changed": "平台的管理租户与本次不一致（可能刚被切换），这次没有改动，可重试。",
  "workflow.forbidden": "平台拒绝了这次操作：当前账号没有这条的上下线权限。",
  "workflow.not_found": "平台没有这条记录（可能已删除），这次没有改动。",
  "workflow.init_failed": "平台初始化校验没通过，状态没有改动。",
  "workflow.no_current_version": "这条没有可用版本，无法切换（服务端不猜版本）。",
  "workflow.status_unsupported": "托管应用没有上下线写操作，这次没有改动。",
  "workflow.bisheng_unauthenticated": "服务端没有可用的 Bisheng 登录态，这次没有发出写请求。",
};

const WRITE_FAILURE_FALLBACK =
  "没拿到平台的明确答复，这次是否已生效不确定；请先重新读取列表再判断。";

function errorBody(err: unknown): Record<string, unknown> | null {
  if (!(err instanceof ApiError)) return null;
  try {
    return record(JSON.parse(err.body));
  } catch {
    return null;
  }
}

export function workflowWriteFailure(err: unknown, info: FailureInfo = failureInfo(err)): WorkflowWriteFailure {
  if (err instanceof WorkflowWriteUnavailableError) {
    return { headline: err.message, status: 0, code: null, requestId: null, technical: null, upstream: null };
  }
  if (err instanceof WorkflowStatusShapeError) {
    return {
      headline: "这次写入的接口返回不是状态记录：切没切成功无法确认，请先重新读取列表。",
      status: info.status,
      code: null,
      requestId: info.requestId,
      technical: info.technical,
      upstream: null,
    };
  }
  const body = errorBody(err);
  const code = typeof body?.code === "string" ? body.code : null;
  const upstream =
    body?.upstream !== null && typeof body?.upstream === "object"
      ? JSON.stringify(body.upstream)
      : null;
  const headline =
    code !== null && WRITE_FAILURE_SENTENCES[code] !== undefined
      ? WRITE_FAILURE_SENTENCES[code]
      : WRITE_FAILURE_FALLBACK;
  return {
    headline,
    status: info.status,
    code,
    requestId: info.requestId,
    technical: info.technical,
    upstream,
  };
}
