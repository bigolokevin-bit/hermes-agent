# Tasks: console-knowledge-connectors

> **delta 清单（2026-12-01 重排，待总控准予后才进实现）**
>
> **保留（4 条 Requirement / 5 Scenario，均已实现且有证据）**
> 1. 清单读不到时如实声明 —— 落地 `KnowledgeModulePage.tsx` 连接器卡；证据 evidence-1-1-1-2-4-2 / evidence-1-3
> 2. 连接状态只来自探测时刻 —— `knowledge.ts:connectionOf()`；证据同上
> 3. 缺字段逐列标「未标注（上游无此字段）」—— 表 `-target` / `-owner` 列；证据同上
> 4. 写口未接通时禁用并说明 —— `knv-connector-actions`；证据 evidence-2-4
>
> **转出 proposal**：连接器清单真数、测试连接探测、新建/停用/重授权/同步、连接器级摄入任务表
>
> **BLOCKED（不进 delta）**：3.1 / 3.2 库文件表（跨 lane，BFF 无 file_list 路由）；3.3 重建后可观察（依赖写口族）
>
> **转出（口径草案已交）**：3.4 upload/process/rebuild 写口族，待拍板另拍

工量：S ≤ 0.5 天，M 0.5–1.5 天，L > 1.5 天。

## 0. 前置：读口与写口契约

- [x] 0.1 连接器清单读口、探测腿、写口（新建/停用/重新授权）、同步触发口、摄入任务读口
  逐条落成 `docs/contracts/` 契约，标明方法、请求形制、回包字段（M，无阻塞）
  - 落地：`docs/contracts/knowledge-connectors-ports.md`（五节：清单读 / 探测腿 / 写口族 / 同步触发 / 摄入任务读，各带目标方法·请求形制·回包字段 · 跨 change 依赖 · 复现命令）。
  - 实测（`docs/_artifacts/knowledge-connectors/readout-0-1-ports.json`，经 9122→BFF）：清单 `GET /api/knowledge/sources` 404 `knowledge.not_wired`（路由在场 fail-closed）；摄入任务 `GET /api/knowledge/ingest-status` 404 `knowledge.read_not_wired`（同上）；探测腿 / 同步 / 停用 / 重新授权 及 `/api/connectors`、`/api/knowledge/connectors`、`/api/knowledge/ingest/tasks` 均 404 `console.unknown_route`（**路由不存在**）。上游 8101/8103 同族路径全部 404 `{"detail":"Not Found"}`。
  - 结论：五口无一可用（2 个 fail-closed + 3 个无路由）；`readTasks` 已认的字段别名写进契约供 1.1/3.1 复用；**行形缺「目标库」「负责人」字段**，1.1 须先裁定；**0.2 被阻塞**（无探测腿 ⇒ 无真实握手可跑），到拍先报阻塞改做 1.1/1.2 与 4.2 反例。
  - 自验：零源码改动，`tsc -p tsconfig.app.json` exit 0；未重建 dist，9122 仍引 `assets/index-DkaS0XD_.js`。
- [ ] 0.2 确认探测腿是真实握手（读远端/校验凭据），不是读配置里的 enabled 字段；
  以一次「声明已启用但探测失败」的实跑截图作证（S，依赖 0.1）
  - **BLOCKED（2026-12-01，总控准予改序）**：`/api/connectors/{id}/probe`、`/api/knowledge/sources/{id}/probe` 实测 404 `console.unknown_route`，上游 8101/8103 同族亦 404 ⇒ 无探测腿就没有真实握手可跑，任何截图只能靠伪造请求，不构成证据。等 BFF 补 `/probe` 路由后另起一拍执行；阻塞期判据由 4.2 合成反例覆盖（见 `evidence-1-1-1-2-4-2.md` 第一节）。**阻塞理由升级（2026-12-01，`console-connector-ports` 0.1 勘查）**：Bisheng 上游不存在连接器能力族（openapi 728 条路径里含 `connector`/`probe` 均为 0 条），故不是「BFF 没补路由」而是「上游没有该能力」，解阻需先由产品侧拍板自建连接器服务或改由员工域承接。

