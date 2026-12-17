# 控制台模块 × 四态覆盖矩阵（批 14 形制补强版，机器盘点）

> 只读产出：逐模块扫 tsx 源码里的状态锚点，不冒充测试结论。
> 「—」= 该类锚点 0 命中；判为缺口前须人工读过该模块状态机（`demo-tenant` 是静态示例页、
> `work`/`system` 无 tsx，属结构原因，不按缺口算）。
> 数字 = 命中条数，不是覆盖用例数。生成器：`docs/_artifacts/ui-state-matrix-20261218/generate.mjs`。

## 1. 总表

| 模块 | tsx | loading | empty | error | forbidden/未接入 |
|---|---|---|---|---|---|
| `access` | 3 | 15 处 | 21 处 | 15 处 | 26 处 |
| `approvals` | 38 | 85 处 | 107 处 | 127 处 | 147 处 |
| `audit` | 33 | 80 处 | 66 处 | 154 处 | 191 处 |
| `capabilities` | 31 | 64 处 | 86 处 | 99 处 | 50 处 |
| `chat` | 4 | 5 处 | 9 处 | 23 处 | 7 处 |
| `collab` | 4 | 13 处 | 17 处 | 19 处 | 32 处 |
| `cron` | 3 | 13 处 | 9 处 | 30 处 | 24 处 |
| `demo-tenant` | 2 | 1 处 | — | 2 处 | 1 处 |
| `duty` | 20 | 49 处 | 36 处 | 67 处 | 46 处 |
| `employee-detail` | 16 | 91 处 | 86 处 | 284 处 | 162 处 |
| `employees` | 8 | 26 处 | 38 处 | 74 处 | 46 处 |
| `evidence` | 4 | 8 处 | 6 处 | 9 处 | 13 处 |
| `health` | 24 | 30 处 | 37 处 | 121 处 | 54 处 |
| `identity` | 8 | 15 处 | 22 处 | 19 处 | 34 处 |
| `knowledge` | 13 | 34 处 | 62 处 | 99 处 | 94 处 |
| `learning` | 2 | 8 处 | 14 处 | 11 处 | 8 处 |
| `matrix` | 3 | 26 处 | 37 处 | 24 处 | 12 处 |
| `metrics` | 4 | 78 处 | 54 处 | 106 处 | 39 处 |
| `models` | 3 | 7 处 | 18 处 | 24 处 | 30 处 |
| `org` | 3 | 17 处 | 9 处 | 11 处 | 20 处 |
| `overview` | 7 | 47 处 | 26 处 | 63 处 | 37 处 |
| `people` | 3 | 15 处 | 21 处 | 22 处 | 26 处 |
| `runs` | 7 | 29 处 | 44 处 | 126 处 | 41 处 |
| `security` | 2 | 11 处 | 9 处 | 13 处 | 7 处 |
| `sessions` | 3 | 11 处 | 13 处 | 31 处 | 9 处 |
| `settings` | 8 | 37 处 | 17 处 | 62 处 | 12 处 |
| `skills` | 3 | 13 处 | 20 处 | 36 处 | 11 处 |
| `system` | 1 | — | — | — | 1 处 |
| `tasks` | 3 | 19 处 | 29 处 | 26 处 | 27 处 |
| `tenant` | 2 | 18 处 | 12 处 | 33 处 | 9 处 |
| `tools` | 4 | 15 处 | 27 处 | 25 处 | 45 处 |
| `version` | 5 | 22 处 | 18 处 | 50 处 | 15 处 |
| `work` | 1 | — | — | — | — |
| `workflows` | 2 | 16 处 | 18 处 | 33 处 | 10 处 |

## 2. 形制说明（批 14 补强）

旧版只认 `k === "empty"` 之类字面量，把下列**同样承载状态**的写法漏成「—」，本版已识别：

- 组件名锚点：`EmptyBlock` / `EmptyRoleRow` / `EmptyStateBlock` / `StatePlaceholder` / `Skeleton`
- 状态机相位：`phase === "error" | "empty" | "loading"`、`kind: "error" | "denied" | "login"`
- DOM 语义：`aria-busy`、`role="alert"`、`role="status"`
- 空表判据：`.length === 0`（表格/列表空态常在渲染前判长度）
- 权限字样：`403` / `denied` / `无权` / `read_only` / `failureCopy('forbidden')` / `notWired` / `未接入`

## 3. 命中「—」的模块（缺口候选，需人工复核）

- `demo-tenant`：缺 empty
- `system`：缺 loading / empty / error
- `work`：缺 loading / empty / error / denied

## 4. 逐模块证据（每类前 6 条）

### `access`
  - **loading**（15 处，前 6 条）
    - `modules/access/AccessModulePage.tsx:39  const FORCED = new Set(["loading", "empty", "error", "denied"]);`
    - `modules/access/AccessModulePage.tsx:42  if (state === "loading") {`
    - `modules/access/AccessModulePage.tsx:44  <div className="acc4-skeleton" aria-busy="true" aria-label="正在加载访问控制">`
    - `modules/access/AccessModulePage.tsx:87  if (resource.phase === "loading") {`
    - `modules/access/AccessModulePage.tsx:89  <div className="acc4-skeleton" aria-busy="true" aria-label="正在加载访问控制">`
    - `modules/access/AccessModulePage.tsx:429  {state.phase === "loading" ? (`
  - **empty**（21 处，前 6 条）
    - `modules/access/AccessModulePage.tsx:39  const FORCED = new Set(["loading", "empty", "error", "denied"]);`
    - `modules/access/AccessModulePage.tsx:49  if (state === "empty") {`
    - `modules/access/AccessModulePage.tsx:51  <div className="acc4-empty" role="status" aria-label="访问控制记录为空">`
    - `modules/access/AccessModulePage.tsx:59  <div className="acc4-empty" role="status">`
    - `modules/access/AccessModulePage.tsx:109  <div className="acc4-empty" role="status" aria-label="无权限查看">`
    - `modules/access/AccessModulePage.tsx:115  if (resource.phase === "empty") {`
  - **error**（15 处，前 6 条）
    - `modules/access/AccessModulePage.tsx:39  const FORCED = new Set(["loading", "empty", "error", "denied"]);`
    - `modules/access/AccessModulePage.tsx:66  <div className="acc4-error" role="alert">`
    - `modules/access/AccessModulePage.tsx:122  if (resource.phase === "error") {`
    - `modules/access/AccessModulePage.tsx:124  <div className="acc4-error" role="alert">`
    - `modules/access/AccessModulePage.tsx:436  ) : state.phase === "error" ? (`
    - `modules/access/AccessModulePage.tsx:437  <div className="acc4-error" role="alert" data-testid="adm5-risk-error">`
  - **denied**（26 处，前 6 条）
    - `modules/access/AccessModulePage.tsx:39  const FORCED = new Set(["loading", "empty", "error", "denied"]);`
    - `modules/access/AccessModulePage.tsx:57  if (state === "denied") {`
    - `modules/access/AccessModulePage.tsx:60  <b>无权访问</b>`
    - `modules/access/AccessModulePage.tsx:98  <b>未接入</b>`
    - `modules/access/AccessModulePage.tsx:107  if (resource.phase === "denied") {`
    - `modules/access/AccessModulePage.tsx:109  <div className="acc4-empty" role="status" aria-label="无权限查看">`

### `approvals`
  - **loading**（85 处，前 6 条）
    - `modules/approvals/ActorBuckets.tsx:13  type Phase = "loading" | "empty" | "ready" | "error" | "denied";`
    - `modules/approvals/ApprovalLedgerRow.tsx:126  if (index.state === "loading") {`
    - `modules/approvals/ApprovalTrail.tsx:125  | { phase: "loading" }`
    - `modules/approvals/ApprovalTrail.tsx:135  const [audit, setAudit] = useState<AuditState>({ phase: "loading" });`
    - `modules/approvals/ApprovalTrail.tsx:139  setAudit({ phase: "loading" });`
    - `modules/approvals/ApprovalTrail.tsx:186  {audit.phase === "loading" ? (`
  - **empty**（107 处，前 6 条）
    - `modules/approvals/ActorBuckets.tsx:13  type Phase = "loading" | "empty" | "ready" | "error" | "denied";`
    - `modules/approvals/ActorBuckets.tsx:105  {ready && buckets.length === 0 ? (`
    - `modules/approvals/ApprovalTrail.tsx:208  {detail.decisions.length === 0 ? (`
    - `modules/approvals/ApprovalTrail.tsx:209  <p className="apr5-trailmap__muted" data-testid="apr5-trailmap-decisions-empty">`
    - `modules/approvals/ApprovalsHistoryModulePage.tsx:11  * does come back empty. 「全部」 drops the parameter.`
    - `modules/approvals/ApprovalsHistoryModulePage.tsx:54  const FORCED_STATES: readonly string[] = ["loading", "empty", "error", "denied"];`
  - **error**（127 处，前 6 条）
    - `modules/approvals/ActorBuckets.tsx:13  type Phase = "loading" | "empty" | "ready" | "error" | "denied";`
    - `modules/approvals/ApprovalLedgerRow.tsx:129  if (index.state === "error") {`
    - `modules/approvals/ApprovalTrail.tsx:75  if (!res.ok) throw new Error(`审计读口返回 ${res.status}`);`
    - `modules/approvals/ApprovalTrail.tsx:127  | { phase: "error"; reason: string };`
    - `modules/approvals/ApprovalTrail.tsx:129  function reasonOf(error: unknown): string {`
    - `modules/approvals/ApprovalTrail.tsx:130  if (error instanceof Error && error.message.trim() !== "") return error.message.trim();`
  - **denied**（147 处，前 6 条）
    - `modules/approvals/ActorBuckets.tsx:13  type Phase = "loading" | "empty" | "ready" | "error" | "denied";`
    - `modules/approvals/ActorBuckets.tsx:35  rows: readonly ApprovalRow[];`
    - `modules/approvals/ApprovalsHistoryModulePage.tsx:54  const FORCED_STATES: readonly string[] = ["loading", "empty", "error", "denied"];`
    - `modules/approvals/ApprovalsHistoryModulePage.tsx:61  const CHOICES: readonly { value: string; label: string; sends: string | null }[] = [`
    - `modules/approvals/ApprovalsHistoryModulePage.tsx:70  const QUEUE_SHORTCUTS: readonly { value: string; label: string; sends: string | null }[] = [`
    - `modules/approvals/ApprovalsHistoryModulePage.tsx:334  (keys: readonly string[]) => {`

### `audit`
  - **loading**（80 处，前 6 条）
    - `modules/audit/AnomalyView.tsx:32  | { kind: "loading" }`
    - `modules/audit/AnomalyView.tsx:77  const [phase, setPhase] = useState<Phase>({ kind: "loading" });`
    - `modules/audit/AnomalyView.tsx:82  setPhase({ kind: "loading" });`
    - `modules/audit/AnomalyView.tsx:191  {phase.kind === "loading" ? (`
    - `modules/audit/AnomalyView.tsx:192  <p className="text-xs text-muted-foreground" data-testid="cg1-loading" aria-live="polite">`
    - `modules/audit/AuditDetailModulePage.tsx:15  * Four states, all of them the service's own answer: loading skeleton, 没这条`
  - **empty**（66 处，前 6 条）
    - `modules/audit/AnomalyView.tsx:138  phase.classificationFields.length === 0 ? (`
    - `modules/audit/AnomalyView.tsx:251  {phase.rows.length === 0 ? (`
    - `modules/audit/AnomalyView.tsx:252  <p className="mt-2 text-xs" data-testid="cg1-empty">`
    - `modules/audit/AuditEventsModulePage.tsx:766  * One component, two homes: the pagination bar (live) and the empty answer`
    - `modules/audit/AuditEventsModulePage.tsx:787  /** The empty answer has nothing to page through. */`
    - `modules/audit/AuditEventsModulePage.tsx:1068  deepLinkId && !deepLinkRow && (list.phase === "ready" || list.phase === "empty") ? deepLinkId : `
  - **error**（154 处，前 6 条）
    - `modules/audit/AnomalyView.tsx:42  | { kind: "error"; status: number; requestId: string | null; reason: string };`
    - `modules/audit/AnomalyView.tsx:89  setPhase({ kind: "error", status: -1, requestId: null, reason: "审计读口回包不是事件列表（读不懂这份回答）" });`
    - `modules/audit/AnomalyView.tsx:114  setPhase({ kind: "error", status: info.status, requestId: info.requestId, reason });`
    - `modules/audit/AnomalyView.tsx:198  <div className="rounded-md border border-border p-3 text-xs" role="alert" data-testid="cg1-denie`
    - `modules/audit/AnomalyView.tsx:205  {phase.kind === "error" ? (`
    - `modules/audit/AnomalyView.tsx:206  <div className="rounded-md border border-border p-3 text-xs" role="alert" data-testid="cg1-fail"`
  - **denied**（191 处，前 6 条）
    - `modules/audit/AnomalyView.tsx:6  *   只按 `outcome` 派生（denied + failure），不造「异常分类」——上游没有这个字段。`
    - `modules/audit/AnomalyView.tsx:41  | { kind: "denied"; status: number; requestId: string | null }`
    - `modules/audit/AnomalyView.tsx:46  denied: "denied（拒绝）",`
    - `modules/audit/AnomalyView.tsx:105  setPhase({ kind: "denied", status: info.status, requestId: info.requestId });`
    - `modules/audit/AnomalyView.tsx:148  <li data-testid="cg1-evidence-derivation">本视图只按 outcome 派生（denied + failure），不推断分类。</li>`
    - `modules/audit/AnomalyView.tsx:197  {phase.kind === "denied" ? (`

