# 能力页「技能账本」读数收口（2026-12-04 round6）

## 为什么要改

`web/src/modules/capabilities/SkillsPane.tsx` 的技能台账读 `/api/skills`。在 9122 上该路径被
`v4_proxy` 白名单优先发给 Hermes 本机（`gap-surface.md:97`），拿到的是**本机运行时已装技能**
（裸数组 44 条，元素只有 `name/description/category/locked/enabled/usage/provenance`），
而页面按**域治理台账**形状（`skillId/version/sharedCount/scope`）渲染。后果：

1. 版本列硬画、44 行全是「—」，违反本页自己写的「缺的列整列不画」。
2. 共享范围筛选无条件出现，但没有任何一行有 scope。
3. 副行写「44 个已发布」——本机接口没有「发布」语义，而域治理台账 `GET /v1/skills`
   返回 `{items:[]}`（真空，非假 0）。`status-ledger-20261204.md §276` 已明确要求：
   展示「已安装 44 / 已登记 0」时**必须两列分开命名**，否则是读者眼里的自相矛盾。
4. 卡尾写「台账只回传名称、版本、共享范围与挂载数」——与实际来源不符。
5. 「提案差异」写「上游无详情端点」——**假缺口**：`GET /api/skill-proposals/<id>`
   返回结构化 `{"detail":"Not Found"}`（上游透传），而非 `console.unknown_route`，
   证明详情端点在。

## 实测依据（2026-12-04 09:2x，带登录态）

| 路径 | 读数 | 定性 |
|---|---|---|
| `/api/skills`（9122，**无 cookie 也 200**） | 裸数组 44 条 | Hermes 本机技能库（非 console 面） |
| `/agent-api/api/skills` | 需登录；`{items:[],asOf}` | 域治理台账（真空，非假 0） |
| `/api/skill-proposals` | 需登录；`{items:[],nextCursor:null}` | BFF 提案列表 |
| `/api/skill-proposals/nope` | 404 `{"detail":"Not Found"}` | 详情端点存在（透传） |
| `/api/skills/toggle` | 写面：员工详情走 `/agent-api/api/skills/toggle` | 读写在两个前缀，已知 |

`#/skills` 实测重定向到 `#/capabilities`（`shell/routes.ts:334` 冲突表），
⇒ 本机 44 条技能**没有第二个可达页面**。

## 本拍改了什么

- `SkillsPane.tsx`
  - 新增 `showVersion = rows.some(r => r.version !== null)`；版本列表头与单元格、`colSpan` 都随它。
  - 共享范围下拉随 `showScope` 条件渲染；搜索框 placeholder 随「有版本/有范围」变化。
  - `CardHead action`：有版本或挂载时「版本与挂载」，否则「本机已装」。
  - 副行 `${count(published)} 个本机已装 · ${count(proposed)} 个提案 · — 个可发现`。
  - 真零空态：「技能台账里还没有技能（真零，不是加载失败）」。
  - 卡尾：「缺读口：能力标签、7 天调用（技能接口只回传名称、描述、分类、启停与累计调用；
    版本、共享范围、挂载数不在其中，缺的列整列不画）」。
  - 「提案差异」：改为「本卡只接提案列表与批准/驳回，还没接提案详情对照」。
- `panes.test.tsx`：4 处副行断言改「个本机已装」；新增用例「本机技能接口形状（无版本/共享/挂载）」
  钉住表头只剩 `["技能","状态"]`、共享范围下拉 0 个、单元格无空「—」。
- `capabilities.failure.reads.test.tsx`：空态文案同步。

## 门禁

- `npx tsc --noEmit -p tsconfig.app.json` ⇒ exit 0。
- `npx vitest run src/modules/capabilities` ⇒ **36 文件 / 232 例全过**。
- `node scripts/check-failure-copy.mjs` ⇒ 话术负债未上升。
- `./node_modules/.bin/vite build` ⇒ exit 0；entry `assets/index-C9Gt1rbR.js`，与 9122 首页一致。
- 实渲染（1440，登录态，先证 `/agent-api/api/employees` 200）：
  `sub="44 个本机已装 · 0 个提案 · — 个可发现"`、表头 `["技能","状态"]`、
  44 行、共享范围下拉 0 个、首行 `apple-notes / 可用`、`consoleErrors: []`。
- 375：`assert-375 --only-routes='#/capabilities'` ⇒ fail=0 notMeasured=0
  （注意 `--only-routes='#/capabilities?tab=skills'` 会匹配 0 条路由，改用不带 query 的形式）。

## 未做 / 待决策

见 `pending-decisions-20261204.md` ⑬：技能账本到底以哪个源为唯一事实源
（本机已装 44 / 域治理台账 0），以及要不要给本机 44 条另开可达页面。
本拍**不换源**：换到 `/agent-api/api/skills` 会让页面变全空，而 `#/skills` 已重定向，
等于删掉本机技能的唯一视图——属产品取舍。
