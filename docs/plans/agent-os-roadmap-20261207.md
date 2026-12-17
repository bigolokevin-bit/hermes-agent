# Agent OS 交付差距与凌晨开发计划

## Steps

- [x] 复核生产版本、原始蓝图和 OpenSpec 台账
- [x] P0 定版并演练 SB2 检查、构建与回退（`systemd/release-sb2.sh` + `RELEASE-ROLLBACK.md`；三条演练：快照/发布/回退 + 构建失败不伤线上，2026-12-08）
- [x] P0 补工具组在新旧会话的生效证据（2026-12-08：配置层 / 工具面 schema 层 / 三渠道真机写入三层证据；「已打开会话仍用旧工具面」是从网关取组路径推出的机制结论，未逐会话观测）
- [x] P0 打通 messaging 栈并真发（2026-12-08：c1 8100 + `channel-pump` + `dispatch-worker` 上线；`POST /v1/channel-messages` 真发到测试群，`status=sent` `attempts=0`）
- [ ] P0 完成产品助理飞书上岗验收（V1 群 @ ≤3 秒回执；需人在群里 @ 一次）
- [ ] P1 闭合权限、知识、任务、审批与运行追溯
- [ ] P1 验收矩阵技能治理、控制台聊天和员工协作
- [ ] P2 评审扩展能力与运维需求

## 生产与源码基线

- SB2 公网根页返回 HTML 200。匿名 `/auth/whoami` 与运营总览数据口返回 JSON 401。用户已确认能登录，本轮未用该用户会话复测登录后总览或其它页面。
- SB2 **11 个单元** enabled+active：`bisheng / c1(8100) / channel-pump / console-bff / dispatch-worker / domain-8101 / gateway / hermes-dashboard / runtime-8103 / task-dispatch / v4-serve`。网关 `/health` 200，Docker 运行 12 个容器。`channel-pump` 与 `dispatch-worker` 已于 2026-12-08 接入，出站开关 `SEAKOI_OUTBOUND_SEND=1` 且已真发一条到测试群。仍 disabled 三个，均不算缺口：`console-beat.timer`（用户要求停节拍器）、`keepalive`（unit 自述「与 systemd Restart 二选一」）、`skill-proposals`（载体在 l2-dataplane，SB2 无此仓）。进程在线与任务执行分别验收。
- SB2 的 Hermes `7d808e1e87`、BFF `c856dc1260`、L7 `49452c2931`、L0 `9b94861f09`、Bisheng `a7bdd7182d`。前端入口 `index-gDOxoxzZ.js` 与磁盘一致。Studio 三条交付分支分别为 `583cbe8931`（Hermes）、`c856dc1260`（BFF）、`49452c2931`（L7），与定向远端读数一致；SB2 的 Hermes 与 Studio 差一笔纯文档提交。Hermes 两个版本间受跟踪差异仅旧计划文档。L0/Bisheng 的远端读取本轮超时，生产 SHA 已直接读取。
- 历史实测已覆盖员工资料与真实总览读数、配置提案审批生成版本与回读、SB2 提案驳回留审计，以及通信桥写回读与审计。Bisheng 启动、控制台能列出工作流与工作流实际执行业务分开验收。开发测试门禁沿用现有仓库命令，本轮仅现跑规格校验与只读生产探针。

## 原始 M1 验收差距

基准是主项目 `docs/product/PRD-v0.1.md`、`docs/governance/M1-DELIVERY-PLAN.md` §1、`docs/arch/TARGET-ARCHITECTURE-v1.md` §§3–4、`docs/product/PRD-v0.2-VISION-DELTA.md` §§0–2。控制台后续口径见 `console-plan-20261203.md` 与 `../_artifacts/plan-20261203/gap-{map,hermes-native,bisheng-native}.md`。

