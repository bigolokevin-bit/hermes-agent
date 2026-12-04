# 夜班续跑（2026-12-04 04:00–09:00）——四格假缺口收口

主题：控制台「页面说没有读口，其实上游有数据」这一类缺陷（假缺口 / 假状态）。
每格独立提交、独立门禁；写口与读口均以磁盘/接口回读为证。

## ① tenant 配额假缺口（双仓）

- 页面断言「租户资料与配额上限接口尚未接入（GAP-TEN-01）」，20 处「未接入/待核实」。
- 实测 Bisheng `GET /api/v1/user/tenants` 与 `/api/v1/quota/effective` 均 200 + 真数据；
  `-1=不限, 0=禁止, 正数=上限`。
- BFF `26c5dbe3`：只读 `/api/tenant-quota`（HTTP 与 `status_code` 双判；半成功带
  `tenantError`/`quotaError`；`-1`/`0` 原样；12 例新测试）。
- 前端 `6c05f0d3ae` + 追修 `0ad1a4024a`：租户卡真名称/短码/状态；「平台资源配额」逐资源
  上限/本人已用/租户已用/剩余；员工/运行/并发/预算/存储五行改「平台配额未覆盖此指标」
  （这些指标本无平台配额，原「接口未接入」是错的）；存储不再与配额行双源。
- 真机经 9122 回读 200：Default Tenant、10 条配额、`knowledge_space` 租户已用 3/不限、
  存储 `<0.01 GB`。

## ② 能力页凭据假缺口（hermes `20ac9e925b`）

- 页面写「凭证/开关没有读口」，但它自己抓的 `/api/messaging/platforms` 就带
  `enabled` 与 `env_vars[].is_set`。
- 解析并上屏：已启用平台逐行「已配置/未配置/状态未知」+ `n/m 已设置`；未启用只报数量；
  真零单独空态；明文永不上屏。
- 真机：Feishu 2/2 已设置、API server 无必需凭据、另有 29 个未启用。

## ③ identity 角色定义假缺口（双仓）

- 页面写「角色定义没有读口（/api/roles 404）」——404 是 BFF 路由缺失，不是平台缺口。
- Bisheng `GET /api/v1/roles` 一直 200（role_name/type/department/user_count/readonly）。
- BFF `bea58059`：`/api/identity/roles` 只读代理（双判、四态、truncated，7 例测试）。
- 前端 `b22e3332a4`：矩阵行取平台角色与 `user_count`，读不到才退回台账；权限矩阵逐动作
  确实无读数（`/{id}/menu` 只给菜单可见性），格子仍 `—`，说明改为真。
- 真机经 9122 回读 200：2 个角色。

## ④ 侧栏 dataSource 陈旧文案（hermes `35011067ee`）

六处按实测读口改写：值班台、人员目录、组织与部门、角色、知识空间、默认设置。
例：角色「平台角色定义与成员角色字段（逐动作权限无读数）」；知识空间
「知识空间登记（/api/knowledge/spaces；读不到时显示原因）」。

## 门禁读数（每格实测，最终值）

| 项 | 读数 |
|---|---|
| `npx tsc --noEmit -p tsconfig.app.json` | 0 |
| 全量 `npx vitest run src` | 1 failed / 4952 passed（唯一红＝既有 `font-scale.test.ts`，待决策⑧） |
| `node_modules/.bin/vite build` | 0；entry `assets/index-DuIRSl9Z.js` = 9122 所引 |
| BFF `bash scripts/check-python-tests.sh` | TOTAL failed=0 passed=3328 |
| 375 `assert-375` 各格目标页 | 52/52 PASS |

## 盘点结论（explorer 全仓扫描后人工纠错）

- 剩余「没有读口」多数为真：知识 sources/ingest/search/document-detail（404
  `knowledge.not_wired`）、模型价目（`SEKOI_MODEL_PRICING_FILE` 未配置）、逐动作权限、
  按模型成功率/429/P95、检查点快照清单、任务级成功率等。
- settings 八卡仍写「配置值当前不可读」，而同页 `ProviderKeyTable`/`ConfigTables`/
  `ConfigGaps` 已直读 `/api/config`（GET 200，写口 405）。但骨架字段与 config 键不一一
  对应（如「最大并发运行」vs `max_live_sessions`），直接填值是换名假接——下一格应先做
  与 `ConfigGaps` 一致的四态声明（missing/zero/provided/failed），再逐键核对。
- 身份页「最近管理员操作」卡：`/api/audit` 200 有数据，接哪几列属产品取舍。

## 待拍板（未动）

① 飞书 secret 轮换（等用户新 app secret）；⑧ font-scale 棘轮（既有红）；
⑫ 概览采集时刻结构性为空三选一（A 需重启 8103）。
