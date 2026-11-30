# 3.1 运行构成卡：五条口径与实测

## 一、口径对位

| 口径 | 落点 | 实机读数（两档一致） |
|---|---|---|
| p95 必须标「95 分位耗时，不是平均耗时」+ 常显「上游不提供平均耗时字段」 | `run6-mix-p95-label` = 95 分位耗时（不是平均耗时）；`run6-mix-no-avg` = 上游不提供平均耗时字段：本卡不显示平均值，也不拿 P95 顶替。 | p95 `35 ms`，无任何「平均耗时：数字」形制 |
| 分状态计数逐项来自 totals，缺项写「上游未提供」不补 0 | 六条 `run6-mix-count-{succeeded,failed,running,pending,cancelled,interrupted}`；`parseRunStats` 不再 `?? 0` | 85 / 0 / 1 / 0 / 0 / 0 |
| 成功率只在 `sampleCount > 0` 时报，并给分子/分母原文 | `run6-mix-rate` = `100%（成功 85 / 样本 85）`；样本 0 → `—（窗口内无样本）`；样本缺 → `上游未提供样本数` | 见上 |
| 跨域数字不在本卡 | `run6-mix-approvals-note` = 待审批属审批域，本页不取。 | 卡内无「待审批」计数 |
| 成本按 `costUsd`、空窗口整卡「该窗口没有运行记录」且 p95/成功率为「—」 | `run6-mix-empty`；p95 与 rate 的 null 分支 | 本次窗口有数据，空窗口分支由单测覆盖（见三） |

## 二、顺手修掉的一个真缺陷：全部时间窗口让整卡失败

实机打开 `?window=all` 时，构成卡一度不出现。追查：`sinceIso("all")` 返回纪元起点，而读口 day 分桶**上限 90 天**，直接回
`400 run.stats_range_too_large（day bucket range must be <= 90 days）` ⇒ 整卡「运行统计这次没读到」。

修法（`runStats.ts`）：请求时把起点收窄到 `now - 90d`，并在卡内常显 `run6-mix-range-note` =
「统计读口单次最多 90 天：本卡按近 90 天统计，上面的列表窗口仍按所选范围。」
即：不改变列表窗口语义，也不把 400 说成「没有运行」——而是把统计窗口的真实边界写出来。

## 三、单测与变异

`web/src/modules/runs/runs.mixcard.test.tsx`（6 例）：
1. p95 标签逐字 + 常显「上游不提供平均耗时字段」+ 全页无「平均耗时：数字」。
2. 成功率 `100%（成功 84 / 样本 85）`、样本数上屏、全页无 `0%`。
3. 样本数 0 → `—（窗口内无样本）`、p95 `—`、空窗口句在、无 `0%`。
4. 缺字段（cancelled / succeeded / sampleCount）→ 「上游未提供」/「上游未提供样本数」，其余计数照常。
5. 全部时间窗口 → 请求 `from` 落在 89–91 天前，卡内出现「统计读口单次最多 90 天」。
6. 跨域声明句逐字，卡内无 `run6-mix-count-approvals`。

**变异（已还原）**：把 `if (totals.sampleCount === 0) return "—（窗口内无样本）";` 短路 → 用例 3 红（`Tests 1 failed | 4 passed`）；
`cp /tmp/rm31-bak.tsx` 还原 → 6 passed。

## 四、实机探针

`docs/_artifacts/overview-runs/_probe-3-1-mixcard.mjs`（chrome + storageState，`/runs?window=all`，两档）
→ `readout-3-1-mixcard.json`（**ok:true, fails:[]**）：
- 两档均 `p95Label` 逐字、`p95 35 ms`、`noAvg` 在、`samples 85`、`rate 100%（成功 85 / 样本 85）`、六计数在、`approvalsNote` 逐字、`rangeNote` 在；
- `hasAvgNumber false`、`hasZeroPercent false`、`docWidth/bodyWidth/innerWidth` 分别 1440/1440/1440 与 375/375/375；
- 图 `or-mix-{1440x900,375x812}.png`。

## 五、诚实登记

- 空窗口与缺字段分支在本环境没有自然样本（现网 `?window=all` 有 85 条），只由单测覆盖；探针额外跑的是「全部时间被收窄」的真实分支。
- 「成功 85 / 样本 85」的分母是 `sampleCount`（上游定义的可用样本），不是 `runs`（含运行中的 1 条）；这一点在 `run6-mix-rate` 的 title 里写明。
- 失败主因仍按本页已加载失败行统计（`failedRows`），不是全量；3.3 再处理分类缺读口的声明。

## 六、自验

- `npx --prefix web tsc --noEmit -p web/tsconfig.app.json` = 0。
- `vitest run src/modules/runs` = **20 files / 233 passed**。
- `npm run build` → entry **`assets/index-BLz_txzU.js`**；9122 `/` = 200、页面引用命中 1、entry = 200。
