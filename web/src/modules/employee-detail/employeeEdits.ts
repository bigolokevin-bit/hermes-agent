/**
 * 员工详情「配置」三族写口（身份 / 生命周期 / 授权）——纯校验 + 请求封装。
 *
 * 后端契约（BFF 已接线并实测，2026-11-26）：
 *  - PATCH /api/employee?id=<id>
 *      头：If-Match=当前 revision（裸数字，W/"5" 会 409）、Idempotency-Key、
 *      Content-Type: application/json、X-Console-CSRF（cookie 双提交）。
 *      体：只允许 name/avatarRef/title/ownerUserId/managerEmployeeId/approvalRef/
 *      department；ownerUserId 恒 409 employee.approval_verification_unavailable，
 *      因此本模块不提供「转交责任人」写入，只给禁用说明。
 *      成功 200 回完整 employee，新 revision 只在响应体里（无 ETag 头）。
 *  - POST /api/employee-transitions {employeeId,to,reason,handoverTo?}
 *      offboarding→archived 域侧未实现（恒 409）⇒ UI 置灰说明。
 *  - POST /api/employee-grants / DELETE /api/employee-grants/<gid>?employeeId=
 *      新建返回 200（不是 201）grant_public；有效授权的唯一读口是
 *      GET /api/effective-config 的 grants[]，新 grant 要随下一版发布才可见。
 *
 * 纪律：本文不做任何「假装成功」的兜底；上游 code 原样交给界面显示。
 */
import { fetchJSON } from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import { csrfWriteHeaders } from "@/lib/csrf";

type Rec = Record<string, unknown>;

const EMPLOYEE_PATCH_URL = "/agent-api/api/employee";
const TRANSITIONS_URL = "/agent-api/api/employee-transitions";
const GRANTS_URL = "/agent-api/api/employee-grants";
const ACCESS_MEMBERS_URL = "/agent-api/api/employee-access-members";

/* ------------------------------------------------------------------ *
 * 通用：幂等键 / 错误投影
 * ------------------------------------------------------------------ */