### `capabilities`
  - **loading**（64 处，前 6 条）
    - `modules/capabilities/ChannelsPane.tsx:313  loading="正在读取渠道目录…"`
    - `modules/capabilities/ChannelsPane.tsx:370  loading="正在读取网关运行摘要…"`
    - `modules/capabilities/ChannelsPane.tsx:440  loading="正在读取渠道目录…"`
    - `modules/capabilities/ChannelsPane.tsx:449  loading="正在读取网关运行摘要…"`
    - `modules/capabilities/ChannelsPane.tsx:510  loading="正在读取渠道目录…"`
    - `modules/capabilities/ChannelsPane.tsx:518  loading="正在读取网关运行摘要…"`
  - **empty**（86 处，前 6 条）
    - `modules/capabilities/ChannelGates.tsx:117  if (rows.length === 0) {`
    - `modules/capabilities/ChannelGates.tsx:162  if (rows.length === 0) {`
    - `modules/capabilities/ChannelGates.tsx:214  if (found.value.length === 0) {`
    - `modules/capabilities/ChannelsPane.tsx:197  if (platforms === null || Object.keys(platforms).length === 0) {`
    - `modules/capabilities/ChannelsPane.tsx:217  return data.platforms.length === 0;`
    - `modules/capabilities/ChannelsPane.tsx:225  (rows) => rows.length === 0,`
  - **error**（99 处，前 6 条）
    - `modules/capabilities/ChannelGates.tsx:18  export type GateGapState = "missing" | "zero" | "provided" | "failed";`
    - `modules/capabilities/ChannelGates.tsx:94  return { ...base, state: "failed", detail: `这次没读到网关摘要：${failure}。这块没有可写的计数，也不把缺数补成 0。` };`
    - `modules/capabilities/ChannelGates.tsx:143  return { ...base, state: "failed", detail: `这次没读到网关摘要：${failure}。这块没有可写的状态，也不把缺数补成 0。` };`
    - `modules/capabilities/ChannelGates.tsx:196  return done({ ...base, state: "failed", detail: `这次没读到网关摘要：${failure}。这块没有可写的计数，也不把缺数补成 0。` });`
    - `modules/capabilities/ChannelGates.tsx:261  failed: failureCopy("label").headline,`
    - `modules/capabilities/ChannelsPane.tsx:83  "error",`
  - **denied**（50 处，前 6 条）
    - `modules/capabilities/ChannelGates.tsx:40  blocked: ["blocked", "intercepted", "denied"],`
    - `modules/capabilities/ChannelGates.tsx:258  missing: "未接入",`
    - `modules/capabilities/GovernancePage.tsx:11  *   denied   403/404 → ONE body for both, no row data in front of it`
    - `modules/capabilities/GovernancePage.tsx:70  type Phase = "loading" | "ready" | "unwired" | "denied" | "error";`
    - `modules/capabilities/GovernancePage.tsx:87  status: "loading" | "ready" | "unwired" | "denied" | "error";`
    - `modules/capabilities/GovernancePage.tsx:94  status: "loading" | "ready" | "unwired" | "denied" | "error";`

### `chat`
  - **loading**（5 处，前 6 条）
    - `modules/chat/ChatModulePage.tsx:53  *     the employee's BFF detail resolved (loading / empty / error / denied).`
    - `modules/chat/ChatModulePage.tsx:145  const [state, setState] = useState<GuardState>({ k: "loading" });`
    - `modules/chat/ChatModulePage.tsx:151  setState({ k: "loading" });`
    - `modules/chat/ChatModulePage.tsx:361  aria-busy="true"`
    - `modules/chat/ChatModulePage.tsx:430  {forced === "loading" ? <BusyHost /> : null}`
  - **empty**（9 处，前 6 条）
    - `modules/chat/ChatModulePage.tsx:29  import { EmptyBlock } from "@/components/console/EmptyBlock";`
    - `modules/chat/ChatModulePage.tsx:53  *     the employee's BFF detail resolved (loading / empty / error / denied).`
    - `modules/chat/ChatModulePage.tsx:80  * deep links. Empty/absent means unbound → empty panel, no host.`
    - `modules/chat/ChatModulePage.tsx:331  * illegal profile names; see resolveChatProfile above). The empty string means`
    - `modules/chat/ChatModulePage.tsx:414  // the attach token rotated; every other commit shows busy/error/empty. The`
    - `modules/chat/ChatModulePage.tsx:431  {forced === "empty" ? (`
  - **error**（23 处，前 6 条）
    - `modules/chat/ChatModulePage.tsx:31  import { ErrorStateBlock } from "@/components/console/ErrorStateBlock";`
    - `modules/chat/ChatModulePage.tsx:53  *     the employee's BFF detail resolved (loading / empty / error / denied).`
    - `modules/chat/ChatModulePage.tsx:67  * attribute inside ErrorStateBlock, and the request id comes from the error`
    - `modules/chat/ChatModulePage.tsx:117  function failed(err: unknown): GuardState {`
    - `modules/chat/ChatModulePage.tsx:119  k: "error",`
    - `modules/chat/ChatModulePage.tsx:175  if (alive) setState(failed(err));`
  - **denied**（7 处，前 6 条）
    - `modules/chat/ChatModulePage.tsx:53  *     the employee's BFF detail resolved (loading / empty / error / denied).`
    - `modules/chat/ChatModulePage.tsx:71  // Lazy on purpose: an unbound or denied visit must not even download the`
    - `modules/chat/ChatModulePage.tsx:454  {forced === "denied" ? (`
    - `modules/chat/ChatModulePage.tsx:456  status={403}`
    - `modules/chat/ChatModulePage.tsx:457  message="forbidden"`
    - `modules/chat/ChatModulePage.tsx:508  {/* Error / denied (CHAT-03): human words + request id + retry;`

### `collab`
  - **loading**（13 处，前 6 条）
    - `modules/collab/CollabDelegationsModulePage.tsx:5  *   loading  a skeleton, not a list of zero`
    - `modules/collab/CollabDelegationsModulePage.tsx:376  phase === "loading"`
    - `modules/collab/CollabDelegationsModulePage.tsx:442  disabled={phase === "loading" || isForced}`
    - `modules/collab/CollabDelegationsModulePage.tsx:445  prefix={phase === "loading" ? <Spinner className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 `
    - `modules/collab/CollabDelegationsModulePage.tsx:507  {phase === "loading" ? <LoadingPanel fixture={forced ?? undefined} /> : null}`
    - `modules/collab/delegations.ts:98  export type Phase = "loading" | "ready" | "empty" | "error" | "denied" | "login";`
  - **empty**（17 处，前 6 条）
    - `modules/collab/CollabDelegationsModulePage.tsx:10  *   empty    the service answered and there really are none — reason, next`
    - `modules/collab/CollabDelegationsModulePage.tsx:28  * `?state=` this route answered 200 on this deployment (an empty tenant), so`
    - `modules/collab/CollabDelegationsModulePage.tsx:384  : phase === "empty"`
    - `modules/collab/CollabDelegationsModulePage.tsx:388  const countsKnown = phase === "ready" || phase === "empty";`
    - `modules/collab/CollabDelegationsModulePage.tsx:509  {phase === "empty" ? <EmptyPanel onRetry={data.reload} filtered={false} fixture={forced ?? undef`
    - `modules/collab/delegations.ts:27  * shows 「未记录」 with the reason, and never a guess, never 0, never the empty`
  - **error**（19 处，前 6 条）
    - `modules/collab/CollabDelegationsModulePage.tsx:12  *   error    human words + a copyable 请求编号 (「未提供」 when there was`
    - `modules/collab/CollabDelegationsModulePage.tsx:382  : phase === "error"`
    - `modules/collab/CollabDelegationsModulePage.tsx:513  {phase === "error" && failure ? (`
    - `modules/collab/delegations.ts:14  *                                   (X-Console-Reason: identity-check-failed)`
    - `modules/collab/delegations.ts:36  import { ApiError } from "@/lib/api-error";`
    - `modules/collab/delegations.ts:98  export type Phase = "loading" | "ready" | "empty" | "error" | "denied" | "login";`
  - **denied**（32 处，前 6 条）
    - `modules/collab/CollabDelegationsModulePage.tsx:14  *   denied   403 and 404 draw ONE identical body: no code word, no route,`
    - `modules/collab/CollabDelegationsModulePage.tsx:16  *   login    401 — the local truth with no identity: 「需要登录」, stated as`
    - `modules/collab/CollabDelegationsModulePage.tsx:284  * above each row is not in the answer at all. The view says 「链未接入」 with`
    - `modules/collab/CollabDelegationsModulePage.tsx:297  <Badge tone="outline">链未接入</Badge>`
    - `modules/collab/CollabDelegationsModulePage.tsx:378  : phase === "login"`
    - `modules/collab/CollabDelegationsModulePage.tsx:380  : phase === "denied"`

### `cron`
  - **loading**（13 处，前 6 条）
    - `modules/cron/CronModulePage.tsx:32  type Phase = "loading" | "ready" | "empty" | "error" | "denied" | "login";`
    - `modules/cron/CronModulePage.tsx:33  type Forced = "loading" | "empty" | "error" | "denied";`
    - `modules/cron/CronModulePage.tsx:34  const FORCED = new Set<string>(["loading", "empty", "error", "denied"]);`
    - `modules/cron/CronModulePage.tsx:127  aria-busy={pending}`
    - `modules/cron/CronModulePage.tsx:289  aria-busy={busy}`
    - `modules/cron/CronModulePage.tsx:327  const [phase, setPhase] = useState<Phase>("loading");`
  - **empty**（9 处，前 6 条）
    - `modules/cron/CronModulePage.tsx:32  type Phase = "loading" | "ready" | "empty" | "error" | "denied" | "login";`
    - `modules/cron/CronModulePage.tsx:33  type Forced = "loading" | "empty" | "error" | "denied";`
    - `modules/cron/CronModulePage.tsx:34  const FORCED = new Set<string>(["loading", "empty", "error", "denied"]);`
    - `modules/cron/CronModulePage.tsx:372  else if (forced === "empty") setPhase("empty");`
    - `modules/cron/CronModulePage.tsx:390  setPhase(next.length ? "ready" : "empty");`
    - `modules/cron/CronModulePage.tsx:452  if (phase === "empty") {`
  - **error**（30 处，前 6 条）
    - `modules/cron/CronModulePage.tsx:29  import { errorMessage } from "@/lib/api-error";`
    - `modules/cron/CronModulePage.tsx:32  type Phase = "loading" | "ready" | "empty" | "error" | "denied" | "login";`
    - `modules/cron/CronModulePage.tsx:33  type Forced = "loading" | "empty" | "error" | "denied";`
    - `modules/cron/CronModulePage.tsx:34  const FORCED = new Set<string>(["loading", "empty", "error", "denied"]);`
    - `modules/cron/CronModulePage.tsx:37  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");`
    - `modules/cron/CronModulePage.tsx:55  void copyTextToClipboard(id).then((ok) => setCopied(ok ? "done" : "failed"));`
  - **denied**（24 处，前 6 条）
    - `modules/cron/CronModulePage.tsx:7  * 仍是禁用占位（本页不提供 trigger）。缺值是 「—」 加原因；404/403 是一个中性`
    - `modules/cron/CronModulePage.tsx:23  isForbidden,`
    - `modules/cron/CronModulePage.tsx:32  type Phase = "loading" | "ready" | "empty" | "error" | "denied" | "login";`
    - `modules/cron/CronModulePage.tsx:33  type Forced = "loading" | "empty" | "error" | "denied";`
    - `modules/cron/CronModulePage.tsx:34  const FORCED = new Set<string>(["loading", "empty", "error", "denied"]);`
    - `modules/cron/CronModulePage.tsx:160  else if (status === 403) sentence = "当前账号无权暂停或启用这个任务。";`

