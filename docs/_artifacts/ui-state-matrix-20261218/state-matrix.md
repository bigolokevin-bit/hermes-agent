# 控制台模块 × 四态覆盖矩阵（2026-12-18 批 12 机器盘点）

> 只读产出：逐模块扫 tsx 源码里的状态锚点（testid / 组件 / 状态字面量，单双引号都认），不冒充测试结论。
> 「—」= 该模块没有该类锚点（缺口候选，需人工复核是否为设计如此）；数字 = 命中条数；file:line 见每节。

| 模块 | tsx | loading | empty | error | forbidden/未接入 |
|---|---|---|---|---|---|
| `access` | 1 | 5 处 | 3 处 | 3 处 | 6 处 |
| `approvals` | 25 | 23 处 | 10 处 | 12 处 | 31 处 |
| `audit` | 7 | 25 处 | 4 处 | 13 处 | 65 处 |
| `capabilities` | 20 | 17 处 | 16 处 | 15 处 | 18 处 |
| `chat` | 1 | 1 处 | 3 处 | 6 处 | 10 处 |
| `collab` | 2 | 6 处 | 3 处 | 2 处 | 6 处 |
| `cron` | 1 | 7 处 | 3 处 | 1 处 | 18 处 |
| `demo-tenant` | 1 | — | — | — | — |
| `duty` | 2 | 6 处 | 1 处 | 1 处 | 5 处 |
| `employee-detail` | 8 | 33 处 | 14 处 | 24 处 | 118 处 |
| `employees` | 4 | 4 处 | 3 处 | 1 处 | 20 处 |
| `evidence` | 1 | 5 处 | 1 处 | 1 处 | 9 处 |
| `health` | 8 | 11 处 | 7 处 | 8 处 | 9 处 |
| `identity` | 4 | 9 处 | — | 5 处 | 19 处 |
| `knowledge` | 5 | 9 处 | — | — | 29 处 |
| `learning` | 1 | 5 处 | 3 处 | 1 处 | — |
| `matrix` | 1 | 5 处 | 3 处 | 2 处 | — |
| `metrics` | 1 | 15 处 | — | — | 34 处 |
| `models` | 1 | 3 处 | 7 处 | 2 处 | 22 处 |
| `org` | 2 | 7 处 | 1 处 | 1 处 | 8 处 |
| `overview` | 4 | 22 处 | — | 15 处 | 13 处 |
| `people` | 2 | 4 处 | 4 处 | 3 处 | 17 处 |
| `runs` | 2 | 12 处 | 5 处 | 3 处 | 15 处 |
| `security` | 1 | 4 处 | 2 处 | 2 处 | 1 处 |
| `sessions` | 1 | 3 处 | 1 处 | 1 处 | 5 处 |
| `settings` | 5 | 1 处 | — | — | 1 处 |
| `skills` | 1 | 6 处 | 4 处 | 8 处 | 7 处 |
| `system` | 0 | — | — | — | — |
| `tasks` | 2 | 10 处 | 2 处 | 5 处 | 16 处 |
| `tenant` | 1 | 3 处 | 3 处 | — | 1 处 |
| `tools` | 1 | 7 处 | 6 处 | 3 处 | 21 处 |
| `version` | 2 | 10 处 | 5 处 | 10 处 | 4 处 |
| `work` | 0 | — | — | — | — |
| `workflows` | 1 | 8 处 | 2 处 | 2 处 | — |

> **不要把「—」直接当功能缺失**：本盘按固定锚点模式扫描，`knowledge` / `matrix` / `tenant` / `settings` 等改用 `read.k` / `kindRead.k` / `phase` 形制的模块会漏命中；缺口候选一律以「人工读一遍该模块状态机」为准，本文件只负责把候选缩到可读规模。

## 缺口候选（某类锚点缺失的模块）

- `demo-tenant`（1 tsx）：缺 loading, empty, error, denied
- `identity`（4 tsx）：缺 empty
- `knowledge`（5 tsx）：缺 empty, error
- `learning`（1 tsx）：缺 denied
- `matrix`（1 tsx）：缺 denied
- `metrics`（1 tsx）：缺 empty, error
- `overview`（4 tsx）：缺 empty
- `settings`（5 tsx）：缺 empty, error
- `system`（0 tsx）：缺 loading, empty, error, denied
- `tenant`（1 tsx）：缺 error
- `work`（0 tsx）：缺 loading, empty, error, denied
- `workflows`（1 tsx）：缺 denied

## 逐模块证据（每类前 6 条）

