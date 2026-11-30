# 2.4 写口未接通的按钮禁用并说明原因

日期：2026-12-01 ｜ 任务：`2.4 写口未接通的按钮禁用并说明原因，不允许静默无反应（S，依赖 2.2、2.3）`

## 一、为什么本拍只能做「禁用 + 说明」

- 连接器写口族（新建 / 停用 / 重新授权 / 同步触发 / 探测）在控制台**没有路由**（`console.unknown_route`），且 `console-connector-ports` 0.1 已查明 **Bisheng 上游不存在连接器能力族**（openapi 728 条路径中含 `connector`/`probe` 均 0 条）。
- 故 2.1 / 2.2 / 2.3 全部为 BLOCKED（等产品侧拍板自建连接器服务或改由员工域承接），本拍交付的是它们的**诚实降级形态**：按钮常在、一律禁用、原因可见、点击不发任何请求。

## 二、落地（`web/src/modules/knowledge/KnowledgeModulePage.tsx` + `knowledge.css`）

1. 连接器卡内新增操作条 `<div class="knv-conn-actions" data-testid="knv-connector-actions">`，含三个 `type="button"` 的禁用按钮：
   - `data-testid="knv-connector-action-新建连接器|测试连接|同步"`，均带 `disabled` 与 `aria-disabled="true"`；
   - 每个按钮 `title="写操作未接通：上游没有连接器接口，这个按钮不会发出任何请求。"`；
   - 同条内 `data-testid="knv-connector-actions-note"` 给出可见原因：「写操作未接通：新建、探测、同步都需要上游连接器接口，当前环境没有该能力，按钮保持禁用。」
2. 表格「操作」列：原 `—` 改为 `未接通`（`data-testid="{testid}-ops-{row.id}"`），行内不再有可能被误点成「无反应」的按钮。
3. `knowledge.css` 新增 `.knv-conn-actions`（flex 换行）、`.knv-conn-btn`（细边框、`cursor:not-allowed`、禁用态透明度），与页面既有 token 一致。

## 三、机器判据（`_probe-2-4-write-disabled.mjs` → `readout-2-4-write-disabled.json`）

两腿，1440×900，真登录态：`live`（不拦，读口 404 ⇒ 缺读口态）与 `ready`（route 合成一行连接器 `src_probe`）。

| 腿 | 卡状态 | 三个按钮 | 说明行 | 操作列 | 点击后写请求数 | 页面宽 |
|---|---|---|---|---|---|---|
| live | `unwired` / len 0 | 均 present+disabled+aria-disabled+title 含「写操作未接通」，无越界 | 在，「写操作未接通：新建、探测、同步都需要上游连接器接口…」 | 无行（0 行） | **0** | 1440=1440 |
| ready | `ready` / len 1 | 同上 | 同上 | `未接通`，行内 button 数 **0** | **0** | 1440=1440 |

- 判据（写进脚本，结果 `ok:true, fails:[]`）：按钮都在且 `disabled`、`aria-disabled="true"`、title 含原因、右缘 ≤1440；说明行在且含「写操作未接通」；**点击三个按钮后 GET 之外的 `/agent-api/*` 请求数仍为 0**（证明不是静默假按钮，而是真的不发请求）；ready 腿操作列文案为「未接通」且无按钮。
- 图：`kn-connectors-2-4-live.png`、`kn-connectors-2-4-ready.png`。

## 四、单测（`knowledge.connectors.test.tsx` 新增 describe「写操作 2.4」+2 例）

1. 缺读口态下三按钮在、`disabled`、`aria-disabled="true"`、title 含「写操作未接通」、说明行在；**点击「测试连接」后 `fetchMock` 调用次数不变**。
2. 有行时 `knw5-ingest-tasks-ops-src_ops` 文本为「未接通」且单元格内无 `button`。

## 五、诚实登记

- 按钮是**禁用占位**，不是可用功能：没有任何写路径，点了也不会发请求（探针已证 0 写请求）。
- 「新建连接器」抽屉（2.2）、行操作（2.3）、真实探测（2.1）仍为 BLOCKED，解阻条件同上（产品侧拍板）。
- 本拍未改任何读口、未改 BFF / 域侧、未新增路由。

## 六、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**；`-p tsconfig.json` → exit 0（空跑）。
- `node_modules/.bin/vitest run src/modules/knowledge` → **82 files / 345 passed**（原 343 + 新 2）。
- `npm run build` → `hermes_cli/web_dist/index.html`（1250 bytes，mtime 2026-12-01 01:27），entry **`assets/index-BOHM5MrN.js`** + css `index-lsZO16Vn.css`；9122 `/` = **200** 且引同一 entry，entry/css 取回均 **200**。
