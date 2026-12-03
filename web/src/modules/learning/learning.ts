/**
 * 学习图 — read-only door into the dashboard's `/api/learning/graph`.
 *
 * The upstream (agent/learning_graph.py `build_learning_graph`) answers with
 * `{nodes, edges, clusters, memory, stats}` for non-base skills that carry a
 * real learning signal (agent-created, /learn-taught, or actually used) plus
 * memory chunks. The graph is honestly empty today (`nodes=[]`, `stats` all 0)
 * — an empty list is a valid reading, never a failure.
 *
 * Defensive-parse discipline (same as `modules/workflows/workflows.ts`):
 * - `nodes` / `edges` / `clusters` must be arrays. Anything else is shape
 *   drift: `readGraph` throws a `LearningShapeError` naming the missing
 *   segment, and the page shows the shared `bad_shape` copy — never a list
 *   invented from nothing, never a silent 「加载失败」.
 * - `stats` non-object → `null`. The page prints 「—」; it never backfills 0.
 * - every row field is either the real value or null; unknown node `kind`
 *   codes stay as-is (the UI keeps a skill=技能 / memory=记忆 table and
 *   prints anything else verbatim — no third invented label).
 * - this page never sends `?profile=`; the read uses the endpoint's default.
 */
import { ApiError } from "@/lib/api-error";
import { fetchJSON } from "@/lib/api";
import { failureCopy, type FailureKey } from "@/components/console/failureCopy";

export const LEARNING_GRAPH_PATH = "/api/learning/graph";

/** Thrown when a 2xx answer is not a learning graph; distinct from a read error. */
export class LearningShapeError extends Error {
  /** Which top-level segment was missing/not-an-array (nodes|edges|clusters). */
  readonly segment: string;
  constructor(segment: string) {
    super(`learning graph answer has no ${segment} array`);
    this.name = "LearningShapeError";
    this.segment = segment;
  }
}

export interface LearningNode {
  id: string;
  /** Null when the item carried no usable label — the cell shows 「—」. */
  label: string | null;
  /** Raw upstream `kind` ("skill" | "memory" | anything); null when absent. */
  kind: string | null;
  category: string | null;
  /** Real usage count; null means the field was absent, never coerced to 0. */
  useCount: number | null;
  state: string | null;
  createdBy: string | null;
}

export interface LearningCluster {
  category: string | null;
  count: number | null;
}

/** The five overview readings this page shows, already narrowed from stats. */
export interface LearningStats {
  learnedSkills: number | null;
  memoryNodes: number | null;
  memorySkillEdges: number | null;
  used: number | null;
  /** Upstream percentage float; null when stats carried no such key. */
  isolatedPct: number | null;
}

export interface LearningGraph {
  nodes: LearningNode[];
  /** Edges are only validated (array) and counted; the list itself stays upstream. */
  edgeCount: number;
  clusters: LearningCluster[];
  /** Null when `stats` was absent or not an object — the page prints 「—」. */
  stats: LearningStats | null;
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

function idText(value: unknown): string {
  return cleanText(value) ?? "";
}

function parseNode(item: unknown): LearningNode {
  const rec = record(item);
  if (rec === null) throw new LearningShapeError("nodes");
  return {
    id: idText(rec.id),
    label: cleanText(rec.label),
    kind: cleanText(rec.kind),
    category: cleanText(rec.category),
    useCount: numberOrNull(rec.useCount),
    state: cleanText(rec.state),
    createdBy: cleanText(rec.createdBy),
  };
}

function parseCluster(item: unknown): LearningCluster {
  const rec = record(item);
  if (rec === null) throw new LearningShapeError("clusters");
  return {
    category: cleanText(rec.category),
    count: numberOrNull(rec.count),
  };
}

function parseStats(value: unknown): LearningStats | null {
  const rec = record(value);
  if (rec === null) return null;
  return {
    learnedSkills: numberOrNull(rec.learned_skills),
    memoryNodes: numberOrNull(rec.memory_nodes),
    memorySkillEdges: numberOrNull(rec.memory_skill_edges),
    used: numberOrNull(rec.used),
    isolatedPct: numberOrNull(rec.isolated_pct),
  };
}

/** Validate-and-project the payload; see the file header for the contract. */
export function readGraph(payload: unknown): LearningGraph {
  const body = record(payload);
  if (body === null) throw new LearningShapeError("nodes");
  for (const segment of ["nodes", "edges", "clusters"] as const) {
    if (!Array.isArray(body[segment])) throw new LearningShapeError(segment);
  }
  return {
    nodes: (body.nodes as unknown[]).map(parseNode),
    edgeCount: (body.edges as unknown[]).length,
    clusters: (body.clusters as unknown[]).map(parseCluster),
    stats: parseStats(body.stats),
  };
}

export async function fetchLearningGraph(): Promise<LearningGraph> {
  return readGraph(await fetchJSON<unknown>(LEARNING_GRAPH_PATH));
}

/**
 * kind column: 技能 / 记忆 for the two codes upstream documents; any other
 * code prints verbatim (an unknown code stays visible, it is never guessed
 * into a third invented label) and a missing one reads 「—」.
 */
export function kindText(kind: string | null): string {
  if (kind === null) return "—";
  if (kind === "skill") return "技能";
  if (kind === "memory") return "记忆";
  return kind;
}

/** Plain reading, 「—」 when the stats object or that key was absent — never a coerced 0. */
export function statText(value: number | null): string {
  return value === null ? "—" : String(value);
}

/** Isolated percentage: integers print bare, floats keep one decimal (0.5 步长足够读数). */
export function pctText(value: number | null): string {
  if (value === null) return "—";
  return Number.isInteger(value) ? `${value}%` : `${value.toFixed(1)}%`;
}

/** Overview card rows: label + value, in the order the brief pins. */
export const STATS_ROWS: ReadonlyArray<{ key: string; label: string; value: (s: LearningStats) => string }> = [
  { key: "learned", label: "学习技能", value: (s) => statText(s.learnedSkills) },
  { key: "memory-nodes", label: "记忆节点", value: (s) => statText(s.memoryNodes) },
  { key: "memory-edges", label: "记忆-技能边", value: (s) => statText(s.memorySkillEdges) },
  { key: "used", label: "已使用", value: (s) => statText(s.used) },
  { key: "isolated", label: "孤立占比", value: (s) => pctText(s.isolatedPct) },
];

/** What each of the five rows reads when the payload carried no usable stats. */
export const STATS_MISSING = STATS_ROWS.map(() => "—");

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

export interface LearningFailure {
  /** Sentence layer, from the shared failure-key table — no hand-written copy. */
  headline: string;
  /** Which read port failed — rendered next to the sentence, always literal. */
  port: string;
  status: number;
  requestId: string | null;
  technical: string | null;
}

/** Failure key per cause: shape drift is bad_shape, 401/403/404 one neutral body. */
export function readFailure(err: unknown, info: FailureInfo = failureInfo(err)): LearningFailure {
  let key: FailureKey = "read_failed";
  let segment = "stats";
  if (err instanceof LearningShapeError) {
    key = "bad_shape";
    segment = err.segment;
  } else if (info.status === 401 || info.status === 403 || info.status === 404) {
    key = "forbidden";
  }
  const copy = failureCopy(key, { subject: "学习图", segment, field: "学习图读数" });
  return {
    headline: copy.headline,
    port: LEARNING_GRAPH_PATH,
    status: info.status,
    requestId: info.requestId,
    technical: info.technical,
  };
}
