# openspec 未完成台账盘点（2026-12-03）

两仓 = `Projects/forks/hermes-agent` + `Projects/bff-v4-serve`。数字全部取自命令输出，正文
`文件:行` 为证据位置。

结论分四档：`打勾`=已实现·只差证据打勾（含「仅剩归档/收口动作」，标 ⓐ）/ `部分` / `未开工` / `转出`=上游不支持·应转出。

## 0. 命令与总量

- `ls openspec/changes/` + `openspec list`：hermes 7 个活跃 change（38 未勾 / 78 任务）；bff 12 个未归档（15 未勾），其中 `l4-hermes-panels`、`l4-console-chat-route-a`、`l2-console-w0-data` 已显示 `✓ Complete` 但未 archive。
- `node scripts/check-scenario-evidence.mjs`（hermes 根）：**52 条 Scenario，36 条无证据**。
- 域侧实时配置实现不在两仓内，在 `Projects/l2-dataplane`（remote `seakoi-agent-os`，`lane/L1-access-mode`）。

## 1. hermes-agent · 逐条（38 未勾）

### console-capabilities-data（2 未勾）

| 行 | 未勾项 | 判定 | 证据 |
|---|---|---|---|
| 67 | 4.2 提案链路接通后台账行数=页面计数的一次往返证据 | 打勾 | 接线已落 `web/src/modules/capabilities/SkillsPane.tsx:209`（`usePort("/api/skill-proposals")`）、`:377` 真零声明；台账 `l2-dataplane/.data/skill_proposals.sqlite3` 现 0 行。缺的是接通后重拍：`docs/_artifacts/capabilities-parity/skills2-1440.txt:1` 仍是接通前「— 个提案」 |
| 71 | 5.1 归档并并入主 specs | 打勾 ⓐ | 仅剩 `openspec archive`，被 4.2 挡 |

### console-connector-ports（10 未勾）

| 行 | 未勾项 | 判定 | 证据 |
|---|---|---|---|
| 18 | 1.1 `GET /api/connectors` 清单读口 | 转出 | 上游 `paths` 728 条含 `connector` 0（`openspec/changes/console-connector-ports/tasks.md:13` 勘查读数）；BFF 全仓 `connectors` 路由 0 命中 |
| 19 | 1.2 清单状态码语义 | 转出 | 同上，无上游可映射 |
| 23 | 2.1 `GET /api/connectors/{id}/ingest` | 转出 | 上游 `sync`∧knowledge/source/channel = 0（tasks.md:13） |
| 24 | 2.2 file_list `status` 派生口径 | 转出 | 唯一沾边面是「空间内文件状态」非「连接器摄入任务」，须产品改叙事（tasks.md:24） |
| 28 | 3.1 `POST …/probe` | 转出 | 上游含 `probe` 路径 0（tasks.md:13） |
| 29 | 3.2 `POST …/sync` | 转出 | 上游只有 file_list 读与 channel add（tasks.md:13） |
| 30 | 3.3 停用/重授权 | 转出 | 上游无此概念；`reauthor/relink` 2 条属部门同步（tasks.md:13） |
| 31 | 3.4 写口通用纪律 | 未开工 | 无写口可挂（`web/src/modules/channels/channels.test.ts:64` 的 `/api/connectors` 是前端兜底探测，BFF 无此路由） |
| 35 | 4.1 两档截图与真值往返 | 转出 | 无真值可拍；`docs/_artifacts/connector-ports/readout-upstream.json` 只有 404 读数 |
| 36 | 4.2 validate + 归档 | 未开工 | 依赖 1.x–3.x 解阻 |

### console-employee-config-write（4 未勾）

| 行 | 未勾项 | 判定 | 证据 |
|---|---|---|---|
| 28 | 3.2 9122 截图：保存前后、底稿起草态、工具组停用后新会话 | 部分 | 保存前后有 `docs/_artifacts/employee-detail/config-edit-verify-1440.png`（12-01）、底稿发布有 `versions-published-1440.png`；工具组停用后新会话无图 |
| 32 | 4.1 停用工具组后开新会话验证 | 部分 | 自述只到配置层：`openspec/changes/console-employee-config-write/tasks.md:31-34`（`platform_toolsets.cli` 去 `web`），运行态未见 |
| 36 | 4.2 保存身份正文后开新会话验证 | 已收口 | SB2 真机 2026-12-10：写口 `PUT /api/profiles/emp-86a81ce8/soul` 200、回读+磁盘 sha 三态一致；新会话自称「没有代号」→「夜莺-7391」→复原后「没有代号」（CLI oneshot 与 api_server 两通道）。见 `openspec/changes/console-employee-config-write/evidence-4.2.md` |
| 43 | 5.2 归档 | 打勾 ⓐ | 被 3.2/4.x 挡 |