| 原始验收 | 已有能力与证据 | 需要交付的验收 |
|---|---|---|
| V1 飞书群 @ 与回执 | 网关与飞书长连接此前已接通 | 真实群 @ 测回执 ≤3 秒，串起入站、身份、run、出站，只收到一次业务回复 |
| V2 识人并按职权答 | 控制台登录授权、员工 grant 与权限 provider 端口 | 接通并验收真实权限源，同一句话按两种身份返回不同权限范围，故障时拒绝 |
| V3 真实知识与引用 | 知识空间读口和诚实空态已交付 | 在隔离环境验证真实 Bisheng 文档、权限裁剪、引用可追溯，未命中与不可达均如实反馈 |
| V4 对话建单并可见 | 任务台账、派发组件与 SB2 task-dispatch 已有 | 从飞书对话生成任务，回读管理台同一任务并验证真实执行与终态 |
| V5 中断恢复 | 运行、事件及幂等机制可复用 | 在隔离环境中断并恢复一个长任务，验证续接语义与副作用只发生一次 |
| V6 敏感动作审批 | 提案审批生成版本、审计已有证据 | 验运行时动作的建单、拒绝、批准、单次消费和执行，重复批准或消费无第二次副作用 |
| V7 控制台可运营 | SB2 入口已上线，员工、审批、任务、运行、审计等页面已有载体 | 用真实授权会话复验试点关键页，覆盖失败态、业务权限、数据来源及 375px 布局 |
| V8 证据可追溯 | run、版本、审计与关联查询已有 | 用同一次真实业务 `runId` 串齐身份、权限判定、引用、工具、版本和成本，缺环明确归因 |

完整角色还包含愿景 v3 三层。A 层矩阵与员工配置已具备，待补技能共享/独有的版本、引用和人审发布链，及所有配置的生效语义。B 层聊天入口已有，按指定在岗员工完成真三轮、引用、异常反馈及刷新回读。C 层已有协作路由和域 handoff 代码，待证两员工受控互派、发起方预算、审批、交接与回执完整关联，并验证无 grant 被拒。Agent Pilot 的额外页面数量独立于上述验收。

### 先补的运行时接缝

- **V2 请求人权限。** 在 BFF 域代码中复核到 `SubjectPermissionProvider` 仅有静态与不可用实现。员工详情的 V2 门引用员工自身的授权和知识范围，无法证明请求人的权限。先核实 Bisheng 主体与关系读契约，再按不同身份同问、权限收敛、权限源故障拒绝三种结果验收。部门级范围与完整 ReBAC 分别记录覆盖面。
- **V3 运行时检索。** 参考检出的 `services/knowledge/registration.py` 已包含 Bisheng、本地语料与合成检索三种注册路径。BFF 交付分支同一文件只注册合成 provider。SB2 runtime 使用独立的 L0 检出，先核其实际启动入口和装配路径，再决定复用哪些实现。先在隔离环境接真实 Bisheng 文档并跑引用与权限负例，本地语料证据单列。
- **V6 执行审批。** BFF 的审批写路由具有独立启动门控。已验的配置提案证明版本链，运行时仍需验证审批授权后由执行器单次消费并落审计。用隔离环境验允许、拒绝和重复消费。生产开关状态待单独核实。

### M1 之后的开发分期

| 阶段 | 交付范围 | 退出条件 |
|---|---|---|
| M2 生产硬化 | 发布与备份恢复、现网 SQLite 到 PG 的必要性与迁移演练、跨服务追溯和告警、最小权限、留存策略 | 可复现部署与恢复，在隔离环境验证迁移和权限，再按生产窗口执行 |
| M3 数字组织与长任务 | 在受控委派上加团队、共享目标和交接规则，补记忆生命周期、任务 SLA 与恢复反馈 | 两员工完成跨会话交接，预算、所有者、恢复与审计均可追溯 |
| 后续平台化 | 技能提案经人审发布、沙箱验证、工作流 Provider、质量评测与分批发布 | 先定义边界和契约，再按单个业务竖切验收 |

上述分期是本轮排期建议。现行控制台实现以 Hermes fork 为准，Bisheng 负责身份、知识与工作流接缝，BFF 车道持有运行中的域服务代码，L7 持有入口与反代，SB2 runtime 另从 L0 部署。旧架构和交付看板留作历史证据，具体施工以本计划及对应契约为准。