### `access`
- loading:
  - `web/src/modules/access/AccessModulePage.tsx:44` <div className="acc4-skeleton" aria-busy="true" aria-label="正在加载访问控制">
  - `web/src/modules/access/AccessModulePage.tsx:87` if (resource.phase === "loading") {
  - `web/src/modules/access/AccessModulePage.tsx:89` <div className="acc4-skeleton" aria-busy="true" aria-label="正在加载访问控制">
  - `web/src/modules/access/AccessModulePage.tsx:429` {state.phase === "loading" ? (
  - `web/src/modules/access/AccessModulePage.tsx:430` <div className="acc4-skeleton" aria-busy="true" aria-label="正在加载高危操作"><span /><span /><spa
- empty:
  - `web/src/modules/access/AccessModulePage.tsx:115` if (resource.phase === "empty") {
  - `web/src/modules/access/AccessModulePage.tsx:444` ) : state.phase === "empty" ? (
  - `web/src/modules/access/AccessModulePage.tsx:630` ) : people.phase === "empty" ? (
- error:
  - `web/src/modules/access/AccessModulePage.tsx:122` if (resource.phase === "error") {
  - `web/src/modules/access/AccessModulePage.tsx:436` ) : state.phase === "error" ? (
  - `web/src/modules/access/AccessModulePage.tsx:622` ) : people.phase === "error" ? (
- denied:
  - `web/src/modules/access/AccessModulePage.tsx:39` const FORCED = new Set(["loading", "empty", "error", "denied"]);
  - `web/src/modules/access/AccessModulePage.tsx:57` if (state === "denied") {
  - `web/src/modules/access/AccessModulePage.tsx:107` if (resource.phase === "denied") {
  - `web/src/modules/access/AccessModulePage.tsx:431` ) : state.phase === "denied" || state.phase === "unavailable" ? (
  - `web/src/modules/access/AccessModulePage.tsx:595` roles.phase === "unavailable" || roles.phase === "denied" ? (
  - `web/src/modules/access/AccessModulePage.tsx:620` {people.phase === "unavailable" || people.phase === "denied" ? (

### `approvals`
- loading:
  - `web/src/modules/approvals/QueueSummaryBar.tsx:101` if (phase === "loading") return `${gateReason(phase)}，计数不作 0 处理`;
  - `web/src/modules/approvals/ApprovalTrail.tsx:186` {audit.phase === "loading" ? (
  - `web/src/modules/approvals/ReleaseSurface.tsx:923` {data.phase === "loading" ? (
  - `web/src/modules/approvals/ReleaseSurface.tsx:1166` {overviewState.phase === "loading" ? (
  - `web/src/modules/approvals/views.tsx:774` : fresh?.phase === "loading"
  - `web/src/modules/approvals/views.tsx:790` disabled={id === null || fresh?.phase === "loading"}
- empty:
  - `web/src/modules/approvals/QueueSummaryBar.tsx:105` if (phase === "empty") return `${gateReason(phase)}（不是缺数）；计数位按约定显「—」。`;
  - `web/src/modules/approvals/ApprovalsHistoryModulePage.tsx:96` if (list.phase === "loading" || list.phase === "empty") {
  - `web/src/modules/approvals/ApprovalsHistoryModulePage.tsx:482` : list.phase === "empty"
  - `web/src/modules/approvals/ApprovalsHistoryModulePage.tsx:752` {list.phase === "empty" ? (
  - `web/src/modules/approvals/ApprovalsPendingModulePage.tsx:296` const overview = useApprovalOverview(forced, list.phase === "empty");
  - `web/src/modules/approvals/ApprovalsPendingModulePage.tsx:503` : list.phase === "empty"
- error:
  - `web/src/modules/approvals/QueueSummaryBar.tsx:102` if (phase === "error") return `本次${gateReason(phase)}，取不到计数`;
  - `web/src/modules/approvals/ApprovalTrail.tsx:188` ) : audit.phase === "error" ? (
  - `web/src/modules/approvals/ApprovalsHistoryModulePage.tsx:399` if (detail.phase === "error" || !detail.detail) {
  - `web/src/modules/approvals/ApprovalsHistoryModulePage.tsx:486` : list.phase === "error"
  - `web/src/modules/approvals/ApprovalsHistoryModulePage.tsx:748` {list.phase === "error" && list.failure ? (
  - `web/src/modules/approvals/FilterSummary.tsx:144` if (phase === "error" || phase === "denied") return null;
- denied:
  - `web/src/modules/approvals/QueueSortBar.tsx:12` type Phase = "loading" | "empty" | "ready" | "error" | "denied";
  - `web/src/modules/approvals/states.tsx:4` * The denied body is deliberately ONE body: 403 and 404 say the same sentence,
  - `web/src/modules/approvals/states.tsx:97` /** The exit row shared by the zero-result and denied panels: a real route home. */
  - `web/src/modules/approvals/states.tsx:266` /** 403 and 404 both land here, and they read exactly the same. */
  - `web/src/modules/approvals/states.tsx:273` data-testid="apr5-denied"
  - `web/src/modules/approvals/states.tsx:276` <CardContent className="flex min-w-0 flex-col items-center gap-2 px-4 py-10 text-center" d

### `audit`
- loading:
  - `web/src/modules/audit/AuditEventsModulePage.tsx:487` if (phase === "loading" || phase === "idle") {
  - `web/src/modules/audit/AuditEventsModulePage.tsx:1288` if (list.phase === "loading") {
  - `web/src/modules/audit/AuditEventsModulePage.tsx:1447` if (list.phase === "loading") return `正在读取审计事件（${windowLabel}）…`;
  - `web/src/modules/audit/AuditEventsModulePage.tsx:1486` if (detail.phase === "loading") {
  - `web/src/modules/audit/AuditEventsModulePage.tsx:1665` disabled={verify.phase === "loading" || customInvalid}
  - `web/src/modules/audit/AuditEventsModulePage.tsx:1668` verify.phase === "loading" ? <Spinner className="h-3.5 w-3.5" /> : <ShieldCheck className=
- empty:
  - `web/src/modules/audit/AuditEventsModulePage.tsx:1068` deepLinkId && !deepLinkRow && (list.phase === "ready" || list.phase === "empty") ? deepLin
  - `web/src/modules/audit/AuditEventsModulePage.tsx:1448` if (list.phase === "empty") return "这个筛选条件里没有审计事件";
  - `web/src/modules/audit/AuditEventsModulePage.tsx:2039` {!customInvalid && list.phase === "empty" ? (
  - `web/src/modules/audit/AuditEventsModulePage.tsx:2114` disabled={customInvalid || list.phase === "loading" || list.phase === "denied" || list.pha
- error:
  - `web/src/modules/audit/AuditEventsModulePage.tsx:517` if (phase === "error") {
  - `web/src/modules/audit/AuditEventsModulePage.tsx:1450` if (list.phase === "error") return "审计事件读取失败";
  - `web/src/modules/audit/AuditEventsModulePage.tsx:1504` if (detail.phase === "error" || !detail.detail) {
  - `web/src/modules/audit/AuditEventsModulePage.tsx:1986` if (verify.phase === "error") {
  - `web/src/modules/audit/AuditEventsModulePage.tsx:2030` {!customInvalid && list.phase === "error" && list.failure ? (
  - `web/src/modules/audit/AuditEventsModulePage.tsx:2114` disabled={customInvalid || list.phase === "loading" || list.phase === "denied" || list.pha
- denied:
  - `web/src/modules/audit/AuditEventsModulePage.tsx:29` * not in the DOM at all). 403 and 404 draw one identical denied body and never
  - `web/src/modules/audit/AuditEventsModulePage.tsx:456` * (403 and 404 are the same body, 「该事件不存在或已过期」 with a copyable
  - `web/src/modules/audit/AuditEventsModulePage.tsx:494` if (phase === "denied") {
  - `web/src/modules/audit/AuditEventsModulePage.tsx:1062` // answers — denied, an unreadable body, a record that lives on another page
  - `web/src/modules/audit/AuditEventsModulePage.tsx:1449` if (list.phase === "denied") return "审计事件暂不可用";
  - `web/src/modules/audit/AuditEventsModulePage.tsx:1489` if (detail.phase === "denied") {

### `capabilities`
- loading:
  - `web/src/modules/capabilities/ProviderAccessCard.tsx:40` if (read.k === "loading") return "读取中";
  - `web/src/modules/capabilities/ProviderAccessCard.tsx:423` env.read.k === "loading" ? (
  - `web/src/modules/capabilities/ProviderAccessCard.tsx:581` {env.read.k === "loading"
  - `web/src/modules/capabilities/ToolsPane.tsx:1` // 能力与接入 · 工具与 MCP（骨架 console-v4-skeleton.html `data-mod="capabilities"` 工具页）
  - `web/src/modules/capabilities/credentials.tsx:105` : read.k === "loading"
  - `web/src/modules/capabilities/PaneBits.tsx:88` if (read.k === "loading") return <>{loading}</>;
- empty:
  - `web/src/modules/capabilities/ProviderAccessCard.tsx:77` const rows = env.read.k === "ready" ? env.read.data : env.read.k === "empty" ? [] : null;
  - `web/src/modules/capabilities/ProviderAccessCard.tsx:86` const poolRows = pool.k === "ready" ? pool.data : pool.k === "empty" ? [] : [];
  - `web/src/modules/capabilities/ProviderAccessCard.tsx:90` endpoints.read.k === "ready" ? endpoints.read.data.rows : endpoints.read.k === "empty" ? [
  - `web/src/modules/capabilities/ToolsPane.tsx:256` const toolCount = tools.read.k === "ready" ? toolRows.length : tools.read.k === "empty" ? 
  - `web/src/modules/capabilities/ToolsPane.tsx:258` servers.read.k === "ready" ? serverRows.length : servers.read.k === "empty" ? 0 : null;
  - `web/src/modules/capabilities/ChannelsPane.tsx:229` const grounded = gateway.read.k === "ready" || gateway.read.k === "empty";
- error:
  - `web/src/modules/capabilities/ProviderAccessCard.tsx:245` text: `已写入 ${entry.envKey}，但回读没成功（${after.k === "error" ? after.note : "这一份清单是空的"}），刷新后核对`
  - `web/src/modules/capabilities/ProviderAccessCard.tsx:336` lines.push(`生效读数没拿到：${live.k === "error" || live.k === "missing" ? live.note : "服务端没回模型名"}
  - `web/src/modules/capabilities/ProviderAccessCard.tsx:369` ...(env.read.k === "missing" || env.read.k === "error"
  - `web/src/modules/capabilities/ProviderAccessCard.tsx:372` ...(endpoints.read.k === "missing" || endpoints.read.k === "error"
  - `web/src/modules/capabilities/ProviderAccessCard.tsx:375` ...(info.read.k === "missing" || info.read.k === "error"
  - `web/src/modules/capabilities/ProviderAccessCard.tsx:425` ) : env.read.k === "missing" || env.read.k === "error" ? (
- denied:
  - `web/src/modules/capabilities/ChannelGates.tsx:40` blocked: ["blocked", "intercepted", "denied"],
  - `web/src/modules/capabilities/stateAnchor.tsx:5` * error, denied and login. R52/R53 OBS-4: the anchors used to be `sr-only`
  - `web/src/modules/capabilities/stateAnchor.tsx:8` export type StateAnchorKind = "loading" | "empty" | "filter-empty" | "error" | "denied" | 
  - `web/src/modules/capabilities/stateAnchor.tsx:84` case "denied":
  - `web/src/modules/capabilities/listCopy.tsx:55` readOnly
  - `web/src/modules/capabilities/listCopy.tsx:110` readOnly

### `chat`
- loading:
  - `web/src/modules/chat/ChatModulePage.tsx:361` aria-busy="true"
- empty:
  - `web/src/modules/chat/ChatModulePage.tsx:29` import { EmptyBlock } from "@/components/console/EmptyBlock";
  - `web/src/modules/chat/ChatModulePage.tsx:433` <EmptyBlock
  - `web/src/modules/chat/ChatModulePage.tsx:471` <EmptyBlock
- error:
  - `web/src/modules/chat/ChatModulePage.tsx:31` import { ErrorStateBlock } from "@/components/console/ErrorStateBlock";
  - `web/src/modules/chat/ChatModulePage.tsx:67` * attribute inside ErrorStateBlock, and the request id comes from the error
  - `web/src/modules/chat/ChatModulePage.tsx:445` <ErrorStateBlock
  - `web/src/modules/chat/ChatModulePage.tsx:455` <ErrorStateBlock
  - `web/src/modules/chat/ChatModulePage.tsx:510` {forced === null && employeeId !== "" && state.k === "error" && (
  - `web/src/modules/chat/ChatModulePage.tsx:511` <ErrorStateBlock
- denied:
  - `web/src/modules/chat/ChatModulePage.tsx:53` *     the employee's BFF detail resolved (loading / empty / error / denied).
  - `web/src/modules/chat/ChatModulePage.tsx:71` // Lazy on purpose: an unbound or denied visit must not even download the
  - `web/src/modules/chat/ChatModulePage.tsx:449` deniedTitle="无法打开对话"
  - `web/src/modules/chat/ChatModulePage.tsx:454` {forced === "denied" ? (
  - `web/src/modules/chat/ChatModulePage.tsx:456` status={403}
  - `web/src/modules/chat/ChatModulePage.tsx:457` message="forbidden"

### `collab`
- loading:
  - `web/src/modules/collab/states.tsx:147` <div className="flex min-w-0 flex-col gap-2" data-testid="col5-loading" aria-busy="true" {
  - `web/src/modules/collab/CollabDelegationsModulePage.tsx:5` *   loading  a skeleton, not a list of zero
  - `web/src/modules/collab/CollabDelegationsModulePage.tsx:376` phase === "loading"
  - `web/src/modules/collab/CollabDelegationsModulePage.tsx:442` disabled={phase === "loading" || isForced}
  - `web/src/modules/collab/CollabDelegationsModulePage.tsx:445` prefix={phase === "loading" ? <Spinner className="h-3.5 w-3.5" /> : <RefreshCw className="
  - `web/src/modules/collab/CollabDelegationsModulePage.tsx:507` {phase === "loading" ? <LoadingPanel fixture={forced ?? undefined} /> : null}
- empty:
  - `web/src/modules/collab/CollabDelegationsModulePage.tsx:384` : phase === "empty"
  - `web/src/modules/collab/CollabDelegationsModulePage.tsx:388` const countsKnown = phase === "ready" || phase === "empty";
  - `web/src/modules/collab/CollabDelegationsModulePage.tsx:509` {phase === "empty" ? <EmptyPanel onRetry={data.reload} filtered={false} fixture={forced ??
- error:
  - `web/src/modules/collab/CollabDelegationsModulePage.tsx:382` : phase === "error"
  - `web/src/modules/collab/CollabDelegationsModulePage.tsx:513` {phase === "error" && failure ? (
- denied:
  - `web/src/modules/collab/states.tsx:6` * The denied body is ONE body: 403 and 404 arrive as different raw answers
  - `web/src/modules/collab/states.tsx:251` * 403 and 404 both land here and read byte-for-byte the same: the pane takes
  - `web/src/modules/collab/states.tsx:258` testId = "col5-denied",
  - `web/src/modules/collab/CollabDelegationsModulePage.tsx:14` *   denied   403 and 404 draw ONE identical body: no code word, no route,
  - `web/src/modules/collab/CollabDelegationsModulePage.tsx:380` : phase === "denied"
  - `web/src/modules/collab/CollabDelegationsModulePage.tsx:511` {phase === "denied" ? <DeniedPanel requestId={failure?.requestId ?? null} fixture={forced 

### `cron`
- loading:
  - `web/src/modules/cron/CronModulePage.tsx:127` aria-busy={pending}
  - `web/src/modules/cron/CronModulePage.tsx:289` aria-busy={busy}
  - `web/src/modules/cron/CronModulePage.tsx:403` if (phase === "loading") {
  - `web/src/modules/cron/CronModulePage.tsx:405` <div className="flex min-w-0 flex-col gap-2" data-testid="cron5-loading" aria-busy="true">
  - `web/src/modules/cron/CronModulePage.tsx:502` disabled={phase === "loading" || forced !== null}
  - `web/src/modules/cron/CronModulePage.tsx:504` prefix={phase === "loading" ? <Spinner className="h-3.5 w-3.5" /> : <RefreshCw className="
- empty:
  - `web/src/modules/cron/CronModulePage.tsx:452` if (phase === "empty") {
  - `web/src/modules/cron/CronModulePage.tsx:519` : phase === "empty"
  - `web/src/modules/cron/CronModulePage.tsx:530` {phase === "ready" || phase === "empty" ? (
- error:
  - `web/src/modules/cron/CronModulePage.tsx:415` if (phase === "denied" || phase === "login" || phase === "error") {
- denied:
  - `web/src/modules/cron/CronModulePage.tsx:7` * 仍是禁用占位（本页不提供 trigger）。缺值是 「—」 加原因；404/403 是一个中性
  - `web/src/modules/cron/CronModulePage.tsx:32` type Phase = "loading" | "ready" | "empty" | "error" | "denied" | "login";
  - `web/src/modules/cron/CronModulePage.tsx:33` type Forced = "loading" | "empty" | "error" | "denied";
  - `web/src/modules/cron/CronModulePage.tsx:34` const FORCED = new Set<string>(["loading", "empty", "error", "denied"]);
  - `web/src/modules/cron/CronModulePage.tsx:160` else if (status === 403) sentence = "当前账号无权暂停或启用这个任务。";
  - `web/src/modules/cron/CronModulePage.tsx:177` else if (status === 403) sentence = "当前账号无权创建定时任务。";

### `demo-tenant`
- loading: —（本模块未见该类锚点）
- empty: —（本模块未见该类锚点）
- error: —（本模块未见该类锚点）
- denied: —（本模块未见该类锚点）

### `duty`
- loading:
  - `web/src/modules/duty/UsagePage.tsx:4` * 骨架 console-v4-skeleton.html 2037–2081 的卡式密度版。五条读取腿：
  - `web/src/modules/duty/UsagePage.tsx:211` <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4" data-testid="usg4-loadin
  - `web/src/modules/duty/UsagePage.tsx:334` if (panel.phase === "loading") {
  - `web/src/modules/duty/UsagePage.tsx:578` disabled={phase === "loading" || isForced}
  - `web/src/modules/duty/UsagePage.tsx:723` ? panels.nearDay.phase === "loading"
  - `web/src/modules/duty/UsagePage.tsx:882` if (phase === "loading") return <LoadingPanel />;
- empty:
  - `web/src/modules/duty/UsagePage.tsx:885` if (phase === "empty") return <EmptyPanel onRetry={reloadAll} windowName={windowLabel(wind
- error:
  - `web/src/modules/duty/UsagePage.tsx:884` if (phase === "error" && failure) return <ErrorPanel failure={failure} onRetry={reloadAll}
- denied:
  - `web/src/modules/duty/UsagePage.tsx:299` * 403 and 404 both land here and read byte-for-byte the same: the pane takes
  - `web/src/modules/duty/UsagePage.tsx:305` <Card role="alert" aria-label="用量与成本不可见" data-testid="usg4-denied">
  - `web/src/modules/duty/UsagePage.tsx:314` data-testid="usg4-denied-detail"
  - `web/src/modules/duty/UsagePage.tsx:323` <RequestIdLine requestId={requestId} testId="usg4-denied-request-id" />
  - `web/src/modules/duty/UsagePage.tsx:883` if (phase === "denied") return <DeniedPanel requestId={failure?.requestId ?? null} />;

### `employee-detail`
- loading:
  - `web/src/modules/employee-detail/EmployeeDetailWorkbench.tsx:35` * skeleton ("生产环境在此 import Hermes ChatPage"), never a blank dead link.
  - `web/src/modules/employee-detail/EmployeeDetailWorkbench.tsx:325` cell.value.phase === "loading"
  - `web/src/modules/employee-detail/EmployeeDetailWorkbench.tsx:333` cell.value.phase === "loading"
  - `web/src/modules/employee-detail/EmployeeDetailWorkbench.tsx:547` row.value.phase === "loading"
  - `web/src/modules/employee-detail/ConfigProposalSection.tsx:207` disabled={list.k === "loading"}
  - `web/src/modules/employee-detail/ConfigProposalSection.tsx:228` {list.k === "loading" ? (
- empty:
  - `web/src/modules/employee-detail/EmployeeDetailModulePage.tsx:814` if (resource.phase === "empty") {
  - `web/src/modules/employee-detail/EmployeeDetailModulePage.tsx:1325` {state.k === "empty" ? (
  - `web/src/modules/employee-detail/EmployeeDetailModulePage.tsx:1367` if (res.phase === "empty") {
  - `web/src/modules/employee-detail/EmployeeDetailModulePage.tsx:2506` ) : skills.phase === "empty" ? (
  - `web/src/modules/employee-detail/EmployeeDetailModulePage.tsx:2646` ) : tools.phase === "empty" ? (
  - `web/src/modules/employee-detail/EmployeeDetailModulePage.tsx:2716` ) : mcp.phase === "empty" ? (
- error:
  - `web/src/modules/employee-detail/EmployeeDetailModulePage.tsx:811` if (resource.phase === "error") {
  - `web/src/modules/employee-detail/EmployeeDetailModulePage.tsx:1364` if (res.phase === "error") {
  - `web/src/modules/employee-detail/EmployeeDetailModulePage.tsx:1765` {res.phase === "denied" || res.phase === "error" ? (
  - `web/src/modules/employee-detail/EmployeeDetailModulePage.tsx:2500` ) : skills.phase === "denied" || skills.phase === "error" ? (
  - `web/src/modules/employee-detail/EmployeeDetailModulePage.tsx:2640` ) : tools.phase === "denied" || tools.phase === "error" ? (
  - `web/src/modules/employee-detail/EmployeeDetailModulePage.tsx:2710` ) : mcp.phase === "denied" || mcp.phase === "error" ? (
- denied:
  - `web/src/modules/employee-detail/ConfigProposalSection.tsx:51` kind: "denied" | "error" | "timeout" | "shape";
  - `web/src/modules/employee-detail/ConfigProposalSection.tsx:73` if (f.kind === "denied") {
  - `web/src/modules/employee-detail/ConfigProposalSection.tsx:74` const copy = failureCopy("forbidden", { subject: what });
  - `web/src/modules/employee-detail/ConfigProposalSection.tsx:75` return { kind: "denied", headline: copy.headline, title, retryable: false };
  - `web/src/modules/employee-detail/EmployeeDetailModulePage.tsx:157` | { phase: "denied"; message: string; requestId: string | null; code: string | null }
  - `web/src/modules/employee-detail/EmployeeDetailModulePage.tsx:160` /* R-ed5: 403 and 404 share ONE body — the same sentence and code, no path

### `employees`
- loading:
  - `web/src/modules/employees/CreateEmployeeModal.tsx:334` {bridge.k === "loading" ? (
  - `web/src/modules/employees/EmployeesModulePage.tsx:1858` {state.phase === "loading" ? (
  - `web/src/modules/employees/EmployeesModulePage.tsx:1859` <div className="emp-state" data-testid="employees-loading" aria-busy="true" aria-label="正在
  - `web/src/modules/employees/EmployeesModulePage.tsx:1862` <div key={i} className="emp-skeleton animate-pulse" />
- empty:
  - `web/src/modules/employees/EmployeesModulePage.tsx:1369` state.phase === "ready" || state.phase === "empty"
  - `web/src/modules/employees/EmployeesModulePage.tsx:1691` state.phase === "ready" || state.phase === "empty"
  - `web/src/modules/employees/EmployeesModulePage.tsx:1906` {state.phase === "empty" ? (
- error:
  - `web/src/modules/employees/EmployeesModulePage.tsx:1884` {state.phase === "error" ? (
- denied:
  - `web/src/modules/employees/EmployeesBatchDrawer.tsx:169` readOnly
  - `web/src/modules/employees/CreateEmployeeModal.tsx:20` *   校验失败仅记 denied 审计，键未消耗）⇒ 同一轮编辑复用同键重试安全；
  - `web/src/modules/employees/CreateEmployeeModal.tsx:94` onBudgetExhausted: "denied_with_notification",
  - `web/src/modules/employees/CreateEmployeeModal.tsx:593` : status === 403
  - `web/src/modules/employees/EmployeesModulePage.tsx:43` /** PE-08①：编辑保存的写口现实（PATCH 405 console.read_only，现网实测 2026-11-24）——
  - `web/src/modules/employees/EmployeesModulePage.tsx:46` "写接口未接入（等 T-PE-D，PATCH 现 405 console.read_only）";

### `evidence`
- loading:
  - `web/src/modules/evidence/EvidenceModulePage.tsx:246` <Button size="sm" outlined onClick={retry} data-testid="ev5-refresh" aria-busy={phase === 
  - `web/src/modules/evidence/EvidenceModulePage.tsx:247` <RefreshCw className={phase === 'loading' ? 'mr-1 size-4 animate-spin' : 'mr-1 size-4'} />
  - `web/src/modules/evidence/EvidenceModulePage.tsx:287` {phase === 'loading' ? (
  - `web/src/modules/evidence/EvidenceModulePage.tsx:293` <div className="h-3 w-2/3 rounded ev5-skeleton" />
  - `web/src/modules/evidence/EvidenceModulePage.tsx:294` <div className="h-3 w-1/2 rounded ev5-skeleton" />
- empty:
  - `web/src/modules/evidence/EvidenceModulePage.tsx:298` {phase === 'empty' ? (
- error:
  - `web/src/modules/evidence/EvidenceModulePage.tsx:313` {phase === 'error' ? (
- denied:
  - `web/src/modules/evidence/EvidenceModulePage.tsx:37` type Phase = 'checking' | 'loading' | 'ready' | 'empty' | 'error' | 'denied' | 'login';
  - `web/src/modules/evidence/EvidenceModulePage.tsx:211` // 403 and 404 are one answer: the pane must not say which.
  - `web/src/modules/evidence/EvidenceModulePage.tsx:212` if (status === 403 || status === 404) {
  - `web/src/modules/evidence/EvidenceModulePage.tsx:213` setPhase('denied');
  - `web/src/modules/evidence/EvidenceModulePage.tsx:329` {phase === 'denied' ? (
  - `web/src/modules/evidence/EvidenceModulePage.tsx:330` <StateBlock testId="ev5-denied">

### `health`
- loading:
  - `web/src/modules/health/SystemHealthSurface.tsx:318` : state.k === "loading"
  - `web/src/modules/health/SystemHealthSurface.tsx:325` state.k === "loading" ? "正在读取服务健康清单，计数尚未取数。"
  - `web/src/modules/health/SystemHealthSurface.tsx:440` data-state={state.k === "loading" ? "loading" : linkedRow ? "target" : "missing"}
  - `web/src/modules/health/SystemHealthSurface.tsx:442` {state.k === "loading" ? (
  - `web/src/modules/health/SystemHealthSurface.tsx:480` {state.k === "loading" ? (
  - `web/src/modules/health/SystemHealthSurface.tsx:481` <div data-testid="sys3-loading" aria-busy="true">
- empty:
  - `web/src/modules/health/SystemHealthSurface.tsx:320` : state.k === "empty"
  - `web/src/modules/health/SystemHealthSurface.tsx:329` : state.k === "empty" ? "健康接口返回了空清单，计数为 0；这不等于所有服务正常。"
  - `web/src/modules/health/SystemHealthSurface.tsx:336` count: state.k === "ready" || state.k === "empty"
  - `web/src/modules/health/SystemHealthSurface.tsx:349` : state.k === "empty" ? `健康接口返回了空清单，无法定位「${svc ?? ""}」。`
  - `web/src/modules/health/SystemHealthSurface.tsx:510` ) : state.k === "empty" ? (
  - `web/src/modules/health/HealthPage.tsx:155` const hadData = state.k === "ready" || state.k === "empty";
- error:
  - `web/src/modules/health/SystemHealthSurface.tsx:326` : state.k === "gap" ? `读口未接入：${state.message}`
  - `web/src/modules/health/SystemHealthSurface.tsx:328` : state.k === "error" ? `${failureCopy("read_failed").headline}（${state.message}）`
  - `web/src/modules/health/SystemHealthSurface.tsx:346` state.k === "gap" ? `健康读口未接入，无法把「${svc ?? ""}」定位到服务行。`
  - `web/src/modules/health/SystemHealthSurface.tsx:348` : state.k === "error" ? `${failureCopy("read_failed").headline}无法定位「${svc ?? ""}」。`
  - `web/src/modules/health/SystemHealthSurface.tsx:484` ) : state.k === "gap" ? (
  - `web/src/modules/health/SystemHealthSurface.tsx:498` ) : state.k === "error" ? (
- denied:
  - `web/src/modules/health/SystemHealthSurface.tsx:298` else if (info.status === 403 || info.status === 404) setState({ k: "gap", message: info.te
  - `web/src/modules/health/SystemHealthSurface.tsx:487` kind="denied"
  - `web/src/modules/health/SystemHealthSurface.tsx:639` readOnly
  - `web/src/modules/health/SourceMatrix.tsx:218` readOnly
  - `web/src/modules/health/SourceMatrix.tsx:228` readOnly
  - `web/src/modules/health/SystemStatePanel.tsx:11` export type SystemStateKind = "loading" | "empty" | "empty-filter" | "error" | "denied";

### `identity`
- loading:
  - `web/src/modules/identity/IdentityDepartmentsPage.tsx:197` {phase === "loading" ? (
  - `web/src/modules/identity/IdentityDepartmentsPage.tsx:198` <div className="id-skeleton" aria-busy="true" aria-label="读取中">
  - `web/src/modules/identity/bits.tsx:5` * 形制取自骨架 console-v4-skeleton.html `section[data-mod="identity"]`：页头只有
  - `web/src/modules/identity/IdentityPeoplePage.tsx:279` {phase === "loading" ? (
  - `web/src/modules/identity/IdentityPeoplePage.tsx:280` <div className="id-skeleton" aria-busy="true" aria-label="读取中">
  - `web/src/modules/identity/IdentityPeoplePage.tsx:608` recent.phase === "loading"
- empty: —（本模块未见该类锚点）
- error:
  - `web/src/modules/identity/IdentityDepartmentsPage.tsx:202` ) : phase === "error" ? (
  - `web/src/modules/identity/IdentityPeoplePage.tsx:285` ) : phase === "error" ? (
  - `web/src/modules/identity/IdentityPeoplePage.tsx:610` : recent.phase === "error"
  - `web/src/modules/identity/IdentityPeoplePage.tsx:621` ) : recent.phase === "error" ? (
  - `web/src/modules/identity/IdentityRolesPage.tsx:234` ) : phase === "error" ? (
- denied:
  - `web/src/modules/identity/IdentityDepartmentsPage.tsx:92` const { phase, data, message, denied, requestId, reload } = useIdentity();
  - `web/src/modules/identity/IdentityDepartmentsPage.tsx:203` <div className="id-block" role={denied ? "status" : "alert"} data-testid="identity-departm
  - `web/src/modules/identity/IdentityDepartmentsPage.tsx:204` <b>{denied ? "无权查看" : "读不到成员台账"}</b>
  - `web/src/modules/identity/IdentityDepartmentsPage.tsx:206` {denied ? null : (
  - `web/src/modules/identity/IdentityPeoplePage.tsx:77` /** 「最近管理员操作」卡自己的三种腿：读取中 / 读到行 / 读不到（403 与其它分开说）。 */
  - `web/src/modules/identity/IdentityPeoplePage.tsx:81` | { phase: "error"; denied: boolean; message: string; requestId: string | null };

### `knowledge`
- loading:
  - `web/src/modules/knowledge/KnowledgeModulePage.tsx:224` * read (a keyword change, a retry, a refresh) shows the skeleton until its own
  - `web/src/modules/knowledge/KnowledgeModulePage.tsx:262` function Skeleton({ testid }: { testid: string }): ReactNode {
  - `web/src/modules/knowledge/KnowledgeModulePage.tsx:264` <div className="knw5-skeleton" data-testid={testid} aria-busy="true" aria-label="加载中">
  - `web/src/modules/knowledge/KnowledgeModulePage.tsx:505` <Skeleton testid={`${testid}-loading`} />
  - `web/src/modules/knowledge/KnowledgeModulePage.tsx:552` {/* 设计车道 ④：错态铺本面自己的占位条（knw5-skeleton，无可见文字）。 */}
  - `web/src/modules/knowledge/KnowledgeModulePage.tsx:553` <div className="knw5-skeleton" aria-hidden="true">
- empty: —（本模块未见该类锚点）
- error: —（本模块未见该类锚点）
- denied:
  - `web/src/modules/knowledge/KnowledgeSpaceBlocks.tsx:14` //   · 没有权限 — 403：写「没有权限」，不说成缺读口；
  - `web/src/modules/knowledge/KnowledgeSpaceBlocks.tsx:40` | { kind: "denied"; reason: string }
  - `web/src/modules/knowledge/KnowledgeSpaceBlocks.tsx:50` denied: "没有权限",
  - `web/src/modules/knowledge/KnowledgeSpaceBlocks.tsx:55` /** 台账一行 → 块位状态。403=没有权限，404=缺读口，二者不互相冒充；原文只进 title。 */
  - `web/src/modules/knowledge/KnowledgeSpaceBlocks.tsx:70` case "denied":
  - `web/src/modules/knowledge/KnowledgeSpaceBlocks.tsx:72` kind: "denied",

### `learning`
- loading:
  - `web/src/modules/learning/LearningModulePage.tsx:133` if (phase === "loading") {
  - `web/src/modules/learning/LearningModulePage.tsx:135` <div className="flex min-w-0 flex-col gap-2 px-4 py-4" data-testid="edlearn-loading" aria-
  - `web/src/modules/learning/LearningModulePage.tsx:254` disabled={phase === "loading"}
  - `web/src/modules/learning/LearningModulePage.tsx:258` {phase === "loading" ? (
  - `web/src/modules/learning/LearningModulePage.tsx:267` {phase === "loading"
- empty:
  - `web/src/modules/learning/LearningModulePage.tsx:171` if (phase === "empty") {
  - `web/src/modules/learning/LearningModulePage.tsx:271` : phase === "empty"
  - `web/src/modules/learning/LearningModulePage.tsx:278` {phase === "ready" || phase === "empty" ? (
- error:
  - `web/src/modules/learning/LearningModulePage.tsx:142` if (phase === "error") {
- denied: —（本模块未见该类锚点）

### `matrix`
- loading:
  - `web/src/modules/matrix/MatrixModulePage.tsx:74` if (read.k === "loading") return "读取中";
  - `web/src/modules/matrix/MatrixModulePage.tsx:201` const peopleLoading = ports.matrix.k === "loading" && ports.roster.k === "loading";
  - `web/src/modules/matrix/MatrixModulePage.tsx:349` <div className="mtx-skeleton" aria-busy="true" aria-label="读取中" data-testid="mtx-loading">
  - `web/src/modules/matrix/MatrixModulePage.tsx:466` {view.kindRead.k === "loading" ? (
  - `web/src/modules/matrix/MatrixModulePage.tsx:467` <div className="mtx-skeleton" aria-busy="true" aria-label="读取中" data-testid="mtx-res-loadi
- empty:
  - `web/src/modules/matrix/MatrixModulePage.tsx:67` return read.k === "ready" || read.k === "empty" || read.k === "missing" ? read.asOf : null
  - `web/src/modules/matrix/MatrixModulePage.tsx:73` if (read.k === "empty") return "0";
  - `web/src/modules/matrix/MatrixModulePage.tsx:150` if (view.kindRead.k === "empty") {
- error:
  - `web/src/modules/matrix/MatrixModulePage.tsx:164` if (view.kindRead.k === "error") {
  - `web/src/modules/matrix/MatrixModulePage.tsx:181` if (ports.matrix.k === "error" || ports.roster.k === "error") {
- denied: —（本模块未见该类锚点）

### `metrics`
- loading:
  - `web/src/modules/metrics/MetricsModulePage.tsx:408` aria-busy={busy || undefined}
  - `web/src/modules/metrics/MetricsModulePage.tsx:2274` aria-busy={refreshBusy}
  - `web/src/modules/metrics/MetricsModulePage.tsx:2332` <div className="met5-skeleton h-5 w-36" />
  - `web/src/modules/metrics/MetricsModulePage.tsx:2333` <div className="met5-skeleton h-4 w-64" />
  - `web/src/modules/metrics/MetricsModulePage.tsx:2334` <div className="met5-skeleton h-28 w-full" />
  - `web/src/modules/metrics/MetricsModulePage.tsx:2806` <div className="met5-skeleton h-4 w-40" />
- empty: —（本模块未见该类锚点）
- error: —（本模块未见该类锚点）
- denied:
  - `web/src/modules/metrics/MetricsModulePage.tsx:142` type Forced = 'loading' | 'empty' | 'error' | 'denied';
  - `web/src/modules/metrics/MetricsModulePage.tsx:173` return raw === 'loading' || raw === 'empty' || raw === 'error' || raw === 'denied' ? raw :
  - `web/src/modules/metrics/MetricsModulePage.tsx:289` /** 403 and 404 share one sentence: the page never says whether a source
  - `web/src/modules/metrics/MetricsModulePage.tsx:294` if (status === 403 || status === 404) {
  - `web/src/modules/metrics/MetricsModulePage.tsx:296` reason: failureCopy('forbidden').headline,
  - `web/src/modules/metrics/MetricsModulePage.tsx:335` if (error.status === 403) return failureCopy('forbidden', { subject: '运行活动' }).headline;

### `models`
- loading:
  - `web/src/modules/models/ModelsModulePage.tsx:250` <Button size="sm" outlined onClick={retry} data-testid="mdl4-refresh" disabled={phase === 
  - `web/src/modules/models/ModelsModulePage.tsx:262` {phase === 'loading' ? (
  - `web/src/modules/models/ModelsModulePage.tsx:264` <CardContent className="space-y-2 p-4" data-testid="mdl4-loading" aria-busy="true">
- empty:
  - `web/src/modules/models/ModelsModulePage.tsx:86` isEmpty: (value: T) => boolean,
  - `web/src/modules/models/ModelsModulePage.tsx:91` return { phase: isEmpty(data) ? 'empty' : 'ready', data, requestId: null, message: null };
  - `web/src/modules/models/ModelsModulePage.tsx:106` if (sources.every((source) => source.phase === 'empty')) return 'empty';
  - `web/src/modules/models/ModelsModulePage.tsx:273` {phase === 'empty' ? (
  - `web/src/modules/models/ModelsModulePage.tsx:346` ) : catalog?.phase === 'empty' ? (
  - `web/src/modules/models/ModelsModulePage.tsx:418` ) : prices?.phase === 'empty' ? (
- error:
  - `web/src/modules/models/ModelsModulePage.tsx:104` if (sources.every((source) => source.phase === 'error')) return 'error';
  - `web/src/modules/models/ModelsModulePage.tsx:300` {phase === 'error' ? (
- denied:
  - `web/src/modules/models/ModelsModulePage.tsx:38` type PagePhase = 'loading' | 'ready' | 'empty' | 'error' | 'denied';
  - `web/src/modules/models/ModelsModulePage.tsx:39` type SourcePhase = 'ready' | 'empty' | 'unavailable' | 'denied' | 'error';
  - `web/src/modules/models/ModelsModulePage.tsx:57` const FORCED = new Set<PagePhase>(['loading', 'empty', 'error', 'denied']);
  - `web/src/modules/models/ModelsModulePage.tsx:97` if (status === 403 || status === 404) return { phase: 'unavailable', data: null, requestId
  - `web/src/modules/models/ModelsModulePage.tsx:98` if (status === 401) return { phase: 'denied', data: null, requestId, message };
  - `web/src/modules/models/ModelsModulePage.tsx:105` if (sources.every((source) => source.phase === 'denied')) return 'denied';

### `org`
- loading:
  - `web/src/modules/org/DeptFacts.tsx:125` {roster.phase === "loading" ? (
  - `web/src/modules/org/DeptFacts.tsx:126` <div className="space-y-2" data-testid="org5-facts-loading" aria-busy="true">
  - `web/src/modules/org/OrgModulePage.tsx:669` <section className="org5-skeleton" data-testid="org5-loading" aria-label="正在加载组织架构">
  - `web/src/modules/org/OrgModulePage.tsx:671` <div key={i} className="org5-skeleton-row" />
  - `web/src/modules/org/OrgModulePage.tsx:729` if (org.phase === "loading") {
  - `web/src/modules/org/OrgModulePage.tsx:731` <section className="org5-skeleton" data-testid="org5-loading" aria-label="正在加载组织架构">
- empty:
  - `web/src/modules/org/OrgModulePage.tsx:778` if (org.phase === "empty") {
- error:
  - `web/src/modules/org/OrgModulePage.tsx:765` if (org.phase === "error") {
- denied:
  - `web/src/modules/org/OrgModulePage.tsx:258` if (api?.status === 403) {
  - `web/src/modules/org/OrgModulePage.tsx:527` type Forced = "loading" | "empty" | "error" | "denied";
  - `web/src/modules/org/OrgModulePage.tsx:547` return value === "loading" || value === "empty" || value === "error" || value === "denied"
  - `web/src/modules/org/OrgModulePage.tsx:706` // PE-07：denied 独立腿——话术逐字抄 EmployeesPage.tsx:625-655 标杆（403/404
  - `web/src/modules/org/OrgModulePage.tsx:707` // 整页口径），屏上永不出现「未接入」；GAP-02 只属于活体 403/404 的未接入腿
  - `web/src/modules/org/OrgModulePage.tsx:709` if (forced === "denied") {

### `overview`
- loading:
  - `web/src/modules/overview/OverviewPage.tsx:156` const anyLoading = coreStates.some((state) => state.k === 'loading');
  - `web/src/modules/overview/OverviewPage.tsx:161` (data.readiness !== undefined && data.readiness.k === 'loading') ||
  - `web/src/modules/overview/OverviewPage.tsx:162` (probe !== undefined && probe.k === 'loading') ||
  - `web/src/modules/overview/OverviewPage.tsx:163` (health !== undefined && health.k === 'loading') ||
  - `web/src/modules/overview/OverviewPage.tsx:164` (summary !== undefined && summary.k === 'loading') ||
  - `web/src/modules/overview/OverviewPage.tsx:165` (dayStats !== undefined && dayStats.k === 'loading');
- empty: —（本模块未见该类锚点）
- error:
  - `web/src/modules/overview/OverviewPage.tsx:155` const allError = coreStates.every((state) => state.k === 'error');
  - `web/src/modules/overview/OverviewPage.tsx:166` const firstError = coreStates.find((state) => state.k === 'error');
  - `web/src/modules/overview/OverviewPage.tsx:183` : probeState.k === 'error'
  - `web/src/modules/overview/OverviewPage.tsx:524` issues={probeState.k === 'error' ? [{ label: '服务探针', state: probeState as Loadable<unknown
  - `web/src/modules/overview/OverviewPage_sections.tsx:914` ...(matrix.k === 'error'
  - `web/src/modules/overview/OverviewPage_sections.tsx:1205` : source.k === 'error'
- denied:
  - `web/src/modules/overview/OverviewPage.tsx:305` // 批 11：整页失败要分「读不到」与「没权限」。403/404 合并句（反枚举，不泄露资源是否存在）
  - `web/src/modules/overview/OverviewPage.tsx:306` // 取自 failureCopy('forbidden')：重试 403 不会有第二个结果，所以这一支不给重试按钮。
  - `web/src/modules/overview/OverviewPage.tsx:307` const denied = firstError?.status === 403 || firstError?.status === 404;
  - `web/src/modules/overview/OverviewPage.tsx:314` <b>{denied ? failureCopy('forbidden', { subject: '总览里的这组数据' }).headline : '总览没能读出来'}</b>
  - `web/src/modules/overview/OverviewPage.tsx:316` <p>{denied ? '重试不会改变这个结果：请换用有查看权限的账号，或让管理员补齐对应的读口。' : '这次聚合的所有来源都没有返回数据，页面没有编造任何数字。'}</p>
  - `web/src/modules/overview/OverviewPage.tsx:319` {denied ? null : (

### `people`
- loading:
  - `web/src/modules/people/PeopleModulePage.tsx:615` <Button size="sm" outlined onClick={() => setReload((n) => n + 1)} aria-busy={people.phase
  - `web/src/modules/people/PeopleModulePage.tsx:622` {people.phase === "loading" ? (
  - `web/src/modules/people/PeopleModulePage.tsx:623` <section data-testid="ppl5-loading" className="flex flex-col gap-2 rounded-lg border borde
  - `web/src/modules/people/EmployeeDetailPanel.tsx:679` state.phase === "loading" || state.phase === "idle" ? (
- empty:
  - `web/src/modules/people/PeopleModulePage.tsx:591` {(people.phase === "ready" || (people.phase === "empty" && debounced !== "")) &&
  - `web/src/modules/people/PeopleModulePage.tsx:600` {people.phase === "ready" || people.phase === "empty" ? (
  - `web/src/modules/people/PeopleModulePage.tsx:685` {people.phase === "empty" && debounced !== "" ? (
  - `web/src/modules/people/PeopleModulePage.tsx:700` {people.phase === "empty" && debounced === "" ? (
- error:
  - `web/src/modules/people/PeopleModulePage.tsx:21` * (ErrorStateBlock, L625-655).
  - `web/src/modules/people/PeopleModulePage.tsx:49` * denied 腿话术：逐字抄 EmployeesPage.tsx ErrorStateBlock 的 403/404 整页标杆
  - `web/src/modules/people/PeopleModulePage.tsx:666` {people.phase === "error" ? (
- denied:
  - `web/src/modules/people/PeopleModulePage.tsx:7` * neutral 未接入 body for 403 and 404 when both are unavailable, with GAP-02
  - `web/src/modules/people/PeopleModulePage.tsx:17` * PE-07: `?state=loading|empty|error|denied` forces honest preview legs without
  - `web/src/modules/people/PeopleModulePage.tsx:18` * any fetch. 未接入 (GAP-02) and 无权限 are two exclusive legs: the denied
  - `web/src/modules/people/PeopleModulePage.tsx:20` * denied body copies the benchmark sentence from `EmployeesPage.tsx`
  - `web/src/modules/people/PeopleModulePage.tsx:49` * denied 腿话术：逐字抄 EmployeesPage.tsx ErrorStateBlock 的 403/404 整页标杆
  - `web/src/modules/people/PeopleModulePage.tsx:219` type RosterPhase = "loading" | "ready" | "empty" | "unavailable" | "denied" | "error";

### `runs`
- loading:
  - `web/src/modules/runs/states.tsx:147` <div className="flex min-w-0 flex-col gap-2" data-testid="run5-loading" aria-busy="true" {
  - `web/src/modules/runs/RunsModulePage.tsx:7` *   loading  a skeleton, not a list of zero
  - `web/src/modules/runs/RunsModulePage.tsx:1065` aria-busy={busy}
  - `web/src/modules/runs/RunsModulePage.tsx:1269` {stats.phase === "loading" ? (
  - `web/src/modules/runs/RunsModulePage.tsx:1748` phase === "loading"
  - `web/src/modules/runs/RunsModulePage.tsx:1845` disabled={phase === "loading" || isForced}
- empty:
  - `web/src/modules/runs/RunsModulePage.tsx:1730` const countsKnown = phase === "ready" || phase === "empty";
  - `web/src/modules/runs/RunsModulePage.tsx:1754` : phase === "empty"
  - `web/src/modules/runs/RunsModulePage.tsx:2001` {phase === "empty" ? (
  - `web/src/modules/runs/RunsModulePage.tsx:2076` {phase === "empty" ? (
  - `web/src/modules/runs/RunsModulePage.tsx:2308` {forced === null && (phase === "ready" || phase === "empty") ? <RunNotes /> : null}
- error:
  - `web/src/modules/runs/RunsModulePage.tsx:1752` : phase === "error"
  - `web/src/modules/runs/RunsModulePage.tsx:2027` {phase === "error" ? (
  - `web/src/modules/runs/RunsModulePage.tsx:2097` {detail.k === "error" ? (
- denied:
  - `web/src/modules/runs/states.tsx:6` * The denied body is ONE body: 403 and 404 arrive with different raw answers
  - `web/src/modules/runs/states.tsx:277` * 403 and 404 both land here and read byte-for-byte the same: the pane takes
  - `web/src/modules/runs/states.tsx:284` testId = "run5-denied",
  - `web/src/modules/runs/states.tsx:295` <span hidden data-testid="run-state-denied" data-phase="denied" />
  - `web/src/modules/runs/RunsModulePage.tsx:15` *   denied   403 and 404 draw ONE identical body: no code word, no route,
  - `web/src/modules/runs/RunsModulePage.tsx:25` * error/denied panels rather than on sample rows.

### `security`
- loading:
  - `web/src/modules/security/SecurityModulePage.tsx:79` if (state.phase === "loading") return <p className="sec5-note" data-testid="sec5-risk-load
  - `web/src/modules/security/SecurityModulePage.tsx:180` <Button size="sm" outlined onClick={reload} disabled={view.phase === "loading"} data-testi
  - `web/src/modules/security/SecurityModulePage.tsx:185` {view.phase === "loading" ? (
  - `web/src/modules/security/SecurityModulePage.tsx:186` <Card><CardContent className="sec5-card" data-testid="sec5-loading" aria-busy="true">
- empty:
  - `web/src/modules/security/SecurityModulePage.tsx:98` if (state.phase === "empty") {
  - `web/src/modules/security/SecurityModulePage.tsx:190` ) : view.phase === "empty" ? (
- error:
  - `web/src/modules/security/SecurityModulePage.tsx:89` if (state.phase === "error") {
  - `web/src/modules/security/SecurityModulePage.tsx:198` ) : view.phase === "error" ? (
- denied:
  - `web/src/modules/security/SecurityModulePage.tsx:155` if (api?.status === 403 || api?.status === 404) setConfig({ phase: "gap", requestId: api.r

### `sessions`
- loading:
  - `web/src/modules/sessions/SessionsList.tsx:230` if (state.phase === "loading") {
  - `web/src/modules/sessions/SessionsList.tsx:339` aria-busy={loadingMore}
  - `web/src/modules/sessions/SessionsList.tsx:395` {detail.phase === "loading" ? (
- empty:
  - `web/src/modules/sessions/SessionsList.tsx:275` if (state.phase === "empty") {
- error:
  - `web/src/modules/sessions/SessionsList.tsx:400` {detail.phase === "error" ? (
- denied:
  - `web/src/modules/sessions/SessionsList.tsx:7` * 3. 空态与失败态分离；401/403/404/501 各有诚实文案，**任何状态都不渲染样例行**。
  - `web/src/modules/sessions/SessionsList.tsx:35` type ListPhase = "loading" | "ready" | "empty" | "error" | "unwired" | "login" | "denied";
  - `web/src/modules/sessions/SessionsList.tsx:69` if (error.status === 403) {
  - `web/src/modules/sessions/SessionsList.tsx:70` return { phase: "denied", message: "没有查看该员工会话的权限；请联系管理员开通。", requestId };
  - `web/src/modules/sessions/SessionsList.tsx:242` denied: "没有权限",

### `settings`
- loading:
  - `web/src/modules/settings/SettingsPage.tsx:355` (runtimeView.phase === "loading" || sourcesView.phase === "loading" ? "读取中…" : "未读到");
- empty: —（本模块未见该类锚点）
- error: —（本模块未见该类锚点）
- denied:
  - `web/src/modules/settings/SettingsPage.tsx:136` readOnly

### `skills`
- loading:
  - `web/src/modules/skills/SkillsPage.tsx:264` loading: page.k === "loading",
  - `web/src/modules/skills/SkillsPage.tsx:365` source: page.k === "loading" ? "loading" : "missing",
  - `web/src/modules/skills/SkillsPage.tsx:415` <Button size="sm" outlined onClick={retry} disabled={page.k === "loading"} data-testid="sk
  - `web/src/modules/skills/SkillsPage.tsx:423` {page.k === "loading" ? (
  - `web/src/modules/skills/SkillsPage.tsx:424` <Card className="capF-state"><CardContent className="space-y-3 p-4" data-testid="skl4-load
  - `web/src/modules/skills/SkillsPage.tsx:426` {[1, 2, 3, 4].map((item) => <div key={item} className="skl4-skeleton" />)}
- empty:
  - `web/src/modules/skills/SkillsPage.tsx:273` const rowMissing = Boolean(linkTarget && (page.k === "ready" || page.k === "empty") && !li
  - `web/src/modules/skills/SkillsPage.tsx:359` if (page.k === "empty") {
  - `web/src/modules/skills/SkillsPage.tsx:380` if (page.k === "ready" || page.k === "empty") setOpenSkill(null);
  - `web/src/modules/skills/SkillsPage.tsx:431` {page.k === "empty" ? (
- error:
  - `web/src/modules/skills/SkillsPage.tsx:265` unavailableReason: page.k === "error" ? page.message : null,
  - `web/src/modules/skills/SkillsPage.tsx:331` const unavailable = page.k === "error" && (page.status === 403 || page.status === 404);
  - `web/src/modules/skills/SkillsPage.tsx:332` const capState = page.k === "error" ? (unavailable ? "unavailable" : "error") : page.k;
  - `web/src/modules/skills/SkillsPage.tsx:334` page.k === "error"
  - `web/src/modules/skills/SkillsPage.tsx:341` reason: page.k === "error" ? page.message : null,
  - `web/src/modules/skills/SkillsPage.tsx:342` requestId: page.k === "error" ? page.requestId : null,
- denied:
  - `web/src/modules/skills/SkillsPage.tsx:64` if (error.status === 403 || error.status === 404) {
  - `web/src/modules/skills/SkillsPage.tsx:224` const gap = error instanceof ApiError && (error.status === 403 || error.status === 404) ? 
  - `web/src/modules/skills/SkillsPage.tsx:331` const unavailable = page.k === "error" && (page.status === 403 || page.status === 404);
  - `web/src/modules/skills/SkillsPage.tsx:335` ? unavailable ? "denied" : "error"
  - `web/src/modules/skills/SkillsPage.tsx:445` {(page.status === 403 || page.status === 404) ? (
  - `web/src/modules/skills/SkillsPage.tsx:446` <span className="sr-only" data-testid={page.status === 403 ? "cap9-state-denied" : "cap9-s

### `tasks`
- loading:
  - `web/src/modules/tasks/TasksBoardModulePage.tsx:144` function BoardSkeleton() {
  - `web/src/modules/tasks/TasksBoardModulePage.tsx:146` <div className="grid min-w-0 gap-3 md:grid-cols-3" data-testid="tsk4-loading" aria-busy="t
  - `web/src/modules/tasks/TasksBoardModulePage.tsx:243` {state.k === "loading" ? (
  - `web/src/modules/tasks/TasksBoardModulePage.tsx:244` <div className="space-y-2" aria-busy="true">
  - `web/src/modules/tasks/TasksBoardModulePage.tsx:934` const countsUnknown = board.phase === "loading" || board.phase === "error" || board.phase 
  - `web/src/modules/tasks/TasksBoardModulePage.tsx:966` disabled={board.phase === "loading"}
- empty:
  - `web/src/modules/tasks/TasksBoardModulePage.tsx:936` const boardReady = board.phase === "ready" || board.phase === "empty";
  - `web/src/modules/tasks/TasksBoardModulePage.tsx:1259` {!panelActive && board.phase === "empty" ? (
- error:
  - `web/src/modules/tasks/TasksBoardModulePage.tsx:248` ) : state.k === "error" ? (
  - `web/src/modules/tasks/TasksBoardModulePage.tsx:934` const countsUnknown = board.phase === "loading" || board.phase === "error" || board.phase 
  - `web/src/modules/tasks/TasksBoardModulePage.tsx:935` const countsUnreadable = board.phase === "error" || board.phase === "denied";
  - `web/src/modules/tasks/TasksBoardModulePage.tsx:1274` {!panelActive && (board.phase === "error" || board.phase === "denied") ? (
  - `web/src/modules/tasks/TaskCreateForm.tsx:309` {state.k === "error" ? (
- denied:
  - `web/src/modules/tasks/TasksBoardModulePage.tsx:793` if (forced === "denied") {
  - `web/src/modules/tasks/TasksBoardModulePage.tsx:795` phase: "denied",
  - `web/src/modules/tasks/TasksBoardModulePage.tsx:797` status: 403,
  - `web/src/modules/tasks/TasksBoardModulePage.tsx:836` if (forced === "error" || forced === "empty" || forced === "denied") {
  - `web/src/modules/tasks/TasksBoardModulePage.tsx:840` status: forced === "denied" ? 403 : forced === "empty" ? 404 : 502,
  - `web/src/modules/tasks/TasksBoardModulePage.tsx:842` forced === "denied"

### `tenant`
- loading:
  - `web/src/modules/tenant/TenantQuotaPage.tsx:404` <div className="ten4-skeleton" data-testid="ten4-loading">
  - `web/src/modules/tenant/TenantQuotaPage.tsx:461` aria-busy={state.kind === 'loading'}
  - `web/src/modules/tenant/TenantQuotaPage.tsx:475` <div className="ten4-skeleton" data-testid="ten4-loading">
- empty:
  - `web/src/modules/tenant/TenantQuotaPage.tsx:14` import { EmptyBlock } from '@/components/console/EmptyBlock';
  - `web/src/modules/tenant/TenantQuotaPage.tsx:444` <EmptyBlock text="这个账号当前还没有可展示的用量" hint="员工统计与运行统计都没有给出可用的当前用量；缺失的额度不用 0 代替。" testId="ten4
  - `web/src/modules/tenant/TenantQuotaPage.tsx:494` <EmptyBlock text="这个账号当前还没有可展示的用量" hint="员工统计与运行统计都没有给出可用的当前用量；缺失的额度不用 0 代替。" testId="ten4
- error: —（本模块未见该类锚点）
- denied:
  - `web/src/modules/tenant/TenantQuotaPage.tsx:353` (status) => status === 403 || status === 404,

### `tools`
- loading:
  - `web/src/modules/tools/ToolsPage.tsx:466` source: phase === "loading" ? "loading" : "missing",
  - `web/src/modules/tools/ToolsPage.tsx:493` if (phase === "loading") {
  - `web/src/modules/tools/ToolsPage.tsx:495` <div className="capF-state flex min-w-0 flex-col gap-2" data-testid="tol5-loading" aria-bu
  - `web/src/modules/tools/ToolsPage.tsx:676` loading: phase === "loading",
  - `web/src/modules/tools/ToolsPage.tsx:725` disabled={phase === "loading" || forced !== null}
  - `web/src/modules/tools/ToolsPage.tsx:727` prefix={phase === "loading" ? <Spinner className="h-3.5 w-3.5" /> : <RefreshCw className="
- empty:
  - `web/src/modules/tools/ToolsPage.tsx:369` const rowMissing = Boolean(linkTarget && (phase === "ready" || phase === "empty") && !link
  - `web/src/modules/tools/ToolsPage.tsx:373` : phase === "empty"
  - `web/src/modules/tools/ToolsPage.tsx:460` if (phase === "empty") {
  - `web/src/modules/tools/ToolsPage.tsx:481` if (phase === "ready" || phase === "empty") setOpenTool(null);
  - `web/src/modules/tools/ToolsPage.tsx:510` if (phase === "empty") {
  - `web/src/modules/tools/ToolsPage.tsx:746` : phase === "empty"
- error:
  - `web/src/modules/tools/ToolsPage.tsx:388` phase === "denied" || phase === "error"
  - `web/src/modules/tools/ToolsPage.tsx:509` if (phase === "error") return <FailurePanel kind="error" failure={tools.failure} onRetry={
  - `web/src/modules/tools/ToolsPage.tsx:678` phase === "denied" || phase === "login" || phase === "error"
- denied:
  - `web/src/modules/tools/ToolsPage.tsx:229` kind: "error" | "denied" | "login";
  - `web/src/modules/tools/ToolsPage.tsx:233` const denied = kind === "denied";
  - `web/src/modules/tools/ToolsPage.tsx:235` const heading = denied ? "工具读口未接入" : login ? "需要重新登录" : "工具与 MCP 清单没能加载出来";
  - `web/src/modules/tools/ToolsPage.tsx:236` const sentence = denied
  - `web/src/modules/tools/ToolsPage.tsx:244` className={denied ? "capF-state border-border bg-card" : "capF-state border-destructive/40
  - `web/src/modules/tools/ToolsPage.tsx:245` data-testid={denied ? "tol5-denied" : login ? "tol5-login" : "tol5-error"}

### `version`
- loading:
  - `web/src/modules/version/VersionHealthSurface.tsx:60` if (state.k === "loading") {
  - `web/src/modules/version/VersionHealthSurface.tsx:61` return <p className="text-xs text-white/45" data-testid="ver5-health" aria-busy="true">正在读
  - `web/src/modules/version/VersionHealthSurface.tsx:158` const copyTitle = version.k === "loading"
  - `web/src/modules/version/VersionHealthSurface.tsx:215` {version.k === "loading" ? (
  - `web/src/modules/version/VersionHealthSurface.tsx:216` <div className="space-y-2" data-testid="ver5-loading" aria-busy="true">
  - `web/src/modules/version/VersionPage.tsx:190` const upstreamWord = upstream.k === "loading" ? "读取中" : upstream.k === "error" ? "读不到" : u
- empty:
  - `web/src/modules/version/VersionHealthSurface.tsx:160` : version.k === "empty"
  - `web/src/modules/version/VersionHealthSurface.tsx:220` ) : version.k === "empty" ? (
  - `web/src/modules/version/VersionPage.tsx:173` if (pricesRef.current.k === "ready" || pricesRef.current.k === "empty") return;
  - `web/src/modules/version/VersionPage.tsx:306` ) : view.k === "empty" ? (
  - `web/src/modules/version/VersionPage.tsx:371` ) : prices.k === "empty" ? (
- error:
  - `web/src/modules/version/VersionHealthSurface.tsx:162` : version.k === "gap"
  - `web/src/modules/version/VersionHealthSurface.tsx:166` : version.k === "error"
  - `web/src/modules/version/VersionHealthSurface.tsx:225` ) : version.k === "gap" ? (
  - `web/src/modules/version/VersionHealthSurface.tsx:234` ) : version.k === "error" ? (
  - `web/src/modules/version/VersionPage.tsx:190` const upstreamWord = upstream.k === "loading" ? "读取中" : upstream.k === "error" ? "读不到" : u
  - `web/src/modules/version/VersionPage.tsx:247` : upstream.k === "error"
- denied:
  - `web/src/modules/version/VersionHealthSurface.tsx:145` else if (info.status === 403 || info.status === 404) setVersion({ k: "gap", ...failure });
  - `web/src/modules/version/VersionHealthSurface.tsx:208` readOnly
  - `web/src/modules/version/VersionPage.tsx:167` apiError?.status === 403 || apiError?.status === 404
  - `web/src/modules/version/VersionPage.tsx:357` <div className="space-y-2 text-sm" data-testid="ver4-prices-error" role="alert" title={pri

### `workflows`
- loading:
  - `web/src/modules/workflows/WorkflowsModulePage.tsx:307` {phase === "loading" ? (
  - `web/src/modules/workflows/WorkflowsModulePage.tsx:311` aria-busy="true"
  - `web/src/modules/workflows/WorkflowsModulePage.tsx:567` if (phase === "loading") {
  - `web/src/modules/workflows/WorkflowsModulePage.tsx:569` <div className="flex min-w-0 flex-col gap-2 px-4 py-4" data-testid="workflows-loading" ari
  - `web/src/modules/workflows/WorkflowsModulePage.tsx:707` disabled={phase === "loading"}
  - `web/src/modules/workflows/WorkflowsModulePage.tsx:711` {phase === "loading" ? (
- empty:
  - `web/src/modules/workflows/WorkflowsModulePage.tsx:605` if (phase === "empty") {
  - `web/src/modules/workflows/WorkflowsModulePage.tsx:740` : phase === "empty"
- error:
  - `web/src/modules/workflows/WorkflowsModulePage.tsx:316` ) : phase === "error" ? (
  - `web/src/modules/workflows/WorkflowsModulePage.tsx:576` if (phase === "error") {
- denied: —（本模块未见该类锚点）