/** 一次写入一个幂等键；失败重试同一动作时复用（由调用方持引）。 */
export function newIdempotencyKey(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  return `edw-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export type WriteFailure = {
  status: number;
  /** 上游机器码（`employee.immutable_field` 等）；无 JSON 信封时 null。 */
  code: string | null;
  /** 上游/前端的人话句。 */
  message: string;
  requestId: string | null;
  /** 405，或「404 且上游没给业务码」= 路由本身没接。 */
  readOnly: boolean;
  /** 409 request.precondition_failed：revision 过期，需重读。 */
  staleRevision: boolean;
  /** 428 request.precondition_required：没带 If-Match。 */
  missingPrecondition: boolean;
};

function bodyCode(body: string | null | undefined): string | null {
  if (!body) return null;
  try {
    const parsed: unknown = JSON.parse(body);
    if (parsed && typeof parsed === "object") {
      const code = (parsed as Rec).code;
      if (typeof code === "string" && code.trim()) return code.trim();
      const detail = (parsed as Rec).detail;
      if (detail && typeof detail === "object") {
        const nested = (detail as Rec).code;
        if (typeof nested === "string" && nested.trim()) return nested.trim();
      }
    }
  } catch {
    /* 非 JSON 信封 */
  }
  return null;
}

/** ApiError → 界面可直接显示的失败投影。绝不给写操作造「成功」。 */
export function writeFailure(err: unknown): WriteFailure {
  const api = err instanceof ApiError ? err : null;
  const status = api?.status ?? 0;
  const code = api ? bodyCode(api.body) : null;
  return {
    status,
    code,
    message: api?.message ?? (err instanceof Error ? err.message : String(err)),
    requestId: api?.requestId ?? null,
    readOnly: status === 405 || (status === 404 && code === null),
    staleRevision: status === 409 && code === "request.precondition_failed",
    missingPrecondition: status === 428 || code === "request.precondition_required",
  };
}

/** 屏上一行：`code · message`；没有 code 时只给 message。 */
export function failureLine(f: WriteFailure): string {
  return f.code ? `${f.code} · ${f.message}` : f.message;
}

/** 没有 CSRF cookie 时不发网络（与 tasks/approvals 同款纪律）。 */
export class NoWriteSessionError extends Error {
  constructor() {
    super("需要登录后才能提交。当前没有可用的写入会话，请先登录。");
    this.name = "NoWriteSessionError";
  }
}

function writeHeaders(extra: Record<string, string>, idempotencyKey?: string): Record<string, string> {
  const csrf = csrfWriteHeaders();
  if (!csrf) throw new NoWriteSessionError();
  return {
    "content-type": "application/json",
    "Idempotency-Key": idempotencyKey?.trim() ? idempotencyKey.trim() : newIdempotencyKey(),
    ...csrf,
    ...extra,
  };
}

/* ------------------------------------------------------------------ *
 * 身份与组织：草稿校验 + PATCH
 * ------------------------------------------------------------------ */

export const NAME_MAX = 40;
export const TITLE_MAX = 60;
export const DEPARTMENT_MAX = 64;

export type IdentityDraft = { name: string; title: string; department: string };

export type FieldIssue = { field: "name" | "title" | "department"; message: string };

/** 本地校验：name/title 非空且限长；department 可空（空=清空），非空 1..64。 */
export function validateIdentityDraft(draft: IdentityDraft): FieldIssue[] {
  const issues: FieldIssue[] = [];
  const name = draft.name.trim();
  const title = draft.title.trim();
  const department = draft.department.trim();
  if (!name) issues.push({ field: "name", message: "姓名不能为空。" });
  else if (name.length > NAME_MAX) issues.push({ field: "name", message: `姓名最多 ${NAME_MAX} 字。` });
  if (!title) issues.push({ field: "title", message: "岗位不能为空。" });
  else if (title.length > TITLE_MAX) issues.push({ field: "title", message: `岗位最多 ${TITLE_MAX} 字。` });
  if (department.length > DEPARTMENT_MAX) {
    issues.push({ field: "department", message: `部门最多 ${DEPARTMENT_MAX} 字；留空表示清空部门。` });
  }
  return issues;
}

export type IdentityPatch = { name?: string; title?: string; department?: string | null };

/** 只发真正变化的键；部门清空发 null（契约里 null/空串都=清空）。 */
export function buildIdentityPatch(original: IdentityDraft, draft: IdentityDraft): IdentityPatch {
  const patch: IdentityPatch = {};
  if (draft.name.trim() !== original.name.trim()) patch.name = draft.name.trim();
  if (draft.title.trim() !== original.title.trim()) patch.title = draft.title.trim();
  if (draft.department.trim() !== original.department.trim()) {
    const next = draft.department.trim();
    patch.department = next ? next : null;
  }
  return patch;
}

export function patchIsEmpty(patch: IdentityPatch): boolean {
  return Object.keys(patch).length === 0;
}

/** 成功后回包里取 revision（旧 revision + 1 仅作回包缺字段时的诚实兜底）。 */
export function revisionFrom(body: unknown, fallback: number | null): number | null {
  if (body && typeof body === "object") {
    const rev = (body as Rec).revision;
    if (typeof rev === "number" && Number.isFinite(rev)) return rev;
  }
  return fallback === null ? null : fallback + 1;
}

export async function saveEmployeeIdentity(
  empId: string,
  revision: number,
  patch: IdentityPatch,
): Promise<Rec> {
  if (patchIsEmpty(patch)) throw new Error("没有修改，未提交。");
  const body = await fetchJSON<unknown>(`${EMPLOYEE_PATCH_URL}?id=${encodeURIComponent(empId)}`, {
    method: "PATCH",
    headers: writeHeaders({ "If-Match": String(revision) }),
    body: JSON.stringify(patch),
  });
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error("后台说保存成功，但返回的不是员工档案；请刷新页面核对。");
  }
  return body as Rec;
}

/* ------------------------------------------------------------------ *
 * 生命周期：合法边 + POST transitions
 * ------------------------------------------------------------------ */

export const LIFECYCLE_STATES = ["draft", "onboarding", "active", "paused", "offboarding", "archived"] as const;
export type LifecycleState = (typeof LIFECYCLE_STATES)[number];

/** 合法迁移边（域侧口径）。offboarding→archived 未实现，单独标记。 */
const EDGES: Record<LifecycleState, LifecycleState[]> = {
  draft: ["onboarding"],
  onboarding: ["active"],
  active: ["paused", "offboarding"],
  paused: ["active", "offboarding"],
  offboarding: ["archived"],
  archived: [],
};

export type TransitionOption = {
  to: LifecycleState;
  label: string;
  enabled: boolean;
  /** 置灰原因（不 enabled 时必填，上屏 + title）。 */
  reason: string | null;
};

const TRANSITION_LABEL: Record<LifecycleState, string> = {
  draft: "转草稿",
  onboarding: "进入入职",
  active: "恢复在岗",
  paused: "暂停",
  offboarding: "开始离职交接",
  archived: "归档",
};

export function isLifecycleState(value: string | null | undefined): value is LifecycleState {
  return typeof value === "string" && (LIFECYCLE_STATES as readonly string[]).includes(value);
}

/** 当前态可达的按钮；offboarding→archived 恒 409 所以置灰并注明。 */
export function transitionOptions(state: string | null | undefined): TransitionOption[] {
  if (!isLifecycleState(state)) return [];
  return EDGES[state].map((to) => {
    if (state === "offboarding" && to === "archived") {
      return {
        to,
        label: TRANSITION_LABEL[to],
        enabled: false,
        reason: "域侧尚未实现「离职中 → 已归档」这条迁移（调用恒 409），先置灰。",
      };
    }
    return { to, label: TRANSITION_LABEL[to], enabled: true, reason: null };
  });
}

export function transitionNeedsHandover(to: LifecycleState): boolean {
  return to === "offboarding";
}

export type HandoverCandidate = { employeeId: string; name: string | null };

/** /api/employees 回包 → 交接候选（排除当前员工）。 */
export function readHandoverCandidates(body: unknown, selfId: string): HandoverCandidate[] {
  const items = body && typeof body === "object" && Array.isArray((body as Rec).items)
    ? ((body as Rec).items as unknown[])
    : [];
  const out: HandoverCandidate[] = [];
  for (const raw of items) {
    if (!raw || typeof raw !== "object") continue;
    const rec = raw as Rec;
    const id = rec.employeeId;
    if (typeof id !== "string" || !id.trim() || id === selfId) continue;
    const name = typeof rec.name === "string" && rec.name.trim() ? rec.name.trim() : null;
    out.push({ employeeId: id.trim(), name });
  }
  return out;
}

export async function postTransition(
  empId: string,
  to: LifecycleState,
  reason: string,
  handoverTo?: string | null,
): Promise<Rec> {
  const payload: Rec = { employeeId: empId, to, reason: reason.trim() };
  if (transitionNeedsHandover(to)) payload.handoverTo = (handoverTo ?? "").trim();
  const body = await fetchJSON<unknown>(TRANSITIONS_URL, {
    method: "POST",
    headers: writeHeaders({}),
    body: JSON.stringify(payload),
  });
  return body && typeof body === "object" && !Array.isArray(body) ? (body as Rec) : {};
}

/* ------------------------------------------------------------------ *
 * 授权：表单校验 + 创建 / 撤销
 * ------------------------------------------------------------------ */

export const SCOPE_TYPES = ["business_api", "data", "tool", "channel", "budget", "knowledge"] as const;
export const GRANT_SOURCES = ["role", "temporary", "delegation", "break_glass"] as const;
export type ScopeType = (typeof SCOPE_TYPES)[number];
export type GrantSource = (typeof GRANT_SOURCES)[number];

export const SCOPE_LABEL: Record<ScopeType, string> = {
  business_api: "业务接口",
  data: "数据",
  tool: "工具",
  channel: "通信渠道",
  budget: "预算",
  knowledge: "知识",
};

export const SOURCE_LABEL: Record<GrantSource, string> = {
  role: "角色",
  temporary: "临时",
  delegation: "委派",
  break_glass: "破玻璃",
};

export type GrantDraft = {
  scopeType: string;
  source: string;
  actions: string;
  expiresAt: string;
  approvalRef: string;
  selectorText: string;
};

export type GrantIssue = { field: keyof GrantDraft; message: string };

/** 递归查 `*`（选择器任何层级出现通配都被域侧拒）。 */
export function selectorHasWildcard(value: unknown): boolean {
  if (value === "*") return true;
  if (Array.isArray(value)) return value.some(selectorHasWildcard);
  if (value && typeof value === "object") return Object.values(value).some(selectorHasWildcard);
  return false;
}

/** 选择器文本 → 对象；失败给人话。空对象/通配都在本地拦下。 */
export function parseSelector(text: string): { value: Rec | null; error: string | null } {
  const trimmed = text.trim();
  if (!trimmed) return { value: null, error: "资源选择器不能为空（要一个 JSON 对象）。" };
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { value: null, error: "资源选择器不是合法 JSON，请检查括号与引号。" };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { value: null, error: "资源选择器必须是 JSON 对象，例如 {\"types\":[\"tool\"]}。" };
  }
  if (Object.keys(parsed as Rec).length === 0) {
    return { value: null, error: "资源选择器不能是空对象。" };
  }
  if (selectorHasWildcard(parsed)) {
    return { value: null, error: "资源选择器里不能出现通配符 *（域侧会拒绝）。" };
  }
  return { value: parsed as Rec, error: null };
}

/** actions 逗号/空白分隔 → 去重非空数组。 */
export function parseActions(text: string): string[] {
  return Array.from(
    new Set(
      text
        .split(/[,，\s]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
}

export function validateGrantDraft(draft: GrantDraft): GrantIssue[] {
  const issues: GrantIssue[] = [];
  if (!SCOPE_TYPES.includes(draft.scopeType as ScopeType)) {
    issues.push({ field: "scopeType", message: "先选授权范围。" });
  }
  if (!GRANT_SOURCES.includes(draft.source as GrantSource)) {
    issues.push({ field: "source", message: "先选授权来源。" });
  }
  if (parseActions(draft.actions).length === 0) {
    issues.push({ field: "actions", message: "动作至少填一个（逗号或空格分隔）。" });
  }
  const selector = parseSelector(draft.selectorText);
  if (selector.error) issues.push({ field: "selectorText", message: selector.error });
  if (!draft.expiresAt.trim()) {
    issues.push({ field: "expiresAt", message: "有效期是必填的（服务端没有默认值）。" });
  } else if (!Number.isFinite(Date.parse(draft.expiresAt))) {
    issues.push({ field: "expiresAt", message: "有效期格式无法识别，请重新选择时间。" });
  }
  if (draft.source !== "role" && draft.source.trim() && !draft.approvalRef.trim()) {
    issues.push({ field: "approvalRef", message: "非角色来源必须填审批引用（approvalRef）。" });
  }
  return issues;
}

/** datetime-local（本机时区）→ ISO-8601；空/非法回 null。 */
export function toIsoOrNull(local: string): string | null {
  if (!local.trim()) return null;
  const ms = Date.parse(local);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

/** datetime-local 的默认值：现在 + days 天（本机时区，供表单预填）。 */
export function defaultExpiryLocal(now: number, days = 7): string {
  const d = new Date(now + days * 86_400_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export type GrantBody = {
  employeeId: string;
  scopeType: ScopeType;
  source: GrantSource;
  resourceSelector: Rec;
  actions: string[];
  expiresAt: string;
  approvalRef?: string;
};

/** 校验通过的草稿 → 请求体（不含 scopeId；契约里没有这个字段）。 */
export function buildGrantBody(empId: string, draft: GrantDraft): GrantBody {
  const selector = parseSelector(draft.selectorText);
  if (selector.error || !selector.value) throw new Error(selector.error ?? "资源选择器无效。");
  const expiresAt = toIsoOrNull(draft.expiresAt);
  if (!expiresAt) throw new Error("有效期无效。");
  const body: GrantBody = {
    employeeId: empId,
    scopeType: draft.scopeType as ScopeType,
    source: draft.source as GrantSource,
    resourceSelector: selector.value,
    actions: parseActions(draft.actions),
    expiresAt,
  };
  if (draft.source !== "role" && draft.approvalRef.trim()) body.approvalRef = draft.approvalRef.trim();
  return body;
}

export type CreatedGrant = { id: string | null; raw: Rec };

/** 200 回包 → grant_public（id 形如 gr_…）；取不到 id 不编造。 */
export function readCreatedGrant(body: unknown): CreatedGrant {
  const raw = body && typeof body === "object" && !Array.isArray(body) ? (body as Rec) : {};
  const direct = raw.id;
  if (typeof direct === "string" && direct.trim()) return { id: direct.trim(), raw };
  const grant = raw.grant;
  if (grant && typeof grant === "object") {
    const nested = (grant as Rec).id;
    if (typeof nested === "string" && nested.trim()) return { id: nested.trim(), raw };
  }
  return { id: null, raw };
}

export async function createGrant(empId: string, draft: GrantDraft): Promise<CreatedGrant> {
  const body = buildGrantBody(empId, draft);
  const res = await fetchJSON<unknown>(GRANTS_URL, {
    method: "POST",
    headers: writeHeaders({}),
    body: JSON.stringify(body),
  });
  return readCreatedGrant(res);
}

export type RevokedGrant = { grantId: string; revokedAt: string | null };

export async function revokeGrant(empId: string, grantId: string): Promise<RevokedGrant> {
  const res = await fetchJSON<unknown>(
    `${GRANTS_URL}/${encodeURIComponent(grantId)}?employeeId=${encodeURIComponent(empId)}`,
    {
      method: "DELETE",
      headers: writeHeaders({}),
    },
  );
  const revokedAt =
    res && typeof res === "object" && typeof (res as Rec).revokedAt === "string"
      ? ((res as Rec).revokedAt as string)
      : null;
  return { grantId, revokedAt };
}

/* ------------------------------------------------------------------ *
 * 访问范围：accessMode 三态 + 白名单成员
 *
 * 契约（BFF / 域侧 ecf498ea，2026-11-29 核对）：
 *  - 员工读口回包带 accessMode：owner=仅负责人 / allowlist=负责人+白名单 / open=不限制。
 *    缺字段不等于 open —— 存量员工按 owner 执行，界面必须如实写「未设置」。
 *  - 改模式走既有 PATCH /api/employee?id=（If-Match + 幂等键 + CSRF），
 *    体里只带 accessMode；审计另记 employee.access_mode_changed。
 *  - 白名单写口：POST /api/employee-access-members {employeeId,subjectId}、
 *    DELETE /api/employee-access-members/<subjectId>?employeeId=。
 *  - 名单读口（2026-11-30 实测）：GET /api/employee-access-members?employeeId=<id>
 *    回 {items:[{subjectId,addedAt,addedBy}],memberCount,limit}；名单以 items 为准，
 *    写口成功后要重读这一口再渲染，不在前端拼接「本次会话新增」。
 *  - 上限 50 由域侧判（第 51 人 409 employee.access_allowlist_full）；重复添加幂等 200；
 *    空名单保存 allowlist 会被拒（域侧 400/409），前端不自己编门槛。
 * ------------------------------------------------------------------ */

export const ACCESS_MODES = ["owner", "allowlist", "open"] as const;
export type AccessMode = (typeof ACCESS_MODES)[number];

/** 域侧白名单上限（employee_access_member 唯一键行数）；界面只用来解释禁用原因。 */
export const ACCESS_MEMBER_MAX = 50;

export function isAccessMode(value: unknown): value is AccessMode {
  return typeof value === "string" && (ACCESS_MODES as readonly string[]).includes(value);
}

/** 读员工档案的 accessMode；缺失或未知值一律 null（调用方显示「未设置」）。 */
export function readAccessMode(rec: Rec | null | undefined): AccessMode | null {
  if (!rec) return null;
  const raw = rec.accessMode;
  return isAccessMode(raw) ? raw : null;
}

export async function saveEmployeeAccessMode(
  empId: string,
  revision: number,
  mode: AccessMode,
): Promise<Rec> {
  const body = await fetchJSON<unknown>(`${EMPLOYEE_PATCH_URL}?id=${encodeURIComponent(empId)}`, {
    method: "PATCH",
    headers: writeHeaders({ "If-Match": String(revision) }),
    body: JSON.stringify({ accessMode: mode }),
  });
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error("后台说保存成功，但返回的不是员工档案；请刷新页面核对。");
  }
  return body as Rec;
}

function memberCountOf(body: unknown): number | null {
  if (!body || typeof body !== "object") return null;
  const raw = (body as Rec).memberCount;
  return typeof raw === "number" && Number.isFinite(raw) ? raw : null;
}

export type AccessMemberAdded = { subjectId: string; added: boolean; memberCount: number | null };

export async function addAccessMember(empId: string, subjectId: string): Promise<AccessMemberAdded> {
  const res = await fetchJSON<unknown>(ACCESS_MEMBERS_URL, {
    method: "POST",
    headers: writeHeaders({}),
    body: JSON.stringify({ employeeId: empId, subjectId }),
  });
  const rec = res && typeof res === "object" && !Array.isArray(res) ? (res as Rec) : {};
  // 重复添加幂等 200：域侧用 added=false 表示「本来就在」。缺字段时按写入处理。
  return { subjectId, added: rec.added !== false, memberCount: memberCountOf(res) };
}

export type AccessMemberRemoved = { subjectId: string; memberCount: number | null };

export async function removeAccessMember(empId: string, subjectId: string): Promise<AccessMemberRemoved> {
  const res = await fetchJSON<unknown>(
    `${ACCESS_MEMBERS_URL}/${encodeURIComponent(subjectId)}?employeeId=${encodeURIComponent(empId)}`,
    { method: "DELETE", headers: writeHeaders({}) },
  );
  return { subjectId, memberCount: memberCountOf(res) };
}

/** 名单里的一行；addedAt/addedBy 缺失就 null，界面如实留「—」而不是编造。 */
export type AccessMember = { subjectId: string; addedAt: string | null; addedBy: string | null };

/** 名单读口回包投影：列表以 items 为准，limit 缺省由调用方按 ACCESS_MEMBER_MAX 兜。 */
export type AccessMemberPage = { items: AccessMember[]; memberCount: number | null; limit: number | null };

export function readAccessMemberPage(body: unknown): AccessMemberPage {
  const rec = body && typeof body === "object" && !Array.isArray(body) ? (body as Rec) : {};
  const items: AccessMember[] = [];
  if (Array.isArray(rec.items)) {
    for (const row of rec.items) {
      if (!row || typeof row !== "object" || Array.isArray(row)) continue;
      const r = row as Rec;
      const subjectId = typeof r.subjectId === "string" ? r.subjectId.trim() : "";
      if (!subjectId) continue;
      items.push({
        subjectId,
        addedAt: typeof r.addedAt === "string" && r.addedAt.trim() ? r.addedAt : null,
        addedBy: typeof r.addedBy === "string" && r.addedBy.trim() ? r.addedBy : null,
      });
    }
  }
  const limit = typeof rec.limit === "number" && Number.isFinite(rec.limit) ? rec.limit : null;
  return { items, memberCount: memberCountOf(body), limit };
}

/** 读白名单真名单；失败原样抛给界面（含上游 code），不在这里兜底成空集。 */
export async function fetchAccessMembers(empId: string): Promise<AccessMemberPage> {
  const body = await fetchJSON<unknown>(`${ACCESS_MEMBERS_URL}?employeeId=${encodeURIComponent(empId)}`);
  return readAccessMemberPage(body);
}

/* ------------------------------------------------------------------ *
 * 版本发布：POST /api/employee-versions（体里用 employeeId 定位）
 *
 * 契约（BFF 2026-11-26 实测）：
 *  - 必填键，只校验「键在场且非 null」：jobDescription、knowledgeScopes、
 *    skillRefs、grantIds、responsePolicy、memoryScope。
 *  - 选填：budget（缺省取默认预算）、effectiveFrom（缺省 now，且必须严格
 *    晚于最新版，否则 409 employee.version_effective_conflict）、changeNote。
 *  - grantIds 相对上一版新增 = 提权，没有 approvalRef 就 409
 *    employee.version_requires_approval；没有基础版本也 409。
 *  - 需 Idempotency-Key；写口双提交 CSRF 与其它写口同款。
 *  - 成功 200 回 version_public。
 * 纪律：预填只取最近一版真实回包；缺字段就留空并标「上一版无此字段」。
 * ------------------------------------------------------------------ */

const VERSIONS_URL = "/agent-api/api/employee-versions";

/** 发布表单的全部输入（列表类字段用一行一个的文本承载）。 */
export type VersionDraft = {
  jobDescription: string;
  knowledgeScopesText: string;
  skillRefsText: string;
  grantIdsText: string;
  responsePolicyText: string;
  memoryScopeText: string;
  budgetText: string;
  /** datetime-local；空=交给后端取 now。 */
  effectiveFrom: string;
  changeNote: string;
};

/** 报错可指向的表单字段：草稿键，外加两个集合类字段的对外名字
 *  （界面按 grantIds / skillRefs 定位，与请求体同名）。 */
export type VersionIssueField = keyof VersionDraft | "grantIds" | "skillRefs";

export type VersionFieldIssue = { field: VersionIssueField; message: string };

export const VERSION_FIELD_LABEL: Record<string, string> = {
  jobDescription: "岗位职责",
  knowledgeScopes: "知识范围",
  skillRefs: "技能引用",
  grantIds: "授权 ID",
  responsePolicy: "回复策略",
  memoryScope: "记忆范围",
  budget: "预算",
};

/** 列表文本 → 去重非空数组（换行/逗号/空格都算分隔）。 */
export function parseListText(text: string): string[] {
  return Array.from(
    new Set(
      text
        .split(/[\n,，\s]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
}

/** ISO → datetime-local（本机时区，分钟精度）；空/非法回 ""。 */
export function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function jsonText(value: unknown): string {
  if (value && typeof value === "object") return JSON.stringify(value, null, 2);
  return "";
}

function strList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : [];
}

export type VersionPrefill = {
  draft: VersionDraft;
  /** 最近一版回包里缺的必填键（界面标「上一版无此字段」，不编造值）。 */
  missing: string[];
  /** 预填来源版本（null = 一条版本都没有）。 */
  sourceVersionNo: number | null;
  sourceVersionId: string | null;
  sourceEffectiveFrom: string | null;
};

/**
 * 最近一版 → 发布表单初值。只读真实回包：缺哪个键就把哪个字段留空并记进
 * missing，绝不拿常量或默认值凑一个「看起来像上一版」的表单。
 */
export function readVersionDraft(latest: Rec | null): VersionPrefill {
  const missing: string[] = [];
  if (!latest) {
    return {
      draft: {
        jobDescription: "",
        knowledgeScopesText: "",
        skillRefsText: "",
        grantIdsText: "",
        responsePolicyText: "",
        memoryScopeText: "",
        budgetText: "",
        effectiveFrom: "",
        changeNote: "",
      },
      missing: [],
      sourceVersionNo: null,
      sourceVersionId: null,
      sourceEffectiveFrom: null,
    };
  }
  const jobDescription = typeof latest.jobDescription === "string" ? latest.jobDescription : "";
  if (typeof latest.jobDescription !== "string") missing.push("jobDescription");
  if (!Array.isArray(latest.knowledgeScopes)) missing.push("knowledgeScopes");
  if (!Array.isArray(latest.skillRefs)) missing.push("skillRefs");
  if (!Array.isArray(latest.grantIds)) missing.push("grantIds");
  if (!latest.responsePolicy || typeof latest.responsePolicy !== "object") missing.push("responsePolicy");
  if (!latest.memoryScope || typeof latest.memoryScope !== "object") missing.push("memoryScope");
  if (!latest.budget || typeof latest.budget !== "object") missing.push("budget");

  const effectiveFrom = typeof latest.effectiveFrom === "string" ? latest.effectiveFrom : "";
  // 默认值：严格晚于最新版的「下一个整分钟」。输入框只有分钟精度，直接 +1 秒
  // 会被秒截断成同一分钟（= 不晚于上一版，必然 409），所以向上取整到整分钟。
  const plusOne = Number.isFinite(Date.parse(effectiveFrom))
    ? isoToLocalInput(new Date(Math.ceil((Date.parse(effectiveFrom) + 1000) / 60000) * 60000).toISOString())
    : "";

  return {
    draft: {
      jobDescription,
      knowledgeScopesText: strList(latest.knowledgeScopes).join("\n"),
      skillRefsText: strList(latest.skillRefs).join("\n"),
      grantIdsText: strList(latest.grantIds).join("\n"),
      responsePolicyText: jsonText(latest.responsePolicy),
      memoryScopeText: jsonText(latest.memoryScope),
      budgetText: jsonText(latest.budget),
      effectiveFrom: plusOne,
      changeNote: "",
    },
    missing,
    sourceVersionNo: typeof latest.versionNo === "number" ? latest.versionNo : null,
    sourceVersionId: typeof latest.id === "string" ? latest.id : null,
    sourceEffectiveFrom: effectiveFrom || null,
  };
}

/* ------------------------------------------------------------------ *
 * 版本对比（纯函数，只读；不读网络、不写任何东西）
 * ------------------------------------------------------------------ */

export type VersionDiffMark = "新增" | "删除" | "修改" | "相同";

/** 对比字段的三类取值形制：文本、集合、对象。 */
export type VersionDiffKind = "text" | "list" | "object" | "time";

export type VersionDiffRow = {
  field: string;
  label: string;
  kind: VersionDiffKind;
  /** 当前生效版的显示值；null = 该版没有这个字段（不补默认值）。 */
  baseText: string | null;
  /** 被对比那一版的显示值；null 同上。 */
  targetText: string | null;
  mark: VersionDiffMark;
  /** 对象类字段的差异键名（只有两边都有值且不相等时才列）。 */
  diffKeys: string[];
};

/** 缺字段的界面措辞（同一句，页面与测试共用）。 */
export const VERSION_DIFF_MISSING = "该版无此字段";
/** 字段在、值是空的措辞——与「缺字段」严格区分。 */
export const VERSION_DIFF_EMPTY = "（空）";

/**
 * 固定 9 项：7 项配置 + 生效时间 + 变更说明。versionNo / createdBy 是身份列，
 * 已经显示在行首，不参与逐字段对比。
 */
const VERSION_DIFF_FIELDS: Array<{ field: string; label: string; kind: VersionDiffKind }> = [
  { field: "jobDescription", label: "岗位职责", kind: "text" },
  { field: "knowledgeScopes", label: "知识范围", kind: "list" },
  { field: "skillRefs", label: "技能引用", kind: "list" },
  { field: "grantIds", label: "授权 ID", kind: "list" },
  { field: "responsePolicy", label: "回复策略", kind: "object" },
  { field: "memoryScope", label: "记忆范围", kind: "object" },
  { field: "budget", label: "预算", kind: "object" },
  { field: "effectiveFrom", label: "生效时间", kind: "time" },
  { field: "changeNote", label: "变更说明", kind: "text" },
];

export const VERSION_DIFF_FIELD_NAMES = VERSION_DIFF_FIELDS.map((f) => f.field);

/** 键序无关的深比较序列化（数组保持原序，对象键先排序）。 */
function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    const rec = value as Rec;
    const out: Rec = {};
    for (const key of Object.keys(rec).sort()) out[key] = stableValue(rec[key]);
    return out;
  }
  return value;
}

function stableStringify(value: unknown): string {
  return JSON.stringify(stableValue(value)) ?? "null";
}

function absent(value: unknown): boolean {
  return value === undefined || value === null;
}

/** 集合类（字符串数组）→ 排序去重后的比较键 + 展示串。 */
function listShape(value: unknown): { key: string; text: string } {
  const items = (Array.isArray(value) ? value : [value])
    .filter((x) => x !== undefined && x !== null)
    .map((x) => String(x))
    .sort();
  const unique = items.filter((x, i) => i === 0 || items[i - 1] !== x);
  return {
    key: JSON.stringify(unique),
    text: unique.length > 0 ? unique.join("、") : VERSION_DIFF_EMPTY,
  };
}

/** 对象类按紧凑 JSON 展示（不截断：屏幕窄就换行，别藏内容）。 */
function objectShape(value: unknown): { key: string; text: string } {
  const json = stableStringify(value);
  return { key: json, text: json };
}

function shapeOf(kind: VersionDiffKind, value: unknown): { key: string | null; text: string | null } {
  if (absent(value)) return { key: null, text: null };
  if (kind === "list") return listShape(value);
  if (kind === "object") {
    if (typeof value !== "object" || Array.isArray(value)) {
      return { key: stableStringify(value), text: String(value) };
    }
    return objectShape(value);
  }
  const text = typeof value === "string" ? value : String(value);
  return { key: text, text: text.trim() === "" ? VERSION_DIFF_EMPTY : text };
}

/** 对象两边都有值时的顶层差异键（按字母序，空串不列）。 */
function differingKeys(base: unknown, target: unknown): string[] {
  if (!base || !target || typeof base !== "object" || typeof target !== "object") return [];
  const a = base as Rec;
  const b = target as Rec;
  const keys = Array.from(new Set([...Object.keys(a), ...Object.keys(b)])).sort();
  return keys.filter((key) => stableStringify(a[key]) !== stableStringify(b[key]));
}

/**
 * 当前生效版 → 某一历史版，逐字段比较。
 *
 * 方向写死为「生效版 → 该版」：新增 = 该版有而生效版没有；删除 = 生效版有而
 * 该版没有；修改 = 两边都有且取值不同。两边都没有这个键 → 相同（都是缺）。
 */
export function diffVersionFields(base: Rec, target: Rec): VersionDiffRow[] {
  return VERSION_DIFF_FIELDS.map(({ field, label, kind }) => {
    const from = shapeOf(kind, base[field]);
    const to = shapeOf(kind, target[field]);
    let mark: VersionDiffMark;
    if (from.key === null && to.key === null) mark = "相同";
    else if (to.key === null) mark = "删除";
    else if (from.key === null) mark = "新增";
    else mark = from.key === to.key ? "相同" : "修改";
    const keys = kind === "object" && mark === "修改" ? differingKeys(base[field], target[field]) : [];
    return { field, label, kind, baseText: from.text, targetText: to.text, mark, diffKeys: keys };
  });
}

function parseJsonObject(text: string, label: string): { value: Rec | null; error: string | null } {
  const trimmed = text.trim();
  if (!trimmed) return { value: null, error: `${label}不能为空（要一个 JSON 对象）。` };
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { value: null, error: `${label}不是合法 JSON，请检查括号与引号。` };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { value: null, error: `${label}必须是 JSON 对象。` };
  }
  return { value: parsed as Rec, error: null };
}

/** 岗位职责的字数区间（对 trim 后的值计数）。 */
export const VERSION_JOB_MIN = 10;
export const VERSION_JOB_MAX = 4000;

/** 授权 ID 的形态契约：`gr_` + 至少 6 位十六进制。 */
export const GRANT_ID_PATTERN = /^gr_[0-9A-Fa-f]{6,}$/;

/**
 * 存在性校验的可用清单（技能名 / 授权 ID）。某一项为 null 或省略 = 该清单
 * 未就绪（仍在加载、读取失败，或确实是空集）：跳过存在性校验，不因未加载
 * 而把用户填的每一项都报成「不存在」。
 */
export type VersionScope = {
  skillNames?: string[] | null;
  grantIds?: string[] | null;
};

/** 校验区固定措辞：至少一路清单没就绪时要明说「没校验」，不假装查过。 */
export const VERSION_SCOPE_UNCHECKED = "存在性未校验（列表未就绪）";

export function versionScopeUnchecked(scope?: VersionScope): boolean {
  return !scope?.skillNames || !scope?.grantIds;
}

/**
 * 本地校验。effectiveFrom 早于最新版一律在本地拦下（后端会 409
 * employee.version_effective_conflict），错误句给出上一版的真时间；与上一版
 * 相等放行（后端按「不早于」判）。
 */
export function validateVersionDraft(
  draft: VersionDraft,
  latestEffectiveFrom: string | null,
  scope?: VersionScope,
): VersionFieldIssue[] {
  const issues: VersionFieldIssue[] = [];
  const job = draft.jobDescription.trim();
  if (job.length < VERSION_JOB_MIN || job.length > VERSION_JOB_MAX) {
    issues.push({ field: "jobDescription", message: `岗位职责需 ${VERSION_JOB_MIN}–${VERSION_JOB_MAX} 字` });
  }
  const policy = parseJsonObject(draft.responsePolicyText, "回复策略");
  if (policy.error) issues.push({ field: "responsePolicyText", message: policy.error });
  const memory = parseJsonObject(draft.memoryScopeText, "记忆范围");
  if (memory.error) issues.push({ field: "memoryScopeText", message: memory.error });
  if (draft.budgetText.trim()) {
    const budget = parseJsonObject(draft.budgetText, "预算");
    if (budget.error) issues.push({ field: "budgetText", message: budget.error });
  }
  if (draft.effectiveFrom.trim()) {
    const ms = Date.parse(draft.effectiveFrom);
    if (!Number.isFinite(ms)) {
      issues.push({ field: "effectiveFrom", message: "生效时间格式无法识别，请重新选择。" });
    } else if (latestEffectiveFrom && Number.isFinite(Date.parse(latestEffectiveFrom))) {
      const prev = Date.parse(latestEffectiveFrom);
      if (ms < prev) {
        issues.push({
          field: "effectiveFrom",
          message: `生效时间不得早于上一版（${isoToLocalInput(latestEffectiveFrom).replace("T", " ")} 或之后）。`,
        });
      }
    }
  }

  // 授权 ID 先看形态：手抄的编号最容易多一位、少一位或少了 gr_ 前缀。
  const grantIds = parseListText(draft.grantIdsText);
  for (const id of grantIds) {
    if (!GRANT_ID_PATTERN.test(id)) {
      issues.push({ field: "grantIds", message: `授权 ID 形态不对：${id}` });
    }
  }

  // 存在性只在清单就绪时判；未就绪一律跳过（界面另有「存在性未校验」提示）。
  const skillNames = scope?.skillNames;
  if (skillNames) {
    const known = new Set(skillNames);
    for (const name of parseListText(draft.skillRefsText)) {
      if (!known.has(name)) {
        issues.push({ field: "skillRefs", message: `该技能/授权不在当前可用范围内：${name}` });
      }
    }
  }
  const availableGrants = scope?.grantIds;
  if (availableGrants) {
    const known = new Set(availableGrants);
    for (const id of grantIds) {
      if (!known.has(id)) {
        issues.push({ field: "grantIds", message: `该技能/授权不在当前可用范围内：${id}` });
      }
    }
  }
  return issues;
}

/** 相对上一版新增的授权 ID（提权判定与「本次新增 N 条」同一口径）。 */
export function newGrantIds(selected: string[], previous: string[]): string[] {
  const prev = new Set(previous);
  return selected.filter((id) => !prev.has(id));
}

/** 校验过的草稿 → 请求体（选填项空着就整个不发，让后端取缺省值）。 */
export function buildVersionBody(empId: string, draft: VersionDraft): Rec {
  const policy = parseJsonObject(draft.responsePolicyText, "回复策略");
  if (policy.error || !policy.value) throw new Error(policy.error ?? "回复策略无效。");
  const memory = parseJsonObject(draft.memoryScopeText, "记忆范围");
  if (memory.error || !memory.value) throw new Error(memory.error ?? "记忆范围无效。");
  const body: Rec = {
    employeeId: empId,
    jobDescription: draft.jobDescription.trim(),
    knowledgeScopes: parseListText(draft.knowledgeScopesText),
    skillRefs: parseListText(draft.skillRefsText),
    grantIds: parseListText(draft.grantIdsText),
    responsePolicy: policy.value,
    memoryScope: memory.value,
  };
  if (draft.budgetText.trim()) {
    const budget = parseJsonObject(draft.budgetText, "预算");
    if (budget.error || !budget.value) throw new Error(budget.error ?? "预算无效。");
    body.budget = budget.value;
  }
  const effectiveFrom = toIsoOrNull(draft.effectiveFrom);
  if (effectiveFrom) body.effectiveFrom = effectiveFrom;
  if (draft.changeNote.trim()) body.changeNote = draft.changeNote.trim();
  return body;
}

export type PublishedVersion = {
  id: string | null;
  versionNo: number | null;
  effectiveFrom: string | null;
  raw: Rec;
};

/** 200 回包 → version_public（也兼容 `{version:{…}}` 的包法）；取不到 id 不编造。 */
export function readPublishedVersion(body: unknown): PublishedVersion {
  const raw = body && typeof body === "object" && !Array.isArray(body) ? (body as Rec) : {};
  const nested = raw.version && typeof raw.version === "object" && !Array.isArray(raw.version) ? (raw.version as Rec) : raw;
  return {
    id: typeof nested.id === "string" && nested.id.trim() ? nested.id.trim() : null,
    versionNo: typeof nested.versionNo === "number" && Number.isFinite(nested.versionNo) ? nested.versionNo : null,
    effectiveFrom: typeof nested.effectiveFrom === "string" && nested.effectiveFrom.trim() ? nested.effectiveFrom.trim() : null,
    raw,
  };
}

export async function publishVersion(
  empId: string,
  draft: VersionDraft,
  idempotencyKey?: string,
): Promise<PublishedVersion> {
  const body = buildVersionBody(empId, draft);
  const res = await fetchJSON<unknown>(VERSIONS_URL, {
    method: "POST",
    headers: writeHeaders({}, idempotencyKey),
    body: JSON.stringify(body),
  });
  if (!res || typeof res !== "object" || Array.isArray(res)) {
    throw new Error("后台说发布成功，但返回的不是版本对象；请刷新版本列表核对。");
  }
  return readPublishedVersion(res);
}

export type VersionFailure = {
  text: string;
  requestId: string | null;
  readOnly: boolean;
  code: string | null;
  /** 409 employee.version_requires_approval：新增授权需审批引用。 */
  needsApproval: boolean;
  /** 409 employee.version_effective_conflict：时间不晚于上一版。 */
  conflict: boolean;
};

/**
 * 发布失败的界面投影：两条已知 409 给人话，404/405 老实降级只读，
 * 其余原样带上游 code 与 message。绝不给发布造「成功」。
 */
export function versionFailure(err: unknown, latestLabel: string | null): VersionFailure {
  if (err instanceof NoWriteSessionError) {
    return { text: err.message, requestId: null, readOnly: false, code: null, needsApproval: false, conflict: false };
  }
  const f = writeFailure(err);
  const code = f.code;
  const needsApproval = f.status === 409 && code === "employee.version_requires_approval";
  const conflict = f.status === 409 && code === "employee.version_effective_conflict";
  const readOnly = f.status === 404 || f.status === 405 || f.readOnly;
  let text: string;
  if (needsApproval) {
    text = "本次新增了授权，属于提权：需要审批引用才能发布。请先走审批流程，再带上审批引用重发。";
  } else if (conflict) {
    text = `生效时间必须晚于上一版${latestLabel ? `（${latestLabel}）` : ""}。`;
  } else if (readOnly) {
    text = `写操作平台未提供，已降级为只读。${failureLine(f)}`;
  } else {
    text = `发布没有成功：${failureLine(f)}`;
  }
  return { text, requestId: f.requestId, readOnly, code, needsApproval, conflict };
}

/* ------------------------------------------------------------------ *
 * 实时配置读口 / 预算 PATCH 写口
 *
 * 契约（BFF 2026-11-30，与身份写口同一封装）：
 *  - 读口 GET /api/effective-config?id= 带 liveConfig: object|null 与
 *    overrides: string[]（被实时层覆盖的字段名）。
 *  - 预算仍可走 PATCH /api/employee?id=（If-Match 裸 revision + 幂等键 +
 *    CSRF 双提交）；知识范围已改走版本写入，见下方 buildKnowledgeVersionBody。
 * 纪律：缺 revision 不发写；失败原样交给界面，不造「成功」。
 * ------------------------------------------------------------------ */

export type EffectiveLive = {
  /** 实时层覆盖值；回包没有该键或不是对象时为 null。 */
  liveConfig: Rec | null;
  /** 被实时层覆盖的字段名（原始拼写）；不是数组就当空集。 */
  overrides: string[];
  /** 生效版本号；没有就 null（界面绝不补 0）。 */
  versionNo: number | null;
};

export function readEffectiveLive(body: unknown): EffectiveLive {
  const rec = body && typeof body === "object" && !Array.isArray(body) ? (body as Rec) : {};
  const live = rec.liveConfig;
  const version = rec.version && typeof rec.version === "object" && !Array.isArray(rec.version)
    ? (rec.version as Rec)
    : {};
  return {
    liveConfig: live && typeof live === "object" && !Array.isArray(live) ? (live as Rec) : null,
    overrides: Array.isArray(rec.overrides)
      ? (rec.overrides as unknown[]).filter((x): x is string => typeof x === "string")
      : [],
    versionNo:
      typeof version.versionNo === "number" && Number.isFinite(version.versionNo)
        ? version.versionNo
        : null,
  };
}

export function isOverridden(live: EffectiveLive, field: string): boolean {
  return live.overrides.includes(field);
}

/**
 * 月度预算上限在既有 budget 对象里的字段名。
 * 租户内所有读口（能力矩阵 / 侧栏配额 / 员工卡）都用 budget.monthlyCostUsd
 * 表示「月配额」，这里沿用同一拼写，不新造字段。
 */
export const BUDGET_LIMIT_KEY = "monthlyCostUsd";

export function readBudgetObject(rec: Rec | null | undefined): Rec | null {
  if (!rec) return null;
  const raw = rec.budget;
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Rec) : null;
}

export function budgetLimitOf(budget: Rec | null): number | null {
  if (!budget) return null;
  const raw = budget[BUDGET_LIMIT_KEY];
  return typeof raw === "number" && Number.isFinite(raw) ? raw : null;
}

export type CurrentBudget = { budget: Rec | null; limit: number | null; from: "live" | "archive" | null };

/**
 * 当前生效的预算对象：实时层优先（overrides 里有 budget 或 liveConfig 明写
 * 了 budget 键），否则取员工档案。两边都没有 = 未设置上限（null），不是 0。
 */
export function currentBudget(emp: Rec | null | undefined, live: EffectiveLive | null): CurrentBudget {
  const liveBudget = live?.liveConfig && Object.prototype.hasOwnProperty.call(live.liveConfig, "budget")
    ? readBudgetObject(live.liveConfig as Rec)
    : null;
  if (liveBudget) return { budget: liveBudget, limit: budgetLimitOf(liveBudget), from: "live" };
  if (live && isOverridden(live, "budget")) {
    // 实时层覆盖成空 = 该字段在实时层被清空，不能回落到档案旧值。
    return { budget: null, limit: null, from: "live" };
  }
  const archive = readBudgetObject(emp);
  return { budget: archive, limit: budgetLimitOf(archive), from: archive ? "archive" : null };
}

/** 数字输入 → 上限；空 = 未设置上限（null）。负数/非数字在本地拦下。 */
export function parseBudgetLimitInput(text: string): { value: number | null; error: string | null } {
  const trimmed = text.trim();
  if (!trimmed) return { value: null, error: null };
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return { value: null, error: "预算上限要填数字，例如 100。" };
  if (value < 0) return { value: null, error: "预算上限不能是负数；要清空请留空。" };
  return { value, error: null };
}

/** 保留 budget 里其它键，只改写月度上限；空值发 null（清空上限）。 */
export function buildBudgetPatch(budget: Rec | null, limit: number | null): Rec {
  return { ...(budget ?? {}), [BUDGET_LIMIT_KEY]: limit };
}

async function patchEmployeeProfile(empId: string, revision: number, patch: Rec): Promise<Rec> {
  const body = await fetchJSON<unknown>(`${EMPLOYEE_PATCH_URL}?id=${encodeURIComponent(empId)}`, {
    method: "PATCH",
    headers: writeHeaders({ "If-Match": String(revision) }),
    body: JSON.stringify(patch),
  });
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error("后台说保存成功，但返回的不是员工档案；请刷新页面核对。");
  }
  return body as Rec;
}

export async function saveEmployeeBudget(
  empId: string,
  revision: number,
  budget: Rec,
): Promise<Rec> {
  return patchEmployeeProfile(empId, revision, { budget });
}

/* ------------------------------------------------------------------ *
 * 表单取值（与既有读口同一拼写宽容度）
 * ------------------------------------------------------------------ */

export function readIdentityDraft(d: Rec): IdentityDraft {
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  return { name: str(d.name), title: str(d.title), department: str(d.department) };
}

export function readRevision(d: Rec): number | null {
  const rev = d.revision;
  return typeof rev === "number" && Number.isFinite(rev) ? rev : null;
}

/* ------------------------------------------------------------------ *
 * 预算改走「写新版本」（P1「配置即版本」前端半，2026-12-03）
 *
 * 契约（BFF b5134e8c EMPLOYEE_EDIT_ROUTES["/api/employee-versions"]，逐字核对）：
 *  - POST；id_keys ("employeeId",)；required_strings ("employeeId",)；
 *    required_present ("jobDescription", "knowledgeScopes", "skillRefs",
 *    "grantIds", "responsePolicy", "memoryScope") —— BFF 只查键在场，
 *    形状归域侧；employeeId/id 是定位字段，BFF 摘出后不进转发体。
 *  - budget 选填：缺省套 DEFAULT_BUDGET（dailyTokens 100000 /
 *    monthlyCostUsd 10.0 / perRunMaxUsd 0.5），**不是 0**；显式传入原样保留。
 *  - effectiveFrom 选填：缺省 now；不晚于最新版 → 409
 *    employee.version_effective_conflict。
 *  - 域侧预算形状校验（非负数值对象；负数/字符串/非法形状）→ 400
 *    employee.invalid_initial_version，语义拒绝，不得自动重试。
 *  - 成功 200 回 version_public：版本行立即写入、head 立即指向新版本，
 *    生效按 effectiveFrom（会话面影响没有回传依据 → 界面写「生效时机未知」）。
 * 纪律：不再 PATCH；组装不出完整版本体就不发请求（ok:false + 一行原因）。
 * ------------------------------------------------------------------ */

/** 完整版本体的六个必填业务字段（与 BFF required_present 逐字同拼写）。 */
export const VERSION_PRESENT_FIELDS = [
  "jobDescription",
  "knowledgeScopes",
  "skillRefs",
  "grantIds",
  "responsePolicy",
  "memoryScope",
] as const;

/** 预算版本写入固定的变更说明（版本行与审计同一句）。 */
export const BUDGET_VERSION_CHANGE_NOTE = "调整预算（管理台）";

/** 知识范围版本写入固定的变更说明（版本行与审计同一句）。 */
export const KNOWLEDGE_VERSION_CHANGE_NOTE = "调整知识范围（管理台）";

export type BudgetVersionPrecondition =
  | { ok: true; body: Rec }
  | { ok: false; reason: string };

/**
 * 生效版本行 + 六字段 → 完整版本体骨架：六个必填字段原样沿用生效值，
 * 任何一环缺位都回 ok:false + 一行原因——缺字段就拼一个「大概齐」的版本体
 * 发给后端，等于让管理台猜生产配置，不许。
 */
function completeVersionBody(empId: string, versionRow: Rec | null): BudgetVersionPrecondition {
  if (!empId.trim()) {
    return { ok: false, reason: "缺少员工编号，无法为该员工写版本；本条没有提交。" };
  }
  if (!versionRow) {
    return {
      ok: false,
      reason: "读不到当前生效版本（返回里没有版本行），拼不出完整版本体；本条没有提交。",
    };
  }
  const missing = VERSION_PRESENT_FIELDS.filter((field) => !(field in versionRow));
  if (missing.length > 0) {
    return {
      ok: false,
      reason: `当前生效配置缺少字段（${missing.join("、")}），拼不出完整版本体；本条没有提交。`,
    };
  }
  const body: Rec = { employeeId: empId.trim() };
  for (const field of VERSION_PRESENT_FIELDS) body[field] = versionRow[field];
  return { ok: true, body };
}

/**
 * 生效版本行 → 完整版本体：六个必填字段原样沿用生效值，只替换 budget，
 * changeNote 固定「调整预算（管理台）」，不带 effectiveFrom（后端取 now）。
 */
export function buildBudgetVersionBody(
  empId: string,
  versionRow: Rec | null,
  budget: Rec,
): BudgetVersionPrecondition {
  const pre = completeVersionBody(empId, versionRow);
  if (!pre.ok) return pre;
  return {
    ok: true,
    body: { ...pre.body, budget, changeNote: BUDGET_VERSION_CHANGE_NOTE },
  };
}

/**
 * 生效版本行 → 完整版本体：六个必填字段原样沿用生效值，只替换
 * knowledgeScopes，changeNote 固定「调整知识范围（管理台）」。
 */
export function buildKnowledgeVersionBody(
  empId: string,
  versionRow: Rec | null,
  knowledgeScopes: string[],
): BudgetVersionPrecondition {
  const pre = completeVersionBody(empId, versionRow);
  if (!pre.ok) return pre;
  return {
    ok: true,
    body: { ...pre.body, knowledgeScopes, changeNote: KNOWLEDGE_VERSION_CHANGE_NOTE },
  };
}

/** 生效配置回包 → 生效版本行（域侧已把实时覆盖并入）；非对象一律 null。 */
export function readEffectiveVersionRow(body: unknown): Rec | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const version = (body as Rec).version;
  return version && typeof version === "object" && !Array.isArray(version) ? (version as Rec) : null;
}

/**
 * 版本写入 POST /api/employee-versions：CSRF 双提交与幂等键和其它写口同款；
 * 回包不是版本对象就不宣布成功（读口刷新由调用方负责，不做乐观更新）。
 */
export async function postEmployeeVersion(
  body: Rec,
  idempotencyKey?: string,
): Promise<PublishedVersion> {
  const res = await fetchJSON<unknown>(VERSIONS_URL, {
    method: "POST",
    headers: writeHeaders({}, idempotencyKey),
    body: JSON.stringify(body),
  });
  if (!res || typeof res !== "object" || Array.isArray(res)) {
    throw new Error("后台说版本已创建，但返回的不是版本对象；请刷新版本列表核对。");
  }
  return readPublishedVersion(res);
}

/* ------------------------------------------------------------------ *
 * 版本回滚：POST /api/employee-version-rollback
 *
 * 语义（BFF 2026-12-03）：**用该历史版本的内容新建一个版本**，历史行一行都不改写。
 * 体：{employeeId, versionId, changeNote?, effectiveFrom?, approvalRef?}；versionId
 * 取自版本列表行的 id。
 * 失败码：404 employee.version_not_found（该版本不存在）、400
 * employee.rollback_noop（目标就是当前 head）、409
 * employee.version_effective_conflict（effectiveFrom 必须严格晚于最新版）、409
 * employee.version_requires_approval（回滚内容含提权且没有审批引用）。
 * 纪律：四类失败逐条给人话，不说「保存失败」也不说「已回滚」；成功也不承诺
 * 「立即生效」——生效时间以重读生效配置 / 回包为准，读不到就写「生效时机未知」。
 * ------------------------------------------------------------------ */

export const VERSION_ROLLBACK_URL = "/agent-api/api/employee-version-rollback";

export type RollbackOptions = {
  changeNote?: string;
  effectiveFrom?: string;
  approvalRef?: string;
};

/** 回滚：用旧版内容新建版本（不覆盖历史）。回包不是版本对象就不宣布成功。 */
export async function rollbackEmployeeVersion(
  empId: string,
  versionId: string,
  options: RollbackOptions = {},
  idempotencyKey?: string,
): Promise<PublishedVersion> {
  const body: Rec = { employeeId: empId, versionId };
  if (options.changeNote?.trim()) body.changeNote = options.changeNote.trim();
  if (options.effectiveFrom?.trim()) body.effectiveFrom = options.effectiveFrom.trim();
  if (options.approvalRef?.trim()) body.approvalRef = options.approvalRef.trim();
  const res = await fetchJSON<unknown>(VERSION_ROLLBACK_URL, {
    method: "POST",
    headers: writeHeaders({}, idempotencyKey),
    body: JSON.stringify(body),
  });
  if (!res || typeof res !== "object" || Array.isArray(res)) {
    throw new Error("后台说回滚已创建版本，但返回的不是版本对象；请刷新版本列表核对。");
  }
  return readPublishedVersion(res);
}

export type RollbackFailureKind = "not_found" | "noop" | "conflict" | "needs_approval" | "other";

export type RollbackFailure = {
  kind: RollbackFailureKind;
  /** 屏上一句给人话；四类已知失败各有独立措辞，其余原样带上游 code。 */
  text: string;
  code: string | null;
  status: number;
  requestId: string | null;
};

/** 回滚失败的界面投影；`targetLabel` 形如 `v4`，用于点名要回滚的那个版本。 */
export function rollbackFailure(err: unknown, targetLabel: string | null): RollbackFailure {
  const target = targetLabel ? ` ${targetLabel}` : "";
  if (err instanceof NoWriteSessionError) {
    return { kind: "other", text: err.message, code: null, status: 0, requestId: null };
  }
  const f = writeFailure(err);
  if (f.status === 404 && f.code === "employee.version_not_found") {
    return {
      kind: "not_found",
      text: `回滚没有成功：要回滚的版本${target}在服务端不存在（employee.version_not_found），可能已被删除或编号有误。历史版本没有被改写。`,
      code: f.code,
      status: f.status,
      requestId: f.requestId,
    };
  }
  if (f.status === 400 && f.code === "employee.rollback_noop") {
    return {
      kind: "noop",
      text: `回滚没有成功：这个版本${target}就是当前生效版本，回滚不会产生新版本（employee.rollback_noop）。历史版本没有被改写。`,
      code: f.code,
      status: f.status,
      requestId: f.requestId,
    };
  }
  if (f.status === 409 && f.code === "employee.version_effective_conflict") {
    return {
      kind: "conflict",
      text: "回滚没有成功：生效时间必须严格晚于最新版（employee.version_effective_conflict）；请把生效时间调到最新版之后再提交。历史版本没有被改写。",
      code: f.code,
      status: f.status,
      requestId: f.requestId,
    };
  }
  if (f.status === 409 && f.code === "employee.version_requires_approval") {
    return {
      kind: "needs_approval",
      text: "回滚没有成功：这个版本的内容含新增授权（提权），需要审批引用 approvalRef 才能提交（employee.version_requires_approval）。请先走审批流程，再把审批引用 approvalRef 填进来重试。",
      code: f.code,
      status: f.status,
      requestId: f.requestId,
    };
  }
  if (f.readOnly) {
    return {
      kind: "other",
      text: `回滚写操作平台未提供，已降级为只读。${failureLine(f)}`,
      code: f.code,
      status: f.status,
      requestId: f.requestId,
    };
  }
  return {
    kind: "other",
    text: `回滚没有成功：${failureLine(f)}`,
    code: f.code,
    status: f.status,
    requestId: f.requestId,
  };
}