### console-employee-soul（1 未勾）

| 行 | 未勾项 | 判定 | 证据 |
|---|---|---|---|
| 31 | 5.2 归档并并入 `employee-persona` | 打勾 ⓐ | 前置证据齐：`openspec/changes/console-employee-soul/evidence-5.1.md`（12-03 09:14 实跑自称「QA2 契约验证 1794894768」） |

### console-release-rollback（7 未勾）

| 行 | 未勾项 | 判定 | 证据 |
|---|---|---|---|
| 9 | 0.1 取得对外上线回滚写口（BLOCKED） | 转出 | 产品已拍板暂不做（tasks.md:14-18）；`docs/contracts/release-surface-observable-fields.md:54` 记「回滚基线不可观察」，`:56` 连带结论 |
| 22 | 1.1 回滚可观察字段入 contracts | 未开工 | 契约只写「不可观察」，无回滚动作字段（同上 :54-63） |
| 23 | 1.2 回滚后读回对照 | 未开工 | 无写口，无读数 |
| 27 | 2.1 发布面回滚入口 | 未开工 | `web/src/modules/approvals/ReleaseSurface.tsx:509-521` 只有「对外上线回滚 / 当前不可回滚」说明，无入口 |
| 28 | 2.2 回滚失败反例验收 | 未开工 | 无入口即无反例可验 |
| 32 | 3.1 validate+evidence | 未开工 | 依赖 0.1 |
| 33 | 3.2 归档（须回执） | 未开工 | 依赖 0.1 |

### console-shell-navigation（2 未勾）

| 行 | 未勾项 | 判定 | 证据 |
|---|---|---|---|
| 28 | 4.1 9122 三脸截图（375/1440） | 未开工 | 实现齐：`web/src/shell/TopBar.tsx:253`（`shell-topbar-back`）、`routes.ts:140`（`ZONE_TITLE`）；`docs/_artifacts/shell-parity/` 全是外壳图，无「列表/工作台/?zone=config」三脸 |
| 33 | 5.1 归档 | 打勾 ⓐ | 被 4.1 挡 |

### employee-live-config（12 未勾）

| 行 | 未勾项 | 判定 | 证据 |
|---|---|---|---|
| 4 | 1.1 `live_config` 存储列 | 打勾 | `l2-dataplane/services/domain/effective_config.py:3`；存量库幂等补列 `services/domain/http_app.py:59-60` |
| 5 | 1.2 版本 ⊕ live 合并 + 三组合单测 | 打勾 | `effective_config.py:48`（`merge_live_config`）；`services/domain/tests/test_live_config.py` |
| 6 | 1.3 PATCH 六字段 + 校验 | 打勾 | `l2-dataplane/services/domain/versions.py:31`（PATCHABLE）、`:73`（`_validate_live_updates`） |
| 7 | 1.4 审计 `employee.live_config_changed` | 打勾 | `versions.py:279`（action=…，只记字段名） |
| 10 | 2.1 BFF 白名单六字段 | 打勾 | `bff-v4-serve/apps/console/field_allowlist.py:26-36` |
| 11 | 2.2 读口透出 `liveConfig`/`overrides` | 打勾 | `bff-v4-serve/apps/console/server.py:1050-1065`；`tests/test_bff_effective_config_live.py` |
| 14 | 3.1 预算可编辑、保存即生效 | 部分 | 12-03 改口径：保存 = 写新版本，非实时层。`web/src/modules/employee-detail/EmployeeDetailModulePage.tsx:2728` 按钮「保存为新版本」，`:602-603` 注释「预算 2026-12-03 起改走写新版本」 |
| 15 | 3.2 知识与范围可编辑（多选分区） | 打勾 | `EmployeeDetailModulePage.tsx:3088`（只带 `knowledgeScopes` 的 PATCH）、`:3145`（覆盖标记） |
| 16 | 3.3 左栏移除「经版本」，恢复「可改」 | 打勾 | `EmployeeDetailModulePage.tsx:605-615` CONFIG_SUBS：budget/knowledge 均 `writable: true`，全文无「经版本」 |
| 17 | 3.4 版本页「固化为新版本」 | 未开工 | `:2893 VersionsSection` 只有「与生效版对比」（`:2951` 附近），无固化按钮 |
| 20 | 4.1 域侧单测与 BFF 测试 | 打勾 | `l2-dataplane/services/domain/tests/test_live_config.py`；`bff-v4-serve/apps/console/tests/test_bff_employee_edits.py:195`（`test_patch_forwards_live_config_fields`） |
| 21 | 4.2 端到端：改预算→不改版本→生效一致 | 未开工 | 无记录；且 3.1 已改口径，端到端剧本本身需重写 |

