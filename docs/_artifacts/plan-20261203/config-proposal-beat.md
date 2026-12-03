# P2 配置提案（employee_config_proposal）— 本拍落盘证据

状态：**已交付（域侧 + BFF 侧），已推送**。UI 提案面为下一格。
仓库：`bff-v4-serve`，分支 `lane/console-task-actions`，远端 tip `5a93ec8f`（回读一致，非 force）。

## 口径（禁双源）

- 提案里的 `payload` 只是**意图**；真值永远由版本链在审批时重算：审批 = 读 base 版本七字段 + 覆盖 payload → 走 `versions._commit_new_version`（E4 同一校验/审批/审计路径，带 `basedOnVersionId`）。
- base 不是当前 head → 409 `employee.proposal_base_version_missing`，不做三方合并。
- 字段级 `diff`（before/after）由**服务端**在投影里算好下发；前端不得自算 diff 冒充服务端结论。
- 提案列表当前**全量返回**（无分页、无 status 过滤）——已知偏差，记在此处，不在 UI 上假装有筛选。

## 提交（三笔，均在远端）

| sha | 内容 |
| --- | --- |
| `8ac6e337` | feat(domain): 配置提案表与提案审批端点（审批走现有版本写口），9 files / +1105 |
| `aa81104d` | feat(bff): 配置提案建/列/详情/批/驳五路由接线写门，域补提案详情 GET(404 不泄露) |
| `5a93ec8f` | feat(domain): 配置提案投影补服务端字段级 diff（before/after） |

## 契约（域侧）

五路由（员工域内子资源，适配 BFF 写代理的 employeeId 定位约束）：

- `POST   /v1/employees/{id}/config-proposals` → **201**，收 `{payload, changeNote, basedOnVersionId}` + `Idempotency-Key`
- `GET    /v1/employees/{id}/config-proposals`
- `GET    /v1/employees/{id}/config-proposals/{pid}`
- `POST   /v1/employees/{id}/config-proposals/{pid}/approve` → 收 `{approvalRef}` + `Idempotency-Key`
- `POST   /v1/employees/{id}/config-proposals/{pid}/reject`

投影字段：`{proposalId, status, payload, diff, changeNote, basedOnVersionId, proposedBy, decidedBy, decidedAt, decisionNote, createdAt, updatedAt, changes}`。
允许提议的字段：jobDescription / knowledgeScopes / skillRefs / grantIds / responsePolicy / memoryScope / budget。
错误码：`employee.proposal_field_not_allowed`(400)、`employee.proposal_not_found`(404，跨租户/跨员工不泄露)、`employee.proposal_not_pending`(409)、`employee.proposal_base_version_missing`(409)。
审计：`employee.config_proposal.created / approved / rejected`；approve 成功行的 `employee_version_ref` 指向新版本。
迁移：`028_employee_config_proposal.sql` + `028b_..._sqlite.sql`，并同步 `services/domain/sqlite_schema.sql`。

## BFF 代理

- 写表：`/api/config-proposals`(POST, required_present=("changes"→现为 payload 形制的必填校验在域侧))、`/api/config-proposal-approve`、`/api/config-proposal-reject`（后两者 `segment_from_body=("proposalId",)`）。
- 只读表：`/api/config-proposals`、`/api/config-proposal`。
- 白名单：`field_allowlist.py` 的 `LOCATOR_FIELDS` 保持 `{employeeId,id}` 最小集，`proposalId` 在两个写 target 显式登记。

## 门禁读数（提交前实测）

- 域：`pytest services/domain/tests -q` → **1222 passed / 57 skipped / 0 failed**（skip 为未设 PG_DSN）。
- 域新件：`pytest services/domain/tests/test_config_proposals_http.py -q` → **14 passed**。
- BFF：`pytest apps/console -q` → **7 failed / 497 passed**，与基线逐条一致（存量红，新红 0）。

## 坑

- `origin` 是 https，`git push origin HEAD` 会因无凭据失败（exit 128）；本仓一律用显式 SSH URL 推并回读 `ls-remote`。
- `git diff A B` 的方向曾误导「丢测试」判断（`-` 行属于 A）；实测 `grep` 树内符号才作数。

## 收口：UI 提案面已由本仓 `02518ddd0d` 交付（2026-12-04）

- 提交 `02518ddd0d feat(employee-detail): 配置变更提案面板（服务端 diff，批准走新版本）`，4 files +1509：`configProposals.ts`（312 行，含 `createConfigProposal`/`buildBudgetProposal`/`fetchProposalDetail`/`readServerDiff`/`proposalReadFailure`）、`ConfigProposalSection.tsx`（806 行）、测试（384 行）、`EmployeeDetailModulePage.tsx` 挂载。已在远端 `lane/hermes-console`（tip `0421372a0a` 与本地一致，无未推送提交）。
- 模块门禁：`npx vitest run src/modules/employee-detail` → **17 files / 275 tests passed**。

