# 身份页「最近管理员操作」卡（2026-12-04，夜班 round5）

## 为什么有这张卡

`IdentityPeoplePage` 的 availability 原有一条自述：「最近管理员操作 — 本页还没接这张卡」。
复核发现**读口早就在**：BFF `/api/audit` 已接上游 `GET /v1/audit/events`，登录态可读真事件。
同时 `IdentityRolesPage` 提权卡 note 写「提权记录没有读口」——`/api/audit?action=grant.created`
实测 200，属假缺口。故本拍补真卡 + 校准提权 note。

## 读口事实（2026-12-04 实测，9122 登录态）

| 请求 | 结果 |
|---|---|
| `/agent-api/api/audit?limit=20` | **400 `console.missing_filter`** —— message「at least one of ['runId','taskId','actorId','resourceId','action','from','to'] is required (no unfiltered table scan)」 |
| `/api/audit?from=<ISO>&to=<ISO>&limit=20` | 200，信封 `{events, limit, cursor, hasMore, total?, totalSource?}` |
| `/api/audit?actorId=1` | 200 |
| `/api/audit?action=config.update` | 200，空 rows |
| `/api/identity/roles` | 200（`bisheng:/api/v1/roles`，2 行） |

结论：**读口不接受无过滤全表扫描**，所以「最近 N 条」不能靠 `limit` 单参数拿；
必须带时间窗（或 actor/action 等筛选器）。这决定了卡的语义是**窗口**，不是「全库最近 N 条」。

BFF 侧：`strict_query: True`（未知 query ⇒ 400 `console.unknown_filter`），`passthrough` 含
`runId taskId actorId resourceId action from to limit cursor`，limit 默认 50 / 上限 200；
`_audit_enrich_total` 只在 `nextCursor != null` 时穷举计数（最多 24 页 × 200）并附 `total/totalSource`。

## 卡的口径（用户可见文案即契约）

- 窗口：**最近 7 天**（`RECENT_WINDOW_DAYS=7`），行上限 **8**（`RECENT_ROW_LIMIT=8`）。
- 口径行（`recentWindowNote`）：
  「只取最近 7 天的审计事件：读口 /api/audit 不接受无过滤全表扫描（只带 limit 会回 400），窗口之外的操作不在此列。」
- 空态：「最近 7 天窗口内没有审计事件：这是窗口真为空，不是读不到。」
- 时间列 `title` = 窗口 `from <ISO> · to <ISO>`；单元格 = 北京时间墙钟秒（`beijingSeconds`），
  行 `title` = 原始 `occurredAt` ISO。
- 列：时间 / 操作人 / 动作 / 对象 / 结果（结果用 Pill，tone 来自 `outcomeView`）。
- 对象缺 type 且缺 id ⇒ 「对象未标注」（不落 `—`，People 页测试全局禁 `—`）。
- 失败：`isDenied` ⇒ 「无权查看审计事件。」；其余走 `failureInfo` 的 message +「（最近 7 天窗口）」；
  非列表形状 ⇒ `failureCopy("bad_shape")`。

## 改动清单

- 新建 `web/src/modules/identity/recentAdminActions.ts`（窗口计算 + audit 视图到卡行的映射 + 口径文案）
- 新建 `web/src/modules/identity/recentAdminActions.test.ts`（5 例）
- 改 `web/src/modules/identity/IdentityPeoplePage.tsx`（挂卡、删 availability 的「还没接」条）
- 改 `web/src/modules/identity/IdentityRolesPage.tsx`（提权 note 改为指向 `/api/audit?action=grant.created`）
- 改 `web/src/modules/identity/identity.panes.test.tsx`（h2 6→7、gaps 6→5、`/api/audit` mock、新用例钉窗口与列值）

## 已知映射缺口（已闭合，2026-12-04 09:3x 另一拍）

原状：live 最新事件 action 为 `employee.config_proposal.approved` / `.rejected`，不在审计模块
`LIVE_ACTION_CODES` 白名单内，故卡片上显示**「其他事件」**。放置的是真事件、真时间、真结果，
只是动作名未映射。

闭合方式：不是只看这一张卡，而是把 14 天窗口的 `action` 全量数了一遍
（`audit-action-codes-probe.mjs`：388 事件 / 26 个 distinct 码）。其中 **12 个码**
（config_proposal 三态、`employee.live_config_changed`、`employee.access_mode_changed`、
`employee.access_member_added/removed`、`grant.revoked`、`grant.create.denied`、
`channel.event_ingested`、`task.transitioned`、`recognition.unknown`）在 label 表里没有名字，
另有 `employee.updated` / `approval.denied` 有名字却不在筛选下拉里。全部补进
`ACTION_LABEL` + `LIVE_ACTION_CODES`；`dispatch.event` 仍刻意留白（名字说不出派发了什么，
它也是窗口里最多的一条，154/388）。

复测（同一探针、同一切口）：首行同一事件 `2026-12-03T20:08:18.790Z` 由「其他事件」变为
**「采纳配置变更提案」**，8 行、正文无 `—`。`recognition.unknown` 的口径取自域侧
`guidance: recognition.unknown_sender`（入站发送者没对上员工），故文案写「未识别的消息来源」，
不写成任何“决定”。

## 门禁读数

- `cd web && npx tsc --noEmit -p tsconfig.app.json` ⇒ exit 0
- `npx vitest run src/modules/identity` ⇒ 3 files / 34 tests 全过
- `node_modules/.bin/vite build` ⇒ exit 0；entry `assets/index-DI4Nfgcj.js` 与 9122 首页所引一致
  （产物落 `hermes_cli/web_dist/`，不是 `web/dist`）
- `identity-audit-probe.mjs`（Playwright + 登录态，先证 `/api/employees` 200）：
  卡存在，`8 条`，表头 `时间/操作人/动作/对象/结果`，8 行，首行
  `2026-12-04 04:08:18 | 系统 | 其他事件 | 对象 · EA5C075E | 成功`，正文无 `—`，console error 0
- `web/scripts/assert-375.mjs --only-routes='#/identity' --auth-state=…` ⇒ fail=0 notMeasured=0

探针脚本：`docs/_artifacts/plan-20261203/identity-audit-probe.mjs`（只读，可复跑）。