> 该 change 全部未勾是台账未跟上：域侧 commit `4464c3170a`（live 层）+ `1702f822ab`（jobDescription）已在 `lane/L1-access-mode`。注意 `git ls-remote` 该分支只到 `42872c4f00`，**`1702f822ab` 未推**。

## 2. bff-v4-serve · 逐条（15 未勾）

`git ls-remote origin` 现验：共 113 个 ref；`lane/L2-bisheng-login`、`lane/L2-ov01-baseline`、`lane/L2-run-count-reconcile`、`lane/L4-bff-cookie`、`lane/L5-knowledge-port` **均不在远端**（远端只有 `lane/L5-knowledge`，名字不同），本地亦无这三个 L2 分支。

| change · 行 | 未勾项 | 判定 | 证据 |
|---|---|---|---|
| l2-bisheng-login:20 | 3.3 commit+push+ls-remote | 部分 | 产物在 `openspec/changes/l2-bisheng-login/LOGIN.md`、`evidence.md`；分支不在远端（113 refs 无匹配） |
| l2-ov01-baseline:16 | 2.3 commit+push+ls-remote | 部分 | 产物 `DATA-BASELINE.md`、`evidence.md`；分支不在远端 |
| l2-run-count-reconcile:20 | 3.2 commit+push+ls-remote | 部分 | 产物 `RECONCILE.md`、`evidence.md`；分支不在远端 |
| l4-console-workspace-bind:17 | opsadmin 真机三查询 | 未开工 | 零尝试：`openspec/changes/l4-console-workspace-bind/acceptance.md:2`「PARKED」；凭据源缺失 |
| l4-console-workspace-bind:18 | runId 全量关联数据面 | 转出 | BFF `/api/tasks` 仍 `require_any=("assignee","status")`、passthrough 无 runId：`apps/console/server.py:522-524`；需上游 T3/AP4 契约加参（proposal Impact） |
| l4-console-workspace-bind:23 | 回报总控（进行中） | 部分 | `acceptance.md` 已落验收配方，回报未勾 |
| l5-knowledge-port:33 | 4.1 D5 镜像 ARM64/colima/五服务 | 未开工 | 全仓无 D5 核对产物；tasks.md:42 自述「§4 环境前置全未落地」 |
| l5-knowledge-port:34 | 4.2 适配器实现 + 门禁测试 | 未开工 | `bff-v4-serve/services/knowledge/` 无 bisheng 文件（grep `bisheng` 0 命中） |
| l5-knowledge-port:35 | 4.3 分层口径入文档 | 部分 | 口径只在 `openspec/changes/l5-knowledge-port/design.md:106-112`，`docs/` 内 `适配层绿` 0 命中 |
| l5-knowledge-port:47 | 6.2 占位 reason_code 换正式 | 转出 | 6 个码待参谋发布（tasks.md:47）；本仓无法自决 |
| l7-console-acceptance-check:13 | 段三真实 200（待 L4 token） | 未开工 | `ops/console.sh:725-726` 无 token 即 FAIL；`lane/L4-bff-cookie` 不在远端 |
| l7-console-acceptance-check:14 | 段四截图 + L6/observer 复核 | 部分 | 截图已在 `docs/validation/s10b2-pitch3.png`（62122B，11-19）；无 observer 复核记录 |
| l7-console-acceptance-check:15 | CHECK PASS 后才写拍3通过 | 未开工 | `docs/ops/CONSOLE-CHECK.md:29` 末次自测仍是段三/段四 FAIL |
| l7-feishu-connect:12 | 真消息端到端（等用户第三次 @） | 未开工 | 不是「等用户」而是连不上：`~/.hermes/logs/gateway.log:6746`、末行 13:53:30 `app_id or app_secret is invalid`，WebSocket 每 5s 重连失败；最后入站 2026-11-22 |
| l7-feishu-event-bridge:14 | 群 @ 身份问句入站对账 | 未开工 | 同上；11:46 通知发不出（连接已断），无入站可对账 |

## 3. 无证据 Scenario（36/52）

