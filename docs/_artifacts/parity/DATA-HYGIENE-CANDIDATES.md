# DATA-HYGIENE-CANDIDATES — 看板测试探针任务清理清单

- 日期：2026-11-30 ｜ 性质：清理前的只读枚举（先清单、后删除）
- 数据源：`~/.local/state/seakoi-ops/domain-dev.db` 的 `task` 表（域服务 8101 的实际库，
  控制台 9122 → BFF 8092 → 域 8101 读的就是这张表）
- 全表读数：**31 行**，按租户拆开：
  - `tenant_id=t_seakoi_pilot`（控制台 9122 实际读的租户）：**20 行，全部是测试用途任务**；
  - `tenant_id=tnt_local`（本机 demo 租户，跑在 `/demo/overview`，不进 pilot 看板）：11 行业务种子。
- 即：删除前 pilot 看板那 20 条就是全部探针，**pilot 租户没有真实业务任务台账**
  （审计稿「20 条里约 13 条是测试」属低估，逐行核对后 20/20 都是测试数据）。
- 回滚依据：`docs/_artifacts/parity/data-hygiene-removed-20261130.json`
  （删除前 20 行的全字段快照 + 11 行留存清单）

## 判定口径（库/接口层可区分，不靠「看不见了」）

| 判据 | 真实业务任务（保留） | 测试用途任务（移除） |
|---|---|---|
| `source_channel` | `feishu`（渠道接入的真实任务） | `manual` / `console`（验收探针手工建） |
| `assignee_id` | 真人员工名（opsadmin/zhang/li/wang） | `emp_*` 机器人或 `1`（验收操作员） |
| `tenant_id` | `tnt_local`（demo 租户的业务种子） | `t_seakoi_pilot`（pilot 验收租户） |
| 创建批次 | 2026-11-16 10:27–10:28 业务种子 | 2026-11-16 11:03 验收种子 + 2026-11-17 探针批次 |
| 标题/描述自证 | 业务内容 | 含「探针 / 验收 / 可删 / 样张」且外部验收文档点名 |
| 外部文档点名 | — | l2-dataplane `docs/validation/console/**` 与 `openspec/changes/l2-tsk03-sqlite-migration/evidence.md` 把这批 taskId 记为验收探针并写明「可清理」 |

判定不了的一律保留：本次 20 行每一行都有「标题/描述自证」或「外部验收文档点名」至少一条，
无一行仅凭推测。留存的 11 行全部是 `source_channel=feishu` 的业务任务。

## 移除清单（20 行，按 ID 逐个执行）

### A. 2026-11-16 验收种子（6 行，`source_message_id=tsk-pilot-*`，外部文档记为反例）

`l2-dataplane/docs/validation/contract/EMP02-TSK03-WRITE.md:43` 明确写：dev 库既有 6 条任务
使用 `source.channel="console"` + 自造 `messageId="tsk-pilot-*"`（2026-11-16 验收种子），
「此为**反例**」。

| # | taskId | 标题 | 状态 | 创建时间 | 判据 |
|---|---|---|---|---|---|
| 1 | tk_AA53AC223E724A82A84FC7EA03 | 验收用任务 · pilot id=1 | open | 2026-11-16T11:03:00Z | source_message_id=tsk-pilot-1-20261116 |
| 2 | tk_5013659D8A0E4B678125DE304E | 验收用任务 · 逾期二 | open | 2026-11-16T11:03:12Z | tsk-pilot-2-20261116 |
| 3 | tk_F4C98181790948A18FEFE3F1B5 | 验收用任务 · 逾期三 | open | 2026-11-16T11:03:12Z | tsk-pilot-3-20261116 |
| 4 | tk_B4DD2EFC8E3C414FA40359E1EF | 验收用任务 · 进行中 | in_progress | 2026-11-16T11:03:12Z | tsk-pilot-4-20261116 |
| 5 | tk_8853F6B03785496E9F34005C5D | 验收用任务 · 受阻 | blocked | 2026-11-16T11:03:12Z | tsk-pilot-5-20261116 |
| 6 | tk_7541B99BB27B4A5583D699865A | 验收用任务 · 已取消 | cancelled | 2026-11-16T11:03:12Z | tsk-pilot-6-20261116 |

### B. TSK-03 / 探针批次（14 行，2026-11-17）