> **2026-12-15 产品裁定（连接器族）**：上游 Bisheng 无 connector / probe / sync 实体，控制台
> 不再实现「连接器」这一概念（页面首行已改为指路知识库空间导入）。故 0.2、2.1、2.2、2.3 保持未勾且
> 不再计划施工；对应新 change `2026-12-15-console-connector-ports` 已以同一裁定归档。

## 1. 清单与状态

- [x] 1.1 连接器表接真实读口：名称 / 类型 / 目标 / 连接状态 / 最近同步 / 负责人；
  计数与回包核对，空集写真零（M，依赖 0.1）
  - 落地：读口不变 `GET /api/knowledge/sources?limit=20`；表列新增「负责人」「连接状态」，六列覆盖任务清单；目标库仅当回包带空间 id 才派生 `空间 <id 列表>`（`spaceIdsOf`），负责人取 `owner/ownerName/ownerUserId/createdBy/…`，两者缺失一律写「未标注（上游无此字段）」并说明「不拿「—」冒充 0 个库」，派生规则已补进契约。
  - 实况：读口仍 fail-closed 404 ⇒ `data-state=unwired`、0 行、正文「数据源接入读口未接入」，不显示空表当真 0（探针 live 腿读数）。
  - 自验：`tsc -p tsconfig.app.json` 0（root 0）、`vitest src/modules/knowledge` 82 files / **340 passed**、entry `assets/index-B1q-Edv6.js` 与 9122 root/entry/css 均 200、探针 `_probe-4-2-counterexample.mjs` `ok:true`。
- [x] 1.2 状态列与探测时刻绑定：无时刻即「未探测」；配置与探测冲突时以探测为准并标注（M，依赖 1.1、0.2）
  - 落地：新增 `ConnectorConnection`——只认 `lastProbeAt/probedAt/probeAt/…` 与 `lastProbeResult/probeOk`，不拿 `lastSyncAt`、配置 `enabled` 或 `status:"active"` 顶：无时刻 ⇒ 「未探测」；有时刻+成功 ⇒ 「已连接 · 探测于 …」；有时刻+失败 ⇒ 「探测失败 · 探测于 … · 原因」。配置 enabled 与探测不一致时写冲突句，一律以探测为准（不写「已连接」）。
  - 0.2 阻塞不挡本条：页面行为由合成回包钉死（延迟到 BFF 补 `/probe` 再做真实握手取证，见 0.2 行）。
- [x] 1.3 三态文案分层：真零 / 缺读口 / 故障（含探测失败原因与重试）（S，依赖 1.1）
  - 落地（零源码改）：`Surface` 已按 `state.kind` 分支——`unwired`（403/404）→「数据源接入读口未接入」+ 重试 + 申请开通；`error`（5xx/网络）→「这次没能读到知识数据」+ 上游人话原因 + 请求编号 + 重试；`ready 且 rows.length===0` → 「接口已响应，但没有给出接入中的数据源；这不等于一个源都没有，也不显示 0 个。」三条分支互斥，故本拍只加判据不改文案。
  - 单测 +3（`knowledge.connectors.test.tsx` describe「三态分层 1.3」）：404 ⇒ `data-state=unwired` + `-unwired` + `-retry`、无 `-empty`；502 ⇒ `data-state=error` + `-error` 含原因 + `-retry`、无 `-unwired`；`{items:[]}` ⇒ `data-state=ready` + `data-len=0` + `-empty` 含「不等于一个源都没有」。**判据不扫正文**（文案自带「不写「0 个源」」否定句，扫词表会假红）。
  - 实机三腿 `docs/_artifacts/knowledge-connectors/_probe-1-3-three-states.mjs` → `readout-1-3-three-states.json` **`ok:true, fails:[]`**：unwired（真 404）/ error（502）/ empty（200 空集合）三腿 `data-state` 两两不同、`distinctStates:true`；三图 `kn-connectors-1-3-{unwired,error,empty}.png`；三腿页面宽 1440=1440。
  - 诚实登记：现网只有「缺读口」真实可得，故障与真零由 route 合成，只证分层不证上游健康；写口仍无路由，本拍只做读侧。
  - 自验：`tsc --noEmit -p tsconfig.app.json` **0**（root 0）；`vitest run src/modules/knowledge` **82 files / 343 passed**；零源码改未重建 dist，9122 `/` 200 仍引 `assets/index-B1q-Edv6.js`。
  - 证据：`openspec/changes/console-knowledge-connectors/evidence-1-3.md`。