### 事故与处置（如实记档）
本夜另起一条 fixer 车道重写同一功能（`configProposals.ts` 214 行 / `ConfigProposalSection.tsx` 360 行，缺“建提案/详情”，属功能回退），提交为 `6347a3de05` 后才发现祖先已有 `02518ddd0d`。**处置：`git reset --hard HEAD~1` 丢弃自己的重写（未推送），保留已交付版**，我新增的 `edw-proposal-*` CSS 一并丢弃。教训：动既有模块前先 `git log -- <file>`，确认是“新建”还是“覆盖已有实现”。

### 门禁读数污染归因（共享工作树）
- `npx tsc --noEmit -p tsconfig.app.json` → exit 2，错在**未跟踪**文件 `src/shell/zz.probe.test.tsx`（`ConsoleTopBarProps` 缺 `collapsed/onToggleCollapse`）与 `src/modules/workflows/workflows.test.tsx`（`rowOf` 未用），非 HEAD 内容。
- `npx vitest run src` → 13 failed files / 20 failed cases（干净基线 11/18）；逐文件 `git ls-files --error-unmatch` 判定，多出的失败全部落在**未跟踪**测试文件（`src/components/ui/*`、`src/modules/approvals/*`、`src/modules/capabilities/*`、`src/modules/metrics/crosspage.time.test.ts`、`src/modules/people/EmployeeDetail.test.tsx`、`src/modules/tools/ToolsPage.test.tsx`），属其它车道在建工作，不删不改。
- 口径：本夜对该仓无源码增量（重写已回退），HEAD 相对干净基线回归为 0；共享树读数不可当回归判据。

### P2 结论
回滚（再发一版）与配置提案（域实体 + 五路由 + 审批走版本写口 + 服务端字段级 diff + BFF 代理 + 控制台提案面）全部在位。下一格转 P3（模型节按 profile 落盘 / 工具组·技能·通信桥写动作经 BFF 写门），或先做一轮“假接·假状态·不可信读数”巡检。

## 下一步


UI 提案面：展示服务端 `diff` 的 before/after；生效语义必须上屏（立即 / 下次新会话 / 重启 / 未知），不得写「已保存·立即生效」。

## 2026-12-04 夜 · 复核发现并修复：提案列表的「假筛选 / 假分页」

**问题（假状态）**：BFF 只读表注释与前端 `proposalListUrl` 都把 `status/limit/cursor` 当域侧语义，但域 `list_proposals` 签名只收 `tenant_id/employee_id`，全量返回。后果：
- 控制台「待审批」筛选会把已批准/已驳回条目一起列出来 —— 屏幕上的状态与筛选标签不符；
- `limit=20` 不生效，「还有更多」永不出现；`cursor` 被静默忽略。

**修复**（bff-v4-serve `lane/console-task-actions` → `099255ce`，已推并回读）：
- `repository.page_config_proposals()`：`created_at DESC, id DESC` keyset，`status` 条件过滤，多取一行判 `has_next`；
- `list_proposals()`：`status ∈ {pending,approved,rejected}`，缺省或 `all` 不过滤；`limit` 1..100 缺省 20；`cursor = <createdAt>|<proposalId>`；坏值 400 `request.invalid_query`（与版本链分页同族）；
- 回包带 `nextCursor`（不透明复合键），BFF 只透传。

**真实 E2E（8101 现网 dev 实例，tenant `t_seakoi_pilot`，QA 员工 `emp_2952...`）**：
| 动作 | 读数 |
|---|---|
| 建提案（basedOn=head v1）→ 批准 | 200，`versionId=empv_FE47...`、`effectiveFrom=2026-12-03T17:22:29.293Z`；版本链 v1→**v2**，`effective-config` 回读新 jobDescription |
| 基于 v1 的过期提案再批准 | 409 `employee.proposal_conflict_base_version`，details.conflicts=[`jobDescription`]；版本数不变（2） |
| 驳回 | 200 `rejected`；版本数不变（2） |
| `?status=pending/approved/rejected` | 分别只回 `prop_24B2F` / `prop_9FF3D` / `prop_50BC2`（修复前四档都回三条） |
| `?limit=2` + `nextCursor` | 第一页 2 条 + cursor；第二页 1 条且无 cursor（不重不漏） |
| `?status=weird`、`?limit=101` | 400 `request.invalid_query` |

**门禁**：`bash scripts/check-python-tests.sh` → 7 目录 failed=7（仅存量 apps/console）/ passed=3192，无新红；域新件 19 passed。
**结论**：P2 提案面从「批准语义真」补到「列表筛选/分页也真」；UI 无需改（它本来就按契约写）。