| # | taskId | 标题 | 状态 | 创建时间 | 判据（自证） | 判据（外部文档） |
|---|---|---|---|---|---|---|
| 7 | tk_A2544153F7224728AA3351FA13 | TSK-03 验收：手工任务应可建（021b 后） | open | 2026-11-17T08:21:32Z | description：lane/L2-dataplane 验收样张，可删 | `l2-tsk03-sqlite-migration/evidence.md:25` REQ1 taskId |
| 8 | tk_A67FF62044C64B44A627417219 | TSK-03 验收：手工任务应可建（021b 后） | open | 2026-11-17T10:33:05Z | description：lane/L2-dataplane 验收样张，可删 | `evidence.md:26` REQ-A taskId |
| 9 | tk_0B7892645590463FA1585FB284 | TSK-03 L0收口样张（021b 后，可删） | open | 2026-11-17T11:48:17Z | 标题含「L0收口样张…可删」 | TSK-03 批次 |
| 10 | tk_E283D08D614049C49CC4D6A453 | L0 TSK-03 迁移复验 | open | 2026-11-17T12:01:10Z | 标题 TSK-03 迁移复验（同族探针） | `DELIVERY-BOARD.md:98` 「合后 L0 复验 POST 8101 → tk_E283D08D614…」 |
| 11 | tk_4E24EF21C310435E92492F2C8D | L6 TSK-03-R1 探针任务 000920 | open | 2026-11-17T16:09:20Z | description：验收探针，可清理 | `ELEMENT-TALLY.md:38`、`ACCEPTANCE.md:66` 明列 |
| 12 | tk_F1947519CA7B4E129207899656 | L6 TSK-03 R2 探针任务 | open | 2026-11-17T16:13:41Z | description：L6 验收探针，可清理 | `ACCEPTANCE.md:52` 页面腿 taskId |
| 13 | tk_331F8995790F425B885BDC3566 | L0 探针任务 004554 | open | 2026-11-17T16:45:54Z | 标题「探针任务」 | `ELEMENT-TALLY.md:38`「L0 自建…只报不判」 |
| 14 | tk_D3D09B19111D4D0295888267C8 | L6 TSK-03-R2 探针任务 005001 | open | 2026-11-17T16:50:01Z | description：验收探针，可清理 | `ELEMENT-TALLY.md:38` API 腿 |
| 15 | tk_6F18DFD08F8D4276B1DC9099F1 | L6 TSK-03-R2 探针任务 005001 | open | 2026-11-17T16:50:01Z | description：验收探针，可清理 | `ELEMENT-TALLY.md:38` API 腿 |
| 16 | tk_3EA8ECE5577546049E6F46B44F | L6 TSK03 R2 探针任务 | open | 2026-11-17T16:51:49Z | 标题「探针任务」 | TSK-03 R2 批次 |
| 17 | tk_1B4EA3C68A6D4D169E1634EDE8 | L6 TSK03 R2 探针任务 | open | 2026-11-17T16:52:00Z | 标题「探针任务」 | `ELEMENT-TALLY.md:38` 页面腿 |
| 18 | tk_0762C4DB44674006B53D0F3E81 | L6 TSK03 R2 探针任务 | open | 2026-11-17T16:52:27Z | 标题「探针任务」 | `ELEMENT-TALLY.md:38` 页面腿 |
| 19 | tk_13C3959864744EB3A8EB643088 | L6 TSK03 R2 探针任务 | open | 2026-11-17T16:58:12Z | 标题「探针任务」 | `ELEMENT-TALLY.md:38` 页面真建 |
| 20 | tk_89F5AEF75D814C17BD1FDFC8BB | L6 TSK03 R2 探针任务 | open | 2026-11-17T16:58:50Z | 标题「探针任务」 | `ELEMENT-TALLY.md:38` 页面腿 |

> 提案写「13 条 L6 TSK03 系列」；实测库内 TSK-03 系列为 14 行（多出第 10 行
> `tk_E283D08D614…`「L0 TSK-03 迁移复验」，同批验收写入）。本清单按库内实测执行，
> 并单列这 1 行差异，避免用提案数字覆盖实测。

## 留存清单（11 行，`tenant_id=tnt_local` 的 demo 租户业务种子）

