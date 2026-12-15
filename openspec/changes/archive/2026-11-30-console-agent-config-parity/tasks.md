# Tasks: console-agent-config-parity

## 1. 纯前端（先做，不依赖域侧）

- [x] 1.1 配置变更 diff 视图：版本列表每行可「与当前生效版对比」，逐字段显示 现在 → 拟发布，标 新增/删除/修改；缺字段显示「上一版无此字段」，不补默认值（`b5ff8e8be1`：9 项字段、纯读零请求、137 passed）
- [x] 1.2 保存态四分：`saving` / `saved.published(vN)` / `saved.localOnly` / `failed`；文案写清「已写进档案」与「已发布为 vN」是两件事（`278d46c5ca`：四态 testid + 不猜规则，140 passed）
- [x] 1.3 数据来源与采集时刻：身份/生命周期/权限/版本/工具/技能/模型 七块各标来源与时刻；无读口写「无读口」，不铺破折号（`6f528272ba`：9 处来源行含技能独立行，143 passed）
- [x] 1.4 字段级校验：岗位职责长度、生效时间不得早于上一版、授权 ID 形态、技能名与工具组名存在性；错误定位到字段（`dc085687c6`：四类校验+未就绪跳过，152 passed）
- [x] 1.5 工具/技能开关会话侧端到端：停用一组后开新会话，确认工具面真少一组（不只验 `config.yaml`）｜实测 `emp-217a91ba`：停用 web → 新会话 `19 tools · 45 skills`（原 21），恢复 → `21 tools · 45 skills`，全程只用会话首屏读数、未看配置文件

## 2. 域侧字段（需迁移）

- [x] 2.1 `access_mode` 字段（owner / allowlist / open）＋ allowlist 上限 50 的服务端校验（域侧 `ecf498ea07`；迁移 023/023b）
- [x] 2.2 BFF 读口与写口透传 `access_mode`，非法值 400（`3690ba62`；对话写口派发前准入，拒绝 403 零派发）
- [x] 2.3 前端访问控制三态 + 成员名单读真读口（`2fac8f54b7` 三态与增删、`3e435bcb1a` 名单改读 `GET employee-access-members`；161 项绿；空名单文案「名单为空，当前只有负责人可访问。」）

## 3. 治理面

- [x] 3.1 字段白名单双拦：提案时校验 + 生效时再校验，两次都返回结构化错误码（BFF `4877d839`：`field_allowlist.py` 六目标，入口 400 `config.field_not_allowed` 零回源，构造上游体前同函数再拦；`test_field_allowlist.py` 7 例 + 写口两例，全绿）
- [x] 3.2 审计只记目标与字段名，不记正文（域侧 `42872c4f`：`employee.updated` 原先抄 title/name/department 取值，已改 `{"fieldNames":[...]}`；新增 canary 用例扫全租户审计行证明 jobDescription / changeNote / responsePolicy 正文进不去；`services/domain/tests` 1157 passed）

## 4. 收尾

- [x] 4.1 全链验收（域侧真调用，已复原）：`emp_217A91BA…` 加成员 u_probe → `accessMode=allowlist` → `access-check(u_probe)={allowed:true,reason:allowlist}`、`access-check(u_other)={allowed:false,reason:allowlist}`；回退删成员 + `accessMode=owner` 后 `access-check(u_probe)={allowed:false,reason:owner}`
- [x] 4.2 归档本 change 并将 `agent-config-parity` 能力并入 specs（已归档，spec 在 openspec/specs/agent-config-parity）