### `demo-tenant`
  - **loading**（1 处，前 6 条）
    - `modules/demo-tenant/dataset.ts:4  * 用途：给「示例租户页」提供与设计骨架 `console-v4-skeleton.html#/overview``
  - **error**（2 处，前 6 条）
    - `modules/demo-tenant/DemoOverviewPage.tsx:224  在跑 <b>{runs.inFlight}</b> · 已运行 <b>{runs.employeesRan}</b> 人 · 失败 <b>{runs.failed}</b> ·{' '}`
    - `modules/demo-tenant/dataset.ts:41  failed: 2,`
  - **denied**（1 处，前 6 条）
    - `modules/demo-tenant/dataset.ts:84  facts: ["覆盖 100% 运行", "实际 $12.40（账本）/ 估算 $0.00", "最近对账 未接入"],`

### `duty`
  - **loading**（49 处，前 6 条）
    - `modules/duty/UsagePage.tsx:4  * 骨架 console-v4-skeleton.html 2037–2081 的卡式密度版。五条读取腿：`
    - `modules/duty/UsagePage.tsx:211  <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="usg4-loading" ari`
    - `modules/duty/UsagePage.tsx:334  if (panel.phase === "loading") {`
    - `modules/duty/UsagePage.tsx:578  disabled={phase === "loading" || isForced}`
    - `modules/duty/UsagePage.tsx:723  ? panels.nearDay.phase === "loading"`
    - `modules/duty/UsagePage.tsx:882  if (phase === "loading") return <LoadingPanel />;`
  - **empty**（36 处，前 6 条）
    - `modules/duty/UsagePage.tsx:231  <Card data-testid="usg4-empty">`
    - `modules/duty/UsagePage.tsx:240  <details className="min-w-0 break-words text-xs text-white/45" data-testid="usg4-empty-why">`
    - `modules/duty/UsagePage.tsx:254  data-testid="usg4-empty-retry"`
    - `modules/duty/UsagePage.tsx:421  {summary.empty ? (`
    - `modules/duty/UsagePage.tsx:422  <span data-testid="usg4-trend-empty">这七天没有任何可读的桶；图上只画断口，不补零。</span>`
    - `modules/duty/UsagePage.tsx:645  const total = missing.length === 0`
  - **error**（67 处，前 6 条）
    - `modules/duty/UsagePage.tsx:143  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");`
    - `modules/duty/UsagePage.tsx:161  setCopied(ok ? "done" : "failed");`
    - `modules/duty/UsagePage.tsx:167  {copied === "done" ? "已复制" : copied === "failed" ? "复制失败，请手动选择" : "复制"}`
    - `modules/duty/UsagePage.tsx:273  <Card role="alert" title={failure.technical ?? undefined} data-testid="usg4-error">`
    - `modules/duty/UsagePage.tsx:280  <RequestIdLine requestId={failure.requestId} testId="usg4-error-request-id" />`
    - `modules/duty/UsagePage.tsx:281  {failure.technical ? <TechnicalDisclosure lines={[failure.technical]} testId="usg4-error-details`
  - **denied**（46 处，前 6 条）
    - `modules/duty/UsagePage.tsx:82  *  - 上游自报 `degraded`：它自己说数据不全（不是没跑过）⇒「未接入：用量上报超时」；`
    - `modules/duty/UsagePage.tsx:83  *  - 回包里没有这一项：⇒「未接入」，原因写「这次回答没有带这一项」。`
    - `modules/duty/UsagePage.tsx:92  const label = degraded ? (timeout ? "未接入：用量上报超时" : "未接入：用量上报不全") : "未接入";`
    - `modules/duty/UsagePage.tsx:299  * 403 and 404 both land here and read byte-for-byte the same: the pane takes`
    - `modules/duty/UsagePage.tsx:305  <Card role="alert" aria-label="用量与成本不可见" data-testid="usg4-denied">`
    - `modules/duty/UsagePage.tsx:314  data-testid="usg4-denied-detail"`

### `employee-detail`
  - **loading**（91 处，前 6 条）
    - `modules/employee-detail/CommBridgeSection.tsx:70  | { k: "loading" }`
    - `modules/employee-detail/CommBridgeSection.tsx:1029  const [state, setState] = useState<BridgeState>({ k: "loading" });`
    - `modules/employee-detail/CommBridgeSection.tsx:1038  setState({ k: "loading" });`
    - `modules/employee-detail/CommBridgeSection.tsx:1071  {state.k === "loading" ? (`
    - `modules/employee-detail/CommBridgeSection.tsx:1072  <p className="px-4 py-3 text-xs text-white/50" data-testid="edcfg-bridge-loading">`
    - `modules/employee-detail/ConfigProposalSection.tsx:86  | { k: "loading" }`
  - **empty**（86 处，前 6 条）
    - `modules/employee-detail/ChatSessionsMini.tsx:164  <div className="edw-sessions-empty">`
    - `modules/employee-detail/ChatSessionsMini.tsx:171  <div className="edw-sessions-empty">读取中…</div>`
    - `modules/employee-detail/ChatSessionsMini.tsx:172  ) : rows.length === 0 ? (`
    - `modules/employee-detail/ChatSessionsMini.tsx:173  <div className="edw-sessions-empty">还没有会话，点「新会话」开始</div>`
    - `modules/employee-detail/CommBridgeSection.tsx:214  if (withAllowlist.length === 0) return null;`
    - `modules/employee-detail/CommBridgeSection.tsx:1101  <p className="px-4 py-2 text-xs text-white/70" data-testid="edcfg-bridge-empty">`
  - **error**（284 处，前 6 条）
    - `modules/employee-detail/ChatSessionsMini.tsx:64  const [error, setError] = useState<string | null>(null);`
    - `modules/employee-detail/ChatSessionsMini.tsx:74  .catch((e: Error) => {`
    - `modules/employee-detail/ChatSessionsMini.tsx:85  .catch((e: Error) => {`
    - `modules/employee-detail/ChatSessionsMini.tsx:145  <span className="edw-sessions-ws-value" data-testid="ed5-sessions-ws-error">`
    - `modules/employee-detail/ChatSessionsMini.tsx:163  {error ? (`
    - `modules/employee-detail/ChatSessionsMini.tsx:165  <span>{error}</span>`
  - **denied**（162 处，前 6 条）
    - `modules/employee-detail/CommBridgeSection.tsx:261  const prefix = f.readOnly ? "写口未接，已降级为只读。" : "";`
    - `modules/employee-detail/ConfigProposalSection.tsx:51  kind: "denied" | "error" | "timeout" | "shape";`
    - `modules/employee-detail/ConfigProposalSection.tsx:73  if (f.kind === "denied") {`
    - `modules/employee-detail/ConfigProposalSection.tsx:74  const copy = failureCopy("forbidden", { subject: what });`
    - `modules/employee-detail/ConfigProposalSection.tsx:75  return { kind: "denied", headline: copy.headline, title, retryable: false };`
    - `modules/employee-detail/ConfigProposalSection.tsx:187  <p className="px-4 py-2 text-[11px] text-white/45" data-testid="edcfg-proposal-readonly-note">`

### `employees`
  - **loading**（26 处，前 6 条）
    - `modules/employees/CreateEmployeeModal.tsx:202  | { k: "loading" }`
    - `modules/employees/CreateEmployeeModal.tsx:250  const [bridge, setBridge] = useState<BridgePhase>({ k: "loading" });`
    - `modules/employees/CreateEmployeeModal.tsx:286  setBridge({ k: "loading" });`
    - `modules/employees/CreateEmployeeModal.tsx:334  {bridge.k === "loading" ? (`
    - `modules/employees/CreateEmployeeModal.tsx:365  {bridge.k !== "loading" && bridge.k !== "readFailed" && bridge.k !== "noSlug" ? (`
    - `modules/employees/CreateEmployeeModal.tsx:478  {bridge.k !== "loading" && bridge.k !== "readFailed" && bridge.k !== "noSlug" ? (`
  - **empty**（38 处，前 6 条）
    - `modules/employees/CreateEmployeeModal.tsx:386  {platform && required.length === 0 ? (`
    - `modules/employees/CreateEmployeeModal.tsx:483  disabled={saving || !platform || required.length === 0}`
    - `modules/employees/CreateEmployeeModal.tsx:484  aria-disabled={saving || !platform || required.length === 0 ? "true" : undefined}`
    - `modules/employees/CreateEmployeeModal.tsx:687  if (rows.length === 0) {`
    - `modules/employees/CreateEmployeeModal.tsx:759  if (required.length === 0) {`
    - `modules/employees/EmployeesModulePage.tsx:95  type Phase = "loading" | "ready" | "empty" | "error" | "denied";`
  - **error**（74 处，前 6 条）
    - `modules/employees/CreateEmployeeModal.tsx:54  import { ApiError } from "@/lib/api-error";`
    - `modules/employees/CreateEmployeeModal.tsx:72  | { k: "refetch-failed"; message: string };`
    - `modules/employees/CreateEmployeeModal.tsx:126  /* 非 JSON 体：下面退回 ApiError.message（fetchJSON 已从 detail/message/error 取过人话句） */`
    - `modules/employees/CreateEmployeeModal.tsx:341  <p role="alert" className={`${box} border-red-400/40 bg-red-400/5 text-red-200`} data-testid="em`
    - `modules/employees/CreateEmployeeModal.tsx:347  <p role="alert" className={`${box} border-red-400/40 bg-red-400/5 text-red-200`} data-testid="em`
    - `modules/employees/CreateEmployeeModal.tsx:354  <div role="alert" className={`${box} border-red-400/40 bg-red-400/5 text-red-200`} data-testid="`
  - **denied**（46 处，前 6 条）
    - `modules/employees/CreateEmployeeModal.tsx:20  *   校验失败仅记 denied 审计，键未消耗）⇒ 同一轮编辑复用同键重试安全；`
    - `modules/employees/CreateEmployeeModal.tsx:593  : status === 403`
    - `modules/employees/EmployeesBatchDrawer.tsx:22  targetStates: readonly BatchTargetOption[];`
    - `modules/employees/EmployeesBatchDrawer.tsx:169  readOnly`
    - `modules/employees/EmployeesModulePage.tsx:43  /** PE-08①：编辑保存的写口现实（PATCH 405 console.read_only，现网实测 2026-11-24）——`
    - `modules/employees/EmployeesModulePage.tsx:46  "写接口未接入（等 T-PE-D，PATCH 现 405 console.read_only）";`

### `evidence`
  - **loading**（8 处，前 6 条）
    - `modules/evidence/EvidenceModulePage.tsx:37  type Phase = 'checking' | 'loading' | 'ready' | 'empty' | 'error' | 'denied' | 'login';`
    - `modules/evidence/EvidenceModulePage.tsx:198  setPhase('loading');`
    - `modules/evidence/EvidenceModulePage.tsx:246  <Button size="sm" outlined onClick={retry} data-testid="ev5-refresh" aria-busy={phase === 'loadi`
    - `modules/evidence/EvidenceModulePage.tsx:247  <RefreshCw className={phase === 'loading' ? 'mr-1 size-4 animate-spin' : 'mr-1 size-4'} />`
    - `modules/evidence/EvidenceModulePage.tsx:287  {phase === 'loading' ? (`
    - `modules/evidence/EvidenceModulePage.tsx:288  <StateBlock testId="ev5-loading">`
  - **empty**（6 处，前 6 条）
    - `modules/evidence/EvidenceModulePage.tsx:37  type Phase = 'checking' | 'loading' | 'ready' | 'empty' | 'error' | 'denied' | 'login';`
    - `modules/evidence/EvidenceModulePage.tsx:203  setPhase(next.items.length === 0 ? 'empty' : 'ready');`
    - `modules/evidence/EvidenceModulePage.tsx:298  {phase === 'empty' ? (`
    - `modules/evidence/EvidenceModulePage.tsx:299  <StateBlock testId="ev5-empty">`
    - `modules/evidence/EvidenceModulePage.tsx:307  <Button size="sm" outlined onClick={retry} data-testid="ev5-empty-retry">`
    - `modules/evidence/evidence.ts:47  /** Plain sentence for the 「原文不可达」 block; empty when href exists. */`
  - **error**（9 处，前 6 条）
    - `modules/evidence/EvidenceModulePage.tsx:21  import { ApiError } from '@/lib/api-error';`
    - `modules/evidence/EvidenceModulePage.tsx:37  type Phase = 'checking' | 'loading' | 'ready' | 'empty' | 'error' | 'denied' | 'login';`
    - `modules/evidence/EvidenceModulePage.tsx:205  .catch((error: unknown) => {`
    - `modules/evidence/EvidenceModulePage.tsx:207  const apiError = error instanceof ApiError ? error : null;`
    - `modules/evidence/EvidenceModulePage.tsx:216  setPhase('error');`
    - `modules/evidence/EvidenceModulePage.tsx:313  {phase === 'error' ? (`
  - **denied**（13 处，前 6 条）
    - `modules/evidence/EvidenceModulePage.tsx:37  type Phase = 'checking' | 'loading' | 'ready' | 'empty' | 'error' | 'denied' | 'login';`
    - `modules/evidence/EvidenceModulePage.tsx:195  setPhase('login');`
    - `modules/evidence/EvidenceModulePage.tsx:211  // 403 and 404 are one answer: the pane must not say which.`
    - `modules/evidence/EvidenceModulePage.tsx:212  if (status === 403 || status === 404) {`
    - `modules/evidence/EvidenceModulePage.tsx:213  setPhase('denied');`
    - `modules/evidence/EvidenceModulePage.tsx:329  {phase === 'denied' ? (`