| change | spec | 条数 | scenario |
|---|---|---:|---|
| console-capabilities-data | specs/capabilities-data/spec.md | 8 | 上游有工具组数据 / 目录含多供应商 / 回包不是预期的目录形制 / 目录随包价目 / 目录无随包价目 / 目录口返回拒绝服务 / MCP 当前没有任何服务器 / 台账未接通（当前状态） |
| console-employee-config-write | specs/employee-config/spec.md | 16 | 有写口的分类 / 无写口的分类 / 档案已存在 / 保存后的生效范围 / 档案尚不存在 / 员工编号无法映射到档案 / 以历史版为底稿 / 撤销底稿 / 底稿发布完成 / 停用某工具组 / 开关失败 / 回包缺标识的行 / 启用一条技能 / 锁定项 / 上游返回空集合 / 读口失败或无法解析 |
| console-release-rollback | specs/release-surface/spec.md | 1 | 回滚一次上线 |
| console-shell-navigation | specs/console-navigation/spec.md | 8 | 进入某员工的配置分区 / 停留在模块列表页 / 从分区点「数字员工」/ 从分区点「员工详情」/ 窄屏下的返回 / 模块页没有多余的返回钮 / 查询串形制的配置分区 / 无法识别的分区取值 |
| employee-live-config | specs/employee-live-config/spec.md | 3 | 调整预算上限 / 调整知识范围 / 主动固化 |

合计 36 条，集中在「同名场景在实现侧有测试但 spec 未挂 Evidence 段」——8+16 两条大头全部出自这一形态（如 `panes.test.tsx`、`topbar.surface.test.ts` 覆盖了对应 branch，缺的是 spec 里补证据引用，不是补实现）。

## 4. 汇总

| change | 未勾 | 打勾 | 部分 | 未开工 | 转出 | 归档前还缺什么 |
|---|---:|---:|---:|---:|---:|---|
| hermes / console-capabilities-data | 2 | 2 | 0 | 0 | 0 | 接通后重拍提案计数往返，再 archive |
| hermes / console-connector-ports | 10 | 0 | 0 | 2 | 8 | 产品在「自建连接器服务 / 员工域承接」拍板，否则整卡转出 |
| hermes / console-employee-config-write | 4 | 1 | 2 | 1 | 0 | 补 9122 三组图 + 两次真新会话观察 |
| hermes / console-employee-soul | 1 | 1 | 0 | 0 | 0 | 直接 archive（证据已齐） |
| hermes / console-release-rollback | 7 | 0 | 0 | 6 | 1 | 等上游「上一生效版本」指针，或接受配置回滚为等价物后重写 |
| hermes / console-shell-navigation | 2 | 1 | 0 | 1 | 0 | 补三脸 ×两档截图 |
| hermes / employee-live-config | 12 | 9 | 1 | 2 | 0 | 预算口径已改「写新版本」——重写 3.1/3.4/4.2 或降为已交付 8 条并拆分 |
| bff / l2-bisheng-login | 1 | 0 | 1 | 0 | 0 | 真推分支（远端无此名） |
| bff / l2-ov01-baseline | 1 | 0 | 1 | 0 | 0 | 真推分支 |
| bff / l2-run-count-reconcile | 1 | 0 | 1 | 0 | 0 | 真推分支 |
| bff / l4-console-workspace-bind | 3 | 0 | 1 | 1 | 1 | PARKED：凭据 + T3/AP4 契约，二者皆外部 |
| bff / l5-knowledge-port | 4 | 0 | 1 | 2 | 1 | §4 环境（ARM64 镜像/colima）+ 真适配器；码表待参谋 |
| bff / l7-console-acceptance-check | 3 | 0 | 1 | 2 | 0 | 真 token（lane/L4-bff-cookie 未落）+ observer 复核截图 |
| bff / l7-feishu-connect | 1 | 0 | 0 | 1 | 0 | 先修 app_id/secret（现连不上），再谈端到端 |
| bff / l7-feishu-event-bridge | 1 | 0 | 0 | 1 | 0 | 同上 |
| **合计** | **53** | **14** | **9** | **19** | **11** | |

## 5. 读账时要注意的三处错位

1. **`employee-live-config` 台账 0/12 与代码相反**：域层在第三个仓 `l2-dataplane`（remote `seakoi-agent-os`），两仓 grep 不到，只看两仓会误判「全未开工」。
2. **12-03 的 P1「配置即版本」推翻了 3.1**：预算已从实时层改回写新版本（`EmployeeDetailModulePage.tsx:2728`），而 change 文本仍要求「保存即生效」。不重写就只能算「部分」。
3. **`✓ Complete` ≠ 已归档**：bff 三个 change 已全勾未 archive；`l2-*` 三条的「未勾」只是 commit/push，产物文件都在 change 目录里。
