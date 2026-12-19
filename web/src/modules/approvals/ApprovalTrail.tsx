import { useEffect, useState } from "react";
import { Link } from "react-router";

/**
 * console-approvals-trail 2.2：审批详情里的「关系链」（owner 视角只读）。
 *
 * 取数只认两处已证实的来源（evidence-0-survey.md）：
 * 1) 审批行本身：`approvalId` / `requestedBy` / `decisions[]`（审批单 → 提审人、审批单 → 决策）。
 * 2) 审计读口一次查询：`GET /agent-api/api/audit?action=approval.decided&from&to&limit=200`，
 *    拿事件里的 `resource.id` / `approvalId` / `correlationId` 建 `approvalId → eventId` 索引。
 *
 * 纪律：
 * - 节点只允许「员工 / 审批单 / 审计事件」三类，边只允许「提审」「决策」两种；不发明「影响」「关联配置」这类推出来的边。
 * - 取不到的关系（转交、抄送等）不画线，统一写「上游无此关系字段」。
 * - 一次查询建索引，命中才连线；未命中标「审计侧无此事件」；不做逐行 N+1。
 * - 空关系与读失败分开：decisions 为空写「尚无决策记录（确认为 0）」；审计读口失败写「关系链读取失败 + 原因」，不画空图冒充。
 */

const AUDIT_WINDOW_DAYS = 30;
const AUDIT_LIMIT = 200;
/** 沿 nextCursor 取尽的上限页数：防失控；到上限仍未取尽则标 truncated。 */
export const AUDIT_MAX_PAGES = 25;

export interface TrailDecision {
  actor: string;
  verdict: string;
  at: string;
}

export interface TrailInput {
  approvalId: string;
  requestedBy: string;
  decisions: TrailDecision[];
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
}

