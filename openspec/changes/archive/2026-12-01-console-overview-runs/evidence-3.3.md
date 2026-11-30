# 3.3 样本不足与失败主因：两条腿分开取证

2026-12-01。两条腿在**同一张卡**上，但文案各自可被断言、互不借用对方结论。

## 一、口径对位

| 口径（总控 @2915） | 落地 | 可断言处 |
|---|---|---|
| 样本不足时 P95 必须写「样本 N 条，不足 30 条，P95 仅供参考」，**保留数值** | `SAMPLE_FLOOR = 30`；`totals.p95 !== null && totals.sampleCount < 30` 时数值后追加一句 | `run6-mix-p95` 含 `37 ms`；`run6-mix-p95-note` 逐字 |
| 不因样本少就不显示，也不假装等同平均 | 数值照常在 `run6-mix-p95`；`run6-mix-p95-label` 仍是「95 分位耗时（不是平均耗时）」 | 同卡标签 + 数值并存 |
| 样本充足时不加这句（免得读成区间值） | 条件里要求 `sampleCount < 30`；`sampleCount` 缺失也不加 | 现网样本 85：`run6-mix-p95-note` 不存在 |
| 失败主因分类上游没有 ⇒ 卡内写「上游未提供分类字段，本卡不归因」，禁自行编类目 | 删掉原「按已加载失败行文案聚类取前二」的算法（`failedRows` / `reasons` 整段移除），改固定声明 | `run6-mix-reason-gap` 逐字；卡内不再出现「本页无失败」与聚类形式 |

## 二、代码

`web/src/modules/runs/RunsModulePage.tsx`
- 新增 `const SAMPLE_FLOOR = 30;`（注释写明「样本低于这个数时 P95 只作参考」）。
- `p95Note` 三条件同时成立才生成（有 totals、p95 有值、sampleCount 有值且 < 30）。
- `run6-mix-p95` 的 `<dd>` 内追加 `<span data-testid="run6-mix-p95-note">`。
- 失败主因 `<dd>` 改 `data-testid="run6-mix-reason-gap"`，内容逐字「失败主因：上游未提供分类字段，本卡不归因。」，title 说明「逐行失败原因仍列在下方的运行行里」。
- `RunMixCard` 不再接收 `rows`（原唯一用途是聚类；两处调用点同步去掉该 prop）。

## 三、单测与变异

`web/src/modules/runs/runs.mixcard.test.tsx` 8 → **11 例**，新增 describe「3.3」3 例：
1. `sampleCount: 12, p95: 37` → `run6-mix-p95` 含 `37 ms`、`run6-mix-p95-note` 含「样本 12 条，不足 30 条，P95 仅供参考」、全页仍有「95 分位耗时（不是平均耗时）」。
2. `sampleCount: 85` → 无 `run6-mix-p95-note` 节点（最后这句不能变成常显）。
3. `failed: 3` → `run6-mix-reason-gap` 逐字，卡内不含「本页无失败」、不含 `失败 3 ` 这类聚类输出。

**变异**：`totals.sampleCount < SAMPLE_FLOOR` → `< 0`（永不标注）⇒ `1 failed | 10 passed`；`cp /tmp/rm33-bak.tsx` 还原 ⇒ `238 passed`（runs 全模块 20 files）。

## 四、实机读数（`readout-3-3-samples.json`，ok:true / fails:[]）

探针 `_probe-3-3-samples.mjs`（chrome + storageState）：

| 腿 | 样本 | p95 | 仅供参考句 | 失败主因 | 宽 |
|---|---|---|---|---|---|
| live 1440×900 | 85 | 35 ms | 无（正确） | 「失败主因：上游未提供分类字段，本卡不归因。」 | 1440/1440 |
| live 375×812 | 85 | 35 ms | 无（正确） | 同上 | 375/375 |
| synthetic 1440（样本 12、p95 37） | 12 | 37 ms | 「样本 12 条，不足 30 条，P95 仅供参考。」 | 同上 | 1440/1440 |

图：`or-33-live-1440x900.png`、`or-33-live-375x812.png`、`or-33-synthetic-low-1440x900.png`。

## 五、诚实登记

- 现网样本 85 条，**样本不足是本环境的非真样本**，只有 synthetic 腿与单测覆盖；不拿真数据造低样本。
- 失败主因声明是本环境**真样本**（上游统计确实无分类字段），两档 live 均命中。
- 删掉的聚类算法原先在「本页已加载的失败行」上做，口径本就是局部样本；它被移除不是因为算错，而是因为它把前端措辞当成了分类——同一原因换个措辞就被算成两类。

## 六、自验

- `npx --prefix web tsc --noEmit -p web/tsconfig.app.json` = 0。
- `vitest run src/modules/runs` → **20 files / 238 passed**。
- `npm run build` → entry **`assets/index-Dpgv0Uzc.js`**；`curl 127.0.0.1:9122/` 200 且引用同一 entry。