## 2. 写操作

- [ ] 2.1 「测试连接」触发真实探测，回显探测时刻、耗时与结果；失败显示原因（M，依赖 0.2）
- [ ] 2.2 新建连接器抽屉：必填与形制校验、字段级报错、提交成功后回读清单，
  新行为「未探测」（M，依赖 0.1、1.1）
- [ ] 2.3 行操作：停用 / 重新授权 / 同步，写口成功后按服务端状态刷新；失败保持原状态并示因；
  重新授权后旧探测结果作废（M，依赖 0.1、1.2）
- [x] 2.4 写口未接通的按钮禁用并说明原因，不允许静默无反应（S，依赖 2.2、2.3）
  - 前提：2.1/2.2/2.3 全 BLOCKED（写口族无路由，且 `console-connector-ports` 0.1 查明上游无连接器能力族），本拍交付其诚实降级形态。
  - 落地：连接器卡内操作条 `knv-connector-actions` 三个 `type=button` 按钮（新建连接器 / 测试连接 / 同步）全 `disabled` + `aria-disabled="true"` + title「写操作未接通：上游没有连接器接口，这个按钮不会发出任何请求。」；同条 `knv-connector-actions-note` 明写原因；表格「操作」列由 `—` 改为「未接通」，行内无按钮。CSS `.knv-conn-actions` / `.knv-conn-btn`。
  - 单测 +2（describe「写操作 2.4」）：三按钮禁用且 title 含原因、点击后 fetch 次数不变；有行时操作列为「未接通」且单元格内无 button。
  - 实机 `docs/_artifacts/knowledge-connectors/_probe-2-4-write-disabled.mjs` → `readout-2-4-write-disabled.json` **`ok:true, fails:[]`**：live（缺读口）/ ready（合成一行）两腿按钮均禁用、说明行在、**点击后写请求数 0**、页面 1440=1440、ready 腿操作列「未接通」无按钮；两图 `kn-connectors-2-4-{live,ready}.png`。
  - 自验：`tsc -p tsconfig.app.json` 0（root 0）；`vitest src/modules/knowledge` 82 files / **345 passed**；entry `assets/index-BOHM5MrN.js` + css `index-lsZO16Vn.css` 与 9122 root/entry/css 均 200。
  - 证据：`openspec/changes/console-knowledge-connectors/evidence-2-4.md`。

## 3. 摄入任务（**已改语义重排：知识库文件接入**，待准予后施工）

> 产品拍板（2026-12-01）：连接器概念在上游不存在，§3 改为「知识库文件接入」。
> 唯一真读口 = Bisheng `GET /api/v1/knowledge/file_list/{knowledge_id}`；勘查见
> `evidence-survey-filelist.md`（字段 28 个、status 数值码枚举、分页无效、三种错误形制）。
> 本组除下列 BLOCKED 外无其他实现；delta 未收录本节任何条目。

- [x] 3.1 **已交付（2026-12-15）库文件表只读接线**：落地路径 `web/src/modules/knowledge/`
  新增「库文件」表 + `sourceReads` 台账新行，吃 BFF 只读路由 `/api/knowledge/spaces/{id}/files`
  （字段直通 file_list，不改形）。
  - 落地（2026-12-15）：BFF `GET /api/knowledge/files?knowledgeId=<id>` → 上游
    `GET /api/v1/knowledge/file_list/{id}`（bff 提交 `c6f9ec02fb` 起在位；`_file_list_fetch`
    + `_file_list_items` 只认 `id/file_name/status/update_time`，缺字段一律 null 不猜）；
    前端落在空间详情的文件表（`KnowledgeUploadPanel` + `readSpaces` 文档清单），未再单开一面——
    进入一个知识库看到的就是文件表本身。
  - 证据：bff `apps/console/tests/test_bff_kb_parse_status.py` 8 例；`GET /api/knowledge/files`
    实测返回 `source: "bisheng:/api/v1/knowledge/file_list"`。