function obj(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/** 一页审计查询：`action=approval.decided`，可带 cursor 沿 `nextCursor` 续页。 */
export function auditIndexUrl(now: Date = new Date(), cursor?: string | null): string {
  const to = new Date(now.getTime());
  const from = new Date(now.getTime() - AUDIT_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const qs = new URLSearchParams();
  qs.set("action", "approval.decided");
  qs.set("from", from.toISOString());
  qs.set("to", to.toISOString());
  qs.set("limit", String(AUDIT_LIMIT));
  if (cursor) qs.set("cursor", cursor);
  return `/agent-api/api/audit?${qs.toString()}`;
}

/** 沿 `nextCursor` 分页取尽一窗已决事件；超过上限或游标异常时标 truncated。 */
export interface AuditFetchResult {
  map: Map<string, string>;
  truncated: boolean;
  /** 实际读到的原始事件条数（截断文案「已取 N 条」）。 */
  eventsRead: number;
  pagesRead: number;
}

export async function fetchDecidedAuditIndex(now: Date = new Date()): Promise<AuditFetchResult> {
  const map = new Map<string, string>();
  let eventsRead = 0;
  let pagesRead = 0;
  let truncated = false;
  let cursor: string | null = null;
  const usedCursors = new Set<string>();
  for (;;) {
    const res = await fetch(auditIndexUrl(now, cursor), { credentials: "include" });
    if (!res.ok) throw new Error(`审计数据源返回 ${res.status}`);
    const body = (await res.json()) as unknown;
    pagesRead += 1;
    const events = Array.isArray(obj(body)?.events) ? ((obj(body)!.events as unknown[]) ?? []) : [];
    eventsRead += events.length;
    for (const [key, value] of indexDecidedEvents(body)) {
      if (!map.has(key)) map.set(key, value);
    }
    const row = obj(body);
    const next = str(row?.nextCursor);
    const hasMore = row?.hasMore === true;
    if (!next && !hasMore) break;
    if (!next || usedCursors.has(next) || pagesRead >= AUDIT_MAX_PAGES) {
      truncated = true;
      break;
    }
    usedCursors.add(next);
    cursor = next;
  }
  return { map, truncated, eventsRead, pagesRead };
}

/** 截断时的诚实口径：未命中不等于审计侧无此事件。 */
export function truncatedAuditCopy(eventsRead: number): string {
  return `本次窗口内只读取了部分事件（已取 ${eventsRead} 条，仍可能超出），未命中不等于审计侧无此事件`;
}

/** 从审计回包里建 `approvalId → eventId`；一条事件可能同时暴露多个键，全部登记（取首个命中）。 */
export function indexDecidedEvents(body: unknown): Map<string, string> {
  const out = new Map<string, string>();
  const events = Array.isArray((body as { events?: unknown } | null)?.events)
    ? ((body as { events: unknown[] }).events as unknown[])
    : [];
  for (const raw of events) {
    const row = obj(raw);
    if (!row) continue;
    const eventId = str(row.eventId);
    if (!eventId) continue;
    const keys = [
      str(row.approvalId),
      str(obj(row.resource)?.id),
      str(row.correlationId),
      str(row.subjectId),
    ].filter((v): v is string => v !== null);
    for (const key of keys) if (!out.has(key)) out.set(key, eventId);
  }
  return out;
}

type AuditState =
  | { phase: "loading" }
  | { phase: "ok"; index: Map<string, string>; truncated: boolean; eventsRead: number }
  | { phase: "error"; reason: string };

function reasonOf(error: unknown): string {
  if (error instanceof Error && error.message.trim() !== "") return error.message.trim();
  return "审计数据源这次没有答上来";
}

export function ApprovalTrail({ detail }: { detail: TrailInput }) {
  const [audit, setAudit] = useState<AuditState>({ phase: "loading" });

  useEffect(() => {
    let alive = true;
    setAudit({ phase: "loading" });
    fetchDecidedAuditIndex()
      .then((result) => {
        if (alive) {
          setAudit({
            phase: "ok",
            index: result.map,
            truncated: result.truncated,
            eventsRead: result.eventsRead,
          });
        }
      })
      .catch((error: unknown) => {
        if (alive) setAudit({ phase: "error", reason: reasonOf(error) });
      });
    return () => {
      alive = false;
    };
  }, []);

  const eventId = audit.phase === "ok" ? audit.index.get(detail.approvalId) ?? null : null;

  return (
    <section className="apr5-trailmap" data-testid="apr5-trailmap" data-audit={audit.phase}>
      <h3 className="apr5-trailmap__title">关系链</h3>
      <p className="apr5-trailmap__scope" data-testid="apr5-trailmap-scope">
        只画两处取得到的关系：审批单的提审人、审批单的决策记录；审计事件一次查询后按审批单编号对上。
      </p>

      <ol className="apr5-trailmap__nodes" data-testid="apr5-trailmap-nodes">
        {/* 节点 1：提审人（来自审批行 requestedBy） */}
        <li className="apr5-trailmap__node" data-testid="apr5-trailmap-node-requester" data-kind="employee">
          <span className="apr5-trailmap__kind" data-testid="apr5-trailmap-requester-kind">员工</span>
          <span className="apr5-trailmap__name" data-testid="apr5-trailmap-requester">{detail.requestedBy || "未标注"}</span>
          <span className="apr5-trailmap__edge" data-testid="apr5-trailmap-edge-request">— 提审 →</span>
        </li>

        {/* 节点 2：审批单 */}
        <li className="apr5-trailmap__node" data-testid="apr5-trailmap-node-approval" data-kind="approval">
          <span className="apr5-trailmap__kind">审批单</span>
          <span className="apr5-trailmap__name" data-testid="apr5-trailmap-approval">{detail.approvalId}</span>
          <span className="apr5-trailmap__edge" data-testid="apr5-trailmap-edge-decide">— 决策 →</span>
        </li>

        {/* 节点 3：审计事件（一次查询索引后命中才连） */}
        <li className="apr5-trailmap__node" data-testid="apr5-trailmap-node-audit" data-kind="event" data-state={audit.phase}>
          <span className="apr5-trailmap__kind">审计事件</span>
          {audit.phase === "loading" ? (
            <span className="apr5-trailmap__muted" data-testid="apr5-trailmap-audit-loading">正在读取审计事件…</span>
          ) : audit.phase === "error" ? (
            <span className="apr5-trailmap__fail" data-testid="apr5-trailmap-audit-fail">
              关系链读取失败：{audit.reason}。这一节不画空图冒充已对上。
            </span>
          ) : eventId ? (
            <Link className="apr5-trailmap__link" to={`/audit?detail=${encodeURIComponent(eventId)}`} data-testid="apr5-trailmap-audit-link">
              {eventId}
            </Link>
          ) : audit.truncated ? (
            <span className="apr5-trailmap__muted" data-testid="apr5-trailmap-audit-missing">
              {truncatedAuditCopy(audit.eventsRead)}。
            </span>
          ) : (
            <span className="apr5-trailmap__muted" data-testid="apr5-trailmap-audit-missing">审计侧无此事件</span>
          )}
        </li>
      </ol>

      {/* 决策记录（来自审批行 decisions[]）：空集与读失败分开说 */}
      <div className="apr5-trailmap__decisions" data-testid="apr5-trailmap-decisions">
        {detail.decisions.length === 0 ? (
          <p className="apr5-trailmap__muted" data-testid="apr5-trailmap-decisions-empty">
            尚无决策记录（确认为 0）：这张单还没有人给出结论。
          </p>
        ) : (
          <ul className="apr5-trailmap__list" data-testid="apr5-trailmap-decision-list">
            {detail.decisions.map((d, i) => (
              <li className="apr5-trailmap__decision" data-testid={`apr5-trailmap-decision-${i}`} key={`${d.actor}-${i}`}>
                <span data-testid={`apr5-trailmap-decision-actor-${i}`}>{d.actor || "未标注"}</span>
                <span data-testid={`apr5-trailmap-decision-verdict-${i}`}>{d.verdict || "结论未标注"}</span>
                <span className="apr5-trailmap__muted" data-testid={`apr5-trailmap-decision-at-${i}`}>{d.at || "时刻未标注"}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <p className="apr5-trailmap__note" data-testid="apr5-trailmap-note">
        转交、抄送这类关系：平台没有提供这个关系字段，本节不画线。
      </p>
    </section>
  );
}

export default ApprovalTrail;