### `health`
  - **loading**（30 处，前 6 条）
    - `modules/health/HealthPage.tsx:34  type State = { k: "loading" } | { k: "empty" } | { k: "error"; requestId: string } | { k: "ready`
    - `modules/health/HealthPage.tsx:55  if (value === "loading") return { k: "loading" };`
    - `modules/health/HealthPage.tsx:135  const [state, setState] = useState<State>({ k: "loading" });`
    - `modules/health/HealthPage.tsx:143  loading: () => ({ k: "loading" }), empty: () => ({ k: "empty" }),`
    - `modules/health/HealthPage.tsx:288  {view.k === "loading" ? (`
    - `modules/health/HealthPage.tsx:289  <div className="hlt5-panel space-y-3" data-testid="hlt5-loading" aria-busy="true">`
  - **empty**（37 处，前 6 条）
    - `modules/health/HealthPage.tsx:34  type State = { k: "loading" } | { k: "empty" } | { k: "error"; requestId: string } | { k: "ready`
    - `modules/health/HealthPage.tsx:56  if (value === "empty") return { k: "empty" };`
    - `modules/health/HealthPage.tsx:143  loading: () => ({ k: "loading" }), empty: () => ({ k: "empty" }),`
    - `modules/health/HealthPage.tsx:155  const hadData = state.k === "ready" || state.k === "empty";`
    - `modules/health/HealthPage.tsx:206  setSlowestMs(measured.length === 0 ? null : Math.max(...measured));`
    - `modules/health/HealthPage.tsx:293  ) : view.k === "empty" ? (`
  - **error**（121 处，前 6 条）
    - `modules/health/HealthPage.tsx:6  import { ApiError } from "@/lib/api-error";`
    - `modules/health/HealthPage.tsx:34  type State = { k: "loading" } | { k: "empty" } | { k: "error"; requestId: string } | { k: "ready`
    - `modules/health/HealthPage.tsx:57  if (value === "error") return { k: "error", requestId: "—（未收到响应，无请求号）" };`
    - `modules/health/HealthPage.tsx:81  if (status === "error") return "异常";`
    - `modules/health/HealthPage.tsx:87  if (status === "error") return "destructive";`
    - `modules/health/HealthPage.tsx:144  error: () => ({ k: "error", requestId: "—（未收到响应，无请求号）" }), ready: () => null,`
  - **denied**（54 处，前 6 条）
    - `modules/health/HealthPage.tsx:295  <p className="text-sm text-white/80">探针未接入</p><p className="mt-2 text-xs text-white/50">请看接入说明。<`
    - `modules/health/PumpHeartbeat.tsx:21  *    「pump 状态未接入」；500、超时、假 200 的 HTML 一律是「这次没读到」+ 单腿重试，`
    - `modules/health/PumpHeartbeat.tsx:22  *    既不冒充未接入，也不冒充正常。`
    - `modules/health/PumpHeartbeat.tsx:57  notWired: {`
    - `modules/health/PumpHeartbeat.tsx:58  badge: "未接入",`
    - `modules/health/PumpHeartbeat.tsx:60  line: () => "出站 pump 状态未接入",`

### `identity`
  - **loading**（15 处，前 6 条）
    - `modules/identity/IdentityDepartmentsPage.tsx:197  {phase === "loading" ? (`
    - `modules/identity/IdentityDepartmentsPage.tsx:198  <div className="id-skeleton" aria-busy="true" aria-label="读取中">`
    - `modules/identity/IdentityPeoplePage.tsx:79  | { phase: "loading" }`
    - `modules/identity/IdentityPeoplePage.tsx:140  const [recent, setRecent] = useState<RecentState>({ phase: "loading" });`
    - `modules/identity/IdentityPeoplePage.tsx:279  {phase === "loading" ? (`
    - `modules/identity/IdentityPeoplePage.tsx:280  <div className="id-skeleton" aria-busy="true" aria-label="读取中">`
  - **empty**（22 处，前 6 条）
    - `modules/identity/IdentityDepartmentsPage.tsx:45  if (group.members.length === 0) return { tone: "mut", label: "空部门" };`
    - `modules/identity/IdentityDepartmentsPage.tsx:353  {groups.length === 0 ? (`
    - `modules/identity/IdentityPeoplePage.tsx:415  {visible.length === 0 ? (`
    - `modules/identity/IdentityPeoplePage.tsx:417  {members.length === 0`
    - `modules/identity/IdentityPeoplePage.tsx:491  {pending.length === 0 ? (`
    - `modules/identity/IdentityPeoplePage.tsx:581  {changes.length === 0 ? (`
  - **error**（19 处，前 6 条）
    - `modules/identity/IdentityDepartmentsPage.tsx:202  ) : phase === "error" ? (`
    - `modules/identity/IdentityPeoplePage.tsx:81  | { phase: "error"; denied: boolean; message: string; requestId: string | null };`
    - `modules/identity/IdentityPeoplePage.tsx:151  setRecent({ phase: "error", denied: false, message: failureCopy("bad_shape").headline, requestId`
    - `modules/identity/IdentityPeoplePage.tsx:161  phase: "error",`
    - `modules/identity/IdentityPeoplePage.tsx:285  ) : phase === "error" ? (`
    - `modules/identity/IdentityPeoplePage.tsx:610  : recent.phase === "error"`
  - **denied**（34 处，前 6 条）
    - `modules/identity/IdentityDepartmentsPage.tsx:92  const { phase, data, message, denied, requestId, reload } = useIdentity();`
    - `modules/identity/IdentityDepartmentsPage.tsx:203  <div className="id-block" role={denied ? "status" : "alert"} data-testid="identity-departments-s`
    - `modules/identity/IdentityDepartmentsPage.tsx:204  <b>{denied ? "无权查看" : "读不到成员台账"}</b>`
    - `modules/identity/IdentityDepartmentsPage.tsx:206  {denied ? null : (`
    - `modules/identity/IdentityPeoplePage.tsx:77  /** 「最近管理员操作」卡自己的三种腿：读取中 / 读到行 / 读不到（403 与其它分开说）。 */`
    - `modules/identity/IdentityPeoplePage.tsx:81  | { phase: "error"; denied: boolean; message: string; requestId: string | null };`

### `knowledge`
  - **loading**（34 处，前 6 条）
    - `modules/knowledge/KnowledgeModulePage.tsx:189  | { kind: "loading" }`
    - `modules/knowledge/KnowledgeModulePage.tsx:224  * read (a keyword change, a retry, a refresh) shows the skeleton until its own`
    - `modules/knowledge/KnowledgeModulePage.tsx:249  const state: Surf<T> = settled?.stamp === stamp ? settled.state : { kind: "loading" };`
    - `modules/knowledge/KnowledgeModulePage.tsx:262  function Skeleton({ testid }: { testid: string }): ReactNode {`
    - `modules/knowledge/KnowledgeModulePage.tsx:264  <div className="knw5-skeleton" data-testid={testid} aria-busy="true" aria-label="加载中">`
    - `modules/knowledge/KnowledgeModulePage.tsx:361  function gateStateOf(kind: "loading" | "ready" | "unwired" | "login" | "error", denied: boolean)`
  - **empty**（62 处，前 6 条）
    - `modules/knowledge/KnowledgeModulePage.tsx:370  empty: (value: SurfaceValue<T>) => ReactNode;`
    - `modules/knowledge/KnowledgeModulePage.tsx:381  * R62 — 三面统一四态的机器可判探针：`knN-state-*`（含 empty 的「真 0」与「筛空」之分）、`
    - `modules/knowledge/KnowledgeModulePage.tsx:401  empty,`
    - `modules/knowledge/KnowledgeModulePage.tsx:419  : value && value.rows.length === 0`
    - `modules/knowledge/KnowledgeModulePage.tsx:420  ? "knD-state-empty"`
    - `modules/knowledge/KnowledgeModulePage.tsx:422  // R62 — knN 探针读数：empty 分「真 0」与「筛空」；错误族（未接入/无权/登录失效/失败）`
  - **error**（99 处，前 6 条）
    - `modules/knowledge/KnowledgeAuthBanner.tsx:32  | { kind: "state-failed"; state: "expired" | "unreachable"; detail: string | null }`
    - `modules/knowledge/KnowledgeAuthBanner.tsx:104  case "state-failed":`
    - `modules/knowledge/KnowledgeAuthBanner.tsx:146  setAction({ kind: "state-failed", state, detail });`
    - `modules/knowledge/KnowledgeAuthBanner.tsx:153  cause instanceof Error && cause.message.trim() !== ""`
    - `modules/knowledge/KnowledgeModulePage.tsx:31  import { ApiError } from "@/lib/api-error";`
    - `modules/knowledge/KnowledgeModulePage.tsx:184  if (read === null) throw new Error("DocsReadProvider is required around this surface");`
  - **denied**（94 处，前 6 条）
    - `modules/knowledge/KnowledgeModulePage.tsx:9  * come from the service, and a 403 and a 404`
    - `modules/knowledge/KnowledgeModulePage.tsx:191  | { kind: "unwired"; requestId: string | null; denied: boolean }`
    - `modules/knowledge/KnowledgeModulePage.tsx:192  | { kind: "login" }`
    - `modules/knowledge/KnowledgeModulePage.tsx:205  * 401 is its own body. 403 and 404 share ONE identical honest body (anti-enumeration:`
    - `modules/knowledge/KnowledgeModulePage.tsx:213  if (status === 401) return { kind: "login" };`
    - `modules/knowledge/KnowledgeModulePage.tsx:214  if (status === 403 || status === 404)`

### `learning`
  - **loading**（8 处，前 6 条）
    - `modules/learning/LearningModulePage.tsx:37  type Phase = "loading" | "ready" | "empty" | "error";`
    - `modules/learning/LearningModulePage.tsx:86  const [phase, setPhase] = useState<Phase>("loading");`
    - `modules/learning/LearningModulePage.tsx:94  setPhase("loading");`
    - `modules/learning/LearningModulePage.tsx:133  if (phase === "loading") {`
    - `modules/learning/LearningModulePage.tsx:135  <div className="flex min-w-0 flex-col gap-2 px-4 py-4" data-testid="edlearn-loading" aria-busy="`
    - `modules/learning/LearningModulePage.tsx:259  disabled={phase === "loading"}`
  - **empty**（14 处，前 6 条）
    - `modules/learning/LearningModulePage.tsx:14  * The graph is honestly empty right now (`nodes=[]`, stats all 0): the empty`
    - `modules/learning/LearningModulePage.tsx:15  * state says what an empty reading means and never claims a failure; a real`
    - `modules/learning/LearningModulePage.tsx:37  type Phase = "loading" | "ready" | "empty" | "error";`
    - `modules/learning/LearningModulePage.tsx:100  setPhase(g.nodes.length === 0 && g.clusters.length === 0 ? "empty" : "ready");`
    - `modules/learning/LearningModulePage.tsx:176  if (phase === "empty") {`
    - `modules/learning/LearningModulePage.tsx:178  <div className="flex min-w-0 flex-col items-center gap-2 px-4 py-10 text-center" data-testid="ed`
  - **error**（11 处，前 6 条）
    - `modules/learning/LearningModulePage.tsx:37  type Phase = "loading" | "ready" | "empty" | "error";`
    - `modules/learning/LearningModulePage.tsx:106  setPhase("error");`
    - `modules/learning/LearningModulePage.tsx:145  if (phase === "error") {`
    - `modules/learning/LearningModulePage.tsx:147  <div className="flex min-w-0 flex-col items-start gap-2 px-4 py-6" data-testid="edlearn-error" r`
    - `modules/learning/LearningModulePage.tsx:150  <span className="min-w-0 break-words" data-testid="edlearn-error-headline">`
    - `modules/learning/LearningModulePage.tsx:154  <p className="min-w-0 break-words text-xs text-muted-foreground" data-testid="edlearn-error-port`
  - **denied**（8 处，前 6 条）
    - `modules/learning/LearningModulePage.tsx:142  // 批 14：403/404/401 已在 learning.ts 归到 failureCopy('forbidden')；`
    - `modules/learning/LearningModulePage.tsx:144  const denied = failure !== null && (failure.status === 401 || failure.status === 403 || failure.`
    - `modules/learning/LearningModulePage.tsx:162  {denied ? null : (`
    - `modules/learning/learning.ts:30  readonly segment: string;`
    - `modules/learning/learning.ts:175  export const STATS_ROWS: ReadonlyArray<{ key: string; label: string; value: (s: LearningStats) =`
    - `modules/learning/learning.ts:213  /** Failure key per cause: shape drift is bad_shape, 401/403/404 one neutral body. */`

