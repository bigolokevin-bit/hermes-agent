/**
 * Knowledge module — read-side adapters for every surface under `/knowledge`.
 *
 * GAP-03: most surfaces under `/knowledge` still have no read side. Probed on
 * 2026-11-19 with the real login cookie (the token value was never printed, and
 * never is). Re-probed 2026-12-04 — spaces / documents / citations were wired in
 * the meantime and now answer 200 with real rows; the list below is kept as the
 * 2026-11-19 record, and the changed lines are marked in the second block.
 *
 *   GET /agent-api/api/knowledge/search?q=员工&limit=5  404 console.unknown_route      0 rows
 *   GET /agent-api/api/knowledge/search?limit=12        404 console.unknown_route      0 rows
 *   GET /agent-api/api/knowledge/citations?limit=20     404 knowledge.not_wired        0 rows
 *   GET /agent-api/api/knowledge/spaces                 404 knowledge.not_wired        0 rows
 *   GET /agent-api/api/knowledge/sources?limit=20       404 knowledge.not_wired        0 rows
 *   GET /agent-api/api/knowledge/ingest?limit=20        404 console.unknown_route      0 rows
 *   GET /agent-api/api/knowledge/tasks?limit=20         404 console.unknown_route      0 rows
 *   GET /agent-api/api/knowledge/documents?limit=20     404 console.unknown_route      0 rows
 *   GET /agent-api/api/documents?limit=50               404 console.unknown_route      0 rows
 *   GET /agent-api/api/audit?action=kb.read&limit=50    200 { events: [] }             0 rows
 *   GET /agent-api/api/console-sessions?limit=20        200 { items: [] }              0 rows
 *   GET /agent-api/api/console-sessions/<id>            404 console_session.not_found
 *   GET /agent-api/api/run-events?kind=citation         400 console.missing_param（要 runId）
 *   GET /agent-api/api/tasks?limit=20                   200 items=20 —— 运营任务看板，不是知识接入
 *
 * 2026-12-04 re-probe (same console face, live cookie):
 *   GET /agent-api/api/knowledge/spaces                 200 real rows（含 seakoi-p0-8-probe）
 *   GET /agent-api/api/knowledge/documents?limit=20     200 real rows
 *   GET /agent-api/api/documents?limit=50               200 real rows
 *   GET /agent-api/api/knowledge/citations?limit=20     200 { wired: true }
 *   （上面列表里其余条目仍 404/400，未变）
 *
 * So every surface makes one real request and renders the answer it got: rows when
 * the read is wired; ONE body for a 403 and a 404 alike when it is not, because the
 * screen must not reveal which of the two the service actually said. Nothing here
 * fabricates a row, a count or a sample, no fixture stands in for a missing read, and
 * no other module's endpoint is borrowed to fill a number.
 */

import { PARSE_STATUS_COPY } from "./knowledgeUpload";
import { updatedText } from "./updated";
import { failureCopy } from "@/components/console/failureCopy";
export const KNOWLEDGE_GAP = "GAP-03";

/**
 * The single sentence behind a 403 and a 404. It carries no status, no route and no
 * service code, and says what changes when the read is wired.
 */
export const UNWIRED_HUMAN =
  "这里显示不出数据：要么这项还没有接通，要么当前账号没有权限。两种情况给同一段说明；接上或开通后会自动显示真实数据，在此之前不显示样例，也不把缺失写成 0。";

/**
 * The spaces surface names its own read, so a reviewer can tell which read is
 * missing. A 403 and a 404 still draw this same pair — only the request id differs.
 */

/**
 * Scope sentences for the two keyword boxes. A loaded count is only stated when the
 * read really returned rows: saying 「已加载 0 个」 would look exactly like the fake
 * zero this page refuses everywhere else.
 */
export function spaceScopeNote(loaded: number | null): string {
  if (loaded === null) return "只在已经读到的空间里搜索：输入即筛选，不会再请求一次服务器。";
  if (loaded > 0) return `在已经读到的 ${loaded} 个空间里搜索：输入即筛选，不会再请求一次服务器。`;
  return "这份空间清单是空的，没有可筛的空间。";
}

export function docScopeNote(loaded: number | null): string {
  if (loaded === null) return "只在已经读到的文档里搜索：输入即筛选，不会再请求一次服务器。";
  if (loaded > 0) return `在已经读到的 ${loaded} 条文档里搜索：输入即筛选，不会再请求一次服务器。`;
  return "这份文档清单是空的，没有可筛的文档。";
}

/**
 * 「接口已响应」空态家族的单一骨架：「〔lead〕接口已响应，〔read〕；〔aside〕，〔also〕」。
 * 各面只交出自己那半句（read 是这份回答说了什么，aside 是它不等于什么，also 是不写什么），
 * 连接词与标点归这一处；产出的字符串与逐面写死的版本逐字相同。
 */
export function respondedEmptyNote({
  lead = "",
  read,
  aside = "",
  also,
}: {
  lead?: string;
  read: string;
  aside?: string;
  also: string;
}): string {
  return `${lead}接口已响应，${read}；${aside === "" ? "" : `${aside}，`}${also}`;
}

/**
 * The spaces surface names its own read and its own way forward, and it says which
 * other surface can already be read while this one stays closed.
 */
/**
 * One paragraph for every way this space can be unreadable — 403, 404 and a missing
 * space id all draw it, because the page must not guess which answer the service gave.
 */
export const SPACE_DOC_UNWIRED_HEAD = "这个库打不开";
export const SPACE_DOC_UNWIRED_HUMAN =
  "这个库可能不存在，也可能当前账号没有权限，或者文档清单这一项还没有接通——三种情况给同一段说明。接上或开通后，这里会列出库里的真实文档。";

export const SPACES_UNWIRED_HEAD = "知识库还没有接通";
export const SPACES_UNWIRED_HUMAN =
  "知识库列表这一项还没有接通，或者当前账号没有权限，两种情况给同一段说明。接上或开通后，这页会自动列出真实的知识库。想先看已经在用的内容，可以打开「引用记录」。";

/**
 * The ingest tab reads two things, and the BFF answers them with two different
 * fail-closed codes — so each body names the read that is actually missing.
 * A 403 and a 404 for the same read still draw the same words.
 */
export const TASKS_UNWIRED_HEAD = "本控制台不提供连接器";
export const TASKS_UNWIRED_HUMAN =
  "本环境尚未接入知识库，或者当前账号没有权限，两种情况给同一段说明；外部资料请走知识空间导入（上传文档或贴网页链接）。";

export const INGEST_STATUS_UNWIRED_HEAD = "入库状态尚未接入";
export const INGEST_STATUS_UNWIRED_HUMAN =
  "知识入库状态尚未接入，或者当前账号没有权限，两种情况给同一段说明。接上后这里会按来源列出同步进度、失败原因与条目数。";

/**
 * The search read: this page is where an operator asks the knowledge base a
 * question, so its body says what to do instead of looking at a blank box.
 */
export const SEARCH_UNWIRED_HEAD = "检索还没有接通";
export const SEARCH_UNWIRED_HUMAN =
  "检索还没有接通，或者当前账号没有权限。现在这里搜不出结果；已经被引用的内容可以在「引用记录」里看到。";

/**
 * The document drawer's own honest body: the list read may have given this row, but
 * its source and read state come from a detail port that is not wired.
 */
export const DOC_DETAIL_UNWIRED_HEAD = "文档详情还没有接通";
export const DOC_DETAIL_UNWIRED_HUMAN =
  "文档详情还没有接通，或者当前账号没有权限。这里只列已经读到的字段：文档名、类型、大小与更新时间。";

export const DOCUMENTS_UNWIRED_HEAD = "文档清单还没有接通";
export const DOCUMENTS_UNWIRED_HUMAN =
  "文档清单还没有接通，或者当前账号没有权限。接上后这里会列出真实文档与更新时间。";

export type KnowledgeTab = "spaces" | "ingest" | "retrieval" | "evidence";

// P0 n1：内层 seg 的面名不得与外层三个入口（知识空间 / 数据源 / 证据与引用）撞名——
// 撞名会「同名不同内容」：外层「证据与引用」走 `?tab=evidence` 打开的是证据模块，
// 内层这一面读的是本页的运行事件引用与会话引用。四面各有可寻址的 ?panel= 值：
// spaces→panel=spaces、ingest→panel=ingest(或 sources)、retrieval→panel=retrieval(或 search)、
// evidence→panel=evidence(或 citations)。见 manifest.ts KNOWLEDGE_PANELS。
export const TAB_LABEL: Record<KnowledgeTab, string> = {
  spaces: "知识库",
  ingest: "数据接入",
  retrieval: "检索",
  evidence: "引用记录",
};

/** 一行为什么要看这一面：管理员第一次进来也要知道点哪个。 */
export const TAB_HINT: Record<KnowledgeTab, string> = {
  spaces: "新建知识库、往库里传文档、看文档解析到哪一步",
  ingest: "外部数据源接进来以后在这里看队列；目前还没接通",
  retrieval: "用一句话检索已入库的文档，看命中的原文片段",
  evidence: "某次对话或任务引用了哪些文档",
};

/** 主操作两面（建库/导入、检索）与次要两面（未接的接入面、只读的引用记录）。 */
export const TAB_PRIMARY: KnowledgeTab[] = ["spaces", "retrieval"];
export const TAB_SECONDARY: KnowledgeTab[] = ["ingest", "evidence"];

export const TAB_ORDER: KnowledgeTab[] = [...TAB_PRIMARY, ...TAB_SECONDARY];

/** Read URLs — one per surface, so every body can say where it came from. */
export const SPACES_URL = "/agent-api/api/knowledge/spaces?limit=20";
/**
 * The cross-space document list. Probed 2026-11-20 with the login cookie:
 * `?q=` and `?query=` on this route make no difference (both answer the same
 * `documents.read_not_wired` envelope, because the route is intercepted before any
 * query is parsed), and `/api/knowledge/documents?q=`,
 * `/api/knowledge/spaces/<id>/documents?q=` answer bare `console.unknown_route`.
 * There is therefore NO server-side keyword filter to claim: the box filters the
 * rows this read already returned, and says so on screen.
 */
/** R108 — 文档读口的单页上限：唯一的 limit 常量，取数 URL 与屏上「本页最多显示 N 篇」同源于此。 */
export const DOCUMENTS_LIMIT = 50;

export const DOCUMENTS_URL = `/agent-api/api/documents?limit=${DOCUMENTS_LIMIT}`;

/**
 * The document list of one space. `/api/documents` is the designated document read:
 * the BFF names it as its own fail-closed route (R34 NC③ — `documents.read_not_wired`,
 * 「前端请显『未接入』」), and today the route is intercepted before any query is read,
 * so `spaceId` is the natural filter once it is wired but is NOT proven server-side.
 * That is also why the 名称 filter on this surface is local and says so.
 */
/**
 * One document's own detail. Probed 2026-11-20 with the login cookie:
 * `/api/documents/<id>`, `/api/knowledge/documents/<id>`,
 * `/api/knowledge/spaces/<id>/documents`, `/api/knowledge/spaces/<id>/documents/<docId>`,
 * `/api/documents/<id>/preview` and `/api/knowledge/documents/<id>/content` all answer
 * `404 console.unknown_route` (rids a926411cc2, 54d70ddf12, a6df8e6e82, 4a0c167129,
 * edc16abbff, 8bd14272a5); the only route the BFF names for documents is the list read
 * `/api/documents` (`documents.read_not_wired`). So the drawer's 来源与读取状态 has no
 * port to read today, and says 「文档详情未接入」 instead of inventing body text, an
 * excerpt or a read state.
 */
export function documentDetailUrl(documentId: string): string {
  return `/agent-api/api/documents/${encodeURIComponent(documentId)}`;
}

export function documentsUrl(spaceId: string): string {
  const params = new URLSearchParams();
  params.set("limit", String(DOCUMENTS_LIMIT));
  params.set("spaceId", spaceId);
  return `/agent-api/api/documents?${params.toString()}`;
}
/**
 * The same document read, one page at a time. The first page has no cursor (identical to
 * documentsUrl's query order); a later page carries the server's `cursor`. We ask the
 * server to page — we never slice a locally loaded array to fake "more".
 */
export function documentsPageUrl(spaceId: string, cursor: string | null): string {
  const params = new URLSearchParams();
  params.set("limit", String(DOCUMENTS_LIMIT));
  params.set("spaceId", spaceId);
  if (cursor) params.set("cursor", cursor);
  return `/agent-api/api/documents?${params.toString()}`;
}
export const RECORDS_URL = "/agent-api/api/audit?action=kb.read&limit=50";
/**
 * The session list the citation scan reads. The canonical console-session collection is
 * used because the detail read belongs to the same route family; `/api/sessions` is only
 * a documented legacy alias of it (same upstream, `{sessions,total}` reshaped from
 * `{items,next_cursor}`), so list and detail now come from one family.
 */
export const SESSIONS_URL = "/agent-api/api/console-sessions?limit=20";
/**
 * 这个读口给的是**可引用文档**（从已发布的毕升文档派生：document_id / name / kind /
 * state / updated_at，信封带 count / total / policy），不是历史引用事件——历史引用
 * 在会话扫描（SESSIONS_URL 一族）里。解析走 readCitableDocs，不借引用表的列。
 */
