/**
 * R61 — `/knowledge` 两面（知识库列表、全库文档名搜索）共用的「数据来源与新鲜度」台账。
 *
 * 台账不发起任何请求：两个面本来要发的读取（spaces / documents）在各自的落点把结果
 * 上报过来，块的展开与收起、切面与切回都不产生新读取。采集时刻
 * 只取响应顶层 ISO（knAsOfFacts 的六别名），本机时钟不参与；缺失或非 ISO 就是「—」，
 * 原因在 title。403（没有权限）与 404（读口平台未提供）分列两态，GAP 号只进 title。
 *
 * 形态与 health 车道的 sourceReads 同构（module store + useSyncExternalStore），
 * 但不跨模块 import——知识面自带一份，上游改动波及不到这里。展开态不落 URL，
 * 存在模块里：列表 ↔ 详情 ↔ 检索面切换、组件重挂载都不丢。
 */
import { useSyncExternalStore } from "react";
import { ApiError } from "@/lib/api-error";
import { failureCopy } from "@/components/console/failureCopy";
import { noteUpstreamUnreachable, resetUpstreamUnreachable } from "./authState";
import {
  DOCUMENTS_URL,
  SPACES_URL,
  countDocsBySpace,
  countRowsOf,
  knAsOfFacts,
  readLibraryRows,
  readSpaceTiles,
  type KnAsOfFacts,
  type LibraryRow,
  type SpaceTile,
} from "./knowledge";

export type KnmId = "spaces" | "doc-search";

export type KnmStatus =
  | "idle"
  | "loading"
  | "ok"
  | "degraded"
  | "unwired"
  // 403 是没有权限：不能报成「还没有接通」，否则管理员会去找研发补读口。
  | "denied"
  // 2026-12-01：登录态失效必须单列。以前它和「平台未提供」共用 404 一档，
  // 界面写成「这条读口没有接通」，管理员会去找研发补读口，其实重新登录就好。
  | "needs-auth"
  | "failed";

export const KNM_STATUS_LABEL: Record<KnmStatus, string> = {
  idle: "未读取",
  loading: "读取中",
  ok: "正常",
  degraded: "降级",
  unwired: "还没有接通",
  denied: "没有权限",
  "needs-auth": "需重新登录",
  failed: failureCopy("label").headline,
};

export interface KnmRow {
  id: KnmId;
  label: string;
  /** 本次实际发出的请求路径；还没读过就是占位说明。 */
  path: string;
  status: KnmStatus;
  statusReason: string | null;
  /** 上游原始失败话术：只进 title，不上屏。 */
  statusDetail: string | null;
  requestId: string | null;
  asOf: string | null;
  asOfIso: string | null;
  asOfAlias: string | null;
  asOfSource: string | null;
  asOfReason: string | null;
  /** knowledge-space 1.2：本次平台返回的行数；形状不认识为 null（不得当 0 条）。 */
  rowCount: number | null;
  /** knowledge-space 2.1：知识库瓦片（只有 spaces 口会填）；形状不认识为 null。 */
  spaceTiles: SpaceTile[] | null;
  /** knowledge-space 2.1：库明细按知识库归行的行数（documents 两口会填）；不认识为 null。 */
  docCountsBySpace: Record<string, number> | null;
  /** knowledge-space 2.2：库明细行（documents 两口会填）；形状不认识为 null，不得当空库。 */
  libraryRows: LibraryRow[] | null;
}

const LABELS: Record<KnmId, string> = {
  spaces: "知识库列表",
  "doc-search": "全库文档名搜索",
};

const ORDER: KnmId[] = ["spaces", "doc-search"];

const NOT_READ_YET = "这个面这次还没有发起读取。";

function idleRow(id: KnmId): KnmRow {
  return {
    id,
    label: LABELS[id],
    path: id === "spaces" ? SPACES_URL : DOCUMENTS_URL,
    status: "idle",
    statusReason: NOT_READ_YET,
    statusDetail: null,
    requestId: null,
    asOf: null,
    asOfIso: null,
    asOfAlias: null,
    asOfSource: null,
    asOfReason: "还没有读取，采集时刻未知。",
    rowCount: null,
    spaceTiles: null,
    docCountsBySpace: null,
    libraryRows: null,
  };
}

function factsPatch(facts: KnAsOfFacts): Partial<KnmRow> {
  return {
    asOf: facts.asOf,
    asOfIso: facts.asOfIso,
    asOfAlias: facts.asOfAlias,
    asOfSource: facts.asOfSource,
    asOfReason: facts.asOfReason,
  };
}

let rows: Record<KnmId, KnmRow> = {
  spaces: idleRow("spaces"),
  "doc-search": idleRow("doc-search"),
};
let expanded = false;
let snapshot: { rows: KnmRow[]; expanded: boolean } = build();
const listeners = new Set<() => void>();

function build(): { rows: KnmRow[]; expanded: boolean } {
  return { rows: ORDER.map((id) => rows[id]), expanded };
}

function emit(): void {
  snapshot = build();
  listeners.forEach((listener) => listener());
}

