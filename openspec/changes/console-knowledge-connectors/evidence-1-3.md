# 1.3 三态文案分层：真零 / 缺读口 / 故障互不冒充，故障态带原因与重试

日期：2026-12-01 ｜ 任务：`1.3 三态文案分层：真零 / 缺读口 / 故障互不冒充，故障态带原因与重试（S）`

## 一、三态定义与本页落点

| 态 | 触发条件（状态机） | 连接器卡的可见文案 | 机器可判 |
|---|---|---|---|
| 缺读口 | 读口 403/404（fail-closed）⇒ `toSurf` → `{kind:"unwired"}` | 「数据源接入读口未接入」+ 「…接入或开通后，这里会按源逐行列出最近同步、同步状态与条目数；在此之前不展示样例，也不写「0 个源」。」+ 重试 + 申请开通 | `[data-testid="knw5-ingest-tasks"]` `data-state="unwired"`，挂 `-unwired` / `-retry` |
| 故障 | 读口 5xx/网络失败 ⇒ `{kind:"error", message}` | 「这次没能读到知识数据」+ 上游人话原因（如「数据源服务暂时没有响应，请稍后重试。」）+ 请求编号（有则显）+ 重试 | `data-state="error"`，挂 `-error` / `-retry`（`-unwired` 不出现） |
| 真零 | 读口 200 且回包行数为 0 ⇒ `{kind:"ready", value.rows=[]}` | 「接口已响应，但没有给出接入中的数据源；这不等于一个源都没有，也不显示 0 个。」 | `data-state="ready"`、`data-len="0"`，挂 `-empty`（`-unwired`/`-error` 均不出现） |

三态共用 `Surface` 组件（`KnowledgeModulePage.tsx`），本拍不改源码：组件已按 `state.kind` 分支渲染，真零由 `value.rows.length === 0` 单独成块，故三条分支天然互斥。把这条事实用测试与实机两条腿钉住，避免以后改文案时退化成「空表即真零」或「失败即缺读口」。

## 二、单测（`web/src/modules/knowledge/knowledge.connectors.test.tsx` 末尾新增 describe「三态分层 1.3」，+3 例）

1. **缺读口**：`fetchJsonStrict` 抛 `ApiError("数据源接入读口未接入", {status:404, body:"knowledge.not_wired"})` ⇒ 卡 `data-state="unwired"`、`-unwired` 含点名读口、`-retry` 在、`-empty`/`-error` 均不在；入库状态面同为 `unwired`。
2. **故障**：抛 `ApiError("数据源服务暂时没有响应，请稍后重试。", {status:502})` ⇒ `data-state="error"`、`-error` 含该原因、`-retry` 在、`-unwired` 不在。
3. **真零**：`{items:[], asOf}` ⇒ `data-state="ready"`、`data-len="0"`、`-empty` 含「不等于一个源都没有」，且 `-unwired`/`-error` 都不在。

判据只认状态机与各自块，**不做正文词表扫描**：页面文案本身含「不写「0 个源」」这类否定句，首版用 `text()` 断言 `not.toContain("0 个源")` 被自己的文案误伤成假红（已改为不扫正文）。

## 三、实机三腿（`docs/_artifacts/knowledge-connectors/_probe-1-3-three-states.mjs`）

1440×900、带登录态、页面 `/knowledge?tab=ingest`；用 `page.route` 分三腿造态（真 404 不拦 / 502 / 200 空集合），每次新 context，`readout-1-3-three-states.json` **`ok:true, fails:[]`**：

| 腿 | 造态方式 | `knw5-ingest-tasks` 状态 | `data-len` | 块 | 可见正文（截断） |
|---|---|---|---|---|---|
| unwired | 不拦截（真读口 404 `knowledge.not_wired`） | `unwired` | 0 | `-unwired` + `-retry` | 数据源接入读口未接入 … 也不写「0 个源」。请求编号：9b773eb75cdc |
| error | 502 `{code:"probe.forced_5xx"}` | `error` | 0 | `-error` + `-retry` | 这次没能读到知识数据 / 数据源服务暂时没有响应，请稍后重试。 |
| empty | 200 `{items:[], asOf}` | `ready` | 0 | `-empty` | 接口已响应，但没有给出接入中的数据源；这不等于一个源都没有，也不显示 0 个。 |

补充读数：三腿的入库状态面（`knw5-ingest-status`）分别为 `unwired`/`error`/`ready`；三腿页面 `scrollWidth == innerWidth == 1440`，无横向溢出。三张图：`kn-connectors-1-3-unwired.png`、`kn-connectors-1-3-error.png`、`kn-connectors-1-3-empty.png`。

**三态互不冒充**：脚本内置 `distinctStates`——三腿 `data-state` 两两不同（`unwired`/`error`/`ready`），为 `true`。

## 四、诚实登记

- 现网真读口仍 fail-closed 404，故「缺读口」是唯一真实可得的态；「故障」与「真零」由 `page.route` 合成（502 / 空集合），只证文案与状态机分层，不代表上游真实健康度。
- 「真零」在本环境自然不可得（连接器清单读口从未成功过），合成回包只用来验证「读口成功且为空」这一分支的文案，不声明上游确实没有连接器。
- 连接器的写口（新建/停用/重新授权）与同步触发仍无路由（0.1 已实证），本拍只做**读侧**三态分层，不给写按钮造可点态。

## 五、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**；`-p tsconfig.json` → exit 0（project references 空跑）。
- `node_modules/.bin/vitest run src/modules/knowledge` → **82 files / 343 tests passed**（原 340 + 新 3）。
- 本拍**零源码改动**（只加测试与探针），未 `npm run build`、未动 `hermes_cli/web_dist`；9122 `/` 仍 **200** 且引 `assets/index-B1q-Edv6.js`。