### `matrix`
  - **loading**（26 处，前 6 条）
    - `modules/matrix/MatrixModulePage.tsx:74  if (read.k === "loading") return "读取中";`
    - `modules/matrix/MatrixModulePage.tsx:201  const peopleLoading = ports.matrix.k === "loading" && ports.roster.k === "loading";`
    - `modules/matrix/MatrixModulePage.tsx:262  <section className="mtx-page" data-testid="mtx-page" data-state={peopleLoading ? "loading" : "re`
    - `modules/matrix/MatrixModulePage.tsx:349  <div className="mtx-skeleton" aria-busy="true" aria-label="读取中" data-testid="mtx-loading">`
    - `modules/matrix/MatrixModulePage.tsx:466  {view.kindRead.k === "loading" ? (`
    - `modules/matrix/MatrixModulePage.tsx:467  <div className="mtx-skeleton" aria-busy="true" aria-label="读取中" data-testid="mtx-res-loading">`
  - **empty**（37 处，前 6 条）
    - `modules/matrix/MatrixModulePage.tsx:67  return read.k === "ready" || read.k === "empty" || read.k === "missing" ? read.asOf : null;`
    - `modules/matrix/MatrixModulePage.tsx:70  /** 卡三的计数口径：ready 出条数，empty 出真零，其余出「—」（缺读口已单独声明）。 */`
    - `modules/matrix/MatrixModulePage.tsx:73  if (read.k === "empty") return "0";`
    - `modules/matrix/MatrixModulePage.tsx:108  <span className="mtx-mark-empty" title={cell.title} aria-hidden="true" />`
    - `modules/matrix/MatrixModulePage.tsx:128  if (notes.length === 0) return null;`
    - `modules/matrix/MatrixModulePage.tsx:150  if (view.kindRead.k === "empty") {`
  - **error**（24 处，前 6 条）
    - `modules/matrix/MatrixModulePage.tsx:164  if (view.kindRead.k === "error") {`
    - `modules/matrix/MatrixModulePage.tsx:181  if (ports.matrix.k === "error" || ports.roster.k === "error") {`
    - `modules/matrix/matrix.ports.ts:41  /** 读一条腿：200 交给解析器，非 2xx 走四态归档；解析器回 null ⇒ error（不猜）。 */`
    - `modules/matrix/matrix.ports.ts:57  } catch (error) {`
    - `modules/matrix/matrix.ports.ts:58  const env = envelopeOf(error);`
    - `modules/matrix/matrix.ts:13  *   error    —— 401、形状不认识、请求被拒：需要重试或重新登录`
  - **denied**（12 处，前 6 条）
    - `modules/matrix/matrix.ts:87  if (status === 403) return { k: "error", note: "当前账号没有查看这一项的权限", requestId };`
    - `modules/matrix/matrix.ts:551  export const GATE_COLUMNS: readonly ColumnDef[] = [`
    - `modules/matrix/matrix.ts:559  export const STRUCTURAL_COLUMNS: readonly ColumnDef[] = [`
    - `modules/matrix/matrix.ts:567  export const PEOPLE_COLUMNS: readonly ColumnDef[] = [`
    - `modules/matrix/matrix.ts:575  export const RESOURCE_KINDS: readonly { id: ResourceKind; label: string }[] = [`
    - `modules/matrix/matrix.ts:582  export const RESOURCE_HEADS: Record<ResourceKind, readonly ColumnDef[]> = {`

### `metrics`
  - **loading**（78 处，前 6 条）
    - `modules/metrics/MetricsModulePage.tsx:137  | { kind: 'loading' }`
    - `modules/metrics/MetricsModulePage.tsx:142  type Forced = 'loading' | 'empty' | 'error' | 'denied';`
    - `modules/metrics/MetricsModulePage.tsx:173  return raw === 'loading' || raw === 'empty' || raw === 'error' || raw === 'denied' ? raw : null;`
    - `modules/metrics/MetricsModulePage.tsx:229  type CmpState = { kind: 'loading' } | UsageBlock<CmpRow[]>;`
    - `modules/metrics/MetricsModulePage.tsx:232  | { kind: 'loading' }`
    - `modules/metrics/MetricsModulePage.tsx:246  | { kind: 'loading' }`
  - **empty**（54 处，前 6 条）
    - `modules/metrics/MetricsModulePage.tsx:138  | { kind: 'empty'; activity: Activity; loadedAt: string; weeks: number }`
    - `modules/metrics/MetricsModulePage.tsx:142  type Forced = 'loading' | 'empty' | 'error' | 'denied';`
    - `modules/metrics/MetricsModulePage.tsx:173  return raw === 'loading' || raw === 'empty' || raw === 'error' || raw === 'denied' ? raw : null;`
    - `modules/metrics/MetricsModulePage.tsx:574  if (parsed.activity.cells.length === 0) {`
    - `modules/metrics/MetricsModulePage.tsx:575  setState({ kind: 'empty', activity: parsed.activity, loadedAt, weeks });`
    - `modules/metrics/MetricsModulePage.tsx:624  if (directory.ids.length === 0) {`
  - **error**（106 处，前 6 条）
    - `modules/metrics/MetricsModulePage.tsx:15  import { ApiError, SESSION_REQUIRED_GUIDANCE } from '@/lib/api-error';`
    - `modules/metrics/MetricsModulePage.tsx:139  | { kind: 'error'; message: string; requestId: string | null; gap: string | null }`
    - `modules/metrics/MetricsModulePage.tsx:142  type Forced = 'loading' | 'empty' | 'error' | 'denied';`
    - `modules/metrics/MetricsModulePage.tsx:173  return raw === 'loading' || raw === 'empty' || raw === 'error' || raw === 'denied' ? raw : null;`
    - `modules/metrics/MetricsModulePage.tsx:244  // failed read lands here only, never on the cards or the share table.`
    - `modules/metrics/MetricsModulePage.tsx:291  function blockFailure(error: unknown): { reason: string; gap: string | null; requestId: string |`
  - **denied**（39 处，前 6 条）
    - `modules/metrics/MetricsModulePage.tsx:142  type Forced = 'loading' | 'empty' | 'error' | 'denied';`
    - `modules/metrics/MetricsModulePage.tsx:148  const CARD_NOTE_KEYS: ReadonlyArray<string> = ['run-stats', 'budget-usage', 'pricing', 'run-acti`
    - `modules/metrics/MetricsModulePage.tsx:173  return raw === 'loading' || raw === 'empty' || raw === 'error' || raw === 'denied' ? raw : null;`
    - `modules/metrics/MetricsModulePage.tsx:289  /** 403 and 404 share one sentence: the page never says whether a source`
    - `modules/metrics/MetricsModulePage.tsx:294  if (status === 403 || status === 404) {`
    - `modules/metrics/MetricsModulePage.tsx:296  reason: failureCopy('forbidden').headline,`

### `models`
  - **loading**（7 处，前 6 条）
    - `modules/models/ModelsModulePage.tsx:38  type PagePhase = 'loading' | 'ready' | 'empty' | 'error' | 'denied';`
    - `modules/models/ModelsModulePage.tsx:57  const FORCED = new Set<PagePhase>(['loading', 'empty', 'error', 'denied']);`
    - `modules/models/ModelsModulePage.tsx:191  const [phase, setPhase] = useState<PagePhase>(forced ?? 'loading');`
    - `modules/models/ModelsModulePage.tsx:199  setPhase('loading');`
    - `modules/models/ModelsModulePage.tsx:250  <Button size="sm" outlined onClick={retry} data-testid="mdl4-refresh" disabled={phase === 'loadi`
    - `modules/models/ModelsModulePage.tsx:262  {phase === 'loading' ? (`
  - **empty**（18 处，前 6 条）
    - `modules/models/ModelsModulePage.tsx:38  type PagePhase = 'loading' | 'ready' | 'empty' | 'error' | 'denied';`
    - `modules/models/ModelsModulePage.tsx:39  type SourcePhase = 'ready' | 'empty' | 'unavailable' | 'denied' | 'error';`
    - `modules/models/ModelsModulePage.tsx:57  const FORCED = new Set<PagePhase>(['loading', 'empty', 'error', 'denied']);`
    - `modules/models/ModelsModulePage.tsx:86  isEmpty: (value: T) => boolean,`
    - `modules/models/ModelsModulePage.tsx:91  return { phase: isEmpty(data) ? 'empty' : 'ready', data, requestId: null, message: null };`
    - `modules/models/ModelsModulePage.tsx:106  if (sources.every((source) => source.phase === 'empty')) return 'empty';`
  - **error**（24 处，前 6 条）
    - `modules/models/ModelsModulePage.tsx:14  import { ApiError } from '@/lib/api-error';`
    - `modules/models/ModelsModulePage.tsx:38  type PagePhase = 'loading' | 'ready' | 'empty' | 'error' | 'denied';`
    - `modules/models/ModelsModulePage.tsx:39  type SourcePhase = 'ready' | 'empty' | 'unavailable' | 'denied' | 'error';`
    - `modules/models/ModelsModulePage.tsx:57  const FORCED = new Set<PagePhase>(['loading', 'empty', 'error', 'denied']);`
    - `modules/models/ModelsModulePage.tsx:64  function requestIdOf(error: unknown): string | null {`
    - `modules/models/ModelsModulePage.tsx:65  if (error instanceof ApiError) return error.requestId ?? null;`
  - **denied**（30 处，前 6 条）
    - `modules/models/ModelsModulePage.tsx:3  // 三块数据各读各的：模型目录、单价表、平台账本。缺一块就只说那一块未接入，`
    - `modules/models/ModelsModulePage.tsx:38  type PagePhase = 'loading' | 'ready' | 'empty' | 'error' | 'denied';`
    - `modules/models/ModelsModulePage.tsx:39  type SourcePhase = 'ready' | 'empty' | 'unavailable' | 'denied' | 'error';`
    - `modules/models/ModelsModulePage.tsx:57  const FORCED = new Set<PagePhase>(['loading', 'empty', 'error', 'denied']);`
    - `modules/models/ModelsModulePage.tsx:75  function notWired(payload: unknown): boolean {`
    - `modules/models/ModelsModulePage.tsx:89  if (notWired(result.value)) return { phase: 'unavailable', data: null, requestId: null, message:`

### `org`
  - **loading**（17 处，前 6 条）
    - `modules/org/DeptFacts.tsx:19  type RosterPhase = "loading" | "ready" | "none" | "unavailable";`
    - `modules/org/DeptFacts.tsx:31  const LOADING: Roster = { phase: "loading", tagged: 0, total: 0, groups: [] };`
    - `modules/org/DeptFacts.tsx:69  const [roster, setRoster] = useState<Roster>(LOADING);`
    - `modules/org/DeptFacts.tsx:108  setRoster(LOADING);`
    - `modules/org/DeptFacts.tsx:125  {roster.phase === "loading" ? (`
    - `modules/org/DeptFacts.tsx:126  <div className="space-y-2" data-testid="org5-facts-loading" aria-busy="true">`
  - **empty**（9 处，前 6 条）
    - `modules/org/DeptFacts.tsx:53  if (rows.length === 0) return { phase: "none", tagged: 0, total: 0, groups: [] };`
    - `modules/org/OrgModulePage.tsx:41  | { phase: "empty" }`
    - `modules/org/OrgModulePage.tsx:252  if (rows.length === 0) return { phase: "empty" };`
    - `modules/org/OrgModulePage.tsx:527  type Forced = "loading" | "empty" | "error" | "denied";`
    - `modules/org/OrgModulePage.tsx:547  return value === "loading" || value === "empty" || value === "error" || value === "denied" ? val`
    - `modules/org/OrgModulePage.tsx:677  if (forced === "empty") {`
  - **error**（11 处，前 6 条）
    - `modules/org/OrgModulePage.tsx:28  import { API_UNREACHABLE_MESSAGE, ApiError, SESSION_REQUIRED_GUIDANCE } from "@/lib/api-error";`
    - `modules/org/OrgModulePage.tsx:44  | { phase: "error"; message: string; requestId: string | null };`
    - `modules/org/OrgModulePage.tsx:263  return { phase: "error", message: errorMessage(401), requestId: api.requestId ?? null };`
    - `modules/org/OrgModulePage.tsx:271  phase: "error",`
    - `modules/org/OrgModulePage.tsx:298  setResource({ phase: "error", message: API_UNREACHABLE_MESSAGE, requestId: null });`
    - `modules/org/OrgModulePage.tsx:527  type Forced = "loading" | "empty" | "error" | "denied";`
  - **denied**（20 处，前 6 条）
    - `modules/org/DeptFacts.tsx:6  * 只剩一张「未接入」卡，用户视角就是「点进去什么都没有」。`
    - `modules/org/DeptFacts.tsx:120  这不是组织树：部门接口尚未接入，这里只把员工档案里已写着`
    - `modules/org/OrgModulePage.tsx:7  * 「未接入」 state plus an application link. It never fabricates a tree, a`
    - `modules/org/OrgModulePage.tsx:48  "上游部门接口还没有接入本控制台，或当前账号无权查看。接入后这里会自动显示真实部门树，不显示样例或 0。";`
    - `modules/org/OrgModulePage.tsx:227  * fetch — real endpoints, honest 未接入 when none answers`
    - `modules/org/OrgModulePage.tsx:245  let sawForbidden: ApiError | null = null;`

