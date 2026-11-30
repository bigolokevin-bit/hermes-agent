# 4.2 逐块点入验收 — 证据

任务：`4.2 逐块点入验收：从摘要轨每个入口能到达对应分区，被移除的块在分区页可找到｜工量 S｜依赖 2.1`

- 员工：`emp_86A81CE8FF6F42E187BCF2B540`（AgentOS 产品助理）
- 环境：9122（`l7-ops/ops/v4_proxy.py`）+ BFF 8092，entry `assets/index-C9lhWr5d.js`（4.1 重建留下的那一代，本拍未改源码、未重建）
- 登录态：`docs/_artifacts/parity-own/storageState.json`（`node web/scripts/login-refresh.mjs` 刷新，whoami=200 才写；凭据不入库）
- 脚本：`_walk-4-2.mjs`（chrome headless，1440×900，`storageState` 复用；每次回裸地址 `/employees/<EMP>` 重取工作台再点）
- 读数：`readout-4-2.json`，**`ok: true, fails: []`**（8 条点击腿 + 13 条被移除块腿）

## 一、摘要轨与四门 chips 真点击（8 条）

判定：点完 URL 必须带目标 zone 词，且分区锚必须在 DOM 里出现（锚缺失即失败）。

| # | 入口（可见文案） | 链接 | 落点 URL | 分区锚 |
| --- | --- | --- | --- | --- |
| 1 | 卡「身份与四道门」· 去配置 → | `?zone=capability` | 同 | `edcfg-cap`（配置 → 能力与技能） |
| 2 | 卡「预算」· 成本 → | `?zone=usage` | 同 | `ed5-zone-runs-wrap`（`usage` 归运行分区：RunsZone + UsageZone 成本块） |
| 3 | 卡「能力」· 能力 → | `?zone=capability` | 同 | `edcfg-cap` |
| 4 | 卡「最近运行」· 看全部 → | `?zone=runs` | 同 | `ed5-zone-runs-wrap` |
| 5 | 门 V1 群@通过 | `?zone=permission` | 同 | `edcfg-perm`（配置 → 权限与授权） |
| 6 | 门 V2 ReBAC通过 | `?zone=permission` | 同 | `edcfg-perm` |
| 7 | 门 V3 引用未接策略 | `?zone=permission` | 同 | `edcfg-perm` |
| 8 | 门 V6 审批未通过 | `?zone=approvals` | 同 | `ed5-approvals`（证据 → 审批） |

要点：
- 卡链接是**真 `<a href>`**（读到的 href 与点完的 URL 一致），不是 JS 假跳；`zone=usage` 能落地靠 `parseShellZone` 的历史别名 `usage → runs`，与 2.4 预算行读口无关。
- 四门 chips 的门名与状态同时上屏（如「V1 群@通过 / V3 引用未接策略 / V6 审批未通过」），点击落的是**判定实体所在节**，不是门名的说明页。

## 二、被移除的 13 类块在分区页的承载（13 条）

判定：分区页出现对应承载锚，且该块语义在页面上真实可见；配置类的三块（工具 / 知识 / 版本）必须**从配置左栏逐节点入**后再核锚（防止只认左栏壳）。

| 被移除的块 | 分区页落点 | 实测承载 | 结果 |
| --- | --- | --- | --- |
| facts（基本） | `?zone=config` | `edcfg-rail` + `edcfg-id`（身份与组织） | ✅ |
| comms（通信与身份） | `?zone=permission` | `edcfg-perm`（权限与授权：授予 + 权限清单） | ✅ |
| skills（技能挂载） | `?zone=capability` | `edcfg-cap`（能力与技能） | ✅ |
| tools（工具与 MCP） | `?zone=config` → 左栏「工具与 MCP」 | `edcfg-tools` | ✅ |
| knowledge（知识与范围） | `?zone=config` → 左栏「知识与范围」 | `edcfg-knowledge-scopes`（「本员工可访问的知识范围 · 已选 2 个分区」） | ✅（附注见下） |
| access（访问与预算） | `?zone=permission` | `edcfg-perm`（授予 + 日/月/单次三限） | ✅ |
| approval（审批策略） | `?zone=approvals` | `ed5-approvals` | ✅ |
| versions（版本链） | `?zone=config` → 左栏「历史版本与对比」 | `edcfg-vers` | ✅ |
| changes（最近修改） | `?zone=audit` | `ed5-audit` + `ed5-zone-audit-row` 行列表（实测多行：11-30 11:52 / 11:49 / 10:49 …） | ✅ |
| tasks（派给的任务） | `?zone=tasks` | `ed5-zone-tasks-*`（本员工当前落诚实空态/加载态，非缺块） | ✅ |
| runs（运行记录） | `?zone=runs` | `ed5-zone-runs-wrap` + `ed5-zone-runs-row`（实测 12 行运行） | ✅ |
| steps（run 步骤） | `?zone=runs` → 点一行 | SPA 落 `/runs?run=rn_01M7DAJTBYB7BTNMK0AKEWYTGH`，详情含「事件时间线 · 共 2 步」「步骤详情」 | ✅ |
| events（相关事件） | `?zone=audit` | `ed5-zone-audit-row`（事件类内容归审计列表）；时间线形态在 run 详情（上一行已覆盖） | ✅ |

附注（诚实登记，不属本 change 缺块）：
- 知识节里「平台知识分区」与「知识文档」两块实测落 **denied 态**（`edcfg-spaces-denied` / `edcfg-docs-denied`，页面文案「这块数据还没接入，或你没有查看权限」），对应 4.1 已登记的 `404 /agent-api/api/knowledge/spaces`。员工侧知识范围卡本身有真数据（2 个分区），故该块承载成立。
- `steps` 与 `events` 不是「分区页独立卡片」，而是运行详情的时间线形态 —— 这与 `evidence-rail-cards.md`（1.3 盘点）对这两块的判断一致，本拍把「点得进去」这件事补成了实测。

## 三、自验

- `cd web && npx tsc --noEmit -p tsconfig.app.json` → **exit 0**（根 `tsconfig.json` 仍为空跑 project references，两跑都给过）。
- `node_modules/.bin/vitest run src/modules/employee-detail` → **9 files / 175 tests passed**。
- 本拍**零源码改动**（只新增取证脚本与读数、回填 tasks/evidence），故未 `npm run build`、未动 `hermes_cli/web_dist`；9122 对账沿用 4.1 的那一代：`/` → **200** 且引用 `assets/index-C9lhWr5d.js`，entry 取回 **200**。
- 浏览器 console 里的 404 与 4.1 登记的是同一组（`/api/status`、`/api/shared-metrics/consent`、dashboard-plugins 静态资源、`/agent-api/api/mcp/servers`、`/agent-api/api/knowledge/spaces`），本拍未新增错误族。