## OpenSpec 待办分类

`openspec list --json` 按检出统计，`openspec validate --all --strict` 四处均成功。校验覆盖规格格式和结构，业务验收看证据。

| 检出 | 活动 change / 未勾 | 严格校验通过 |
|---|---:|---:|
| Hermes | 5 / 24 | 16 |
| BFF | 8 / 15 | 18 |
| L7 | 12 / 15 | 21 |
| 主项目本地检出 | 15 / 25 | 24 |

L7 与 BFF 共享这 15 条，主项目另有 10 条。按 change 去重为 51 条未勾，包含开发、补证、旧环境前置、归档和跨车道交接。

BFF 当前 8 个活动 change 均设 `skip_specs: true`。Hermes 的证据脚本核过 46 条 Scenario，缺证与过期均为 0，覆盖范围以脚本纳入的场景为准。协作已有 `docs/contracts/DELEGATION.md`、域实现和控制台入口；2026-12-08 已补 `openspec/specs/delegation/spec.md`（能力 spec，9 个 Requirement / 17 个 Scenario，`openspec validate --all` 通过，bff `9df2236996`），把已实现的委派/交接链与已知未实现面（无 TTL 的 `expired`、无 `GET /v1/delegations` 只读面）都写实。交接结果回传、审批门与跨员工追溯仍待真机验收。共享 change 由 BFF 车道收口，主项目独有三项先由对应车道核实归属。四个勾选已完成的 BFF change 已于 2026-12-08 归档（`l4-hermes-panels` / `l4-console-chat-route-a` / `l2-console-w0-data` / `l2-agentrun-adapters`），另 `console-employee-soul` 在 Hermes 仓归档。

- **Hermes 补验收及归档（剩 7 条）**：`console-employee-config-write` 3（3.2 截图——补证中：真会话腿见本趟，`docs/_artifacts/console-config-write-20261217/evidence-3.2-newsession.md`；4.2 身份正文新会话 [x] 已满足；5.2 归档）——4.1 工具组已于 2026-12-08 收口，三层证据：配置层、工具面 schema 层（走网关同一解析/构建函数复算，去 `web` 后 `web_search/web_extract` 从模型可用工具里消失）、三渠道真机写入（`all_channels:true` 后 `platform_toolsets.{cli,feishu,api_server}` 同步 17/19/14→16/18/13 并复原，两次写各落一条 `employee.tool_group.changed`）；`console-shell-navigation` 2（列表/详情/配置三脸 [x] 已满足 2026-12-17：双视口面包屑 1/2/3 链接实测 + 32/47 测试通过，归档）；`console-capabilities-data` 2（台账与页面计数回读，归档）。先取真证据，再逐条按各 change 规则处理归档。
- **待上游契约**：`console-release-rollback` 7，缺外部发布的上一生效版本指针与写口，当前 proposal 已移除对应失败场景，下一步核定延期或撤回归档。员工配置回滚已有路径，SB2 部署回退属于另一条运维链。`console-connector-ports` 10，缺连接器/摄入实体和动作，文件处理状态可独立定义。这 17 条当前不排实现。
- **BFF / L7**：`l7-feishu-connect` 与 `l7-feishu-event-bridge` 各 1，可共用一次真实群 @ 证据（messaging 栈已在线、pump 5s 轮询在跑，只差一次真实 @）；`l5-knowledge-port` 4，重审旧 Mac ARM64/Colima 前置，SB2 amd64 已起但真检索仍须验；`l7-console-acceptance-check` 3，旧拍3刷新为当前授权浏览器与截图验收；`l4-console-workspace-bind` 3，复查真机三查询、runId 全量关联和交接；`l2-bisheng-login`、`l2-ov01-baseline`、`l2-run-count-reconcile` 各 1，核远端再销账。
- **主项目额外 10 条**：`l2-v1-tx-simulator` 6、`l2-v1-p1-idempotency` 2、`l2-tsk03-sqlite-migration` 2。由运行时和域车道确认实现、回放、SQLite/PG 迁移及归档归属。生产 SQLite 快照迁移与这些规范迁移逐项对证。