function patch(id: KnmId, next: Partial<KnmRow>): void {
  rows = { ...rows, [id]: { ...rows[id], ...next } };
  emit();
}

/** 单测与预览复位用：清台账、收起展开态。 */
export function resetKnwSources(): void {
  rows = { spaces: idleRow("spaces"), "doc-search": idleRow("doc-search") };
  expanded = false;
  resetUpstreamUnreachable();
  emit();
}

export function markKnwLoading(id: KnmId, path: string): void {
  // 重新发起这条读：它上一轮的 upstream_unreachable 兜底先撤下，恢复与否由本轮落账决定。
  noteUpstreamUnreachable(id, false);
  patch(id, {
    path,
    status: "loading",
    statusReason: "这次读取还没有结束。",
    statusDetail: null,
    requestId: null,
    asOf: null,
    asOfIso: null,
    asOfAlias: null,
    asOfSource: null,
    asOfReason: "读取还没有结束，采集时刻未知。",
    rowCount: null,
    spaceTiles: null,
    docCountsBySpace: null,
    libraryRows: null,
  });
}

/** 读取成功（HTTP 有对象回答）：顶层 ISO 在就是正常，不在就是降级——降级不等于读不到。 */
export function settleKnwOk(id: KnmId, path: string, body: unknown): void {
  const facts = knAsOfFacts(body);
  noteUpstreamUnreachable(id, false);
  patch(id, {
    path,
    status: facts.asOf !== null ? "ok" : "degraded",
    statusReason: facts.asOf !== null ? null : "读到了数据，但回答没给可用的顶层 ISO 采集时间，新鲜度只能降级标注。",
    statusDetail: null,
    requestId: null,
    rowCount: countRowsOf(body),
    spaceTiles: id === "spaces" ? readSpaceTiles(body) : null,
    docCountsBySpace: id === "spaces" ? null : countDocsBySpace(body),
    libraryRows: id === "spaces" ? null : readLibraryRows(body),
    ...factsPatch(facts),
  });
}

/** 读取失败：401/upstream_unauthorized=登录态失效，403=没有权限，404=读口平台未提供，其它归「读不到」；原文只进 title。 */
export function settleKnwFail(id: KnmId, path: string, cause: unknown): void {
  const api = cause instanceof ApiError ? cause : null;
  const authLost = api?.status === 401 || api?.body?.includes("knowledge.upstream_unauthorized") === true;
  const upstreamDown = api?.body?.includes("knowledge.upstream_unreachable") === true;
  const denied = api?.status === 403;
  const unwired = api?.status === 404;
  // status 0 = 请求根本没到服务端（断网/网关不通），ApiError 之外抛出的错误也按这一类算。
  const notReached = api === null || api.status === 0;
  // 状态条兜底信号：这条读口是否正以 upstream_unreachable 失败（凭据过期时全页读口都如此）。
  noteUpstreamUnreachable(id, upstreamDown);
  patch(id, {
    path,
    status: authLost ? "needs-auth" : denied ? "denied" : unwired ? "unwired" : "failed",
    statusReason: authLost
      ? "知识服务的登录态已失效：重新登录后刷新即可读取，不需要等研发补数据源。"
      : upstreamDown
        ? "平台知识服务这次没有答上来（不是平台未提供）：登录态失效或服务不可达，重试前先确认平台在跑。"
      : denied
        ? "当前账号没有读取这条数据的权限；需要管理员授权，不是功能平台未提供。"
      : unwired
        ? failureCopy("forbidden").headline
        : notReached
          ? "请求没有到达服务端：断网或网关不通（不是平台未提供，也不是已确认没有），网络恢复后重试即可。"
          : `${failureCopy("read_failed").headline}数据面的状态见上方主面板。`,
    statusDetail: api?.message ?? null,
    requestId: api?.requestId ?? null,
    asOf: null,
    asOfIso: null,
    asOfAlias: null,
    asOfSource: null,
    asOfReason: "读取没有成功，采集时刻未知。",
    rowCount: null,
    spaceTiles: null,
    docCountsBySpace: null,
    libraryRows: null,
  });
}

export function toggleKnwSources(): void {
  expanded = !expanded;
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): { rows: KnmRow[]; expanded: boolean } {
  return snapshot;
}

export function useKnwSources(): { rows: KnmRow[]; expanded: boolean } {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** 采集时刻格的 title：原始 ISO + 用的别名 + 上游声明的来源，全部只在这里出现。 */
export function knmAsOfTitle(row: KnmRow): string | undefined {
  if (row.asOf !== null) {
    const alias = row.asOfAlias ? ` · 字段：${row.asOfAlias}` : "";
    const source = row.asOfSource ? ` · 来源：${row.asOfSource}` : "";
    return `asOf 原文：${row.asOfIso}${alias}${source} · 换算北京时间到分`;
  }
  if (row.asOfIso !== null) return `asOf 原文：${row.asOfIso}｜${row.asOfReason ?? ""}`;
  return row.asOfReason ?? undefined;
}