- [x] 3.2 **已交付（2026-12-15）五态分陈**：空库「空库（真 0）」/ 未接入（业务码 404·422）/
  需重新登录（HTTP 401）/ 加载「—」/ 故障（5xx 或网络错 + 重试）；`total` 与行数不一致时并列
  「上游说 N 条，本次取到 M 条」。落地路径同上表块的 `data-state`。
  - 落地：三态由 BFF 判（无登录态 → 401；上游不可达/坏形 → 502 `knowledge.upstream_unreachable`；
    成功 → `items/count/source/asOf`），前端 `Surface` 按 `state.kind` 分支，面板另给「上游文件列表里
    还没出现这个文件」「上游没给文件编号，无法删除」两句独立文案；空库与筛选空分开，不写「0 篇」。
  - 说明：`count` 只取本页回包行数，上游不给 total 时不并列「N vs M」（上游单页 20 条上限已写在契约里）。
- [ ] 3.3 **不再实现（2026-12-15 裁定）重建后可观察**：`process/rebuild` 之后只能观察 `status`
  与 `update_time` 变化，不画进度条、不报百分比。
  - 现状：BFF 已开 upload / 加文件 / 删文件 / 建库 / 改名 / 删库，但**没有暴露**
    `/api/v1/knowledge/process/rebuild` 与 `/retry`；产品也未要求「重建」入口，故本条不再施工。
    要开的话解阻条件 = 产品拍板 + BFF 增 rebuild 透传路由。
- [x] 3.4 **已交付（2026-12-15）写口族 upload/加文件/删文件/建库/改名/删库**：草案在
  `evidence-survey-filelist.md` 第四节（multipart 上传 → process 触发解析；upload 成功而
  process 失败时文件留在库里停在 1/3，**无删除口前不得声称已回滚**；处理中状态只从 file_list
  status 1/4/5 读）。
  - 落地（2026-12-15）：BFF 新增 `POST /api/knowledge/spaces`（建库）、`PUT|DELETE /api/knowledge/spaces/{id}`、
    上传走 `POST /api/v1/knowledge/upload/{space_id}` → `POST /api/v1/knowledge/space/{space_id}/files`
    （body `{"file_path":[...],"parent_id":null}`）→ `DELETE /api/v1/knowledge/space/{space_id}/files/{fid}`，
    管理写统一带 `X-Management-Tenant`。早年「上传而 process 失败会留下删不掉的行」的坑已根治：
    旧链（`/knowledge/upload/{id}` + `/knowledge/process`）对 `type=3` 不建权限投影 ⇒ 删文件恒 25008
    且阻塞删库；新链走空间原生写口，**删除口存在**，故「无删除口前不得声称已回滚」的保留条件已解除。
  - 实测：真实 Bisheng 全链路 E2E（建库 → 上传 → 加文件 → 列表 status=5 → 删文件 → 删库）逐腿 200；
    bff `apps/console/tests/test_bff_knowledge_upload.py` 覆盖新形制与租户头。
  - 未做：`rebuild` / `retry`（见 3.3）。

## 4. 验收

