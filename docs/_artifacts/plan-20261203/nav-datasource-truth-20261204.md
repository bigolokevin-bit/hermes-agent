# 导航读口文案纠偏（2026-12-04）

## 问题
侧栏 22 个 tab 的 `dataSource` 文案仍停在「接口建设中 / 对接核实中 / 未开放」，
而对应读口早已上线；tooltip 与页面内真读数互相矛盾，属假状态。

## 逐条取证（实测 2026-12-04）
| 行 | 旧文案 | 实测 |
|---|---|---|
| #1 值班台 | 聚合接口建设中 | `/api/overview/summary` 200（员工数/今日运行/今日成本/待批，逐项带 source 与 asOf）；页面分项读取，摘要兜底今日成本 |
| #9 人员目录 | 统一用户体系，对接核实中 | 成员台账 `/api/employees`、计数 `/api/employee-stats`、矩阵 `/api/matrix`、身份 `/api/auth/me` 均 200 |
| #10 组织与部门 | 组织架构数据，对接核实中 | `/api/departments` 200（含 parent_id / path / has_children） |
| #11 角色与权限 | 角色与权限数据，对接核实中 | `/api/identity/roles` 200（2 个角色，role_name/type/user_count）；逐动作权限确无读数，文案明说 |
| #12 知识空间 | 读取接口未开放，诚实空态 | `/api/knowledge/spaces` 200（3 个空间，docCount/last_sync_at） |
| #20 默认设置 | 配置接口尚未开放 | `/api/config` GET 200（只读）；写口 405 未开放——「只读可读、写口未开放」 |

## 改动
- `web/src/shell/routes.ts`：六行 dataSource 改为按实测口径描述（保留 `planned` 行为位不动）。
- `web/src/modules/system/manifest.ts`、`modules/people/tabNav.ts`、`modules/org/tabNav.ts`：同源文案同步。
- `web/src/shell/console.test.tsx`：把断言从旧串改为新串（产品文案变更，测试先改后跟）。

## 门禁
- `npx tsc --noEmit -p tsconfig.app.json` → 0
- `npx vitest run src/shell src/modules/identity src/modules/knowledge src/modules/system src/modules/people src/modules/org` → 111 files / 615 tests passed
- 全量 `npx vitest run src` → 1 failed / 4952 passed（唯一红＝既有 font-scale 棘轮，待决策⑧）
- `node_modules/.bin/vite build` → 0；entry `assets/index-DuIRSl9Z.js` = 9122 所引
- 375 腿 `/overview` → 52/52 PASS，fail=0，notMeasured=0

## 未动（真缺口，别误改）
- 知识「数据源」「入库状态」「检索」「文档详情」读口实测 404（`knowledge.not_wired` / `console.unknown_route`），页面措辞正确。
- 模型价目 `/api/models/pricing` 404（`SEKOI_MODEL_PRICING_FILE` 未配），是配置项不是代码缺陷。
- `modules/access/` 为未引用的孤儿模块，属待决策③，不在本格处理。
