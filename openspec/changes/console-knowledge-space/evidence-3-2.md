# 3.2 故障态取证：断网 / 5xx 各模拟一次（故障态与真零可区分 · 块位不消失）

日期：2026-12-01 ｜ 任务：`3.2 断网/5xx 各模拟一次，确认故障态与真零可区分、块位不消失（S，依赖第 2 节）`

## 一、怎么模拟（脚本 `docs/_artifacts/knowledge-space/_probe-faults-3-2.mjs`）

playwright + chrome + 登录态 `docs/_artifacts/parity-own/storageState.json`，1440×900，页面 `/knowledge`，只拦知识页的两条读口（`/agent-api/api/knowledge/spaces*`、`/agent-api/api/documents*` 及其别名），静态资源与其它读口照常走真链路：

| 情形 | 注入方式 | 期望落态 |
|---|---|---|
| 断网 | `route.abort("internetdisconnected")` | 故障 |
| 5xx | `route.fulfill(502, {"code":"probe.forced_5xx",...})` | 故障 |
| 真零（对照） | `route.fulfill(200, {"items":[],"asOf":"2026-12-01T00:00:00.000Z"})` | 真空集 |

## 二、读数（`readout-3-2-faults.json`，**ok:true / fails:[]**）

| 情形 | spaces 块 | docs 块 | grants | memory | data-block-count | 页面宽 |
|---|---|---|---|---|---|---|
| 断网 | `error` · 故障 · 有重试 | `error` · 故障 · 有重试 | `unwired` | `unwired` | 4 | 1440/1440 |
| 5xx | `error` · 故障 · 有重试 | `error` · 故障 · 有重试 | `unwired` | `unwired` | 4 | 1440/1440 |
| 真零 | `empty` · 真空集 · **无重试** | `empty` · 真空集 · **无重试** | `unwired` | `unwired` | 4 | 1440/1440 |

### 三态文案（可见文案 + title 细节）

- 故障（断网）：可见「故障」+「这次读取没有成功：不拿 0 或样例顶替。原因：这次读取没有成功，新鲜度读不到；数据面的状态见上方主面板。」；块 title「数据服务当前不可达，请检查连接后重试。」
- 故障（5xx）：同上可见句；块 title「数据服务暂时没有响应，请稍后重试。」
  - 两者可见文案共用台账人话句（页面对所有非 403/404 失败同一句），网络与上游的差别落在块 title 的 `statusDetail`（`ApiError.message`）里；**不编造具体报错码上屏**。
- 真空集：可见「真空集」+「读口已接通，本次回包 0 条——真空集（不是缺读口，也不是故障），数据截至 2026-12-01 08:00。」，无重试按钮。

三态两两不同（`distinct.emptyVsOffline / emptyVs5xx / offlineVs5xx` 均 `true`，比较键 = 标签 + 可见正文 + title）。

### 重试腿（故障态下点击「重试」）

| 情形 | 发出的请求数 | 重试后状态 | 重试后正文 |
|---|---|---|---|
| 断网 | 1 | `error`（仍故障） | 仍「这次读取没有成功…」，未出现「真空集」 |
| 5xx | 1 | `error`（仍故障） | 同上 |

即：重试是真实请求（命中计 1），失败仍如实记故障，不会把故障翻成 0/真空集。

## 三、判据（脚本内，全绿）

1. 三种情形下四块都在（`data-block-count == 4`），每块状态文案非空；页面无横向溢出。
2. 断网 / 5xx：spaces 与 docs 落 `error`、标签「故障」、正文含「这次读取没有成功」、有重试按钮，且**不**出现「真空集」。
3. 真零：spaces 与 docs 落 `empty`、标签「真空集」、正文含「真空集」，**不**出现「这次读取没有成功 / 这条读口没有接通」，且**无**重试按钮。
4. 无路由的 grants / memory 在三情形下恒 `unwired`（不被故障带偏）。
5. 重试腿：请求数 ≥1、重试后仍 `error`。

## 四、诚实登记

- 「真空集」是注入 `200 {items:[]}` 得到的合成回包（本环境真数据有 3 空间 / 1 文档，不可能自然空）；三态对照用它只为证明**文案与状态可分**，不代表现网存在空空间台账。
- 230 行脚本首版把「真空集」判据写成词表匹配，被文案里的否定句「不是缺读口，也不是故障」误伤（假红）；已改为匹配**正面句**（「这次读取没有成功」「这条读口没有接通」），并把 offline/5xx 的区分改到 title（`statusDetail`）比较。
- 断网用 `route.abort` 模拟，不真拔网线；5xx 用 502 合成，不制造真实上游故障。

## 五、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**；`-p tsconfig.json` → exit 0（空跑）。
- `node_modules/.bin/vitest run src/modules/knowledge` → **81 files / 333 tests passed**。
- 本拍零源码改动（只加探针与证据），未重建 dist；9122 `/` 仍 **200** 并引 `assets/index-DLn62vee.js`。