export const CITATIONS_URL = "/agent-api/api/knowledge/citations?limit=20";
/**
 * 数据源接入任务. The BFF's fail-closed set (`_KNOWLEDGE_NOT_WIRED_ROUTES` in
 * `apps/console/server.py`) now names only `/api/knowledge/sources` — re-probed
 * 2026-12-04: `spaces` and `citations` got real handlers ahead of that set and answer
 * 200, while `sources` still answers `knowledge.not_wired`. So `sources` is the
 * designated ingest read.
 * Probed and deliberately NOT used: `/api/knowledge/ingest`, `/api/knowledge/ingest/tasks`,
 * `/api/knowledge/tasks`, `/api/knowledge/datasets` (all `console.unknown_route`), and
 * `/api/tasks` — which answers 200 with 20 rows but is the operator task board
 * (`source.kind` manual/console; `kind=knowledge` and `type=ingest` are both ignored),
 * so its rows are not knowledge ingestion and must not appear here. `/api/knowledge/documents`
 * is wired (200) but carries the documents surface's rows, not ingest tasks.
 */
export const TASKS_URL = "/agent-api/api/knowledge/sources?limit=20";

/**
 * 追连接器游标。读口若给了 `nextCursor`/`next_cursor`，同一条读口就能翻页；
 * 没给就仍只读首页（不猜、不自造游标）。
 */
export function tasksUrl(cursor: string): string {
  const params = new URLSearchParams();
  params.set("limit", "20");
  params.set("cursor", cursor);
  return `/agent-api/api/knowledge/sources?${params.toString()}`;
}
/**
 * 入库状态. Re-probed 2026-12-04 with the login cookie: this path answers its own
 * `{"code":"knowledge.read_not_wired"}` — not the generic `console.unknown_route` —
 * with the message 「该读口尚未接入：知识库摄取状态无可用上游端点，归 L0/BFF 读口」.
 * So the surface is wired to the status path the dispatcher asked for, and today it
 * honestly reports 「入库状态未接入」 instead of borrowing the sources read's numbers.
 */
export const INGEST_STATUS_URL = "/agent-api/api/knowledge/ingest-status?limit=20";

const SEARCH_LIMIT = 12;

/**
 * The knowledge search read. Without a keyword it still calls the endpoint, which is
 * how a reviewer sees whether search is wired before typing anything.
 */
export function searchUrl(query: string): string {
  const params = new URLSearchParams();
  const trimmed = query.trim();
  if (trimmed !== "") params.set("q", trimmed);
  params.set("limit", String(SEARCH_LIMIT));
  return `/agent-api/api/knowledge/search?${params.toString()}`;
}

export type SurfaceKey =
  | "spaces"
  | "space-docs"
  | "doc-search"
  | "ingest-status"
  | "tasks"
  | "documents"
  | "search"
  | "records"
  | "citations"
  | "session-cites";

/** Human label for each surface's source line — no route, no field name. */
export const SURFACE_SOURCE: Record<SurfaceKey, string> = {
  spaces: "知识空间登记",
  "space-docs": "空间内文档登记",
  "doc-search": "文档名（当前已加载的列表）",
  "ingest-status": "知识入库状态",
  tasks: "数据源接入任务",
  documents: "文档与数据接入登记",
  search: "知识库检索",
  records: "检索审计记录",
  citations: "可引用文档清单",
  "session-cites": "会话中的引用记录",
};

type Rec = Record<string, unknown>;

export interface KnowledgeRow {
  id: string;
  name: string;
  nameReason: string | null;
  kind: string;
  kindRaw: string | null;
  kindReason: string | null;
  scale: string;
  scaleReason: string | null;
  updatedAt: string;
  updatedReason: string | null;
  status: string;
  statusRaw: string | null;
  statusReason: string | null;
}

/**
 * One 数据源接入任务: what is being brought in, how far it got, how much of it there
 * is, and when that was last true. Every value the read did not return says 「—」 with
 * the reason; a returned 0 stays a real 0.
 */
/**
 * 一个数据源接入条：名称 / 类型 / 最近动作 / 状态 / 条目数。
 * 状态用运营看得懂的四个词，上游没给的字段一律「—」并说明缺什么。
 */
export interface IngestTaskRow {
  id: string;
  name: string;
  nameReason: string | null;
  kind: string;
  kindRaw: string | null;
  kindReason: string | null;
  status: string;
  statusRaw: string | null;
  statusReason: string | null;
  /** 失败原因（人话那一份）；技术性原文只进 `title`。 */
  failure: string | null;
  failureRaw: string | null;
  /** 「最近同步 / 最近处理 / 最近更新 / 登记时间」——按上游真给的哪一个。 */
  timeLabel: string | null;
  at: string;
  atRaw: string | null;
  atReason: string | null;
  count: string;
  countReason: string | null;
  /** 真实存在时的补充：已处理 N，或只有大小时写约 X KB。 */
  extra: string | null;
  /** 目标库：只有上游给了空间 id 才派生；没有就直说「未标注」，不拿「—」冒充 0 个库。 */
  target: string;
  targetReason: string | null;
  /** 负责人：上游给了人名/id 就照写，没给同理。 */
  owner: string;
  ownerReason: string | null;
  /** 连接状态：只认探测时刻与探测结果，不认配置里的 enabled。 */
  connection: ConnectorConnection;
}

/**
 * 连接器「连接状态」——与探测时刻绑定：
 * - 有探测时刻 + 探测成功 → 已连接；有探测时刻 + 探测失败 → 探测失败（附原因）；
 * - 没有探测时刻 → 未探测；哪怕配置里写着 enabled，也只记为未探测并标注冲突。
 */
export interface ConnectorConnection {
  label: "已连接" | "探测失败" | "未探测";
  /** 配置自述（enabled/active…）只在这里作为旁证出现，不参与判定。 */
  configState: string | null;
  /** 冲突或缺失时要给操作者看的一句话；一致时为 null。 */
  note: string | null;
  /** 探测时刻（北京时区文本），没有就是 null。 */
  at: string | null;
  atRaw: string | null;
  failure: string | null;
  failureRaw: string | null;
}

/**
 * 一个知识空间：名称 / 文档数 / 最近同步 / 状态。文档数只认真正表示“多少篇”的字段，
 * 真 0 就是 0，没给就写「—」并说明缺什么；状态认不出来就「待核实」。
 */
export interface SpaceRow {
  id: string;
  name: string;
  nameReason: string | null;
  /** 来源人话：这个空间的内容从哪里来。 */
  source: string;
  sourceRaw: string | null;
  sourceReason: string | null;
  /** 上游给了才作为副行显示；缺字段不占位、不编「其他类型」。 */
  kind: string | null;
  kindRaw: string | null;
  docs: string;
  docsReason: string | null;
  docsExtra: string | null;
  timeLabel: string | null;
  at: string;
  atRaw: string | null;
  atReason: string | null;
  status: string;
  statusRaw: string | null;
  statusReason: string | null;
  failure: string | null;
  failureRaw: string | null;
  /**
   * 一句话说明：上游给了描述就用描述；只有授权/读取失败时，用失败原因的人话。
   * 骨架的瓦片把这一段放在名称下面，缺读口时不占位、不编样例句。
   */
  note: string | null;
  noteRaw: string | null;
  /** 这一行是否因为上游未核实（例如授权服务不可用）而读不到字段。 */
  blocked: boolean;
}

/** One reference to a document: a search hit or a citation. Both are drawn by the same
 * list, because both answer the same four questions — which document, from where, when,
 * and whether the original can be opened.
 */
export interface CitationRow {
  id: string;
  title: string;
  titleReason: string | null;
  kind: string;
  kindRaw: string | null;
  kindReason: string | null;
  source: string;
  sourceRaw: string | null;
  sourceReason: string | null;
  summary: string | null;
  summaryReason: string | null;
  /** 被引用的原话 — kept apart from the summarised 摘要. */
  quote: string | null;
  quoteReason: string | null;
  /** 在原文中的位置（页/行/段），只在上游真给时出现。 */
  locator: string | null;
  locatorReason: string | null;
  /** 目标对象：这段引用指的是哪个文档/片段/记录；原值只进 title。 */
  target: string;
  targetRaw: string | null;
  targetReason: string | null;
  /** 这段引用是从哪儿产生的（哪一次提问、哪一次运行、哪一轮会话回答）。 */
  origin: string | null;
  originRaw: string | null;
  originHref: string | null;
  originReason: string | null;
  employee: string;
  employeeRaw: string | null;
  employeeReason: string | null;
  at: string;
  atRaw: string | null;
  atReason: string | null;
  href: string | null;
  unreachable: string | null;
}

export interface RetrievalRow {
  id: string;
  actor: string;
  actorRaw: string | null;
  decision: string;
  decisionRaw: string | null;
  outcome: string;
  outcomeRaw: string | null;
  target: string;
  targetRaw: string | null;
  at: string;
  atRaw: string | null;
  atReason: string | null;
  href: string | null;
}

export interface SessionSummary {
  sessionId: string;
  employeeId: string | null;
  /** `null` = 上游没有给出这条会话的消息数（不是 0）：既不能证明它空，也不能当它空。 */
  messageCount: number | null;
  updatedAt: string | null;
}

/** What one surface read: its rows, and how fresh the answer says they are. */
export interface SurfaceValue<T> {
  rows: T[];
  stamp: string | null;
  stampReason: string | null;
  /** Sessions actually read, for a surface that had to read sessions to find rows. */
  scanned: number | null;
  /**
   * 空列表的**上游原因**（只有真 0 且读口给了原因时才填，如「配置的空间 id 在上游都不存在」）。
   * 空态正文据此把「为什么是空」说清楚；没有这个字段就保持原口径，不猜。
   */
  emptyReason?: string | null;
/** 游标分页信封（只有文档读口给）。缺字段时 hasMore/totalKnown 皆 false——不猜下一页，也不猜总数。 */
  page?: DocPage;
  /**
   * 会话扫描里「缺 messageCount、因而没有进扫描目标」的条数。`null` = 连这个数
   * 也算不出来（会话清单没读全），这时只能写「另有缺消息计数的会话未纳入」而不上数字。
   */
  skippedSessions?: number | null;
  /**
   * 会话扫描上限：只有扫描目标被 `limit` 截断时才带。`limit` 是本次用的上限，
   * `excluded` 是被上限挡在门外、没有读正文的会话条数（`null` = 算不出来）。
   */
  scanLimit?: { limit: number; excluded: number | null };
}

/**
 * Cursor pagination facts read off the envelope. The live contract does NOT return a
 * total, so `totalKnown` is only true when the answer actually carried one — we never
 * derive a total from the number of rows loaded. `cursorFieldPresent` separates「nextCursor
 * was null (last page)」from「the field was absent (pagination unknown)」.
 */
export interface DocPage {
  nextCursor: string | null;
  cursorFieldPresent: boolean;
  hasMore: boolean;
  total: number | null;
  totalKnown: boolean;
}

function pageOf(body: unknown): DocPage {
  const rec = isRecord(body) ? body : null;
  const cursorFieldPresent = !!rec && ("nextCursor" in rec || "next_cursor" in rec);
  const nextCursor = rec ? pickString(rec.nextCursor, rec.next_cursor) : null;
  const hasMore = cursorFieldPresent && nextCursor !== null;
  const totalKnown = !!rec && ("total" in rec || "totalCount" in rec || "total_count" in rec);
  const total = totalKnown ? pickNumber(rec?.total, rec?.totalCount, rec?.total_count) : null;
  return { nextCursor, cursorFieldPresent, hasMore, total, totalKnown };
}

const BJT = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function isRecord(value: unknown): value is Rec {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pickString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim() !== "") return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return null;
}

function pickNumber(...values: unknown[]): number | null {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
      return Number(value);
    }
  }
  return null;
}

/**
 * The short handle used when a name cannot be read: the tail of the identifier the
 * read did return, never a made-up label. The raw id stays available for `title`.
 */
export function shortId(value: string | null | undefined): string | null {
  return shortCode(value ?? null);
}

/**
 * R70 — 预览类表面对「屏上没有这个字段」的统一句式：「该字段未返回」，title 点名是哪个字段、
 * 为什么没回；值在场时原样给屏上字符串。列表格子的「—」屏面口径不属于本 helper（两套口径，
 * 边界见证据）。两处行内预览（检索命中展开 kn6-search-detail 与文档行预览 kn-doc-preview）
 * 必须走这同一个函数：同一条记录、两种呈现，缺值话术逐字一致，不允许各写各的。
 */
export function previewField(
  label: string,
  present: boolean,
  value: string,
  reason?: string | null,
  shownTitle?: string | undefined,
): { text: string; title: string | undefined } {
  return present
    ? { text: value, title: shownTitle }
    : { text: "该字段未返回", title: `${label}：${reason ?? "上游没有给出"}` };
}

export function beijing(value: string | null): string | null {
  if (!value) return null;
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) return null;
  return BJT.format(new Date(ms)).replace("T", " ");
}

function shortCode(value: string | null): string | null {
  if (!value) return null;
  const compact = value.replace(/[^0-9A-Za-z]/g, "");
  if (compact.length === 0) return null;
  return compact.slice(-8).toUpperCase();
}

