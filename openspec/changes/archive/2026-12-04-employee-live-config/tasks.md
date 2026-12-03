# Tasks: employee-live-config

> **已归档 2026-12-04**：本 change 被 P1「配置即版本」推翻，见 `archive-note.md`。
> 未勾项 **2.1 / 3.1 / 3.4 / 4.2 全部撤回不实施**（live PATCH 与「固化当前配置」在版本即配置的
> 模型下不存在）；其余已勾项为 l2-dataplane 既有实现，保留作证据。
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
- [ ] 2.1 字段白名单补齐六字段
  - **未打勾（P5 现查结论）**：`bff-v4-serve/apps/console/field_allowlist.py:21-27` 的
    `/api/employee` 只放行头字段，注释明写六字段「只能走版本写口 POST /api/employee-versions，
    不得进 PATCH」；`:37-41` 的版本白名单才含 `knowledgeScopes`/`skillRefs`/`grantIds`/
    `budget`/`responsePolicy`/`memoryScope`。gap 报告引的 `:26-36` 正是这段排除注释，不是补齐。
    P1「配置即版本」已改口径：如需恢复 live PATCH 通道，须产品另行拍板。
- [x] 2.2 改后读口透出 `liveConfig` 与「已覆盖 vN」标记
  证据：`bff-v4-serve/apps/console/server.py:500`（回包注释「必带 liveConfig/overrides」）、
  `:1081-1098`（`liveConfig`/`overrides` 透传与派生）；
  `bff-v4-serve/apps/console/tests/test_bff_effective_config_live.py:14`
  （`test_upstream_live_config_and_overrides_pass_through`）。

## 3. 控制台
- [ ] 3.1 预算与成本改为可编辑（上限），保存即生效
  - **部分（12-03 改口径）**：按钮已改「保存为新版本」
    （`web/src/modules/employee-detail/EmployeeDetailModulePage.tsx:2728`），
    注释 `:602-603`「预算 2026-12-03 起改走写新版本」；不再是「保存即生效」，本项口径待重写。
- [x] 3.2 知识与范围改为可编辑（多选分区）
  证据：`EmployeeDetailModulePage.tsx:2734` 用例「知识范围：保存写新版本（六字段齐全 +
  新 knowledgeScopes），不 PATCH、不承诺立即生效」；实现 `:3220-3280`
  （`buildKnowledgeVersionBody`，只替换 `knowledgeScopes`）。
- [x] 3.3 左栏移除「经版本」标签，恢复「可改」
  证据：`EmployeeDetailModulePage.tsx:605-615`（`CONFIG_SUBS` 中 `budget`/`knowledge` 均
  `writable: true`）；全文 `grep 经版本` 0 命中。
- [ ] 3.4 版本页补「把当前配置固化为新版本」
  - **未开工**：`EmployeeDetailModulePage.tsx:2893 VersionsSection` 只有「与生效版对比」
    （`:2951` 附近），无固化按钮。

## 4. 验证
- [x] 4.1 域侧单测与 BFF 测试通过
  证据：`l2-dataplane/services/domain/tests/test_live_config.py`（10 例）；
  `bff-v4-serve/apps/console/tests/test_bff_effective_config_live.py:14/34/39`。
- [ ] 4.2 端到端：改预算 → 不改版本 → 生效配置与界面一致
  - **未开工且剧本过期**：3.1 已改「写新版本」，「不改版本」的前提不成立，需重写剧本后另跑。

## 5. Scenario 证据台账（P5 收口）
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
