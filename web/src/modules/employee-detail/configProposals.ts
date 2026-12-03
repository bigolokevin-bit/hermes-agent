/**
 * 配置变更提案（employee_config_proposal）——前端读写半。
 *
 * 后端契约（bff-v4-serve `apps/console/server.py` 路由注释 + 域侧
 * `services/domain/config_proposals.py`）：
 *  - GET  /api/config-proposals?employeeId=&status=&limit=&cursor=
 *        → {items:[投影]}；created_at 降序 keyset，status 过滤由域侧负责。
 *  - GET  /api/config-proposal?employeeId=&proposalId= → 单条投影。
 *  - POST /api/config-proposals {employeeId,payload,basedOnVersionId?,changeNote?}
 *  - POST /api/config-proposal-approve {employeeId,proposalId,approvalRef?}
 *    （只收 approvalRef；没有 changeNote / effectiveFrom）
 *  - POST /api/config-proposal-reject  {employeeId,proposalId,decisionNote}
 *    （字段名是 decisionNote，必填非空）
 *
 * 投影：{proposalId,status,payload,diff,changeNote,basedOnVersionId,proposedBy,
 * decidedBy,decidedAt,decisionNote,createdAt,updatedAt,changes}。
 *
 * 两条纪律（与本仓 employeeEdits 同款）：
 *  1. 提案只是意图；批准 = 服务端走现有版本写口新建版本。前端不宣称
 *     「立即生效」，生效时间只认回包 effectiveFrom。
 *  2. 字段级 diff 只认服务端 `diff`（before/after）。拿不到就如实说
 *     「服务端未返回 diff」，绝不前端自算。
 */
import { fetchJSON } from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import { csrfWriteHeaders } from "@/lib/csrf";
import {
  NoWriteSessionError,
  buildBudgetPatch,
  newIdempotencyKey,
  readBudgetObject,
} from "./employeeEdits";

type Rec = Record<string, unknown>;

export const PROPOSALS_URL = "/agent-api/api/config-proposals";
export const PROPOSAL_DETAIL_URL = "/agent-api/api/config-proposal";
export const PROPOSAL_APPROVE_URL = "/agent-api/api/config-proposal-approve";
export const PROPOSAL_REJECT_URL = "/agent-api/api/config-proposal-reject";

/** 一页取多少条。游标分页，翻页只追加，不把「本页条数」当总数。 */
export const PROPOSALS_PAGE_LIMIT = 20;
/** 域侧 `_parse_proposal_limit` 的上限；刷新重读时需要它，避免已加载多页被缩回一页。 */
export const PROPOSALS_MAX_LIMIT = 100;

export type ProposalStatusFilter = "all" | "pending" | "approved" | "rejected";

export const PROPOSAL_STATUS_FILTERS: ReadonlyArray<{ value: ProposalStatusFilter; label: string }> = [
  { value: "all", label: "全部状态" },
  { value: "pending", label: "待审批" },
  { value: "approved", label: "已批准" },
  { value: "rejected", label: "已驳回" },
];

/** 提案 payload 允许出现的 7 个键（域侧白名单，逐字拼写）。 */
export const PROPOSAL_PAYLOAD_KEYS = [
  "jobDescription",
  "knowledgeScopes",
  "skillRefs",
  "grantIds",
  "responsePolicy",
  "memoryScope",
  "budget",
] as const;

const PROPOSAL_FIELD_LABEL: Record<string, string> = {
  jobDescription: "岗位说明",
  knowledgeScopes: "知识范围",
  skillRefs: "技能",
  grantIds: "授权",
  responsePolicy: "响应策略",
  memoryScope: "记忆范围",
  budget: "预算",
};

/** 已知字段给中文标签；未来新增字段原样带出，不瞎译。 */
export function proposalFieldLabel(field: string): string {
  return PROPOSAL_FIELD_LABEL[field] ?? field;
}

