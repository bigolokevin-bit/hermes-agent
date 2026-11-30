# 1.3 二十卡组盘点：留摘要轨 / 只在分区页

取证对象：`web/src/modules/employee-detail/EmployeeDetailRail.tsx`（1305 行，`RAIL_CARD_IDS` 20 项，与 20 次 `card(` 调用一一对应；`aside` 上 `aria-label="工作台侧栏 · 20 卡档案信息轨"`、`data-card-count={RAIL_CARD_IDS.length}`）
对照对象：`web/src/modules/employee-detail/EmployeeDetailModulePage.tsx`（4559 行，五个 `ZoneKey`：`workbench | config | tasks | runs | evidence`）
挂载点：`EmployeeDetailWorkbench.tsx` 右栏 `data-testid="ed5-workbench-rail-slot"` → `<ChatSessionsMini />` + `<EmployeeDetailRail />`

## 结论计数

| 归属 | 卡数 | 说明 |
| --- | --- | --- |
| 留在摘要轨（四类摘要） | 4 | 身份 / 预算 / 能力 / 最近运行 —— 与 2.1「只保留四类摘要」一一对应 |
| 只在分区页 | 13 | 分区页已有承载，摘要轨版属重复块，2.1 移除 |
| 暂留摘要轨（分区页缺承载，列为缺口） | 3 | route / talk / soul —— 迁出前须先在 config 页补承载块，落点由 2.1 决定 |

20 = 4 + 13 + 3，与 `RAIL_CARD_IDS.length` 一致（`data-card-count` 自证）。

## 逐卡表

分区页落点用 `zone/section` 表示；`parseShellZone` 的历史别名（`capability→config`、`usage→runs`、`tasklist→tasks`、`approvals|audit→evidence`、`overview|chat→workbench`）已核，故 rail 卡上写的 `?zone=capability|usage|tasklist|audit|approvals|overview` 均可落地。

| # | id | 卡名 | 归属 | 分区页落点 | 核对结果 |
| --- | --- | --- | --- | --- | --- |
| 1 | `id` | 身份与四道门 | 留摘要轨 | — | 四门事件计数（employee.created / lifecycle.transitioned / lifecycle.denied / version.created）是工作台独有的聚合视图，分区页无同一块；四门 chips 由 2.3 承担 |
| 2 | `budget` | 预算 | 留摘要轨 | 另有 config/budget（预算与成本）、runs（成本）承载明细 | 摘要轨保留三行预算（2.4），分区页保留明细与写入 |
| 3 | `cap` | 能力 | 留摘要轨 | 另有 config/capability（能力与技能，含开关 PUT） | 摘要轨只保留覆盖面摘要 |
| 4 | `recentRuns` | 最近运行 | 留摘要轨 | 另有 runs 区（全量运行表） | 摘要轨保留最近几条 + 入口 |
| 5 | `facts` | 基本 | 只在分区页 | config/identity（名称/岗位/部门）、workbench（工号/短码） | 已核：IdentitySection 有 `edcfg-id`；availability 声明「时区 / 语言」无读口 |
| 6 | `comms` | 通信与身份 | 只在分区页 | config/permission（grants 清单）+ `/capabilities?tab=channels` | 已核：PermissionSection 有 `edcfg-perm`；「App ID / 凭据」无读口已声明 |
| 7 | `route` | 模型路由 | **暂留摘要轨（缺口）** | config/model 仅覆盖「模型 / 提供方 / 显示名 / 档案说明」 | 未覆盖：温度、最大输出 token、单次超时、失败重试仍无承载；价目表 `/api/models/pricing` 404 `models.pricing_not_wired`。卡正文本身全 DASH，属真缺读口 |
| 8 | `talk` | 对话与唤起 | **暂留摘要轨（缺口）** | 无承载（只有 evidence/sessions 的会话列表可旁证） | `grep -n "responsePolicy\|loopGuard\|triggers\|onUnknownSender" EmployeeDetailModulePage.tsx` → 0 命中。triggers / mode / loopGuard / fallback 只能在摘要轨看 |
| 9 | `soul` | 提示词性格 | **暂留摘要轨（缺口）** | config/model 的身份正文（SOUL.md，PUT `/api/profiles/<name>/soul`）是**另一个字段** | `jobDescription` 在分区页 0 命中；rail 取的是 `version.jobDescription`（版本岗位说明），与档案 SOUL.md 不同源，不可互换 |
| 10 | `skills` | 技能挂载 | 只在分区页 | config/capability（`edcfg-cap`）+ `/capabilities` | 已核 |
| 11 | `tools` | 工具与 MCP | 只在分区页 | config/tools（`edcfg-tools`，toolsets 开关 PUT） | 已核；卡头已标「读口未接线」，分区页同样为真 0 口径 |
| 12 | `knowledge` | 知识与范围 | 只在分区页 | config/knowledge（`edcfg-spaces`）+ `/knowledge` | 已核；记忆范围（employeeScope/retentionDays）在分区页未见同块 → 摘要轨保留该两行（不移除） |
| 13 | `access` | 访问与预算 | 只在分区页 | config/permission（grants）+ config/budget（日/月/单次三限） | 已核；两处分别承载，分区页合看即为卡 13 全量 |
| 14 | `approval` | 审批策略 | 只在分区页 | evidence/approvals（`ApprovalsZone`）+ `/approvals?status=all` | 已核；前端 requestedBy 匹配口径已写在卡 note（读口忽略该参） |
| 15 | `versions` | 版本链 | 只在分区页 | config/versions（`edcfg-vers`，含版本对比） | 已核；「草稿/待发布」无读口已声明 |
| 16 | `changes` | 最近修改 | 只在分区页 | evidence/audit（`AuditZone`，`/api/audit?resourceId=<emp>&limit=200`）+ config/versions | 已核；审计逐条 + 版本链移除摘要轨重复 |
| 17 | `tasks` | 派给的任务 | 只在分区页 | tasks 区（`TasksZone`） | 已核；摘要轨可留计数一行（2.1 定） |
| 18 | `runs` | 运行记录 | 只在分区页 | runs 区（`RunsZone`，`/api/runs?employeeId=…&limit=100`） | 已核 |
| 19 | `steps` | run 步骤 | 只在分区页（间接） | 分区页 runs 只列运行行，行内链到全局 `/runs?run=<ref>` 详情（含步骤/事件） | 员工分区页**无**内嵌步骤面板；若要内置需另开工量，本拍只记口径 |
| 20 | `events` | 与该员工相关的事件 | 只在分区页（间接） | evidence/audit（事件流）+ 全局 run 详情 | 卡内是 groupRunEvents 聚合（type/count/chars）；分区页无同口径聚合块，audit 为逐条流 |

## 对 2.1 的输入

1. 摘要轨保留：`id` / `budget` / `cap` / `recentRuns` 四卡骨架，各带既有分区入口（`?zone=capability|usage|runs`）——入口已存在，不需新路由。
2. 移除 13 张与分区页重复的全量块（5、6、10、11、12、13、14、15、16、17、18、19、20）。
3. 两张半缺口要写进摘要轨的「缺读口」脚注而不是隐去：`knowledge` 的记忆范围两行（分区页无同块）建议随摘要保留；`steps`/`events` 的聚合视图无分区落点，摘要轨若删须在 2.1 里明写「只在全局运行详情可见」。
4. 三张真缺口（`route`/`talk`/`soul`）在 2.1 前**不得删**，否则字段直接失去上屏位；补承载块属 config 页新工作，不在 1.3 改。