- [ ] 4.1 **部分阻塞（2026-12-01 重排）** 1440 / 375 两档截图：清单与写口禁用态可拍（已实现）；
  「任务表可见」腿依赖 3.1 库文件表（跨 lane BLOCKED），解阻后一并补拍。原文：清单、抽屉、
  任务表可见，文档级无横向溢出（S，依赖第 1–3 节）
  - **部分阻塞（2026-12-01）**：截图腿里的「任务表可见」依赖 3.1，其余（清单与抽屉的诚实态）不受影响。
  - 2026-12-15 更新：3.1 已交付 ⇒ 任务表腿已解阻，仅剩「补拍」这一动作未做；横向溢出腿已由全站
    375×812 实测覆盖（员工/审批/任务/知识/用量/指标/身份/设置/矩阵 九页 `scrollWidth===clientWidth`，
    无页面级横溢）。故本条保持未勾，待补拍后勾。
- [x] 4.2 反例腿：配置声明已启用、探测失败 → 页面显示失败与时刻，不显示「已连接」（S，依赖 1.2）
  - 可复现：`docs/_artifacts/knowledge-connectors/_probe-4-2-counterexample.mjs` 三腿（live 未接入 / A 配置 enabled 无探测时刻 ⇒「未探测」 / B enabled+探测失败 ⇒「探测失败」+时刻+原因），`readout-4-2-counterexample.json` **`ok:true, fails:[]`**，截图 `kn-connectors-{1-1-live,4-2-enabled-no-probe,4-2-enabled-probe-failed}.png`。
  - 单测同判据：`knowledge.connectors.test.tsx` 5 例（含反例），并**按状态标签判**不扫正文（note 否定句会误伤词表扫描）。
- [x] 4.3 断网 / 5xx 模拟：故障态与真零可区分（S，依赖第 1–3 节）
  - 落地：`docs/_artifacts/knowledge-connectors/_probe-1-3-three-states.mjs` 三腿（真 404 未接入 /
    合成 502 故障 / 200 空集合）`readout-1-3-three-states.json` **`ok:true, fails:[]`**，
    `data-state` 两两不同（`distinctStates:true`），三图 `kn-connectors-1-3-{unwired,error,empty}.png`；
    单测 `knowledge.connectors.test.tsx` describe「三态分层 1.3」同判据。

## 5. 收尾

- [x] 5.1 `openspec validate --strict` 通过，evidence 补齐（S）
  - 2026-12-15 复核：`~/.local/bin/openspec validate --all --strict` → **Totals: 14 passed, 0 failed
    (14 items)**；本 change 的 9 件随迁证据仍在 archive 内（无丢失）。
- [x] 5.2 归档：把 `knowledge-connectors` 能力并入主 specs（S，全部前置完成后）
  - 准予留痕：总控 @3149 核盘（tip cb7d4ec570、5 条 Scenario 均有证据引用、validate --strict valid、spec 四条 Requirement 标题一致、proposal 转出表 6 行）后明确「准予归档」。
  - 命令：`openspec archive console-knowledge-connectors -y --json` → `archivedAs: 2026-12-01-console-knowledge-connectors`，`specsUpdated: true`，totals **added 4 / modified 0 / removed 0 / renamed 0**。
  - 随迁 **9 个文件**：design.md、proposal.md、tasks.md、specs/knowledge-connectors/spec.md、evidence-0-1、evidence-1-1-1-2-4-2、evidence-1-3、evidence-2-4、evidence-survey-filelist（无丢失）。
  - 主 specs 新增 `openspec/specs/knowledge-connectors/spec.md`：**4 条 Requirement / 5 条 Scenario**（清单读不到时如实声明 / 连接状态只来自探测时刻 / 缺字段逐列标注 / 写口未接通时禁用）；主 specs 由 9 项变 **10 项**。
  - `openspec validate --all` 尾行：`Totals: 17 passed, 0 failed (17 items)`；`openspec list | grep -c knowledge-connectors` = **0**（不再列出）。
  - git 坑（沿用）：`git add` 新 archive 路径不暂存旧路径删除，须再 `git add openspec/changes/console-knowledge-connectors`；看暂存用 `git diff --cached --name-status`。
  - BFF 事实（总控核）：`file_list` 只读透传的 BFF 在 **seakoi-agent-os** 仓（本 fork 内 `bff-v4-serve` 不计），是否开分支属跨仓决策，未得新令前 3.x 保持 BLOCKED。