function isRecord(value: unknown): value is Rec {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pickString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

/** 提案行 → 屏上标签。未知状态原样留在 title，不猜。 */
export function proposalStatusLabel(raw: string | null | undefined): string {
  switch ((raw ?? "").trim().toLowerCase()) {
    case "pending":
      return "待审批";
    case "approved":
      return "已批准";
    case "rejected":
      return "已驳回";
    default:
      return raw && raw.trim() ? "状态待核实" : "状态未回传";
  }
}

/** 提案行 → 提案 id（投影里是 `proposalId`；兼容 `id`）。 */
export function proposalIdOf(row: Rec): string | null {
  return pickString(row.proposalId, row.id);
}

/**
 * 提案对象 → 服务端字段级 diff 行。
 * `diff` 不是对象、或某项不是 {before,after} 形状 → null（如实说「未返回」）。
 */
export type ServerDiffRow = { field: string; label: string; before: unknown; after: unknown };

export function readServerDiff(proposal: Rec): ServerDiffRow[] | null {
  const diff = proposal.diff;
  if (!isRecord(diff)) return null;
  const rows: ServerDiffRow[] = [];
  for (const [field, entry] of Object.entries(diff)) {
    if (!isRecord(entry) || !("before" in entry) || !("after" in entry)) return null;
    rows.push({ field, label: proposalFieldLabel(field), before: entry.before, after: entry.after });
  }
  return rows;
}

/** diff 值 → 可换行文本；对象/数组用紧凑 JSON，null 明写「服务端返回 null」。 */
export function diffValueText(value: unknown): string {
  if (value === null || value === undefined) return "—（服务端返回 null）";
  if (typeof value === "string") return value === "" ? "（空字符串）" : value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  try {
    return JSON.stringify(value);
  } catch {
    return "（无法展示的值）";
  }
}

/** 列表 URL：status 只在非 all 时透传；cursor 只在有值时透传。 */
export function proposalListUrl(
  empId: string,
  filter: ProposalStatusFilter,
  cursor: string | null,
  limit: number = PROPOSALS_PAGE_LIMIT,
): string {
  const params = new URLSearchParams();
  params.set("employeeId", empId);
  params.set("limit", String(limit));
  if (filter !== "all") params.set("status", filter);
  if (cursor) params.set("cursor", cursor);
  return `${PROPOSALS_URL}?${params.toString()}`;
}

export type ProposalPage = { items: Rec[]; nextCursor: string | null };

/** 回包 → 页；`items` 不是数组 = 形状不符（bad_shape），不是空集。 */
export function readProposalPage(body: unknown): ProposalPage | null {
  if (!isRecord(body) || !Array.isArray(body.items)) return null;
  return {
    items: body.items.filter(isRecord),
    nextCursor: pickString(body.nextCursor, body.next_cursor),
  };
}

export function fetchProposalPage(
  empId: string,
  filter: ProposalStatusFilter,
  cursor: string | null,
  limit: number = PROPOSALS_PAGE_LIMIT,
): Promise<ProposalPage> {
  return fetchJSON<unknown>(proposalListUrl(empId, filter, cursor, limit)).then((body) => {
    const page = readProposalPage(body);
    if (!page) throw new Error("提案列表回包里没有 items 这一段，这一页读不到。");
    return page;
  });
}

export function proposalDetailUrl(empId: string, proposalId: string): string {
  const params = new URLSearchParams({ employeeId: empId, proposalId });
  return `${PROPOSAL_DETAIL_URL}?${params.toString()}`;
}

export function fetchProposalDetail(empId: string, proposalId: string): Promise<Rec> {
  return fetchJSON<unknown>(proposalDetailUrl(empId, proposalId)).then((body) => {
    if (!isRecord(body)) throw new Error("提案详情回包不是对象，这一条读不到。");
    return body;
  });
}

/** 写门：没有 CSRF cookie 不发网络（与 employeeEdits 同款）。 */
function writeHeaders(): Record<string, string> {
  const csrf = csrfWriteHeaders();
  if (!csrf) throw new NoWriteSessionError();
  return {
    "content-type": "application/json",
    "Idempotency-Key": newIdempotencyKey(),
    ...csrf,
  };
}

function ensureRecord(body: unknown, sentence: string): Rec {
  if (!isRecord(body)) throw new Error(sentence);
  return body;
}

/**
 * 从本页提交的最小提案：只改预算（budget，沿用 buildBudgetPatch，
 * 即除 monthlyCostUsd 外的 dailyTokens/perRunMaxUsd 原样保留；域侧
 * `_validate_budget` 要求三个子键齐全，不能只发被改的那一个）。
 * 基准版本取自请求前的生效配置行；读不到版本行就不提交（不猜基准）。
 */
export type BudgetProposalDraft =
  | { ok: true; payload: Rec; basedOnVersionId: string | null }
  | { ok: false; reason: string };

export function buildBudgetProposal(versionRow: Rec | null, limit: number | null): BudgetProposalDraft {
  if (!versionRow) {
    return {
      ok: false,
      reason: "读不到当前生效版本的行，拼不出提案基准；本条没有提交。",
    };
  }
  return {
    ok: true,
    payload: { budget: buildBudgetPatch(readBudgetObject(versionRow), limit) },
    basedOnVersionId: pickString(versionRow.id),
  };
}

export async function createConfigProposal(
  empId: string,
  payload: Rec,
  changeNote: string,
  basedOnVersionId: string | null,
): Promise<Rec> {
  const body: Rec = { employeeId: empId, payload, changeNote };
  if (basedOnVersionId) body.basedOnVersionId = basedOnVersionId;
  const res = await fetchJSON<unknown>(PROPOSALS_URL, {
    method: "POST",
    headers: writeHeaders(),
    body: JSON.stringify(body),
  });
  return ensureRecord(res, "后台说提案已提交，但回包不是提案对象；请刷新列表核对。");
}

export type ApprovedProposal = {
  proposalId: string | null;
  status: string | null;
  versionId: string | null;
  effectiveFrom: string | null;
};

export async function approveConfigProposal(
  empId: string,
  proposalId: string,
  approvalRef?: string,
): Promise<ApprovedProposal> {
  const body: Rec = { employeeId: empId, proposalId };
  if (approvalRef?.trim()) body.approvalRef = approvalRef.trim();
  const res = await fetchJSON<unknown>(PROPOSAL_APPROVE_URL, {
    method: "POST",
    headers: writeHeaders(),
    body: JSON.stringify(body),
  });
  const rec = ensureRecord(res, "后台说批准已受理，但回包不是对象；请刷新列表核对。");
  return {
    proposalId: pickString(rec.proposalId),
    status: pickString(rec.status),
    versionId: pickString(rec.versionId),
    effectiveFrom: pickString(rec.effectiveFrom),
  };
}

export async function rejectConfigProposal(
  empId: string,
  proposalId: string,
  decisionNote: string,
): Promise<Rec> {
  const note = decisionNote.trim();
  if (!note) throw new Error("驳回要写一句理由；这一条没有发出去。");
  const res = await fetchJSON<unknown>(PROPOSAL_REJECT_URL, {
    method: "POST",
    headers: writeHeaders(),
    body: JSON.stringify({ employeeId: empId, proposalId, decisionNote: note }),
  });
  return ensureRecord(res, "后台说驳回已受理，但回包不是对象；请刷新列表核对。");
}

/**
 * 409 `employee.proposal_conflict_base_version` 的冲突字段（服务端
 * details.conflicts）。拿不到就空数组 —— 不猜、不前端自算冲突。
 */
export function readConflictFields(err: unknown): string[] {
  if (!(err instanceof ApiError) || !err.body) return [];
  try {
    const parsed: unknown = JSON.parse(err.body);
    if (!isRecord(parsed) || !isRecord(parsed.details)) return [];
    const conflicts = parsed.details.conflicts;
    if (!Array.isArray(conflicts)) return [];
    return conflicts.filter((v): v is string => typeof v === "string" && v.trim() !== "");
  } catch {
    return [];
  }
}

/** ApiError → 列表/详情失败投影；工程字段只给 title 用，不上正文。 */
export function proposalReadFailure(err: unknown): {
  kind: "denied" | "error";
  status: number;
  code: string | null;
  message: string;
  requestId: string | null;
} {
  const api = err instanceof ApiError ? err : null;
  const status = api?.status ?? 0;
  let code: string | null = null;
  if (api?.body) {
    try {
      const parsed: unknown = JSON.parse(api.body);
      if (isRecord(parsed) && typeof parsed.code === "string") code = parsed.code;
    } catch {
      /* 非 JSON 信封 */
    }
  }
  return {
    kind: status === 403 || status === 404 ? "denied" : "error",
    status,
    code,
    message: api?.message ?? (err instanceof Error ? err.message : String(err)),
    requestId: api?.requestId ?? null,
  };
}