function formatBytes(value: number | null): string | null {
  if (value === null) return null;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/** The envelope keys the BFF uses for a row list; an unknown shape yields no rows. */
const ROW_KEYS = [
  "items",
  "data",
  "rows",
  "list",
  "events",
  "results",
  "hits",
  "citations",
  "documents",
  "docs",
  "files",
  "sessions",
] as const;

function rowsOf(body: unknown): Rec[] | null {
  if (Array.isArray(body)) return body.filter(isRecord);
  if (!isRecord(body)) return null;
  for (const key of ROW_KEYS) {
    const value = body[key];
    if (Array.isArray(value)) return value.filter(isRecord);
  }
  if (isRecord(body.data)) {
    for (const key of ROW_KEYS) {
      const value = body.data[key];
      if (Array.isArray(value)) return value.filter(isRecord);
    }
  }
  return null;
}

interface Stamp {
  stamp: string | null;
  stampReason: string | null;
}

/**
 * R61 — 「数据来源与新鲜度」块的采集时刻提取口：只认 payload 顶层 ISO，
 * 严格按六别名顺序 asOf / as_of / collectedAt / collected_at / generatedAt / generated_at；
 * 缺失或非 ISO 一律给「—」+原因；本机时钟不参与，asOfSource 只供 title。
 * 与屏上「数据截至」行的 stampOf 分开：那一行还允许回落行内最新时间，这一行只认顶层事实。
 */
export interface KnAsOfFacts {
  asOf: string | null;
  asOfIso: string | null;
  asOfAlias: string | null;
  asOfSource: string | null;
  asOfReason: string | null;
}

const KN_AS_OF_KEYS = ["asOf", "as_of", "collectedAt", "collected_at", "generatedAt", "generated_at"] as const;
const ISO_LIKE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/;

export function knAsOfFacts(body: unknown): KnAsOfFacts {
  const rec = isRecord(body) ? body : null;
  const source = rec ? pickString(rec.asOfSource, rec.as_of_source) : null;
  if (rec === null) {
    return { asOf: null, asOfIso: null, asOfAlias: null, asOfSource: source, asOfReason: failureCopy("bad_shape", { segment: "顶层对象", field: "顶层采集时间" }).headline };
  }
  for (const key of KN_AS_OF_KEYS) {
    const raw = pickString(rec[key]);
    if (raw === null) continue;
    const iso = ISO_LIKE.test(raw) ? beijing(raw) : null;
    if (iso) return { asOf: iso, asOfIso: raw, asOfAlias: key, asOfSource: source, asOfReason: null };
    return {
      asOf: null,
      asOfIso: raw,
      asOfAlias: key,
      asOfSource: source,
      asOfReason: "顶层采集时间不是可解析的 ISO 时刻，按缺失处理。",
    };
  }
  return {
    asOf: null,
    asOfIso: null,
    asOfAlias: null,
    asOfSource: source,
    asOfReason: "响应顶层没有给出六个别名之一（asOf/as_of/collectedAt/collected_at/generatedAt/generated_at）。",
  };
}

function stampOf(body: unknown): Stamp {
  if (!isRecord(body)) {
    return { stamp: null, stampReason: "上游响应没有带采集时间，数据截至时间未知。" };
  }
  const raw = pickString(
    body.asOf,
    body.as_of,
    body.generatedAt,
    body.generated_at,
    body.snapshotAt,
    body.snapshot_at,
    body.updatedAt,
    body.updated_at,
  );
  if (!raw) {
    return { stamp: null, stampReason: "上游响应没有带采集时间，数据截至时间未知。" };
  }
  const stamp = beijing(raw);
  return stamp
    ? { stamp, stampReason: null }
    : { stamp: null, stampReason: "上游采集时间无法解析，数据截至时间未知。" };
}

/**
 * When the data is: the envelope's own collection time if it carried one, otherwise the
 * newest row time. Never the browser's clock.
 */
function newestOf(times: (string | null)[], envelope: Stamp, reason: string): Stamp {
  if (envelope.stamp) return envelope;
  const sorted = times.filter((value): value is string => Boolean(value)).sort();
  const latest = sorted.length > 0 ? beijing(sorted[sorted.length - 1]) : null;
  return { stamp: latest, stampReason: latest ? null : reason };
}

function kindLabel(raw: string | null, tab: KnowledgeTab): string {
  if (!raw) return tab === "evidence" ? "引用" : "其他类型";
  const lower = raw.toLowerCase();
  if (["personal", "private", "own", "self"].includes(lower)) return "个人空间";
  if (["team", "group", "department", "dept"].includes(lower)) return "团队空间";
  if (["tenant", "global", "all", "shared"].includes(lower)) return "租户空间";
  if (["knowledge", "kb", "space"].includes(lower)) return "知识空间";
  // 活体契约（BFF per-id 扇出）实测：上游把普通库写成 kind="normal"。「常规空间」是它
  // 自己的分类，不夸大成「团队可见」；认不出的词仍落「其他类型」。
  if (["normal", "standard", "general"].includes(lower)) return "常规空间";
  if (["pdf", "application/pdf"].includes(lower)) return "PDF";
  if (["doc", "docx", "word", "application/msword"].includes(lower)) return "Word 文档";
  if (["md", "markdown", "text/markdown"].includes(lower)) return "Markdown";
  if (["txt", "text", "text/plain"].includes(lower)) return "文本";
  if (["citation", "cite", "reference"].includes(lower)) return "引用";
  if (["run", "execution"].includes(lower)) return "运行";
  if (["audit", "event"].includes(lower)) return "审计事件";
  return tab === "evidence" ? "引用" : "其他类型";
}

function statusLabel(raw: string | null): string {
  if (!raw) return "待核实";
  const lower = raw.toLowerCase();
  if (["active", "enabled", "ready", "ok", "indexed", "normal", "available"].includes(lower)) {
    return "正常";
  }
  if (["processing", "indexing", "running", "ingesting", "pending"].includes(lower)) return "处理中";
  if (["failed", "error", "broken", "disabled", "offline", "deleted"].includes(lower)) return "不可用";
  if (["draft", "unpublished"].includes(lower)) return "草稿";
  return "待核实";
}

/** 行状态：词表 → BiSheng 数字解析码（1..7）→ 上游声明不适用 → 待核实（带着缺什么）。 */
function rowStatusOf(
  row: Rec,
  missingReason: string,
): { status: string; statusRaw: string | null; statusReason: string | null } {
  const code = pickNumber(row.parseStatus, row.parse_status);
  if (code !== null) {
    return { status: parseCodeText(code), statusRaw: String(code), statusReason: null };
  }
  const raw = pickString(
    row.status,
    row.state,
    row.indexStatus,
    row.index_status,
    row.syncStatus,
    row.sync_status,
  );
  // 上游把码当字符串发（"2"）时同样按解析码认，不落成「待核实」。
  if (raw !== null && /^\d+$/.test(raw)) {
    return { status: parseCodeText(Number(raw)), statusRaw: raw, statusReason: null };
  }
  if (raw !== null) return { status: statusLabel(raw), statusRaw: raw, statusReason: null };
  const source = pickString(row.parseStatusSource, row.parse_status_source);
  if (source === "not_applicable") {
    return {
      status: "不适用",
      statusRaw: null,
      statusReason: "上游不跟踪解析状态（not_applicable）",
    };
  }
  return { status: "待核实", statusRaw: null, statusReason: missingReason };
}

/** BiSheng 解析码 → 屏上一句话；码表只有一份（knowledgeUpload.ts），认不出的码原样报码。 */
function parseCodeText(code: number): string {
  return PARSE_STATUS_COPY[code] ?? `${code} · 未识别的状态码`;
}

export function readRowOf(row: Rec, tab: KnowledgeTab): KnowledgeRow {
  const id = pickString(
    row.spaceId,
    row.space_id,
    row.documentId,
    row.document_id,
    row.docId,
    row.doc_id,
    row.id,
    row.knowledgeId,
    row.knowledge_id,
  ) ?? "";
  const name = pickString(
    row.name,
    row.spaceName,
    row.space_name,
    row.title,
    row.fileName,
    row.file_name,
    row.docName,
    row.doc_name,
  );
  const kindRaw = pickString(
    row.kind,
    row.type,
    row.scope,
    row.space_type,
    row.spaceType,
    row.doc_type,
    row.docType,
    row.mimeType,
    row.mime_type,
  );
  const count = pickNumber(
    row.docCount,
    row.doc_count,
    row.documentCount,
    row.document_count,
    row.chunkCount,
    row.chunk_count,
    row.chunks,
    row.count,
  );
  const bytes = pickNumber(
    row.sizeBytes,
    row.size_bytes,
    row.storageBytes,
    row.storage_bytes,
    row.bytes,
    row.size,
  );
  const sizeText = formatBytes(bytes);
  const updatedRaw = pickString(
    row.updatedAt,
    row.updated_at,
    row.modifiedAt,
    row.modified_at,
    row.lastUpdated,
    row.last_updated,
  );
  const updatedAt = beijing(updatedRaw);
  const status = rowStatusOf(row, "上游未提供状态");
  return {
    id,
    name: name ?? "—",
    nameReason: name ? null : "上游未提供名称",
    kind: kindLabel(kindRaw, tab),
    kindRaw,
    kindReason: kindRaw ? null : "上游未提供类型",
    scale: count !== null ? `${count} 条` : sizeText ?? "—",
    scaleReason: count !== null || sizeText !== null ? null : "上游未提供条数或大小",
    updatedAt: updatedAt ?? "—",
    updatedReason: updatedAt ? null : updatedRaw ? "更新时间无法解析" : "上游未提供更新时间",
    ...status,
  };
}

/** A row's human-readable origin: the document or space name, else a short code. */
function sourceOf(row: Rec): { source: string; sourceRaw: string | null; sourceReason: string | null } {
  const name = pickString(
    row.sourceName,
    row.source_name,
    row.source,
    row.documentName,
    row.document_name,
    row.documentTitle,
    row.docTitle,
    row.doc_title,
    row.fileName,
    row.file_name,
    row.spaceName,
    row.space_name,
  );
  const kindRaw = pickString(row.sourceKind, row.source_kind, row.sourceType, row.source_type);
  const idRaw = pickString(
    row.sourceId,
    row.source_id,
    row.documentId,
    row.document_id,
    row.docId,
    row.doc_id,
    row.spaceId,
    row.space_id,
  );
  const code = shortCode(idRaw);
  if (name) return { source: name, sourceRaw: idRaw, sourceReason: null };
  if (code) return { source: `${kindLabel(kindRaw, "evidence")} · ${code}`, sourceRaw: idRaw, sourceReason: null };
  return { source: "—", sourceRaw: null, sourceReason: "上游没有给出来源文档或空间" };
}

/** Only an in-site location can be opened; anything else says why it cannot. */
function linkOf(row: Rec): { href: string | null; unreachable: string | null } {
  const raw = pickString(
    row.href,
    row.url,
    row.link,
    row.documentUrl,
    row.document_url,
    row.fileUrl,
    row.file_url,
  );
  const href = raw && (raw.startsWith("/") || raw.startsWith("#")) ? raw : null;
  if (href) return { href, unreachable: null };
  return {
    href: null,
    unreachable: raw
      ? "上游给出的原文位置不是站内地址，无法直接打开。"
      : "上游没有给出原文位置，无法打开原文。",
  };
}

/** Who an upstream object says acted: a digital employee or a person, never a raw id. */
function actorKindLabel(raw: string | null): string | null {
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (["employee", "agent", "bot", "digital_employee", "worker"].includes(lower)) return "数字员工";
  if (["human", "user", "person", "operator", "staff"].includes(lower)) return "真人账号";
  if (["system", "scheduler", "beat", "cron"].includes(lower)) return "系统";
  return "待核实";
}

/**
 * A shortened handle for an actor. A leading copy of the kind word (`human:1`,
 * `employee_…`) is stripped first, and a tail too short to identify anything is
 * dropped: the page then says only the kind and keeps the raw value in `title`,
 * instead of printing a fragment of the id that reads like the id itself.
 */
function actorCode(id: string | null, typeRaw: string | null): string | null {
  if (!id) return null;
  const compact = id.replace(/[^0-9A-Za-z]/g, "").toUpperCase();
  const prefix = (typeRaw ?? "").replace(/[^0-9A-Za-z]/g, "").toUpperCase();
  const stripped = prefix.length >= 3 && compact.startsWith(prefix) ? compact.slice(prefix.length) : compact;
  const tail = stripped.slice(-8);
  return tail.length >= 4 ? tail : null;
}

/**
 * Attribution for a row. `emp_…`, `human:1`, `user_id` and friends never reach the
 * screen: the kind is translated, the id is shortened, and the raw value rides in
 * `employeeRaw` so the page can put it in a `title`.
 */
function employeeOf(row: Rec): {
  employee: string;
  employeeRaw: string | null;
  employeeReason: string | null;
} {
  const actor = isRecord(row.actor) ? row.actor : null;
  const createdBy = isRecord(row.createdBy) ? row.createdBy : null;
  const from = actor ?? createdBy;
  const employeeId =
    pickString(row.employeeId, row.employee_id) ??
    (from ? pickString(from.id, from.userId, from.user_id, from.employeeId, from.employee_id) : null);
  const employeeName =
    pickString(row.employeeName, row.employee_name) ?? (from ? pickString(from.name, from.displayName) : null);
  const typeRaw = pickString(row.employeeKind, row.employee_kind) ?? (from ? pickString(from.type, from.kind) : null);
  const kind = actorKindLabel(typeRaw);
  const code = actorCode(employeeId, typeRaw);
  const prefix = kind === "真人账号" ? "真人账号" : kind === "系统" ? "系统" : kind ? kind : "员工";
  if (employeeName && code) {
    return { employee: `${employeeName} · ${code}`, employeeRaw: employeeId, employeeReason: null };
  }
  if (employeeName) return { employee: employeeName, employeeRaw: employeeId, employeeReason: null };
  if (code) return { employee: `${prefix} · ${code}`, employeeRaw: employeeId, employeeReason: null };
  if (kind) return { employee: prefix, employeeRaw: employeeId, employeeReason: null };
  return { employee: "—", employeeRaw: null, employeeReason: "上游没有说明这段内容是谁留下的" };
}

/**
 * 目标对象: what the citation actually points at — a document, a chunk, a record.
 * The wording says which kind of object it is; the raw identifier stays off screen.
 */
function targetOf(row: Rec): {
  target: string;
  targetRaw: string | null;
  targetReason: string | null;
} {
  const resource = isRecord(row.resource) ? row.resource : null;
  const kindRaw = pickString(
    row.targetType,
    row.target_type,
    row.entityType,
    row.entity_type,
    row.objectType,
    row.object_type,
    row.docType,
    row.doc_type,
    row.sourceType,
    row.source_type,
    resource?.type,
  );
  const idRaw = pickString(
    row.targetId,
    row.target_id,
    row.documentId,
    row.document_id,
    row.docId,
    row.doc_id,
    row.chunkId,
    row.chunk_id,
    row.recordId,
    row.record_id,
    row.entityId,
    row.entity_id,
    row.objectId,
    row.object_id,
    resource?.id,
  );
  // A document name already belongs to the 来源 column; 目标对象 names the object
  // it points at, so an explicit target label wins and anything else becomes a
  // typed handle built from the identifier the read did return.
  const name = pickString(row.targetName, row.target_name, resource?.name);
  const lower = (kindRaw ?? "").toLowerCase();
  let kindWord = "文档";
  if (["chunk", "segment", "passage"].includes(lower)) kindWord = "知识片段";
  else if (["record", "row", "entity"].includes(lower)) kindWord = "业务记录";
  else if (["space", "kb", "knowledge"].includes(lower)) kindWord = "知识空间";
  else if (["url", "web", "page"].includes(lower)) kindWord = "网页";
  else if (!kindRaw && !idRaw && !name) {
    return { target: "—", targetRaw: null, targetReason: "上游没有说明这段引用指向哪个对象" };
  }
  const label = name ?? (shortCode(idRaw) ? `${kindWord} · ${shortCode(idRaw)}` : kindWord);
  return { target: label, targetRaw: idRaw ?? kindRaw ?? null, targetReason: null };
}

function summaryOf(row: Rec): { summary: string | null; summaryReason: string | null } {
  const summary = pickString(
    row.summary,
    row.snippet,
    row.excerpt,
    row.highlights,
    row.text,
    row.content,
  );
  return { summary, summaryReason: summary ? null : "上游没有给出这段内容的摘要" };
}

/**
 * A row's place inside the original, in human words. Only a value the read
 * actually returned becomes text; anything else says what is missing.
 */
function locatorOf(row: Rec): { locator: string | null; locatorReason: string | null } {
  const pages = pickString(row.pageRange, row.page_range, row.pages, row.pageSpan, row.page_span);
  const page = pickNumber(row.page, row.pageNumber, row.page_number, row.pageNo, row.page_no);
  const lines = pickString(row.lineRange, row.line_range, row.lines);
  const lineStart = pickNumber(row.lineStart, row.line_start, row.line);
  const lineEnd = pickNumber(row.lineEnd, row.line_end);
  const section = pickString(row.sectionTitle, row.section_title, row.heading, row.section);
  const paragraph = pickNumber(row.paragraph, row.paragraphIndex, row.paragraph_index);
  const chunk = pickNumber(row.chunkIndex, row.chunk_index, row.chunk, row.chunkNo);
  if (pages) return { locator: `第 ${pages} 页`, locatorReason: null };
  if (page !== null) return { locator: `第 ${page} 页`, locatorReason: null };
  if (lines) return { locator: `行 ${lines}`, locatorReason: null };
  if (lineStart !== null && lineEnd !== null) return { locator: `行 ${lineStart}–${lineEnd}`, locatorReason: null };
  if (lineStart !== null) return { locator: `第 ${lineStart} 行`, locatorReason: null };
  if (section) return { locator: `章节：${section}`, locatorReason: null };
  if (paragraph !== null) return { locator: `第 ${paragraph} 段`, locatorReason: null };
  if (chunk !== null) return { locator: `第 ${chunk} 个引用片段`, locatorReason: null };
  return { locator: null, locatorReason: "上游没有给出这段内容在原文里的位置" };
}

/**
 * Where the citation came from. A knowledge read can name the query that produced
 * it; the session scan names the conversation and the answer inside it. Raw ids
 * go to `title`/`originRaw` only.
 */
function originOf(row: Rec, fallbackSession?: SessionSummary | null): {
  origin: string | null;
  originRaw: string | null;
  originHref: string | null;
  originReason: string | null;
} {
  const asked = pickString(row.query, row.question, row.prompt, row.asked, row.userQuery, row.user_query);
  const runId = pickString(row.runId, row.run_id);
  const citeCount = pickNumber(row.citeCount, row.cite_count, row.timesCited);
  const parts: string[] = [];
  if (asked) parts.push(`当时的提问：${asked}`);
  if (runId && runId.startsWith("run_")) parts.push("由一次运行引出");
  if (citeCount !== null) parts.push(`被引用 ${citeCount} 次`);
  if (fallbackSession) {
    const seq = pickNumber(row.messageSeq, row.message_seq, row.seq);
    const code = shortCode(fallbackSession.sessionId);
    parts.unshift(seq !== null ? `会话 · ${code} 的第 ${seq} 条回答` : `来自会话 · ${code}`);
  }
  if (parts.length === 0) {
    return { origin: null, originRaw: null, originHref: null, originReason: "上游没有说明这段引用是从哪儿产生的" };
  }
  return {
    origin: parts.join(" · "),
    originRaw: fallbackSession?.sessionId ?? pickString(row.sessionId, row.session_id) ?? runId,
    originHref: runId && runId.startsWith("run_") ? `/runs/${encodeURIComponent(runId)}` : null,
    originReason: null,
  };
}

/** The words that were actually quoted, kept apart from the summarised 摘要. */
function quoteOf(row: Rec): { quote: string | null; quoteReason: string | null } {
  const quote = pickString(row.quote, row.quotedText, row.quoted_text, row.verbatim, row.matchedText, row.matched_text);
  return { quote, quoteReason: quote ? null : "上游没有给出被引用的原话" };
}

export function citationOf(raw: unknown, session?: SessionSummary | null): CitationRow {
  const row = isRecord(raw) ? raw : {};
  const id = pickString(row.id, row.citationId, row.citation_id, row.eventId, row.event_id) ?? "";
  const title = pickString(
    row.title,
    row.documentTitle,
    row.document_title,
    row.doc,
    row.documentName,
    row.document_name,
    row.documentRef,
    row.document_ref,
    row.name,
    row.docId,
    row.doc_id,
  );
  const kindRaw = pickString(row.kind, row.type, row.sourceType, row.source_type);
  const source = sourceOf(row);
  const summary = summaryOf(row);
  const employee = employeeOf(row);
  const target = targetOf(row);
  const locator = locatorOf(row);
  const quote = quoteOf(row);
  const origin = originOf(row, session ?? null);
  const atRaw = pickString(
    row.at,
    row.createdAt,
    row.created_at,
    row.occurredAt,
    row.occurred_at,
    row.citedAt,
    row.cited_at,
    row.time,
  );
  const at = beijing(atRaw);
  const link = linkOf(row);
  return {
    id,
    title: title ?? "—",
    titleReason: title ? null : "上游记录没有给出标题或文档名",
    kind: kindLabel(kindRaw, "evidence"),
    kindRaw,
    kindReason: kindRaw ? null : "上游记录没有给出类型",
    ...source,
    ...target,
    ...summary,
    ...quote,
    ...locator,
    ...origin,
    ...employee,
    at: at ?? "—",
    atRaw,
    atReason: at ? null : atRaw ? "时间无法解析" : "上游记录没有给出时间",
    href: link.href,
    unreachable: link.unreachable,
  };
}

/** A row list of references — same shape for search hits and citations. */
function referencesOf(body: unknown): SurfaceValue<CitationRow> {
  const envelope = stampOf(body);
  const rows = rowsOf(body);
  // 读不出行数组 = 形状不对，不是「真空」：抛错让读面落到失败态，不拿空列表冒充响应。
  if (rows === null) throw new Error("references answer carries no readable rows array");
  // 逐个显式调用：`map(citationOf)` 会把数组下标当第二个参数（会话）漏进去。
  const mapped = rows.map((row) => citationOf(row));
  const newest = newestOf(
    mapped.map((row) => row.atRaw),
    envelope,
    "上游响应没有带采集时间，也没有可用的记录时间，数据截至时间未知。",
  );
  return { rows: mapped, ...newest, scanned: null };
}

/** Hits from the knowledge search read. */
export function readSearch(body: unknown): SurfaceValue<CitationRow> {
  return referencesOf(body);
}

/** Citations from the knowledge citations read. */
export function readCitations(body: unknown): SurfaceValue<CitationRow> {
  return referencesOf(body);
}

/**
 * 可引用文档的读数（骨架 spaces pane 的「引用」块）：上游把「可引用」定义成
 * 已发布文档，所以这里的两个数就是 count/total 本身——0 是上游真给的 0，
 * 不是「没读到」。缺字段返回 null，屏面写「未返回」，不补 0、不拿行数推总数。
 * 强制引用策略在上游没有读口：本函数只报 `policyWired`，不给执行结论。
 */
export interface CiteDigestRow {
  id: "citable" | "registered";
  label: string;
  value: string;
  hint: string | null;
}

export interface CiteDigest extends SurfaceValue<CiteDigestRow> {
  citable: number | null;
  registered: number | null;
  policyWired: boolean | null;
}

export function readCiteDigest(body: unknown): CiteDigest {
  const envelope = stampOf(body);
  const record = isRecord(body) ? body : null;
  const countOf = (raw: unknown): number | null => (typeof raw === "number" && Number.isFinite(raw) ? raw : null);
  const citable = countOf(record?.count);
  const registered = countOf(record?.total);
  const policy = isRecord(record?.policy) ? record.policy : null;
  const policyWired = typeof policy?.wired === "boolean" ? policy.wired : null;
  const rows: CiteDigestRow[] = [
    {
      id: "citable",
      label: "可引用文档",
      value: citable === null ? "未返回" : `${citable.toLocaleString("zh-CN")} 篇`,
      hint: citable === null ? "上游没有给出可引用文档数" : null,
    },
    {
      id: "registered",
      label: "登记总数",
      value: registered === null ? "未返回" : `${registered.toLocaleString("zh-CN")} 篇`,
      hint: registered === null ? "上游没有给出登记总数" : null,
    },
  ];
  return { rows, ...envelope, scanned: null, citable, registered, policyWired };
}

/**
 * 可引用文档（citations 读口给的行）：上游从已发布的毕升文档派生「可引用」清单，
 * 行上只有 document_id / name / state / updated_at 这几个字段——这不是引用事件史，
 * 屏上也就只列这几列，不借引用表的列去编引用自、员工或引用时间。
 */
export interface CitableDocRow {
  id: string;
  name: string;
  nameReason: string | null;
  /** 状态人话：认得的词给人话，认不出的落「待核实」，原词只进 title（同空间状态列口径）。 */
  state: string;
  stateRaw: string | null;
  stateReason: string | null;
  updated: string;
  updatedRaw: string | null;
  updatedReason: string | null;
}

export interface CitableDocs extends SurfaceValue<CitableDocRow> {
  /** 回包信封自带的可引用数；null = 上游没给，屏面不拿行数顶。 */
  count: number | null;
}

/** 可引用文档状态的人话；认不出的词不猜（「待核实」），原词留在 stateRaw 进 title。 */
function citableStateLabel(raw: string | null): string {
  if (!raw) return "—";
  const lower = raw.toLowerCase().replace(/[-\s]/g, "_");
  if (["released", "published", "release", "publish"].includes(lower)) return "已发布";
  if (["unreleased", "unpublished", "draft"].includes(lower)) return "未发布";
  return "待核实";
}

function citableDocOf(row: Rec): CitableDocRow {
  const id = pickString(row.documentId, row.document_id, row.docId, row.doc_id, row.id) ?? "";
  const name = pickString(row.name, row.documentName, row.document_name, row.fileName, row.file_name, row.title);
  const stateRaw = pickString(row.state, row.status, row.releaseStatus, row.release_status);
  const updatedRaw = pickString(row.updatedAt, row.updated_at, row.modifiedAt, row.modified_at);
  const updated = updatedText(updatedRaw).value; // R75 单点
  return {
    id,
    name: name ?? "—",
    nameReason: name ? null : "上游没有给出这份文档叫什么",
    state: citableStateLabel(stateRaw),
    stateRaw,
    stateReason: stateRaw ? null : "上游没有给出文档状态",
    updated,
    updatedRaw,
    updatedReason:
      updated !== "—" ? null : updatedRaw ? "上游给的时间读不出是哪一刻" : "上游没有给出更新时间",
  };
}

/** Citable documents from the citations read — rows plus the envelope's own count. */
export function readCitableDocs(body: unknown): CitableDocs {
  const envelope = stampOf(body);
  const rows = rowsOf(body);
  // 读不出行数组 = 形状不对，不是「真空」：抛错让读面落到失败态，不拿空列表冒充响应。
  if (rows === null) throw new Error("citable-documents answer carries no readable rows array");
  const mapped = rows.map(citableDocOf);
  const newest = newestOf(
    mapped.map((row) => row.updatedRaw),
    envelope,
    "上游响应没有带采集时间，文档也没有给出可用时间，数据截至时间未知。",
  );
  const rawCount = (isRecord(body) ? body : null)?.count;
  const count = typeof rawCount === "number" && Number.isFinite(rawCount) ? rawCount : null;
  return { rows: mapped, ...newest, scanned: null, count };
}

/** Space / document rows from their own reads. */
/**
 * knowledge-space 1.2 — 回包行数：只数行、不解析行内容。
 * 读不出行数组（形状不认识）返回 null ⇒ 调用方只能写「已接通」，不得当 0 条真零。
 */
export function countRowsOf(body: unknown): number | null {
  const rows = rowsOf(body);
  return rows === null ? null : rows.length;
}

export function readRows(body: unknown, tab: KnowledgeTab): SurfaceValue<KnowledgeRow> {
  const envelope = stampOf(body);
  const rows = rowsOf(body);
  if (rows === null) return { rows: [], ...envelope, scanned: null };
  return { rows: rows.map((row) => readRowOf(row, tab)), ...envelope, scanned: null };
}

/** 接入任务状态 — human words only; an unknown word is 待核实, never a silent 「成功」. */
/**
 * 运营看到的四个状态词：待同步 / 同步中 / 失败 / 已完成（外加确实存在的
 * 部分完成、已停用、已取消）。上游没给状态就写「待核实」，不猜。
 */
function ingestStatusLabel(raw: string | null): string {
  if (!raw) return "待核实";
  const lower = raw.toLowerCase().replace(/[-\s]/g, "_");
  if (["queued", "pending", "scheduled", "waiting", "not_started", "new", "draft"].includes(lower)) {
    return "待同步";
  }
  if (
    ["processing", "running", "syncing", "sync", "ingesting", "indexing", "in_progress", "transferring", "uploading"].includes(
      lower,
    )
  ) {
    return "进行中";
  }
  if (["failed", "error", "broken", "aborted"].includes(lower)) return "失败";
  if (
    ["completed", "succeeded", "success", "done", "finished", "ok", "indexed", "normal", "available", "active", "ready"].includes(
      lower,
    )
  ) {
    return "已完成";
  }
  if (["partial", "degraded", "warning"].includes(lower)) return "部分完成";
  if (["cancelled", "canceled", "skipped"].includes(lower)) return "已取消";
  if (["disabled", "paused", "offline", "stopped"].includes(lower)) return "已停用";
  if (["never_synced", "never", "unsynced"].includes(lower)) return "待同步";
  return "待核实";
}

/** 数据源类型的人话；认不出的原样留着（它本来就是运营认得的工具名）。 */
function sourceKindLabel(raw: string | null): string {
  if (!raw) return "—";
  const lower = raw.toLowerCase();
  if (["sharepoint", "sp"].includes(lower)) return "SharePoint";
  if (["s3", "oss", "cos", "gcs", "azure_blob", "azureblob"].includes(lower)) return "对象存储";
  if (["http", "https", "web", "crawler", "website"].includes(lower)) return "网页抓取";
  if (["ftp", "sftp", "nfs", "smb"].includes(lower)) return "文件服务器";
  if (["mysql", "postgres", "postgresql", "dm8", "oracle", "sqlserver", "database", "db"].includes(lower)) {
    return "数据库";
  }
  if (["api", "rest", "webhook"].includes(lower)) return "接口同步";
  if (["upload", "local", "file", "files"].includes(lower)) return "本地上传";
  if (["knowledge", "kb", "space"].includes(lower)) return "知识库";
  if (["pdf", "application/pdf"].includes(lower)) return "PDF";
  if (["md", "markdown", "text/markdown"].includes(lower)) return "Markdown";
  if (["doc", "docx", "word", "application/msword"].includes(lower)) return "Word 文档";
  return raw;
}

/**
 * 失败原因。人话就直接上屏；技术性原文（堆栈、地址、状态码、字段名）只进 `title`，
 * 屏面改说这一条读不得的原因，不替上游编一句好话。
 */
function failureOf(row: Rec, status: string): { failure: string | null; failureRaw: string | null } {
  if (!["失败", "部分完成", "部分可用"].includes(status)) return { failure: null, failureRaw: null };
  const raw = pickString(
    row.failureReason,
    row.failure_reason,
    row.lastError,
    row.last_error,
    row.errorMessage,
    row.error_message,
    row.errorDetail,
    row.error_detail,
    row.reason,
    row.error,
  );
  if (!raw) {
    return { failure: "上游只说这一条没成，没给出为什么", failureRaw: null };
  }
  const technical =
    /[A-Z]{4,}_|[A-Z]{4,}\d|https?:\/\/|\|row [0-9]+|:[0-9]{2,5}\b|\b(50[0-9]|40[0-9])\b|\/[a-z0-9_.-]+\/[a-z0-9_.-]+/i.test(
      raw,
    ) || raw.length > 96;
  return { failure: technical ? null : raw, failureRaw: raw };
}

const NOT_GIVEN_TARGET = "未标注（上游无此字段）";
const NOT_GIVEN_OWNER = "未标注（上游无此字段）";

/** 上游若给空间 id（单个或数组或逗号串），才派生出目标库；没有就空数组。 */
function spaceIdsOf(row: Rec): string[] {
  const raw =
    row.spaceIds ?? row.space_ids ?? row.knowledgeSpaceIds ?? row.knowledge_space_ids ??
    row.spaceId ?? row.space_id ?? row.knowledgeSpaceId ?? row.knowledge_space_id ??
    row.kbIds ?? row.kb_ids ?? row.libraryIds ?? row.library_ids;
  if (raw === null || raw === undefined) return [];
  if (Array.isArray(raw)) return raw.map((item) => String(item).trim()).filter(Boolean);
  if (typeof raw === "number") return [String(raw)];
  if (typeof raw === "string") {
    return raw.split(/[,，;；\s]+/).map((item) => item.trim()).filter(Boolean);
  }
  return [];
}

/** 探测时刻：只认探测自己的字段，不拿 lastSyncAt 顶。 */
const PROBE_TIME_KEYS = ["lastProbeAt", "last_probe_at", "probedAt", "probed_at", "probeAt", "probe_at"];

function connectionOf(row: Rec): ConnectorConnection {
  const atRaw = pickString(...PROBE_TIME_KEYS.map((key) => row[key]));
  const at = atRaw ? beijing(atRaw) : null;
  const configRaw = pickString(
    row.enabled === true ? "enabled" : row.enabled === false ? "disabled" : null,
    row.configState,
    row.config_state,
    row.configured,
    row.connectorState,
    row.connector_state,
  );
  const enabledConfigured = row.enabled === true || /^(enabled|active|on|true)$/i.test(configRaw ?? "");
  const statusRaw = pickString(
    row.lastProbeResult,
    row.last_probe_result,
    row.probeResult,
    row.probe_result,
    row.probeStatus,
    row.probe_status,
    row.probeOutcome,
    row.probe_outcome,
  );
  const okRaw = pickString(row.probeOk, row.probe_ok, row.lastProbeOk, row.last_probe_ok, row.healthy);

  if (!atRaw) {
    return {
      label: "未探测",
      configState: configRaw,
      note: enabledConfigured
        ? "配置里说这个连接器已启用，但没有探测时刻——按探测为准记为未探测，不写「已连接」。"
        : "还没有探测过这个连接器：没有探测时刻，就不写「已连接」。",
      at: null,
      atRaw: null,
      failure: null,
      failureRaw: null,
    };
  }

  const failed =
    (okRaw !== null && /^(false|0|no)$/i.test(okRaw)) ||
    (statusRaw !== null && /^(fail|failed|error|unreachable|timeout|denied|unauthorized|invalid)$/i.test(statusRaw));
  if (failed) {
    const failureRaw = pickString(
      row.probeError,
      row.probe_error,
      row.lastProbeError,
      row.last_probe_error,
      row.error,
      row.reason,
    );
    return {
      label: "探测失败",
      configState: configRaw,
      note: enabledConfigured
        ? "配置里说已启用，但最近一次探测失败——按探测为准，不写「已连接」。"
        : "最近一次探测失败——按探测为准。",
      at,
      atRaw,
      failure: failureRaw,
      failureRaw,
    };
  }

  return {
    label: "已连接",
    configState: configRaw,
    note: null,
    at,
    atRaw,
    failure: null,
    failureRaw: null,
  };
}

function taskOf(row: Rec): IngestTaskRow {
  const id = pickString(row.taskId, row.task_id, row.jobId, row.job_id, row.sourceId, row.source_id, row.id) ?? "";
  const name = pickString(
    row.name,
    row.title,
    row.sourceName,
    row.source_name,
    row.displayName,
    row.display_name,
  );
  const kindRaw = pickString(
    row.kind,
    row.type,
    row.sourceType,
    row.source_type,
    row.provider,
    row.mimeType,
    row.mime_type,
  );
  const statusRaw = pickString(
    row.status,
    row.state,
    row.taskStatus,
    row.task_status,
    row.jobStatus,
    row.job_status,
    row.syncStatus,
    row.sync_status,
    row.phase,
  );
  const status = ingestStatusLabel(statusRaw);
  const failure = failureOf(row, status);
  const done = pickNumber(
    row.processed,
    row.processedCount,
    row.processed_count,
    row.processedItems,
    row.importedCount,
    row.imported_count,
  );
  const items = pickNumber(
    row.itemCount,
    row.item_count,
    row.items,
    row.entryCount,
    row.entry_count,
    row.recordCount,
    row.record_count,
    row.objectCount,
    row.totalItems,
    row.total_items,
    row.documentCount,
    row.document_count,
    row.docCount,
    row.doc_count,
    row.total,
    row.totalCount,
    row.total_count,
    row.count,
  );
  const failed = pickNumber(row.failed, row.failedCount, row.failed_count, row.errorCount, row.error_count);
  const bytes = pickNumber(row.sizeBytes, row.size_bytes, row.storageBytes, row.storage_bytes, row.bytes);
  const moment = syncMomentOf(row);
  const spaceIds = spaceIdsOf(row);
  const owner = pickString(
    row.owner,
    row.ownerName,
    row.owner_name,
    row.ownerUserId,
    row.owner_user_id,
    row.createdBy,
    row.created_by,
    row.updatedBy,
    row.updated_by,
  );
  const at = beijing(moment.atRaw);
  // 条目数只认真正表示“多少条”的字段；真给了 0 就写 0，没给就写「—」并说明缺什么。
  let count: string;
  let countReason: string | null;
  if (items !== null) {
    count = `${items.toLocaleString("zh-CN")} 条`;
    countReason = null;
  } else {
    count = "—";
    countReason = "上游没有给出这一条有多少条目";
  }
  const extras: string[] = [];
  if (items !== null && done !== null && done !== items) extras.push(`已处理 ${done.toLocaleString("zh-CN")} 条`);
  if (failed !== null) extras.push(`失败 ${failed.toLocaleString("zh-CN")} 条`);
  const size = formatBytes(bytes);
  if (items === null && size !== null) extras.push(`约 ${size}`);
  return {
    id,
    name: name ?? "—",
    nameReason: name ? null : "上游没有给出这个数据源叫什么",
    kind: sourceKindLabel(kindRaw),
    kindRaw,
    kindReason: kindRaw ? null : "上游没有给出来源类型",
    status,
    statusRaw,
    statusReason: statusRaw ? null : "上游没有给出同步状态",
    ...failure,
    timeLabel: moment.timeLabel,
    at: at ?? "—",
    atRaw: moment.atRaw,
    atReason: at ? null : moment.atRaw ? "上游给的时间读不出是哪一刻" : "上游没有给出时间",
    count,
    countReason,
    extra: extras.length > 0 ? extras.join(" · ") : null,
    target: spaceIds.length > 0 ? `空间 ${spaceIds.join("、")}` : NOT_GIVEN_TARGET,
    targetReason:
      spaceIds.length > 0
        ? "按上游给的 space_ids 派生；上游没有给空间名称，这里只写 id。"
        : "上游回包没有给目标库/空间 id，不拿「—」冒充 0 个库。",
    owner: owner ?? NOT_GIVEN_OWNER,
    ownerReason: owner ? null : "上游回包没有给负责人字段。",
    connection: connectionOf(row),
  };
}

/** Which moment a timestamp is, in the operator's words — the field name never shows. */
const TIME_KEYS: [string[], string][] = [
  [["lastSyncAt", "last_sync_at", "syncedAt", "synced_at"], "最近同步"],
  [["lastRunAt", "last_run_at", "finishedAt", "finished_at", "completedAt", "completed_at"], "最近处理"],
  [["startedAt", "started_at"], "最近开始"],
  [["updatedAt", "updated_at", "modifiedAt", "modified_at"], "最近更新"],
  [["createdAt", "created_at"], "登记时间"],
];

function momentOf(row: Rec): { atRaw: string | null; timeLabel: string | null } {
  for (const [keys, label] of TIME_KEYS) {
    const value = pickString(...keys.map((key) => row[key]));
    if (value) return { atRaw: value, timeLabel: label };
  }
  return { atRaw: null, timeLabel: null };
}

/** 接入任务 from the designated data-source read. */
export function readTasks(body: unknown): SurfaceValue<IngestTaskRow> {
  const envelope = stampOf(body);
  const rows = rowsOf(body);
  // 读不出行数组 = 形状不对，不是「真空」：抛错让读面落到失败态，不拿空列表冒充响应。
  if (rows === null) throw new Error("tasks answer carries no readable rows array");
  const mapped = rows.map(taskOf);
  const newest = newestOf(
    mapped.map((row) => row.atRaw),
    envelope,
    "上游响应没有带采集时间，任务也没有给出可用时间，数据截至时间未知。",
  );
  return { rows: mapped, ...newest, scanned: null, page: pageOf(body) };
}

/** 空间状态的人话；认不出来或没给都落到「待核实」，不猜一个好听的。 */
function spaceStatusLabel(raw: string | null): string {
  if (!raw) return "待核实";
  const lower = raw.toLowerCase().replace(/[-\s]/g, "_");
  if (["indexed", "indexing_done", "synced", "synchronized", "completed", "up_to_date"].includes(lower)) {
    return "已同步";
  }
  if (["indexing", "syncing", "processing", "running", "in_progress", "updating"].includes(lower)) {
    return "同步中";
  }
  if (["queued", "pending", "scheduled", "waiting", "never_synced", "not_synced"].includes(lower)) {
    return "待同步";
  }
  if (["failed", "error", "broken"].includes(lower)) return "失败";
  // 上游自己就说「未核实」：这是它的原话，不是我们认不出的词，照实写成「未核实」。
  if (["unverified", "un_verified", "unconfirmed"].includes(lower)) return "未核实";
  if (["disabled", "paused", "offline", "archived"].includes(lower)) return "已停用";
  if (["active", "enabled", "ready", "normal", "available", "ok"].includes(lower)) return "可用";
  if (["degraded", "partial", "warning"].includes(lower)) return "部分可用";
  return "待核实";
}

/**
 * The moment a row last moved, preferring a real sync/index stamp over a plain row
 * update, and naming which one it was — a row update is never shown as a sync.
 */
function syncMomentOf(row: Rec): { atRaw: string | null; timeLabel: string | null } {
  const sync = pickString(
    row.lastSyncAt,
    row.last_sync_at,
    row.syncedAt,
    row.synced_at,
    row.lastIndexedAt,
    row.last_indexed_at,
    row.indexedAt,
    row.indexed_at,
  );
  if (sync) return { atRaw: sync, timeLabel: "最近同步" };
  return momentOf(row);
}

/**
 * 来源人话 for a space: where its content is actually pulled from. A name is shown
 * as it is; a bare connector or URL becomes the tool's own word (plus its host), and
 * nothing is invented when the read stays silent.
 */
function spaceSourceOf(row: Rec): {
  source: string;
  sourceRaw: string | null;
  sourceReason: string | null;
} {
  const name = pickString(
    row.sourceName,
    row.source_name,
    row.repositoryName,
    row.repository_name,
    row.bucketName,
    row.bucket_name,
    row.spaceSource,
    row.space_source,
  );
  const kindRaw = pickString(row.provider, row.sourceType, row.source_type, row.originType, row.origin_type);
  const origin = pickString(row.origin, row.syncSource, row.sync_source, row.repository, row.repo, row.bucket, row.source);
  const explicit = pickString(row.targetName, row.target_name);
  if (explicit) return { source: explicit, sourceRaw: null, sourceReason: null };
  if (name) return { source: name, sourceRaw: origin ?? kindRaw ?? null, sourceReason: null };
  if (origin) {
    const urlHost = origin.match(/^https?:\/\/([^/?#]+)/i);
    if (urlHost !== null) {
      const word = kindRaw ? sourceKindLabel(kindRaw) : "外部地址";
      return { source: `${word} · ${urlHost[1]}`, sourceRaw: origin, sourceReason: null };
    }
    const word = kindRaw ? sourceKindLabel(kindRaw) : sourceKindLabel(origin);
    // A recognised tool name is the human wording; anything else is shown as the
    // value itself rather than dressed up with a label that repeats it.
    return { source: word !== origin ? word : origin, sourceRaw: origin, sourceReason: null };
  }
  if (kindRaw) return { source: sourceKindLabel(kindRaw), sourceRaw: kindRaw, sourceReason: null };
  return { source: "—", sourceRaw: null, sourceReason: "上游没有说明这个空间的内容从哪里来" };
}

/**
 * 一个空间「为什么读不到字段」的人话。只认上游给的原话，不做推测；
 * 认不出的技术串返回 null（原文仍进 title），免得把英文栈信息当正文。
 */
function spaceNoteOf(raw: string | null): string | null {
  if (!raw) return null;
  if (/authorization service unavailable/i.test(raw)) return "授权服务不可用";
  if (/unauthorized|forbidden|permission denied|access denied/i.test(raw)) return "没有读取这个空间的权限";
  if (/timeout|timed out|deadline exceeded/i.test(raw)) return "上游读取超时";
  const technical =
    /[A-Z]{4,}_|[A-Z]{4,}\d|https?:\/\/|:[0-9]{2,5}\b|\b(50[0-9]|40[0-9])\b|\/[a-z0-9_.-]+\/[a-z0-9_.-]+/i.test(raw) ||
    raw.length > 96;
  return technical ? null : raw;
}

function spaceOf(row: Rec): SpaceRow {
  const id = pickString(row.spaceId, row.space_id, row.knowledgeId, row.knowledge_id, row.id) ?? "";
  const name = pickString(row.name, row.spaceName, row.space_name, row.title, row.displayName, row.display_name);
  const kindRaw = pickString(row.scope, row.kind, row.type, row.spaceType, row.space_type, row.visibility);
  const docs = pickNumber(
    row.documentCount,
    row.document_count,
    row.docCount,
    row.doc_count,
    row.documents,
    row.totalDocuments,
    row.total_documents,
    row.itemCount,
    row.item_count,
    row.total,
  );
  const chunks = pickNumber(row.chunkCount, row.chunk_count, row.chunks);
  const bytes = pickNumber(row.sizeBytes, row.size_bytes, row.storageBytes, row.storage_bytes, row.bytes);
  const statusRaw = pickString(row.status, row.state, row.indexStatus, row.index_status, row.syncStatus, row.sync_status);
  const status = spaceStatusLabel(statusRaw);
  const failure = failureOf(row, status);
  const source = spaceSourceOf(row);
  const moment = syncMomentOf(row);
  const at = updatedText(moment.atRaw).value; // R75 单点（spaceOf）
  const description = pickString(row.description, row.summary, row.desc);
  const detailRaw = pickString(row.failureDetail, row.failure_detail, row.unverifiedReason, row.unverified_reason);
  const detailNote = spaceNoteOf(detailRaw);
  const blocked = detailRaw !== null || (statusRaw ?? "").toLowerCase() === "unverified";
  const extras: string[] = [];
  if (docs === null && chunks !== null) extras.push(`分块 ${chunks.toLocaleString("zh-CN")} 段`);
  if (docs === null && bytes !== null) {
    const size = formatBytes(bytes);
    if (size !== null) extras.push(`约 ${size}`);
  }
  return {
    id,
    name: name ?? "—",
    nameReason: name ? null : "上游没有给出这个空间叫什么",
    ...source,
    kind: kindRaw ? kindLabel(kindRaw, "spaces") : null,
    kindRaw,
    docs: docs === null ? "—" : `${docs.toLocaleString("zh-CN")} 篇`,
    docsReason: docs === null ? "上游没有给出这个空间有多少文档" : null,
    docsExtra: extras.length > 0 ? extras.join(" · ") : null,
    timeLabel: moment.timeLabel,
    at,
    atRaw: moment.atRaw,
    atReason: at !== "—" ? null : moment.atRaw ? "上游给的时间读不出是哪一刻" : "上游没有给出时间",
    status,
    statusRaw,
    statusReason: statusRaw ? null : "上游没有给出空间状态",
    ...failure,
    note: description ?? detailNote,
    noteRaw: description ?? detailRaw,
    blocked,
  };
}

/**
 * 一个文档行：名称 / 类型 / 大小 / 更新。缺的那一项显示「—」，原因写进 `title`，
 * 屏面不出现字段名；数量与大小都不猜。
 */
export interface DocRow {
  id: string;
  name: string;
  /** 缺字段的原因，只进 title。 */
  nameHint: string | null;
  type: string;
  typeRaw: string | null;
  typeHint: string | null;
  size: string;
  sizeHint: string | null;
  /** 原始字节数，只为排序用；缺失是 null（不当 0），屏面仍看 size/sizeHint。 */
  sizeBytes: number | null;
  at: string;
  atRaw: string | null;
  atHint: string | null;
  /** 所属空间：跨空间列表要说清这条来自哪个空间；上游没给就是 null（不占位）。 */
  spaceLabel: string | null;
  spaceRaw: string | null;
  /** 站内可打开的原文位置；站外或缺失为 null。 */
  href: string | null;
  /** 打不开时这一条自己的原因（屏面可见）。 */
  unreachable: string | null;
  /**
   * 发布态：可引用 = 已发布文档。上游没给这个字段就是 null（屏面写「未返回」，
   * 不把「没给」冒充成「未发布」）。
   */
  release: "已发布" | "未发布" | null;
  releaseHint: string | null;
  /**
   * 上游解析状态码（Bisheng：1 处理中 / 2 解析成功 / 3 解析失败 / 4 重建中 /
   * 5 排队 / 6 超 24h 未解析 / 7 内容违规）。列表没给就是 null——屏面写
   * 「列表未返回解析状态」，绝不因为没报错就冒充「已入库」。
   */
  parseStatus: number | null;
  parseStatusHint: string | null;
}

/** 文档类型的人话；认不出的值原样留着（它就是运营认得的扩展名）。 */
function docTypeLabel(raw: string | null): string {
  if (!raw) return "—";
  const lower = raw.toLowerCase().replace(/^\./, "");
  const map: Record<string, string> = {
    pdf: "PDF",
    doc: "Word 文档",
    docx: "Word 文档",
    word: "Word 文档",
    xls: "表格",
    xlsx: "表格",
    csv: "表格（CSV）",
    ppt: "演示文稿",
    pptx: "演示文稿",
    md: "Markdown",
    markdown: "Markdown",
    txt: "文本",
    text: "文本",
    json: "结构化数据",
    html: "网页",
    htm: "网页",
    png: "图片",
    jpg: "图片",
    jpeg: "图片",
  };
  if (map[lower]) return map[lower];
  const mime = raw.toLowerCase().split("/").pop() ?? "";
  if (map[mime]) return map[mime];
  // Nothing to translate it into: 「其他类型」 goes on screen and the raw value stays
  // available through the cell's title, instead of an English token leaking into copy.
  return "其他类型";
}

function docOf(row: Rec): DocRow {
  const id = pickString(row.documentId, row.document_id, row.docId, row.doc_id, row.fileId, row.file_id, row.id) ?? "";
  const name = pickString(row.fileName, row.file_name, row.documentName, row.document_name, row.title, row.name);
  // R74 — 活体契约（BFF b3b0f16）实测：type/kind 是数字枚举（如 0），不是字符串；
  // pickString 会把数字读成缺失——那会谎报「该字段未返回」。数字照原样进 raw 字符串，
  // 人话映射查不到就落「其他类型」，原始值只进 title，不猜 0 的含义。
  const typeRaw =
    pickString(row.docType, row.doc_type, row.mimeType, row.mime_type, row.fileType, row.file_type, row.type, row.extension, row.suffix) ??
    (() => {
      const n = pickNumber(row.type, row.docType, row.doc_type);
      return n === null ? null : String(n);
    })();
  const bytes = pickNumber(row.sizeBytes, row.size_bytes, row.storageBytes, row.storage_bytes, row.bytes, row.size);
  const size = formatBytes(bytes);
  const moment = syncMomentOf(row);
  const at = updatedText(moment.atRaw).value; // R75 单点（docOf）
  const link = linkOf(row);
  const released =
    typeof row.is_released === "boolean"
      ? row.is_released
      : typeof row.isReleased === "boolean"
        ? row.isReleased
        : typeof row.released === "boolean"
          ? row.released
          : null;
  // 解析状态只认数值码（Bisheng file_list 的 status）；字符串态（如 "synced"）
  // 不是这套码，读不出数值就落 null，屏面说「列表未返回解析状态」。
  const rawParse = pickNumber(
    row.parseStatus,
    row.parse_status,
    row.parseStatusCode,
    row.parse_status_code,
    row.fileStatus,
    row.file_status,
    row.status,
  );
  const parseStatus = rawParse === null ? null : Math.trunc(rawParse);
  return {
    id,
    name: name ?? "—",
    nameHint: name ? null : "上游没有给出这份文档叫什么",
    type: docTypeLabel(typeRaw),
    typeRaw,
    typeHint: typeRaw ? null : "上游没有给出文档类型",
    size: size ?? "—",
    sizeHint: size ? null : bytes !== null ? "上游给的数值读不出可读大小" : "上游没有给出文件大小",
    sizeBytes: bytes,
    at,
    atRaw: moment.atRaw,
    atHint: at !== "—" ? null : moment.atRaw ? "上游给的时间读不出是哪一刻" : "上游没有给出更新时间",
    href: link.href,
    unreachable: link.unreachable,
    spaceLabel: pickString(row.spaceName, row.space_name, row.knowledgeSpaceName, row.knowledge_space_name)
      ?? (shortCode(pickString(row.spaceId, row.space_id))
        ? `空间 · ${shortCode(pickString(row.spaceId, row.space_id))}`
        : null),
    spaceRaw: pickString(row.spaceId, row.space_id) ?? null,
    release: released === null ? null : released ? "已发布" : "未发布",
    releaseHint: released === null ? "上游没有给出这份文档的发布状态" : null,
    parseStatus,
    parseStatusHint: parseStatus === null ? "上游没有给出这份文档的解析状态" : null,
  };
}

/** Documents of one space, from the designated document read. */
export function readSpaceDocuments(body: unknown): SurfaceValue<DocRow> {
  const envelope = stampOf(body);
  const rows = rowsOf(body);
  const page = pageOf(body);
  if (rows === null) return { rows: [], ...envelope, scanned: null, page };
  const mapped = rows.map(docOf);
  const newest = newestOf(
    mapped.map((row) => row.atRaw),
    envelope,
    "上游响应没有带采集时间，文档也没有给出可用时间，数据截至时间未知。",
  );
  return { rows: mapped, ...newest, scanned: null, page };
}

/* ------------------------------------------------------------------ *
 * R55 — 「复制清单」的文本：纯屏上数据，一行一条可见文档，
 * 列序与屏幕一致（文档名 | 类型 | 大小 | 更新）。缺失就是「—」，
 * 不当 0、不补值、不再问服务；调用方传入的就是当前排序与筛选后的可见行。
 * ------------------------------------------------------------------ */

/** 表头与表内列名逐字一致。 */
/* ------------------------------------------------------------------ *
 * R71 — 文档行复制行的单点派生：knF（空间文档清单）与 knG（检索命中）共用
 * 同一函数集，字段序与缺值规则只有一份：
 *   文档名 | 类型 | 大小 | 更新（BJT 到分）| 短码（标识人话尾段大写）
 * 缺值一律「—」不补 0；全 id 只在屏上 title，不进文本。
 * knG 与 knF 的唯一列差异（recorded）：多一列「所属空间」，固定在第 2 列，
 * 与屏上命中表列序一致；其余列逐格同值同行、粘贴可按列对齐。
 * ------------------------------------------------------------------ */

export const DOC_LINE_HEADER = ["文档名", "类型", "大小", "更新", "短码"];

export function docLineFields(doc: DocRow): string[] {
  return [doc.name, doc.type, doc.size, doc.at, shortId(doc.id) ?? "—"];
}

export function docLine(doc: DocRow): string {
  return docLineFields(doc).join(" | ");
}

export const DOC_COPY_HEADER = DOC_LINE_HEADER;

/**
 * R114 — 单文档行复制（行预览 kn-doc-preview / 检索命中展开块 kn6-search-detail 两处共用）：
 * 一行表头 + 该文档一行，行体逐字走 docLine——与清单复制同派生，禁第二套格式。
 */
export function docSingleCopy(doc: DocRow): string {
  return `${DOC_LINE_HEADER.join(" | ")}\n${docLine(doc)}\n`;
}

export function docCopyText(rows: DocRow[]): string {
  const lines = [DOC_COPY_HEADER.join(" | "), ...rows.map(docLine)];
  return `${lines.join("\n")}\n`;
}

/* ------------------------------------------------------------------ *
 * R56→R71 — 「复制结果」（全局文档名搜索命中行）：行体走 docLineFields，
 * 只在第 2 列插入「所属空间」（屏上命中表同款人话标签，缺「—」、不落裸标识符）。
 * 顺序=当前检索词下的命中顺序；不补值、不再问服务。
 * ------------------------------------------------------------------ */

/** 命中表头：公共五列 + 固定的第 2 列「所属空间」。 */
export const DOC_HIT_COPY_HEADER = ["文档名", "所属空间", ...DOC_LINE_HEADER.slice(1)];

export function docHitCopyText(rows: DocRow[]): string {
  const lines = [
    DOC_HIT_COPY_HEADER.join(" | "),
    ...rows.map((row) => {
      const fields = docLineFields(row);
      return [fields[0], row.spaceLabel ?? "—", ...fields.slice(1)].join(" | ");
    }),
  ];
  return `${lines.join("\n")}\n`;
}

/* ------------------------------------------------------------------ *
 * R60 — 抽屉「复制元信息」的文本：一条字段一行，值就是抽屉拿在手里的屏上
 * 数据（列表行 + 地址里的文档标识），此路不发任何请求。缺值「—」不补 0；
 * 所属空间缺名字时用行上的人话短码行（「空间 · XXX」），全空间 id 只留在
 * 屏上 title；文档短码取标识的人话尾段（大写），裸 id 不进文本，全 id 在
 * 字段块的 title 里（屏上口径不变）。
 * ------------------------------------------------------------------ */

export function docMetaCopyText(row: DocRow | null, docId: string): string {
  const lines = [
    `文档名：${row?.name ?? "—"}`,
    `所属空间：${row?.spaceLabel ?? "—"}`,
    `类型：${row?.type ?? "—"}`,
    `大小：${row?.size ?? "—"}`,
    `更新：${row?.at ?? "—"}`,
    `文档短码：${shortId(row?.id || docId) ?? "—"}`,
  ];
  return `${lines.join("\n")}\n`;
}

/* ------------------------------------------------------------------ *
 * R65 — 全库文档名搜索的按空间分组：对「已筛后的 shown」做纯派生。
 * 组序 = 首次出现序；组内行保持既有序；组名取组内第一个有人话名的行
 * （缺名用行上短码标签「空间 · XXX」），全 id 只进 title。计数与总数
 * 同源：各组 rows.length 之和恒等于传入的 rows 数——不另发任何请求。
 * ------------------------------------------------------------------ */

export interface SpaceGroup {
  key: string;
  label: string | null;
  raw: string | null;
  rows: DocRow[];
}

export function groupRowsBySpace(rows: DocRow[]): SpaceGroup[] {
  const out: SpaceGroup[] = [];
  const by = new Map<string, SpaceGroup>();
  for (const row of rows) {
    const key = row.spaceRaw ?? row.spaceLabel ?? "—";
    let group = by.get(key);
    if (group === undefined) {
      group = { key, label: null, raw: row.spaceRaw ?? null, rows: [] };
      by.set(key, group);
      out.push(group);
    }
    if (group.label === null && row.spaceLabel !== null) group.label = row.spaceLabel;
    if (group.raw === null && row.spaceRaw !== null) group.raw = row.spaceRaw;
    group.rows.push(row);
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * R73 — 类型桶聚合（纯派生，不发请求）：对已加载文档（分页累加后的全集）按屏上
 * 人话类型（docTypeLabel 词表：PDF / Word 文档 / 表格 / 演示文稿 / Markdown /
 * 文本 / 结构化数据 / 网页 / 图片 / 其他类型）计数；缺类型行归「未归类」；
 * 「全部」桶计数 = 传入行数（与列表/计数位同源）；桶序 = 「全部」置首，其余按
 * 人话值首现序。「全部」是桶名，不是标识；不新造英文枚举上屏。
 * ------------------------------------------------------------------ */

export interface TypeBucket {
  label: string;
  count: number;
}

/** R74 — 桶标签单点：过滤比较与桶聚合必须用同一个函数，禁两处各写字面量。 */
export function typeBucketLabel(row: DocRow): string {
  return row.type !== "—" ? row.type : "未标注类型";
}

export function docTypeBuckets(rows: DocRow[]): TypeBucket[] {
  const out: TypeBucket[] = [
    { label: "全部", count: rows.length },
  ];
  const by = new Map<string, number>();
  for (const row of rows) {
    const label = typeBucketLabel(row);
    by.set(label, (by.get(label) ?? 0) + 1);
  }
  for (const [label, count] of by) {
    out.push({ label, count });
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * R57 — 空间清单「复制清单」的文本：同样是纯屏上数据。首行明写这份清单只
 * 覆盖已加载的空间（读口 limit=20、没有分页游标），绝不冒充全库；有检索词时
 * 第二行写明是筛后行。列值取屏上原样：文档数缺「—」（原因仍在屏上，不另编），
 * 时间带屏上同款前缀（「最近同步：…」），短码用屏上人话（全 id 只在行的
 * title 里，不进文本，裸 sp_ 不上屏）。
 * ------------------------------------------------------------------ */

/** 清单列头。 */
export const SPACE_COPY_HEADER = ["空间名", "文档数", "最近更新", "短码"];

export function spaceCopyText(rows: SpaceRow[], loadedTotal: number, keyword: string): string {
  const trimmed = keyword.trim();
  const lines = [
    `当前已加载 ${loadedTotal} 个空间；本清单只覆盖这份回答，不冒充全库。`,
    ...(trimmed === "" ? [] : [`以下为检索词「${trimmed}」筛后的可见行。`]),
    SPACE_COPY_HEADER.join(" | "),
    ...rows.map((row) =>
      [
        row.name,
        row.docs,
        row.at === "—" ? "—" : row.timeLabel ? `${row.timeLabel}：${row.at}` : row.at,
        shortId(row.id) ?? "—",
      ].join(" | "),
    ),
  ];
  return `${lines.join("\n")}\n`;
}

/* ------------------------------------------------------------------ *
 * 文档列表本地排序：只排已经读到的行，点表头绝不再问服务。
 * ------------------------------------------------------------------ */

export type DocSortCol = "name" | "type" | "size" | "updated";
export type DocSortDir = "asc" | "desc";

/** 默认口径：更新时间、新在前。 */
export const DOC_SORT_DEFAULT: { col: DocSortCol; dir: DocSortDir } = { col: "updated", dir: "desc" };

/** URL 只认这四个列名，其余一律回落默认（排序不靠记忆，靠地址可复现）。 */
export function docSortCol(value: string | null | undefined): DocSortCol {
  return value === "name" || value === "type" || value === "size" || value === "updated"
    ? value
    : DOC_SORT_DEFAULT.col;
}

/** URL 只认 asc/desc，其余回落默认方向。 */
export function docSortDir(value: string | null | undefined): DocSortDir {
  return value === "asc" || value === "desc" ? value : DOC_SORT_DEFAULT.dir;
}

/**
 * 第一次按某列排序时落在哪个方向：名称与类型正序，大小与时间新/大在前。
 */
export function docSortLandDir(col: DocSortCol): DocSortDir {
  return col === "name" || col === "type" ? "asc" : "desc";
}

/** 三态 aria-sort：只有当前生效列是 ascending/descending，其余列是 none。 */
export function ariaSort(
  col: DocSortCol,
  active: DocSortCol,
  dir: DocSortDir,
): "ascending" | "descending" | "none" {
  return col === active ? (dir === "asc" ? "ascending" : "descending") : "none";
}

/** 这一列这一行的可排值；缺值是 null（不当 0），按列只看该看的那个原始字段。 */
function docSortKey(row: DocRow, col: DocSortCol): number | string | null {
  if (col === "name") return row.nameHint === null ? row.name : null;
  if (col === "type") return row.typeRaw === null || row.typeRaw === "" ? null : row.type;
  if (col === "size") return row.sizeBytes;
  const ms = row.atRaw === null ? Number.NaN : Date.parse(row.atRaw);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * 在已经加载的行上本地排序。缺值在升/降两种方向里都沉到最后，彼此保持读到的先后；
 * 命中数、空态与行都取同一个排好的数组，不复算、也不再请求。
 */
export function sortDocs<T>(
  items: T[],
  col: DocSortCol,
  dir: DocSortDir,
  rowOf: (item: T) => DocRow,
): T[] {
  const sign = dir === "asc" ? 1 : -1;
  return items
    .map((item, index) => ({ item, index, key: docSortKey(rowOf(item), col) }))
    .sort((a, b) => {
      const am = a.key === null;
      const bm = b.key === null;
      if (am && bm) return a.index - b.index;
      if (am) return 1;
      if (bm) return -1;
      if (typeof a.key === "string" && typeof b.key === "string") {
        return sign * a.key.localeCompare(b.key, "zh-Hans-CN");
      }
      return sign * ((a.key as number) - (b.key as number));
    })
    .map((x) => x.item);
}

/** Spaces from the designated knowledge-space read. */
export function readSpaces(body: unknown): SurfaceValue<SpaceRow> {
  const envelope = stampOf(body);
  const rows = rowsOf(body);
  // 读不出行数组 = 形状不对，不是「真空」：抛错让读面落到失败态，不拿空列表冒充响应。
  if (rows === null) throw new Error("spaces answer carries no readable rows array");
  const mapped = rows.map(spaceOf);
  const newest = newestOf(
    mapped.map((row) => row.atRaw),
    envelope,
    "上游响应没有带采集时间，空间也没有给出可用时间，数据截至时间未知。",
  );
  // 只有**真空**才带上游给的原因：有行时这个字段没有意义，不往行上贴。
  const emptyReason = mapped.length === 0 ? pickString((body as Record<string, unknown> | null)?.empty_reason) : null;
  return { rows: mapped, ...newest, scanned: null, ...(emptyReason ? { emptyReason } : {}) };
}

/**
 * knowledge-space 2.1 — 空间瓦片：空间名 / 库数 / 条目数 / 索引状态。
 *
 * 「库数」只认上游真正表示“这个空间下有几个库”的字段；没有就是 null + 原因，
 * 不拿文档数顶、也不当成 0（0 是真空空间的合法读数）。「条目数」用空间自己的
 * 文档/条目计数（与空间列表同一解析），真 0 就写 0。索引状态沿用空间状态的人话。
 */
export interface SpaceTile {
  id: string;
  name: string;
  nameReason: string | null;
  /** 库数：number | null（null = 上游没给这个字段）。 */
  libs: number | null;
  libsReason: string | null;
  entries: string;
  entriesReason: string | null;
  status: string;
  statusReason: string | null;
}

/** 空间瓦片的库数字段别名（逐个探，不猜数值含义）。 */
export function readSpaceTiles(body: unknown): SpaceTile[] | null {
  const rows = rowsOf(body);
  if (rows === null) return null;
  return rows.map((row) => {
    const space = spaceOf(row);
    const libs = pickNumber(
      row.libraryCount,
      row.library_count,
      row.libCount,
      row.lib_count,
      row.kbCount,
      row.kb_count,
      row.knowledgeCount,
      row.knowledge_count,
      row.collectionCount,
      row.collection_count,
    );
    return {
      id: space.id,
      name: space.name,
      nameReason: space.nameReason,
      libs,
      libsReason: libs === null ? "上游没有给出这个空间下的库数" : null,
      entries: space.docs,
      entriesReason: space.docsReason,
      status: space.status,
      statusReason: space.statusReason,
    };
  });
}

/**
 * knowledge-space 2.1 — 库明细按空间归行的行数（同源核对用）。
 * 只数文档行、只认行内的空间 id；读不出行数组返回 null，不写成「该空间 0 条」。
 */
/**
 * 一行文档属于哪个空间：只认行内自带的 id（六个别名），没有就是空串。
 * 2.1 的归行计数与 2.2 的按空间归组共用这一处，免得两处各读一套别名、数字对不上。
 */
function docSpaceIdOf(row: Rec): string {
  return (
    pickString(row.spaceId, row.space_id, row.knowledgeId, row.knowledge_id, row.knowledgeSpaceId, row.knowledge_space_id) ?? ""
  );
}

export function countDocsBySpace(body: unknown): Record<string, number> | null {
  const rows = rowsOf(body);
  if (rows === null) return null;
  const counts: Record<string, number> = {};
  for (const row of rows) {
    const spaceId = docSpaceIdOf(row);
    if (spaceId === "") continue;
    counts[spaceId] = (counts[spaceId] ?? 0) + 1;
  }
  return counts;
}

/**
 * knowledge-space 2.2 — 库明细行：名称 / 来源类型 / 条目数 / 索引状态 / 最近更新 + 所属空间。
 *
 * 五列都来自同一份文档回包：名称与类型沿用 `docOf` 的解析；条目数只认上游给的分块/词数
 * （没给就「—」+ 原因，不拿文件大小顶「条目数」）；索引状态用人话，缺字段「待核实」；
 * 最近更新沿用文档时间解析。所属空间缺失时写「未标注空间」，不猜它属于谁。
 */
export interface LibraryRow {
  id: string;
  /** 行内自带的所属空间 id；没有是空串（归到「未标注空间」组）。 */
  spaceId: string;
  spaceLabel: string;
  name: string;
  nameReason: string | null;
  kind: string;
  kindReason: string | null;
  scale: string;
  scaleReason: string | null;
  status: string;
  statusReason: string | null;
  at: string;
  atReason: string | null;
}

export function readLibraryRows(body: unknown): LibraryRow[] | null {
  const rows = rowsOf(body);
  if (rows === null) return null;
  return rows.map((row) => {
    const doc = docOf(row);
    const count = pickNumber(
      row.chunkCount,
      row.chunk_count,
      row.chunks,
      row.wordCount,
      row.word_count,
      row.itemCount,
      row.item_count,
    );
    const status = rowStatusOf(row, "上游没有给出这条明细的索引状态");
    return {
      id: doc.id,
      spaceId: docSpaceIdOf(row),
      spaceLabel: doc.spaceLabel ?? "未标注空间",
      name: doc.name,
      nameReason: doc.nameHint,
      kind: doc.type,
      kindReason: doc.typeHint,
      scale: count === null ? "—" : `${count.toLocaleString("zh-CN")} 条`,
      scaleReason: count === null ? "上游没有给出这条明细的条目数（分块/词数）" : null,
      status: status.status,
      statusReason: status.statusReason,
      at: doc.at,
      atReason: doc.atHint,
    };
  });
}

export function readSessions(body: unknown): SessionSummary[] {
  const rows = rowsOf(body) ?? [];
  return rows
    .map((row) => {
      const sessionId = pickString(row.sessionId, row.session_id, row.id);
      if (!sessionId) return null;
      const employeeId = pickString(row.employeeId, row.employee_id);
      const count = pickNumber(row.messageCount, row.message_count);
      const updatedAt = pickString(row.updatedAt, row.updated_at);
      return { sessionId, employeeId, messageCount: count, updatedAt };
    })
    .filter((row): row is SessionSummary => row !== null);
}

/**
 * Citations the assistant messages of one session left behind.
 *
 * The documented session shape is `messages[]{seq, role, content, requestId,
 * createdAt}` with an assistant-only, only-when-non-empty `citations` list whose
 * entries carry just `{"doc": "…"}`. So this scan supplies the depth the upstream
 * really has — which turn asked it (the user message of the same `requestId`), and
 * where in the conversation the citation sits — and never invents a page, a quote
 * or a link that the read did not return.
 */
export function citationsFromDetail(body: unknown, session: SessionSummary): CitationRow[] {
  if (!isRecord(body) || !Array.isArray(body.messages)) return [];
  const out: CitationRow[] = [];
  const askedByTurn = new Map<string, string>();
  let lastAsked: string | null = null;
  for (const message of body.messages) {
    if (!isRecord(message)) continue;
    const role = pickString(message.role)?.toLowerCase();
    const content = pickString(message.content);
    const turnId = pickString(message.requestId, message.request_id);
    if (role === "user" && content) {
      lastAsked = content;
      if (turnId) askedByTurn.set(turnId, content);
    }
    if (!Array.isArray(message.citations)) continue;
    const messageAt = pickString(message.createdAt, message.created_at);
    const asked = (turnId ? askedByTurn.get(turnId) : undefined) ?? lastAsked;
    for (const raw of message.citations) {
      const row: Rec = isRecord(raw) ? raw : { title: typeof raw === "string" ? raw : null };
      out.push(
        citationOf(
          {
            ...row,
            employeeId: session.employeeId,
            at: pickString(row.at, row.createdAt, row.created_at) ?? messageAt,
            messageSeq: pickString(message.seq),
            query: asked ?? undefined,
          },
          session,
        ),
      );
    }
  }
  return out;
}

/**
 * What the session scan read: how many sessions, and the citations they carried.
 * `sessions` must be the sessions whose bodies were actually read — a session
 * whose read failed never entered the scan, so it must not count in `scanned`.
 * `skipped` is the caller's count of sessions left out for missing messageCount
 * (computed over the full list); without it, missing counts are counted from `sessions`.
 */
export function sessionCitations(
  sessions: SessionSummary[],
  citations: CitationRow[],
  scope?: { limit: number; excluded: number | null },
  skipped?: number,
): SurfaceValue<CitationRow> {
  const newest = newestOf(
    [...citations.map((row) => row.atRaw), ...sessions.map((row) => row.updatedAt)],
    { stamp: null, stampReason: null },
    "接口已响应，但会话和引用都没有给出可用时间，数据截至时间未知。",
  );
  // 缺消息数的会话进不了扫描目标（没法证明它有话），这个数必须跟着读数上屏，
  // 否则「已扫描 N 条」看起来像扫过了全部会话。
  const skippedSessions = skipped ?? sessions.filter((row) => row.messageCount === null).length;
  return {
    rows: citations,
    ...newest,
    scanned: sessions.length,
    skippedSessions,
    ...(scope ? { scanLimit: scope } : {}),
  };
}

function decisionLabel(raw: string | null): string {
  if (!raw) return "待核实";
  const lower = raw.toLowerCase();
  if (["allow", "allowed", "permit", "approved"].includes(lower)) return "允许";
  if (["deny", "denied", "reject", "rejected"].includes(lower)) return "拒绝";
  if (["n/a", "na", "not_applicable"].includes(lower)) return "不适用";
  return "待核实";
}

function outcomeLabel(raw: string | null): string {
  if (!raw) return "待核实";
  const lower = raw.toLowerCase();
  if (["success", "succeeded", "ok", "completed"].includes(lower)) return "成功";
  if (["denied", "deny", "rejected"].includes(lower)) return "拒绝";
  if (["failure", "failed", "error"].includes(lower)) return "失败";
  return "待核实";
}

function retrievalOf(row: Rec): RetrievalRow {
  const id = pickString(row.eventId, row.event_id, row.id) ?? "";
  const actor = isRecord(row.actor) ? row.actor : null;
  const actorRaw = actor ? pickString(actor.id, actor.userId, actor.user_id, actor.name) : null;
  const actorCode = shortCode(actorRaw);
  const decisionRaw = pickString(row.decision);
  const outcomeRaw = pickString(row.outcome);
  const resource = isRecord(row.resource) ? row.resource : null;
  const resourceType = resource ? pickString(resource.type) : null;
  const resourceId = resource ? pickString(resource.id) : null;
  const targetId = shortCode(resourceId);
  const typeLabel =
    resourceType === "kb_query" ? "知识查询" : resourceType === "knowledge" ? "知识空间" : "检索对象";
  const atRaw = pickString(row.occurredAt, row.occurred_at, row.recordedAt, row.recorded_at);
  const at = beijing(atRaw);
  const runId = pickString(row.runId, row.run_id);
  return {
    id,
    actor: actorCode ? `员工 · ${actorCode}` : "—",
    actorRaw,
    decision: decisionLabel(decisionRaw),
    decisionRaw,
    outcome: outcomeLabel(outcomeRaw),
    outcomeRaw,
    target: targetId ? `${typeLabel} · ${targetId}` : "—",
    targetRaw: resourceId,
    at: at ?? "—",
    atRaw,
    atReason: at ? null : atRaw ? "检索时间无法解析" : "上游事件没有给出时间",
    href: runId && runId.startsWith("run_") ? `/runs/${encodeURIComponent(runId)}` : null,
  };
}

/** Audit rows of knowledge reads — who looked, what was decided, what came of it. */
export function readRecords(body: unknown): SurfaceValue<RetrievalRow> {
  const envelope = stampOf(body);
  const rows = rowsOf(body);
  if (rows === null) return { rows: [], ...envelope, scanned: null };
  const mapped = rows.map(retrievalOf);
  const newest = newestOf(
    mapped.map((row) => row.atRaw),
    envelope,
    "上游响应没有带采集时间，也没有可用的事件时间，数据截至时间未知。",
  );
  return { rows: mapped, ...newest, scanned: null };
}

export function initialTab(value: string | null, panel: string | null = null): KnowledgeTab {
  const internal = (panel ?? "").toLowerCase();
  if (internal === "ingest" || internal === "sources") return "ingest";
  if (internal === "retrieval" || internal === "search") return "retrieval";
  if (internal === "evidence" || internal === "citations") return "evidence";
  if (internal === "spaces" || internal === "scope") return "spaces";
  const tab = (value ?? "").toLowerCase();
  if (tab === "ingest" || tab === "sources") return "ingest";
  if (tab === "retrieval" || tab === "search") return "retrieval";
  if (tab === "evidence" || tab === "citations") return "evidence";
  return "spaces";
}

/**
 * What a detail port would answer: where the document is actually read from, and the
 * status of that read. Both are absent until a port exists, and the page says so.
 */
export interface DocDetailRow {
  source: string;
  sourceRaw: string | null;
  sourceReason: string | null;
  status: string;
  statusRaw: string | null;
  statusReason: string | null;
  excerpt: string | null;
  excerptReason: string | null;
  at: string;
  atRaw: string | null;
  atReason: string | null;
}

function detailOf(body: unknown): SurfaceValue<DocDetailRow> {
  const envelope = stampOf(body);
  const rows = rowsOf(body);
  const row: Rec = rows !== null && rows.length > 0 ? rows[0] : isRecord(body) ? body : {};
  const source = sourceOf(row);
  const statusRaw = pickString(row.status, row.state, row.readStatus, row.read_status, row.indexStatus, row.index_status);
  const moment = momentOf(row);
  const at = beijing(moment.atRaw);
  const excerpt = summaryOf(row);
  return {
    rows: [{
      ...source,
      status: statusRaw ? ingestStatusLabel(statusRaw) : "—",
      statusRaw,
      statusReason: statusRaw ? null : "上游没有给出读取状态",
      excerpt: excerpt.summary,
      excerptReason: excerpt.summary ? null : "上游没有给出可展示的摘录",
      at: at ?? "—",
      atRaw: moment.atRaw,
      atReason: at ? null : moment.atRaw ? "上游给的时间读不出是哪一刻" : "上游没有给出时间",
    }],
    ...envelope,
    scanned: null,
  };
}

/** One document's detail, from the per-document read. */
export function readDocDetail(body: unknown): SurfaceValue<DocDetailRow> {
  return detailOf(body);
}