## 当前优先级（2026-12-09 重排）

2026-12-08 已完成四项收口：SB2 发布/回退脚本与四演练（快照 / 发布 / 回退 / 构建失败不伤线上）；工具组全渠道生效（配置层 + 工具面 schema 层 + 三渠道真机写入，含审计）；messaging 栈上线（c1 8100 + `channel-pump` + `dispatch-worker`，真发 `status=sent` 到测试群）；Layer C delegation 能力 spec 入库。OpenSpec 归档 5 个 change，两仓校验 16/0 与 18/0。

接下来按「能拿到真证据的优先」排序，不按「写起来容易」。

1. **V1 飞书群 @ 端到端（P0，需人在群里 @ 一次）**。这是唯一一条能把入站 → 身份 → run → 出站 → 回执串起来的验收，也是 `l7-feishu-connect`、`l7-feishu-event-bridge` 与「产品助理上岗」的共同前置。c1、pump、worker 都已在线，缺的只是一次真实 @。口径：≤3 秒回执、只收到一次业务回复、`/api/runs` 能查到同一条 run 且能追溯到审计。
2. **补证剩余三条（P0/P1，隔离环境可做）**。`console-employee-config-write` 的 4.2（改身份正文后新会话自称）[x] 已满足；`console-shell-navigation` 的三脸截图 [x] 已满足（2026-12-17：双视口面包屑 1/2/3 链接实测 + 32/47 测试通过）；3.2 仍补证中：真会话腿见本趟（2026-12-17，`docs/_artifacts/console-config-write-20261217/evidence-3.2-newsession.md`，工具组停用→真实新会话回答 NONE→复原 sha 回基线；底稿起草态口径失效归 s3-fix）。
3. **V2 请求人权限（P1，硬接缝）**。`SubjectPermissionProvider` 目前只有静态与不可用实现；员工详情里的 V2 门引用的是**员工自身**授权，证不了**请求人**权限。先读 Bisheng 主体与关系读契约，再按「同一句话两种身份不同结果 / 权限收敛 / 权限源故障拒绝」三例验收；部门级范围与完整 ReBAC 分别记覆盖面。
4. **V3 运行时检索（P1）**。SB2 runtime 走 L0 检出；`services/knowledge/registration.py` 在 BFF 分支只注册合成 provider。先核 SB2 实际启动入口与装配路径，再在隔离环境接真实 Bisheng 文档跑引用与权限负例。
5. **V6 运行时审批（P1）**。配置提案那条版本链已验；运行时动作的「建单 → 拒绝 → 批准 → 单次消费 → 审计」未验，重复批准/消费不得有第二次副作用；生产开关状态单独核实。
6. **余量**：`console-release-rollback`（7 条，上游无「上一生效版本」指针，应撤回或延期归档，不宜长期挂着）、`console-connector-ports`（10 条，缺连接器/摄入实体）、`l5-knowledge-port`（4 条，旧 Mac ARM64/Colima 前置需重审——SB2 已 amd64 且 Bisheng 12 容器在跑，但真检索仍须验）、`l2-bisheng-login` / `l2-ov01-baseline` / `l2-run-count-reconcile`（各 1，核远端再销账）。

阶段退出条件为 V1–V8 各有证据、A/B/C 能各自演示，关键动作能还原当时配置、权限与审批，故障时无越权或重复副作用。保留原 PRD 的回执 ≤3 秒、首字 p95 ≤8 秒与质量/成本口径，试点报告任务完成率、人工介入率和单成功成本。样本不足标为未测。数据出企业边界与远程模型路线在生产推广前明确核对。

待决策｜生产发布窗口与公开入口授权调整。既有 SSO 验收使用了管理员角色，后续以最小角色和正反例验证推进，保持现网授权条件直至批准。历史会话出现过明文凭据，相关凭据轮换应走安全渠道和单独窗口。凌晨工作在当前会话逐格验收，真实发版、生产写入与真实外发分别记录授权。
