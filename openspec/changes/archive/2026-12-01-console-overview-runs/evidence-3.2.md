# 3.2 空窗口与读取失败分陈

2026-12-01。任务原文：`3.2 空窗口时保留卡并写「窗口内无运行」；与「读取失败」文案分开（S，依赖 3.1）`。

## 一、三条口径对位

| 口径 | 落点 | 判据 |
|---|---|---|
| 两种情形一眼可分 | 空窗口 `run6-mix-empty` =「窗口内没有运行记录。」；失败 `run6-mix-fail` =「运行统计读取失败：<原因>」+ `run6-mix-retry` 重试 | 单测两条互斥断言（空窗口无 fail 块、失败无 empty 块）+ 探针两腿互为反证 |
| 卡必须保留 | 3.1 时构成卡只在列表 `ready` 时挂载，空窗口整卡消失；本次在 `phase === "empty"` 也挂 `run5-split-empty`（左：失败详情空态说明；右：RunMixCard） | 探针 `splitEmpty=true`（两档） |
| 失败也保留卡壳 | `totals === null` 分支保留标题/卡底可用性，内容区给原因 + 重试 + 一句「这不等于「本窗口没有运行」」 | 探针 `hasTitle=true` 且 `retry=true` |

## 二、落地

`web/src/modules/runs/runStats.ts`

- 新增 `RunStatsHook extends RunStatsData { reload: () => void }`；`useRunStats` 增加 `attempt` 计数并入 effect 依赖，返回 `{ ...state, reload }`。这样失败态的重试不会丢掉整个卡。

`web/src/modules/runs/RunsModulePage.tsx`

- `totals === null` 分支改为 `run6-mix-fail`：原因句「运行统计读取失败：…」+ `run6-mix-retry`（「重新读取运行统计」）+ 否定句（避免把缺数读成 0）。原 `phase === "loading"` 分支不变。
- 空窗口文案由「该窗口没有运行记录。」改为逐字「窗口内没有运行记录。」。
- 新增 `phase === "empty"` 分支：`run5-split-empty` 内左侧「窗口内没有运行记录，也就没有可归因的失败。」+ 右侧 `RunMixCard`；空窗口下六条计数为真 0、样本 0、p95「—」。

## 三、单测与变异

`web/src/modules/runs/runs.mixcard.test.tsx` 由 6 例扩到 **8 例**（新增 describe「3.2：空窗口与读取失败必须一眼区分」2 例）：

1. 空窗口：`serve(..., { listRows: "none" })` → `run5-split-empty` 在、`run6-mix-empty` 含「窗口内没有运行记录」、`succeeded` = `0`、`samples` = `0`、`p95` = `—`、`run6-mix-fail` 为 null、卡内不含「运行统计读取失败」。
2. 读取失败：`serve(..., { statsFails: true })` → 页面仍有「运行构成」、`run6-mix-fail` 含「运行统计读取失败」、`run6-mix-retry` 在、`run6-mix-empty` 为 null、卡内不含「窗口内没有运行记录」；点重试后 `/api/run-stats` 请求数增加（before < after）。

变异（各自只打红自己那条，均还原后 8 passed）：

- 把 `phase === "empty"` 分支条件短路为 `false` ⇒ 用例 1 红（`Tests 1 failed | 7 passed`）——证明「卡在空窗口保留」被用例守着。
- 删掉 `totals === null` 的失败块（渲染 `null`）⇒ 用例 2 红（`Tests 1 failed | 7 passed`）——证明「失败态原因 + 重试」被用例守着。

踩到并修正的一处：首版失败块的否定句写成「这不等于「窗口内没有运行记录」」，与「失败态不得出现该句」的断言自伤（页面自带否定句的老坑）；改为「这不等于「本窗口没有运行」」。

另一处：互斥断言原先扫整页 `body.textContent`，被页面筛选器里的「读取失败」状态词误伤；改为取卡内最近 `section` 的文本（`cardText()`），只判卡内。

## 四、实机（`readout-3-2-empty-vs-fail.json`，`ok:true / fails:[]`）

探针 `docs/_artifacts/overview-runs/_probe-3-2-empty-vs-fail.mjs`（chrome + storageState；两档 1440×900 / 375×812；每档两腿）：

| 腿 | 读数 |
|---|---|
| live 空窗口（`/runs?window=7d`，现网最新 run 停在 11-22） | `empty` =「窗口内没有运行记录。」；`run6-mix-fail` 缺失；成功计数 `0`、样本 `0`、p95 `—`；`run5-split-empty` 在；卡内无「运行统计读取失败」；doc 1440/1440 与 375/375 |
| synthetic 500（route 拦 `**/agent-api/api/run-stats**`） | `fail` =「运行统计读取失败：运行统计这次没读到，数字留空，不按 0 算。」+ 重试按钮；`run6-mix-empty` 缺失；卡内无「窗口内没有运行记录」；页面仍有「运行构成」；doc 1440/1440 与 375/375 |

图：`or-32-empty-{1440x900,375x812}.png`、`or-32-fail-{1440x900,375x812}.png`。

## 五、诚实登记

- 空窗口是**真样本**（现网 7 天窗无运行）；失败腿是 route 合成的 500，因为「读口真故障」不可按需制造。
- 重试的行为（请求次数增加）只有单测覆盖；实机只证按钮存在与文案。
- 列表自身 `phase === "error"` / `"denied"` 时构成卡仍不渲染：那种情况整页已有错误面板与重试，卡再出现会给两套不同的失败说法；本条只按口径覆盖「空窗口」与「统计读取失败」。

## 六、自验

- `npx --prefix web tsc --noEmit -p web/tsconfig.app.json` = 0。
- `vitest run src/modules/runs` → **20 files / 235 passed**。
- `npm run build` → entry **`assets/index-Dl1yLShC.js`**；9122 `/` = 200、引用命中 1、`/assets/index-Dl1yLShC.js` = 200。
- 探针 `ok:true / fails:[]`（两档 × 两腿）。
