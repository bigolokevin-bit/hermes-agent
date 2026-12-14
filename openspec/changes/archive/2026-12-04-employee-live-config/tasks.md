# Tasks: employee-live-config

> **已归档 2026-12-04**：本 change 曾被 P1「配置即版本」推翻，见 `archive-note.md`。
> **2026-12-15 产品裁定（恢复）**：产品决定取消「数字员工发布版本」概念，配置项改为「保存即写入
> 档案、立即生效」。因此 2.1 / 3.1 / 4.2 恢复实施并已完成；3.4「固化当前配置为新版本」随版本概念
> 一并取消，不再实施。
## 1. 域服务
- [x] 1.1 迁移：员工表新增实时配置存储（`live_config` JSON，NULL=无覆盖）
  证据：`l2-dataplane/services/domain/effective_config.py:26`（`LIVE_FIELDS = (...)`）、
  `l2-dataplane/services/domain/http_app.py:57-60`（`ensure_live_config_schema(repo.conn)` 存量库幂等补列）。
- [x] 1.2 生效配置解析：当前版本 ⊕ live_config（live 优先），单测覆盖三种组合
  证据：`l2-dataplane/services/domain/effective_config.py:48`（`merge_live_config`）；
  `l2-dataplane/services/domain/tests/test_live_config.py:110/118/127`
  （`test_merge_without_overrides_is_identity` / `..._keeps_other_version_fields` / `..._wins_on_every_field`）。
- [x] 1.3 `PATCH /api/employee` 增加六字段，校验（知识范围/技能/授权存在性、预算形状、策略枚举）
  证据：`l2-dataplane/services/domain/versions.py:31`（`PATCHABLE` 含 `*LIVE_FIELDS`）、
  `:73`（`_validate_live_updates`）。
- [x] 1.4 审计：`employee.live_config_changed`，只记字段名与来源
  证据：`l2-dataplane/services/domain/versions.py:279`
  （`action="employee.live_config_changed"`；`_audit_change` 只给 from/to 或「已变更」标记）。

## 2. BFF
- [x] 2.1 字段白名单补齐六字段（2026-12-15 完成）
  证据：`bff-v4-serve/apps/console/field_allowlist.py` 的 `/api/employee` 放行集已扩成域侧
  `PATCHABLE` = 头字段 + `knowledgeScopes, skillRefs, grantIds, budget, responsePolicy,
  memoryScope, jobDescription`（提交 `7c47f3d5fe`，SB2 应用为 `9d39a43ecf`）。
  测试：`tests/test_field_allowlist.py::test_patch_employee_accepts_every_domain_patchable_field`、
  `tests/test_bff_employee_edits.py::test_patch_passes_live_fields_upstream`。
- [x] 2.2 改后读口透出 `liveConfig` 与「已覆盖 vN」标记
  证据：`bff-v4-serve/apps/console/server.py:500`（回包注释「必带 liveConfig/overrides」）、
  `:1081-1098`（`liveConfig`/`overrides` 透传与派生）；
  `bff-v4-serve/apps/console/tests/test_bff_effective_config_live.py:14`
  （`test_upstream_live_config_and_overrides_pass_through`）。

## 3. 控制台
- [x] 3.1 预算与成本改为可编辑（上限），保存即生效（2026-12-15 完成）
  证据：`web/src/modules/employee-detail/EmployeeDetailModulePage.tsx` 的 `BudgetLimitCard` 保存改走
  `PATCH /agent-api/api/employee?id=`（头带 `If-Match: <revision>`），body 只带 `{budget: nextBudget}`；
  成功文案「已保存，立即生效」。契约测试 `EmployeeDetailModulePage.budgetVersion.test.tsx`
  （PATCH + If-Match + 只带 budget；不出现版本号；400 带 code/rid；无写入会话零请求）。
