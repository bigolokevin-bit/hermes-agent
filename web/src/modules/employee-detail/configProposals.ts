/**
 * 配置变更提案（employee_config_proposal）——前端只读审计半。
 *
 * 2026-12-17 用户拍板「保留纯读审计，去掉清空与写口」：三个写口
 * （POST /api/config-proposals、/api/config-proposal-approve、
 * /api/config-proposal-reject）已在 BFF 与域侧撤除（410 Gone），
 * 权限矩阵同步摘除 config.write 行；本文件只保留历史提案的读取。
 *
 * 后端契约（bff-v4-serve `apps/console/server.py` 路由注释 + 域侧
 * `services/domain/config_proposals.py`）：
 *  - GET  /api/config-proposals?employeeId=&status=&limit=&cursor=
 *        → {items:[投影]}；created_at 降序 keyset，status 过滤由域侧负责。
 *  - GET  /api/config-proposal?employeeId=&proposalId= → 单条投影。
 *
 * 投影：{proposalId,status,payload,diff,changeNote,basedOnVersionId,proposedBy,
 * decidedBy,decidedAt,decisionNote,createdAt,updatedAt,changes}。
 *
 * 纪律（与本仓 employeeEdits 同款）：字段级 diff 只认服务端 `diff`
 * （before/after）。拿不到就如实说「服务端未返回 diff」，绝不前端自算。
 */
import { fetchJSON } from "@/lib/api";
import { ApiError } from "@/lib/api-error";

type Rec = Record<string, unknown>;

export const PROPOSALS_URL = "/agent-api/api/config-proposals";
export const PROPOSAL_DETAIL_URL = "/agent-api/api/config-proposal";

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
    if (!page) throw new Error("提案列表的返回里没有 items 这一段，这一页读不到。");
    return page;
  });
}

export function proposalDetailUrl(empId: string, proposalId: string): string {
  const params = new URLSearchParams({ employeeId: empId, proposalId });
  return `${PROPOSAL_DETAIL_URL}?${params.toString()}`;
}

export function fetchProposalDetail(empId: string, proposalId: string): Promise<Rec> {
  return fetchJSON<unknown>(proposalDetailUrl(empId, proposalId)).then((body) => {
    if (!isRecord(body)) throw new Error("提案详情的返回不是对象，这一条读不到。");
    return body;
  });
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
