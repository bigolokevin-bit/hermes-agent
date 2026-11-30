# 5.1 空窗口构成块：行为用例与一条测试自身的缺陷

## 一、四条口径对位

| 总控口径 | 落点 | 读数 |
|---|---|---|
| ① 块还在且空得对：section 存在、六条计数文本为「0」、样本 0、P95 与平均值位是「—」、页面无「0 毫秒 / 0ms / NaN / Infinity」 | `runs.behaviour.empty.test.tsx` 第 1 例 | 六条 `run6-mix-count-*` 全 `"0"`；`run6-mix-samples` = `"0"`；`run6-mix-p95` 与 `run6-mix-average` 均 `"—"`；卡内不匹配 `0\s*毫秒` / `0ms` / `NaN` / `Infinity`，整页另查 `NaN|Infinity` 亦无 |
| ② 与「读取失败」互斥（空窗口腿无失败句、无重试；失败腿无「窗口内没有运行记录」） | 第 2、3 例 | 空窗口腿卡内只含「窗口内没有运行记录」，`run6-mix-fail` 与 `run6-mix-retry` 均 null；失败腿 `run6-mix-fail` 含「运行统计读取失败」、重试在，卡内不含空窗口句，且六条计数节点整体不出现（失败壳不拿 0 顶） |
| ③ 判据只判构成卡内 | `card()` / `cardText()` | 只取 `run6-mix-*` 最近的 `.console-card` 容器；整页仅保留 NaN/Infinity 一条（这两串在任何正确页面上都不该存在） |
| ④ evidence 写清 jsdom 与真页面归属、截图为不重拍的原因 | 本文第二节 | — |

## 二、真页面腿与截图归属

本拍是 **jsdom 行为用例**（不连真读口）。真页面读数由 3.2 的 `readout-3-2-empty-vs-fail.json` 承担：live 空窗口（`/runs?window=7d`，现网最新运行停在 11-22）读到「窗口内没有运行记录。」、样本 0、p95「—」、`splitEmpty true`、`failAbsent true`。

**两档截图本拍不重拍、也不贴旧图冒充**。原因：本拍源码有一处小改动（新增「平均耗时 —」一行，见第三节），旧图会缺这一行；两档截图归 5.4（board/runs/usage 各 1440+375），届时按新 entry 重拍。

## 三、落地改动

1. `web/src/modules/runs/RunsModulePage.tsx`：构成卡 kv 区在「95 分位耗时」之后新增显式一行：

```tsx
<dt>平均耗时</dt>
<dd data-testid="run6-mix-average" title="上游不提供平均值：这一位不落数字，也不拿 P95 顶替">—</dd>
```

原先只有卡底一句「上游不提供平均耗时字段…」，**没有位置**可以断言「平均值位是「—」」；补上这一行后，口径①可被机器判定，读者也不会把「没有这一行」读成「忘了显示」。

2. **测试自身的缺陷（重要，已修）**：3.1〜3.3 的 `cardText()` 用 `closest("section")` 取卡内正文，但 `ConsoleCard` 渲染成 `div.console-card`（`src/components/console/ConsoleCard.tsx:26`），因此那些「卡内不含某句」的**否定断言恒空过**（正向断言会当场红）。本拍把 `runs.mixcard.test.tsx` 的 `cardText()` 一并改为 `closest(".console-card")`，改后 22 files / 244 passed，说明此前那些否定断言**结论仍然成立**，只是此前没有被真正检验。

## 四、变异验红（三条，各打红自己那条；均 `cp /tmp/rm51-bak.tsx` 还原）

| 变异 | 改法 | 结果 |
|---|---|---|
| M1 空值写成 0 | `totals.p95 === null ? "0 ms" : …` | 第 1 例红（1 failed / 2 passed） |
| M2 空窗口里给出重试 | 空窗口分支插一个 `run6-mix-retry` 按钮 | 第 2 例红（1 failed / 2 passed） |
| M3 失败壳里掺空窗口句 | 失败分支追加 `run6-mix-empty`「窗口内没有运行记录。」 | 第 3 例红（1 failed / 2 passed） |

## 五、自验

- `npx --prefix web tsc --noEmit -p web/tsconfig.app.json` → **0**。
- `vitest run src/modules/runs` → **22 files / 244 passed**（5.2a 时 21/241 + 新 3）。
- `npm run build` → entry **`assets/index-BWHMIcNr.js`**（index.html 1250B，06:40）；9122 `/` = 200 且引用同一 entry（命中 1）、entry = 200。