这 11 行不属于 pilot 看板租户，也不在本次删除范围内，原样保留：
tk_B737D6B4F7454A93B197053D66（11 月批次价表同步到订单系统）、tk_A032B18D292244DBA592F0A8DB
（客服话术模板 3 个候选稿评审）、tk_63D0B5C77A8C4373B6F4294C13（物流接口评审会材料准备）、
tk_9836783B06EF40918CC1DED9B1（Q4 知识文档同步与归档复核）、tk_76575C4BB1A84EE1A5475A155F
（竞对价格周度巡检第 46 周）、tk_E69AE1B81FFF427890F2CBE458（11 月竞对探店 TOP10 整理）、
tk_92C8DF2DDA1E4BE190525FE5E2（上周直播弹幕常见问题整理）、tk_4A6CDABFE6304F2186EC560EC1
（供应商对账单 11 月复核）、tk_F99936EAB91245FD98EA0AAAB5（周报数据核对与发布）、
tk_9A9C0C35FFB6417E867339CF16（客户回访名单整理）、tk_2704FE6085C84E7A860C659D83
（门店陈列照片抽查）。

## 执行方式与回滚

- 一次性 SQLite 事务，`DELETE FROM task WHERE task_id IN (<上面 20 个 ID>)`，绝不按标题/关键字批量删。
- 删除前把 20 行全字段导出为 JSON（见回滚依据文件），回滚即按该 JSON 逐行 `INSERT`。
- `audit_event` / `lifecycle_event` 一律不动：任务行的审计轨迹保留为历史。
- 已知边界：测试流程若继续往生产租户写探针，脏数据会回来；测试租户隔离属域侧议题。

## 构建标识读数（构建于 2026-11-30 14:50 CST）

- 注入来源：`web/vite.config.ts` 构建期注入 `VITE_BUILD_COMMIT` / `VITE_BUILD_TIME` /
  `VITE_BUILD_REF`（一次构建只算一组），`web/src/lib/build-identity.ts` 是唯一读口；
  页脚（`BuildIdentityFooter`）与版本页「关于」、页首/当前版本/口径三处占位共用同一份值。
- 未注入（`vite dev` 或注入失败）整组为 null，页面统一显示「未注入构建标识」
  （`build-identity.test.ts` 钉住「提交号有、时间缺」也算未注入）。
- 本次构建读数：`7ea8d61c · 2026-11-30 14:50`；`git rev-parse --short=8 HEAD` = 7ea8d61c，
  页脚、版本页「关于」、页首三条读数逐字相同（`version-buildid-1440.png` / `-375.png`）。
- 9122 返回的 entry `index-U4cIebyT.js` 与磁盘
  `hermes_cli/web_dist/index.html` 同名（重建后当次产物）；产物中同时含 `7ea8d61c`
  与「未注入构建标识」。
- 提交关系：构建时 HEAD 为 `7ea8d61c`，页面自报即 7ea8d61c；本 change 的提交在其后
  只追加证据文件，`git diff HEAD -- web/` 为空，即**源码与构建同树**。
  按规格记为「服务端构建落后于检出一笔证据提交，但 web/ 树相同」，验收以 7ea8d61c 认定。

## 执行读数（清理时刻 2026-11-30 14:36 CST）

| 读数 | 清理前 | 清理后 | 口径 |
|---|---|---|---|
| pilot 看板任务数 | 20 | **0** | 9122 `/agent-api/api/tasks?status=…` 五个状态逐档读数 |
| 待分配 | 17 | **0** | status=open |
| 进行中 | 1 | **0** | status=in_progress |
| 阻塞 | 1 | **0** | status=blocked |
| 今日完成 | 0 | **0** | status=done / closed_at 为今天 |
| 已取消 | 1 | **0** | status=cancelled |
| 库内 `task` 行数 | 31（pilot 20 + tnt_local 11） | **11**（全部 tnt_local） | SQLite `SELECT count(*)` |

- pilot 租户真实任务台账为 0：清理前那 20 条全是探针，故「看板=台账=0」成立；
  看板空态文案为「还没有任务 / 任务进入看板后会按状态出现在这里」（真零，不是加载失败）。
- 截图：`work-board-clean-1440.png`（1440×900）与页面读数一致；库备份
  `~/.local/state/seakoi-ops/domain-dev.db.pre-datahygiene-20261130`。