- [x] 3.2 知识与范围改为可编辑（多选分区）
  证据：`EmployeeDetailModulePage.tsx:2734` 用例「知识范围：保存写新版本（六字段齐全 +
  新 knowledgeScopes），不 PATCH、不承诺立即生效」；实现 `:3220-3280`
  （`buildKnowledgeVersionBody`，只替换 `knowledgeScopes`）。
- [x] 3.3 左栏移除「经版本」标签，恢复「可改」
  证据：`EmployeeDetailModulePage.tsx:605-615`（`CONFIG_SUBS` 中 `budget`/`knowledge` 均
  `writable: true`）；全文 `grep 经版本` 0 命中。
- [x] 3.4 版本页补「把当前配置固化为新版本」——**2026-12-15 裁定：不实施**
  理由：产品取消「发布版本」概念，`CONFIG_SUBS` 已删「历史版本与对比」节，
  员工详情不再有版本页与固化入口；配置项一律走「保存即写入档案」。

## 4. 验证
- [x] 4.1 域侧单测与 BFF 测试通过
  证据：`l2-dataplane/services/domain/tests/test_live_config.py`（10 例）；
  `bff-v4-serve/apps/console/tests/test_bff_effective_config_live.py:14/34/39`。
- [x] 4.2 端到端：改预算 → 不改版本 → 生效配置与界面一致（2026-12-15 完成）
  证据（生产 SB2，域服务 `cn.seakoi.domain-8101`，库 `/root/.local/state/seakoi-ops/domain-dev.db`）：
  `PATCH /v1/employees/<id>`（`X-Tenant-Id: t_seakoi_pilot`、`If-Match: 1`、`Idempotency-Key`）
  body `{"budget":{"monthlyUsd":42}}` → 200；`GET .../effective-config` 回
  `liveConfig={"budget":{"monthlyUsd":42}}` 且 `currentVersionId` 未变 ⇒ 保存即生效、不产生新版本。
  清理：`update employee set live_config=NULL` 后复读 `liveConfig=None`，`version.budget` 回原值。

## 5. Scenario 证据台账（2026-12-15 复核）
- Scenario「调整预算上限」：现实现与本 Scenario 一致——保存走 PATCH，不产生新版本
  （`EmployeeDetailModulePage.budgetVersion.test.tsx` 断言 PATCH + `If-Match`、成功文案「已保存，立即生效」、
  不出现版本号）。
- Scenario「调整知识范围」：一致——`KnowledgeScopesCard` 改为 `PATCH knowledgeScopes`，
  成功文案「已保存，立即生效」。
- Scenario「主动固化」：随版本概念取消，**不再实施**。
- Scenario「审计」：域侧把 live 变更降形后并入同一条 `employee.updated`
  （`after.liveConfig*` + `liveConfigSource="live"`），只记字段名/形状/计数，不抄自由文本；
  `services/domain/tests/test_live_config.py` 锁定。

## 6. 历史证据台账（P5 收口，保留原文以便追溯）
- 缺证据：Scenario「调整预算上限」——现实现与 Scenario 相反：
  `web/src/modules/employee-detail/EmployeeDetailModulePage.budgetVersion.test.tsx:153`
  断言「点保存发 POST /api/employee-versions（零 PATCH）」、`:195` 断言「已创建版本 v4」，
  而 Scenario 要求「不产生新版本」。P1 改口径后该 Scenario 待重写或删除。
- 证据：Scenario「调整知识范围」→ `EmployeeDetailModulePage.test.tsx:2734`
  （保存只换 `knowledgeScopes`，生效配置随新版本反映新范围）。
- 缺证据：Scenario「主动固化」——3.4 未开工，版本页没有固化入口，无用例可指认。
- 缺证据：Scenario「改预算」——审计写入在域侧（`l2-dataplane/services/domain/versions.py:279`，
  `employee.live_config_changed` 只记字段名与来源）；本仓 `web/src` 测试盘没有该断言，
  门禁语料也不含外部仓测试（本仓无该读口）。