### `overview`
  - **loading**（47 处，前 6 条）
    - `modules/overview/OverviewPage.tsx:73  return prev.k === 'ready' ? prev : { k: 'loading' };`
    - `modules/overview/OverviewPage.tsx:76  type Forced = 'loading' | 'empty' | 'error';`
    - `modules/overview/OverviewPage.tsx:87  loading,`
    - `modules/overview/OverviewPage.tsx:108  loading: boolean;`
    - `modules/overview/OverviewPage.tsx:156  const anyLoading = coreStates.some((state) => state.k === 'loading');`
    - `modules/overview/OverviewPage.tsx:161  (data.readiness !== undefined && data.readiness.k === 'loading') ||`
  - **empty**（26 处，前 6 条）
    - `modules/overview/OverviewPage.tsx:76  type Forced = 'loading' | 'empty' | 'error';`
    - `modules/overview/OverviewPage.tsx:294  <Card className="ov5-empty-card" data-testid="ov6-empty"><CardContent>`
    - `modules/overview/OverviewPage.tsx:689  forcedRaw === 'loading' || forcedRaw === 'empty' || forcedRaw === 'error'`
    - `modules/overview/OverviewPage.tsx:717  if (forced === 'empty') {`
    - `modules/overview/OverviewPage.tsx:720  <Card className="ov5-empty-card" data-testid="ov6-empty"><CardContent>`
    - `modules/overview/OverviewPage_parts.tsx:63  if (!Array.isArray(items) || items.length === 0) return null;`
  - **error**（63 处，前 6 条）
    - `modules/overview/OverviewPage.tsx:76  type Forced = 'loading' | 'empty' | 'error';`
    - `modules/overview/OverviewPage.tsx:155  const allError = coreStates.every((state) => state.k === 'error');`
    - `modules/overview/OverviewPage.tsx:166  const firstError = coreStates.find((state) => state.k === 'error');`
    - `modules/overview/OverviewPage.tsx:183  : probeState.k === 'error'`
    - `modules/overview/OverviewPage.tsx:205  value: `今日 ${dashed(kpis.runs)} · 失败 ${dashed(kpis.failed)} · 失败率 ${kpis.failureRate === null ? `
    - `modules/overview/OverviewPage.tsx:257  if (kpis.failed !== null && kpis.failed > 0) attentionParts.push(`${kpis.failed} 次运行失败`);`
  - **denied**（37 处，前 6 条）
    - `modules/overview/OverviewPage.tsx:184  ? probeState.notWired || probeState.status === 404 ? '未接' : failureCopy('label').headline`
    - `modules/overview/OverviewPage.tsx:305  // 批 11：整页失败要分「读不到」与「没权限」。403/404 合并句（反枚举，不泄露资源是否存在）`
    - `modules/overview/OverviewPage.tsx:306  // 取自 failureCopy('forbidden')：重试 403 不会有第二个结果，所以这一支不给重试按钮。`
    - `modules/overview/OverviewPage.tsx:307  const denied = firstError?.status === 403 || firstError?.status === 404;`
    - `modules/overview/OverviewPage.tsx:314  <b>{denied ? failureCopy('forbidden', { subject: '总览里的这组数据' }).headline : '总览没能读出来'}</b>`
    - `modules/overview/OverviewPage.tsx:316  <p>{denied ? '重试不会改变这个结果：请换用有查看权限的账号，或让管理员补齐对应的读口。' : '这次聚合的所有来源都没有返回数据，页面没有编造任何数字。'}</p>`

### `people`
  - **loading**（15 处，前 6 条）
    - `modules/people/EmployeeDetailPanel.tsx:49  | { phase: "loading" }`
    - `modules/people/EmployeeDetailPanel.tsx:259  <CardContent className="ppl5d-loading-body">`
    - `modules/people/EmployeeDetailPanel.tsx:638  setStates((prev) => ({ ...prev, [next]: { phase: "loading" } }));`
    - `modules/people/EmployeeDetailPanel.tsx:661  // 首次激活才取数：idle → loading；ready/failed/reason 都保留缓存，`
    - `modules/people/EmployeeDetailPanel.tsx:679  state.phase === "loading" || state.phase === "idle" ? (`
    - `modules/people/EmployeeDetailPanel.tsx:680  <PanelLoading testid={`ppl5d-loading-${tab}`} />`
  - **empty**（21 处，前 6 条）
    - `modules/people/EmployeeDetailPanel.tsx:16  * 绝不把缺失写成 0；真实空集=按页签写明原因的 empty 态；权限 409`
    - `modules/people/EmployeeDetailPanel.tsx:309  <Card data-testid="ppl5d-empty" className="border-white/5 bg-white/[0.02]">`
    - `modules/people/EmployeeDetailPanel.tsx:324  <Card data-testid="ppl5d-empty" className="border-white/5 bg-white/[0.02]">`
    - `modules/people/EmployeeDetailPanel.tsx:397  if (items.length === 0) return <PanelEmpty label={EMPTY_REASON.assignments} />;`
    - `modules/people/EmployeeDetailPanel.tsx:463  const empty = <PanelEmpty label={EMPTY_REASON.permissions} />;`
    - `modules/people/EmployeeDetailPanel.tsx:467  {grants.length === 0 ? (`
  - **error**（22 处，前 6 条）
    - `modules/people/EmployeeDetailPanel.tsx:27  import { API_UNREACHABLE_MESSAGE, ApiError, humanizeStatus } from "@/lib/api-error";`
    - `modules/people/EmployeeDetailPanel.tsx:52  | { phase: "failed"; message: string; requestId: string | null };`
    - `modules/people/EmployeeDetailPanel.tsx:212  if (word === "error") return { text: "失败", title: "outcome=error" };`
    - `modules/people/EmployeeDetailPanel.tsx:281  <Card data-testid="ppl5d-failed" className="border-white/5 bg-white/[0.02]">`
    - `modules/people/EmployeeDetailPanel.tsx:287  <p className="ppl5d-state-text" data-testid="ppl5d-failed-reason">`
    - `modules/people/EmployeeDetailPanel.tsx:292  <p className="ppl5d-state-note" data-testid="ppl5d-failed-req">`
  - **denied**（26 处，前 6 条）
    - `modules/people/EmployeeDetailPanel.tsx:35  const TABS: ReadonlyArray<{ id: TabId; label: string }> = [`
    - `modules/people/EmployeeDetailPanel.tsx:211  if (word === "denied") return { text: "被拒", title: "outcome=denied" };`
    - `modules/people/PeopleModulePage.tsx:7  * neutral 未接入 body for 403 and 404 when both are unavailable, with GAP-02`
    - `modules/people/PeopleModulePage.tsx:17  * PE-07: `?state=loading|empty|error|denied` forces honest preview legs without`
    - `modules/people/PeopleModulePage.tsx:18  * any fetch. 未接入 (GAP-02) and 无权限 are two exclusive legs: the denied`
    - `modules/people/PeopleModulePage.tsx:19  * screen never says 「未接入」, the unwired screen never says 「无权限」 — the`

### `runs`
  - **loading**（29 处，前 6 条）
    - `modules/runs/RunsModulePage.tsx:7  *   loading  a skeleton, not a list of zero`
    - `modules/runs/RunsModulePage.tsx:1065  aria-busy={busy}`
    - `modules/runs/RunsModulePage.tsx:1269  {stats.phase === "loading" ? (`
    - `modules/runs/RunsModulePage.tsx:1380  loading: "加载中",`
    - `modules/runs/RunsModulePage.tsx:1748  phase === "loading"`
    - `modules/runs/RunsModulePage.tsx:1845  disabled={phase === "loading" || isForced}`
  - **empty**（44 处，前 6 条）
    - `modules/runs/RunsModulePage.tsx:11  *   empty    the service answered and the window really was empty — reason`
    - `modules/runs/RunsModulePage.tsx:369  const empty = rows.length === 0;`
    - `modules/runs/RunsModulePage.tsx:371  const copyState = effectiveListGate(copyGate, empty, "当前列表没有行，没有可复制的文本");`
    - `modules/runs/RunsModulePage.tsx:372  const exportState = effectiveListGate(exportGate, empty, "当前列表没有行，没有可导出的 CSV");`
    - `modules/runs/RunsModulePage.tsx:899  ) : events.length === 0 ? (`
    - `modules/runs/RunsModulePage.tsx:1291  <p className="console-sub" data-testid="run6-mix-empty">`
  - **error**（126 处，前 6 条）
    - `modules/runs/RunsModulePage.tsx:13  *   error    human words + a copyable 请求编号 (「未提供」 when there was`
    - `modules/runs/RunsModulePage.tsx:25  * error/denied panels rather than on sample rows.`
    - `modules/runs/RunsModulePage.tsx:144  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");`
    - `modules/runs/RunsModulePage.tsx:155  setCopied(ok ? "done" : "failed");`
    - `modules/runs/RunsModulePage.tsx:162  ) : copied === "failed" ? (`
    - `modules/runs/RunsModulePage.tsx:179  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");`
  - **denied**（41 处，前 6 条）
    - `modules/runs/RunsModulePage.tsx:15  *   denied   403 and 404 draw ONE identical body: no code word, no route,`
    - `modules/runs/RunsModulePage.tsx:25  * error/denied panels rather than on sample rows.`
    - `modules/runs/RunsModulePage.tsx:332  readOnly`
    - `modules/runs/RunsModulePage.tsx:462  readOnly`
    - `modules/runs/RunsModulePage.tsx:517  readOnly`
    - `modules/runs/RunsModulePage.tsx:1383  denied: "无权限",`

### `security`
  - **loading**（11 处，前 6 条）
    - `modules/security/SecurityModulePage.tsx:19  | { phase: "loading" }`
    - `modules/security/SecurityModulePage.tsx:79  if (state.phase === "loading") return <p className="sec5-note" data-testid="sec5-risk-loading">正`
    - `modules/security/SecurityModulePage.tsx:122  const [config, setConfig] = useState<ConfigState>({ phase: "loading" });`
    - `modules/security/SecurityModulePage.tsx:123  const [risk, setRisk] = useState<RiskState>({ phase: "loading" });`
    - `modules/security/SecurityModulePage.tsx:126  loading: () => ({ phase: "loading" }),`
    - `modules/security/SecurityModulePage.tsx:137  setConfig({ phase: "loading" });`
  - **empty**（9 处，前 6 条）
    - `modules/security/SecurityModulePage.tsx:21  | { phase: "empty" }`
    - `modules/security/SecurityModulePage.tsx:98  if (state.phase === "empty") {`
    - `modules/security/SecurityModulePage.tsx:99  return <p className="sec5-note" data-testid="sec5-risk-empty">接口已响应，没有高危操作记录；不补 0，也不展示样例。</p>;`
    - `modules/security/SecurityModulePage.tsx:127  empty: () => ({ phase: "empty" }),`
    - `modules/security/SecurityModulePage.tsx:150  setConfig(items.length ? { phase: "ready", items } : { phase: "empty" });`
    - `modules/security/SecurityModulePage.tsx:190  ) : view.phase === "empty" ? (`
  - **error**（13 处，前 6 条）
    - `modules/security/SecurityModulePage.tsx:5  import { ApiError } from "@/lib/api-error";`
    - `modules/security/SecurityModulePage.tsx:23  | { phase: "error"; message: string; requestId: string | null };`
    - `modules/security/SecurityModulePage.tsx:82  <div className="sec5-error" data-testid="sec5-risk-gap" title={SEC_GAP}>`
    - `modules/security/SecurityModulePage.tsx:89  if (state.phase === "error") {`
    - `modules/security/SecurityModulePage.tsx:91  <div className="sec5-error" data-testid="sec5-risk-error" role="alert">`
    - `modules/security/SecurityModulePage.tsx:128  error: () => ({ phase: "error", message: "这条腿是用 ?state=error 复现的，服务此刻没有回答过。", requestId: "sec5-r`
  - **denied**（7 处，前 6 条）
    - `modules/security/SecurityModulePage.tsx:83  <b>高危操作未接入</b>`
    - `modules/security/SecurityModulePage.tsx:144  // 接上去只会把「未接入」的横幅换成 6 行「未知」，让人以为口通了。所以这里保持请求 BFF 前缀、`
    - `modules/security/SecurityModulePage.tsx:155  if (api?.status === 403 || api?.status === 404) setConfig({ phase: "gap", requestId: api.request`
    - `modules/security/SecurityModulePage.tsx:194  <b>安全配置未接入</b>`
    - `modules/security/security.ts:86  const session = rec(pick(sec, ["session", "login", "loginSession"])) ?? sec;`
    - `modules/security/security.ts:139  if (err instanceof ApiError && (err.status === 403 || err.status === 404)) {`

### `sessions`
  - **loading**（11 处，前 6 条）
    - `modules/sessions/SessionsList.tsx:35  type ListPhase = "loading" | "ready" | "empty" | "error" | "unwired" | "login" | "denied";`
    - `modules/sessions/SessionsList.tsx:46  phase: "loading",`
    - `modules/sessions/SessionsList.tsx:98  phase: "loading" | "ready" | "error";`
    - `modules/sessions/SessionsList.tsx:171  setDetail({ phase: "loading", view: null, message: "", more: "", requestId: null });`
    - `modules/sessions/SessionsList.tsx:230  if (state.phase === "loading") {`
    - `modules/sessions/SessionsList.tsx:232  <div className="p-6 text-sm se6-fg-muted" data-testid="se2-sessions-loading">`
  - **empty**（13 处，前 6 条）
    - `modules/sessions/SessionsList.tsx:35  type ListPhase = "loading" | "ready" | "empty" | "error" | "unwired" | "login" | "denied";`
    - `modules/sessions/SessionsList.tsx:111  const globalScope = employeeId.trim().length === 0;`
    - `modules/sessions/SessionsList.tsx:137  phase: merged.length ? "ready" : "empty",`
    - `modules/sessions/SessionsList.tsx:238  if (state.phase !== "ready" && state.phase !== "empty") {`
    - `modules/sessions/SessionsList.tsx:239  const title: Record<Exclude<ListPhase, "ready" | "empty" | "loading">, string> = {`
    - `modules/sessions/SessionsList.tsx:245  const phase = state.phase as Exclude<ListPhase, "ready" | "empty" | "loading">;`
  - **error**（31 处，前 6 条）
    - `modules/sessions/SessionsList.tsx:18  import { ApiError } from "@/lib/api-error";`
    - `modules/sessions/SessionsList.tsx:35  type ListPhase = "loading" | "ready" | "empty" | "error" | "unwired" | "login" | "denied";`
    - `modules/sessions/SessionsList.tsx:63  function classify(error: unknown): Pick<ListState, "phase" | "message" | "requestId"> {`
    - `modules/sessions/SessionsList.tsx:64  if (error instanceof ApiError) {`
    - `modules/sessions/SessionsList.tsx:65  const requestId = error.requestId ?? null;`
    - `modules/sessions/SessionsList.tsx:66  if (error.status === 401) {`
  - **denied**（9 处，前 6 条）
    - `modules/sessions/SessionsList.tsx:7  * 3. 空态与失败态分离；401/403/404/501 各有诚实文案，**任何状态都不渲染样例行**。`
    - `modules/sessions/SessionsList.tsx:35  type ListPhase = "loading" | "ready" | "empty" | "error" | "unwired" | "login" | "denied";`
    - `modules/sessions/SessionsList.tsx:62  /** 把读口异常翻成三种可分辨的状态：未接 / 需登录 / 无权限 / 一般失败。 */`
    - `modules/sessions/SessionsList.tsx:67  return { phase: "login", message: "需要登录后才能查看该员工的会话列表。", requestId };`
    - `modules/sessions/SessionsList.tsx:69  if (error.status === 403) {`
    - `modules/sessions/SessionsList.tsx:70  return { phase: "denied", message: "没有查看该员工会话的权限；请联系管理员开通。", requestId };`

### `settings`
  - **loading**（37 处，前 6 条）
    - `modules/settings/ConfigGaps.tsx:22  type GapState = "loading" | "missing" | "zero" | "provided" | "failed";`
    - `modules/settings/ConfigGaps.tsx:239  const STATE_TAG: Record<Exclude<GapState, "loading">, string> = {`
    - `modules/settings/ConfigGaps.tsx:254  {gap.state === "loading" ? "读取中" : STATE_TAG[gap.state]}`
    - `modules/settings/ConfigGaps.tsx:336  { id: "keystore", title: "密钥库", state: "loading", detail: "正在读取配置…", port: "", needs: "", rows: `
    - `modules/settings/ConfigGaps.tsx:337  { id: "rotation", title: "最近轮换", state: "loading", detail: "正在读取配置…", port: "", needs: "", rows:`
    - `modules/settings/ConfigGaps.tsx:339  : [{ id: "snapshots", title: "检查点快照清单", state: "loading", detail: "正在读取配置…", port: "", needs: ""`
  - **empty**（17 处，前 6 条）
    - `modules/settings/ConfigGaps.tsx:126  if (entries.length === 0) {`
    - `modules/settings/ConfigGaps.tsx:179  if (entries.length === 0) {`
    - `modules/settings/ConfigGaps.tsx:223  if (list.length === 0) {`
    - `modules/settings/ProviderKeyTable.tsx:178  {phase.rows.length === 0 ? (`
    - `modules/settings/ProviderKeyTable.tsx:196  {rows.length === 0 ? (`
    - `modules/settings/ProviderKeyTable.tsx:197  <tr data-testid="set5-provkeys-row-empty">`
  - **error**（62 处，前 6 条）
    - `modules/settings/ConfigGaps.tsx:14  *   failed   请求失败（写原因，不写「无」）`
    - `modules/settings/ConfigGaps.tsx:22  type GapState = "loading" | "missing" | "zero" | "provided" | "failed";`
    - `modules/settings/ConfigGaps.tsx:243  failed: failureCopy("label").headline,`
    - `modules/settings/ConfigGaps.tsx:302  } catch (error) {`
    - `modules/settings/ConfigGaps.tsx:305  setFailure(error instanceof Error && error.message.trim() !== "" ? error.message : "读取配置失败");`
    - `modules/settings/ConfigGaps.tsx:313  const failed = (id: string, title: string): Gap => ({`
  - **denied**（12 处，前 6 条）
    - `modules/settings/ConfigGaps.tsx:6  * 这里把它们换成块级声明：说清「未接入 + 为什么 + 需要什么字段」（2.3 口径 1），`
    - `modules/settings/ConfigGaps.tsx:240  missing: "未接入",`
    - `modules/settings/ConfigTables.tsx:14  * 两处都遵守同一套三态：真零写「无」、缺读口写「未接入 + 点名读口」、失败写原因；禁 0 冒充。`
    - `modules/settings/ConfigTables.tsx:115  未接入：配置读口 /api/config 里没有 checkpoints 这一段（{phase.reason}）。这不是「没有检查点策略」。`
    - `modules/settings/ProviderKeyTable.tsx:11  * 「读取失败 + 点名读口 + 原因」（读口真实在线，失败是瞬时/服务端，不能写成未接入）。`
    - `modules/settings/ProviderKeyTable.tsx:14  *   1. 空对象 = 真零；读口失败 = 读取失败（不是未接入）。`

### `skills`
  - **loading**（13 处，前 6 条）
    - `modules/skills/SkillsPage.tsx:36  | { k: "loading" }`
    - `modules/skills/SkillsPage.tsx:92  if (state === "loading") return { k: "loading" };`
    - `modules/skills/SkillsPage.tsx:134  const [state, setState] = useState<State>(() => cachedSkillsState ?? { k: "loading" });`
    - `modules/skills/SkillsPage.tsx:205  setState({ k: "loading" });`
    - `modules/skills/SkillsPage.tsx:206  publishCapabilityCount("skills", { value: null, source: "loading", reason: null, gap: null });`
    - `modules/skills/SkillsPage.tsx:250  loading: () => ({ k: "loading" }),`
  - **empty**（20 处，前 6 条）
    - `modules/skills/SkillsPage.tsx:37  | { k: "empty" }`
    - `modules/skills/SkillsPage.tsx:93  if (state === "empty") return { k: "empty" };`
    - `modules/skills/SkillsPage.tsx:213  source: rows.length ? "ready" : "empty",`
    - `modules/skills/SkillsPage.tsx:219  : { k: "empty" };`
    - `modules/skills/SkillsPage.tsx:251  empty: () => ({ k: "empty" }),`
    - `modules/skills/SkillsPage.tsx:273  const rowMissing = Boolean(linkTarget && (page.k === "ready" || page.k === "empty") && !linkedRo`
  - **error**（36 处，前 6 条）
    - `modules/skills/SkillsPage.tsx:14  import { ApiError, SESSION_REQUIRED_GUIDANCE } from "@/lib/api-error";`
    - `modules/skills/SkillsPage.tsx:38  | { k: "error"; message: string; requestId: string | null; gap: string | null; status: number | `
    - `modules/skills/SkillsPage.tsx:53  function requestIdOf(error: unknown): string | null {`
    - `modules/skills/SkillsPage.tsx:54  if (error instanceof ApiError && error.requestId) return error.requestId;`
    - `modules/skills/SkillsPage.tsx:55  if (error !== null && typeof error === "object" && "requestId" in error && typeof error.requestI`
    - `modules/skills/SkillsPage.tsx:56  return error.requestId;`
  - **denied**（11 处，前 6 条）
    - `modules/skills/SkillsPage.tsx:6  // sample row is shown. A missing route is reported as 未接入 with the GAP id`
    - `modules/skills/SkillsPage.tsx:64  if (error.status === 403 || error.status === 404) {`
    - `modules/skills/SkillsPage.tsx:65  return "技能读口未接入：上游技能接口还没有接入本控制台，或当前账号无权查看。接入后这里会自动显示真实技能。";`
    - `modules/skills/SkillsPage.tsx:97  message: "技能读口未接入：上游技能接口还没有接入本控制台，或当前账号无权查看。接入后这里会自动显示真实技能。",`
    - `modules/skills/SkillsPage.tsx:224  const gap = error instanceof ApiError && (error.status === 403 || error.status === 404) ? SKILLS`
    - `modules/skills/SkillsPage.tsx:331  const unavailable = page.k === "error" && (page.status === 403 || page.status === 404);`

### `system`
  - **denied**（1 处，前 6 条）
    - `modules/system/manifest.ts:3  * health is live (hermes-summary + probes); defaults is a roView denied`

### `tasks`
  - **loading**（19 处，前 6 条）
    - `modules/tasks/TasksBoardModulePage.tsx:132  | { k: "loading"; id: string }`
    - `modules/tasks/TasksBoardModulePage.tsx:144  function BoardSkeleton() {`
    - `modules/tasks/TasksBoardModulePage.tsx:146  <div className="grid min-w-0 gap-3 md:grid-cols-3" data-testid="tsk4-loading" aria-busy="true">`
    - `modules/tasks/TasksBoardModulePage.tsx:243  {state.k === "loading" ? (`
    - `modules/tasks/TasksBoardModulePage.tsx:244  <div className="space-y-2" aria-busy="true">`
    - `modules/tasks/TasksBoardModulePage.tsx:785  if (forced === "loading") {`
  - **empty**（29 处，前 6 条）
    - `modules/tasks/TaskCreateForm.tsx:238  {employeeIds.length === 0 ? (`
    - `modules/tasks/TaskCreateForm.tsx:239  <span className="text-muted-foreground" data-testid="tsk4-create-assignee-empty">`
    - `modules/tasks/TasksBoardModulePage.tsx:487  {employees.length === 0 ? (`
    - `modules/tasks/TasksBoardModulePage.tsx:495  disabled={busy || employees.length === 0}`
    - `modules/tasks/TasksBoardModulePage.tsx:715  if (stack.length === 0) return stack;`
    - `modules/tasks/TasksBoardModulePage.tsx:789  if (forced === "empty") {`
  - **error**（26 处，前 6 条）
    - `modules/tasks/TaskCreateForm.tsx:17  import { ApiError } from "@/lib/api-error";`
    - `modules/tasks/TaskCreateForm.tsx:40  | { k: "error"; message: string; requestId: string | null; code?: string };`
    - `modules/tasks/TaskCreateForm.tsx:86  setState({ k: "error", message: "标题是必填的，先写一句话说明这个任务。", requestId: null });`
    - `modules/tasks/TaskCreateForm.tsx:92  setState({ k: "error", message: ASSIGNEE_REQUIRED_COPY, requestId: null });`
    - `modules/tasks/TaskCreateForm.tsx:101  k: "error",`
    - `modules/tasks/TaskCreateForm.tsx:148  k: "error",`
  - **denied**（27 处，前 6 条）
    - `modules/tasks/TaskCreateForm.tsx:156  : info.status === 403`
    - `modules/tasks/TasksBoardModulePage.tsx:793  if (forced === "denied") {`
    - `modules/tasks/TasksBoardModulePage.tsx:795  phase: "denied",`
    - `modules/tasks/TasksBoardModulePage.tsx:797  status: 403,`
    - `modules/tasks/TasksBoardModulePage.tsx:798  message: "没有查看任务看板的权限，或该数据源尚未接入。",`
    - `modules/tasks/TasksBoardModulePage.tsx:836  if (forced === "error" || forced === "empty" || forced === "denied") {`

### `tenant`
  - **loading**（18 处，前 6 条）
    - `modules/tenant/TenantQuotaPage.tsx:41  | { kind: 'loading' }`
    - `modules/tenant/TenantQuotaPage.tsx:82  if (row.kind === 'loading') return '读取中';`
    - `modules/tenant/TenantQuotaPage.tsx:153  {quota.kind === 'loading' ? '读取中' : tenant ? '平台实时' : '待核实'}`
    - `modules/tenant/TenantQuotaPage.tsx:195  if (quota.kind === 'loading') {`
    - `modules/tenant/TenantQuotaPage.tsx:334  const [state, setState] = useState<State>({ kind: 'loading' });`
    - `modules/tenant/TenantQuotaPage.tsx:338  setState({ kind: 'loading' });`
  - **empty**（12 处，前 6 条）
    - `modules/tenant/TenantQuotaPage.tsx:14  import { EmptyBlock } from '@/components/console/EmptyBlock';`
    - `modules/tenant/TenantQuotaPage.tsx:43  | { kind: 'empty'; quota: QuotaState }`
    - `modules/tenant/TenantQuotaPage.tsx:370  setState({ kind: 'empty', quota });`
    - `modules/tenant/TenantQuotaPage.tsx:433  if (forced === 'empty') {`
    - `modules/tenant/TenantQuotaPage.tsx:444  <EmptyBlock text="这个账号当前还没有可展示的用量" hint="员工统计与运行统计都没有给出可用的当前用量；缺失的额度不用 0 代替。" testId="ten4-empty`
    - `modules/tenant/TenantQuotaPage.tsx:491  {state.kind === 'empty' ? (`
  - **error**（33 处，前 6 条）
    - `modules/tenant/TenantQuotaPage.tsx:44  | { kind: 'error'; message: string; requestId: string | null };`
    - `modules/tenant/TenantQuotaPage.tsx:47  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle');`
    - `modules/tenant/TenantQuotaPage.tsx:64  void copyTextToClipboard(id).then((ok) => setCopied(ok ? 'done' : 'failed'));`
    - `modules/tenant/TenantQuotaPage.tsx:68  {copied === 'done' ? '已复制' : copied === 'failed' ? '复制失败，请手动选择' : '复制'}`
    - `modules/tenant/TenantQuotaPage.tsx:76  return { kind: 'error', message: messageFor(result.reason), requestId: requestIdOf(result.reason`
    - `modules/tenant/TenantQuotaPage.tsx:83  if (row.kind === 'error') return '—';`
  - **denied**（9 处，前 6 条）
    - `modules/tenant/TenantQuotaPage.tsx:259  <span className="ten4-readonly">只读</span>`
    - `modules/tenant/TenantQuotaPage.tsx:282  row={{ kind: 'ready', usage: { value: null, reason: '并发上限与当前占用接口未接入，不显示 0。', asOf: null, asOfRea`
    - `modules/tenant/TenantQuotaPage.tsx:283  source="并发用量 · 未接入"`
    - `modules/tenant/TenantQuotaPage.tsx:290  row={{ kind: 'ready', usage: { value: null, reason: '月度预算账本未接入，不显示金额或推算值。', asOf: null, asOfReas`
    - `modules/tenant/TenantQuotaPage.tsx:291  source="预算账本 · 未接入"`
    - `modules/tenant/TenantQuotaPage.tsx:353  (status) => status === 403 || status === 404,`

### `tools`
  - **loading**（15 处，前 6 条）
    - `modules/tools/ToolsPage.tsx:466  source: phase === "loading" ? "loading" : "missing",`
    - `modules/tools/ToolsPage.tsx:493  if (phase === "loading") {`
    - `modules/tools/ToolsPage.tsx:495  <div className="capF-state flex min-w-0 flex-col gap-2" data-testid="tol5-loading" aria-busy="tr`
    - `modules/tools/ToolsPage.tsx:496  <span className="sr-only" data-testid="tl3-loading" />`
    - `modules/tools/ToolsPage.tsx:497  <CapStateAnchor testid="capF-state-loading" anchor={stateAnchor({ kind: "loading", subject: "工具与`
    - `modules/tools/ToolsPage.tsx:676  loading: phase === "loading",`
  - **empty**（27 处，前 6 条）
    - `modules/tools/ToolsPage.tsx:369  const rowMissing = Boolean(linkTarget && (phase === "ready" || phase === "empty") && !linkedRow)`
    - `modules/tools/ToolsPage.tsx:373  : phase === "empty"`
    - `modules/tools/ToolsPage.tsx:382  : phase === "ready" && q && visibleRows.length === 0`
    - `modules/tools/ToolsPage.tsx:448  if (phase === "ready" && tools.issues.length === 0) {`
    - `modules/tools/ToolsPage.tsx:454  source: visibleRows.length ? "ready" : "empty",`
    - `modules/tools/ToolsPage.tsx:460  if (phase === "empty") {`
  - **error**（25 处，前 6 条）
    - `modules/tools/ToolsPage.tsx:49  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");`
    - `modules/tools/ToolsPage.tsx:70  void copyTextToClipboard(id).then((ok) => setCopied(ok ? "done" : "failed"));`
    - `modules/tools/ToolsPage.tsx:74  {copied === "done" ? "已复制" : copied === "failed" ? "复制失败" : "复制"}`
    - `modules/tools/ToolsPage.tsx:229  kind: "error" | "denied" | "login";`
    - `modules/tools/ToolsPage.tsx:243  role="alert"`
    - `modules/tools/ToolsPage.tsx:245  data-testid={denied ? "tol5-denied" : login ? "tol5-login" : "tol5-error"}`
  - **denied**（45 处，前 6 条）
    - `modules/tools/ToolsPage.tsx:229  kind: "error" | "denied" | "login";`
    - `modules/tools/ToolsPage.tsx:233  const denied = kind === "denied";`
    - `modules/tools/ToolsPage.tsx:234  const login = kind === "login";`
    - `modules/tools/ToolsPage.tsx:235  const heading = denied ? "工具读口未接入" : login ? "需要重新登录" : "工具与 MCP 清单没能加载出来";`
    - `modules/tools/ToolsPage.tsx:236  const sentence = denied`
    - `modules/tools/ToolsPage.tsx:237  ? failure?.sentence ?? "这块内容要么尚未接入本控制台，要么当前账号无权查看；这里不显示猜测的行，也不展示样例。"`

### `version`
  - **loading**（22 处，前 6 条）
    - `modules/version/VersionHealthSurface.tsx:23  type Preview = "loading" | "empty" | "error" | null;`
    - `modules/version/VersionHealthSurface.tsx:25  | { k: "loading" }`
    - `modules/version/VersionHealthSurface.tsx:32  | { k: "loading" }`
    - `modules/version/VersionHealthSurface.tsx:60  if (state.k === "loading") {`
    - `modules/version/VersionHealthSurface.tsx:61  return <p className="text-xs text-white/45" data-testid="ver5-health" aria-busy="true">正在读取整体健康…`
    - `modules/version/VersionHealthSurface.tsx:89  const [version, setVersion] = useState<VersionState>(preview === "loading" ? { k: "loading" } : `
  - **empty**（18 处，前 6 条）
    - `modules/version/VersionHealthSurface.tsx:23  type Preview = "loading" | "empty" | "error" | null;`
    - `modules/version/VersionHealthSurface.tsx:27  | { k: "empty" }`
    - `modules/version/VersionHealthSurface.tsx:89  const [version, setVersion] = useState<VersionState>(preview === "loading" ? { k: "loading" } : `
    - `modules/version/VersionHealthSurface.tsx:136  setVersion(rows.length === 0 ? { k: "empty" } : { k: "ready", rows });`
    - `modules/version/VersionHealthSurface.tsx:157  const copyDisabled = version.k !== "ready" || copyRows.length === 0;`
    - `modules/version/VersionHealthSurface.tsx:160  : version.k === "empty"`
  - **error**（50 处，前 6 条）
    - `modules/version/VersionHealthSurface.tsx:23  type Preview = "loading" | "empty" | "error" | null;`
    - `modules/version/VersionHealthSurface.tsx:29  | { k: "error"; message: string; requestId: string | null }`
    - `modules/version/VersionHealthSurface.tsx:89  const [version, setVersion] = useState<VersionState>(preview === "loading" ? { k: "loading" } : `
    - `modules/version/VersionHealthSurface.tsx:92  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");`
    - `modules/version/VersionHealthSurface.tsx:120  } catch (error: unknown) {`
    - `modules/version/VersionHealthSurface.tsx:122  setHealth({ k: "unknown", message: healthMessage(error) });`
  - **denied**（15 处，前 6 条）
    - `modules/version/VersionHealthSurface.tsx:30  | { k: "login"; message: string };`
    - `modules/version/VersionHealthSurface.tsx:144  if (info.status === 401) setVersion({ k: "login", message: info.text });`
    - `modules/version/VersionHealthSurface.tsx:145  else if (info.status === 403 || info.status === 404) setVersion({ k: "gap", ...failure });`
    - `modules/version/VersionHealthSurface.tsx:164  : version.k === "login"`
    - `modules/version/VersionHealthSurface.tsx:208  readOnly`
    - `modules/version/VersionHealthSurface.tsx:232  ) : version.k === "login" ? (`

### `work`
  - 无命中

### `workflows`
  - **loading**（16 处，前 6 条）
    - `modules/workflows/WorkflowsModulePage.tsx:71  type Phase = "loading" | "ready" | "empty" | "error";`
    - `modules/workflows/WorkflowsModulePage.tsx:238  type DetailPhase = "loading" | "ready" | "error";`
    - `modules/workflows/WorkflowsModulePage.tsx:258  const [phase, setPhase] = useState<DetailPhase>("loading");`
    - `modules/workflows/WorkflowsModulePage.tsx:266  setPhase("loading");`
    - `modules/workflows/WorkflowsModulePage.tsx:307  {phase === "loading" ? (`
    - `modules/workflows/WorkflowsModulePage.tsx:310  data-testid="workflows-detail-loading"`
  - **empty**（18 处，前 6 条）
    - `modules/workflows/WorkflowsModulePage.tsx:16  * runs the same loader with `flowType` appended, so the row count and the empty`
    - `modules/workflows/WorkflowsModulePage.tsx:71  type Phase = "loading" | "ready" | "empty" | "error";`
    - `modules/workflows/WorkflowsModulePage.tsx:81  /** Honest empty under a filter: it says what the filtered read returned. */`
    - `modules/workflows/WorkflowsModulePage.tsx:203  * missing field fails as a missing node instead of as an empty string; the value`
    - `modules/workflows/WorkflowsModulePage.tsx:528  setPhase(page.rows.length === 0 ? "empty" : "ready");`
    - `modules/workflows/WorkflowsModulePage.tsx:605  if (phase === "empty") {`
  - **error**（33 处，前 6 条）
    - `modules/workflows/WorkflowsModulePage.tsx:22  * and a failed detail read renders only the failure — never a half-populated`
    - `modules/workflows/WorkflowsModulePage.tsx:71  type Phase = "loading" | "ready" | "empty" | "error";`
    - `modules/workflows/WorkflowsModulePage.tsx:75  kind: "ok" | "unverified" | "error";`
    - `modules/workflows/WorkflowsModulePage.tsx:77  /** error 时带上工程细节（码、请求编号、上游读数），ok/unverified 为 null。 */`
    - `modules/workflows/WorkflowsModulePage.tsx:238  type DetailPhase = "loading" | "ready" | "error";`
    - `modules/workflows/WorkflowsModulePage.tsx:247  * - A failed read renders nothing but the failure — no half-populated record.`
  - **denied**（10 处，前 6 条）
    - `modules/workflows/WorkflowsModulePage.tsx:121  title="展开这条的只读详情；只有助手类型有详情读口，其它类型会如实说明未接入"`
    - `modules/workflows/workflows.ts:44  export const WORKFLOW_TYPE_FILTERS: ReadonlyArray<{ value: WorkflowTypeFilter; label: string }> `
    - `modules/workflows/workflows.ts:148  * 未知码、工作流 10、托管 35）一律如实说读口未接入——不拿助手读口去猜，`
    - `modules/workflows/workflows.ts:328  const MODEL_LABEL_SOURCES: readonly ModelLabelSource[] = ["llm_list", "not_found", "no_model", "`
    - `modules/workflows/workflows.ts:332  return typeof value === "string" && (MODEL_LABEL_SOURCES as readonly string[]).includes(value)`
    - `modules/workflows/workflows.ts:486  /** Failure key per status: 401/403/404 are one neutral body; a bad body is bad_shape. */`
