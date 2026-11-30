# Tasks: console-overview-runs

> **只读勘查结论（2026-12-01，见 `evidence-survey.md`）**：
> - **BLOCKED**：`1.1`（任务读口无「可派人/预算/排期」字段）、`2.1`（运行读口无「总步骤数 M」，只有 `lastEventSeq`）。
> - 可做：1.2、2.2、3.1/3.2/3.3、4.1/4.2、5.x；6.1 归档须先得准予。
> - 写口：三处均无；本 change 不新增读口/写口。

工量：S < 0.5 天，M 0.5–1.5 天，L > 1.5 天。依赖写在各条末尾。

## 1. 看板卡下一步提示

- [ ] 1.1 **BLOCKED（2026-12-01 勘查）**：任务读口 `Task` 无「可派人候选 / 预算 / 排期」字段（`dueAt` 只是截止时间）；
  四支分支无取证方式。解阻需任务读口补候选与预算判定字段；解阻前不得编造建议人选。
  **降级形态已交付（1.2）**：看板常显能力边界声明，不是空白页。原文：看板卡补下一步提示区，按任务读口字段分支：可派（带建议对象）/ 无合适员工 /
  预算不足 / 已排期（M，依赖任务读口回传可派人、预算、排期字段）
- [x] 1.2 字段未回传时输出「缺读口」文案，不编造建议人选（S，依赖 1.1 的分支判定）
  - 落地（总控 2026-12-01 口径：BLOCKED 不能什么都不显示，改「降级但真实」）：看板页头下常显声明块 `tsk4-plan-gap`，
    标题逐字「本视图不提供派人建议：上游任务读口没有候选人与预算字段，只有一个截止时间。排期需在任务系统里做。」，
    明细列出上游实际字段并点名缺「候选人、预算与排期时刻」；位置在筛选 chips 之前 ⇒ 不随筛选/空集/读失败消失。
  - 单测 `tasks.plan.gap.test.tsx` 2 例（有任务时逐字 + 无「建议人选：」「建议指派」；空集时仍常显且与「还没有任务」并存），
    `vitest run src/modules/tasks` 3 files / 27 passed。
  - 实机 `readout-1-2-plan-gap.json` ok:true / fails:[]：1440 高 57px、375 高 111px，两档 docWidth==innerWidth（1440/1440、375/375），
    编造人选 0，非 2xx 0；图 `or-plan-gap-{1440x900,375x812}.png`。
  - 自验：tsc(app)=0；build entry `assets/index-CtsN8PJt.js`，9122 root/引用/entry 均 200。证据 `evidence-1.2.md`。

## 2. 看板卡进度与步骤计数

- [ ] 2.1 **BLOCKED（2026-12-01 勘查）**（N/M 支已转出 proposal「未纳入本次变更」；降级支已由 2.2 交付）：运行读口只给 `lastEventSeq` 与事件流，**无总步骤数 M**，进度条无分母；
  解阻需运行读口回传 `progress{current,total}` 或步骤计划。原文：进行中卡补「第 N/M 步」+ 进度条 + 当前 run 标识（M，依赖任务/运行读口回传
  步骤进度）
- [x] 2.2 缺总步骤数时不画进度条、写缺读口，禁止 0/0 与凭空百分比（S，依赖 2.1）
  - 降级形制（总控 2026-12-01 口径）：事件时间线下方新 `StepsLine`，`run6-steps-executed` 写
    「已执行 N 步（上游不提供总步骤数，故不画进度条）。」+ `data-steps-source="lastEventSeq"`；
    缺号 `run6-steps-unknown` 写「上游未提供执行步数。」，不写 0 步；全页无 `role="progressbar"`、无「已完成 x%」。
  - delta：N/M 支已转出（`proposal.md`「未纳入本次变更」）；spec 改为「进行中运行只报已执行步数，不画进度条」2 Scenario。
  - 单测 `runs.steps.test.tsx` 2 例（含 progressbar null 断言）；变异短路有值分支 ⇒ 1 failed/1 passed，还原 2 passed。
  - 实机 `readout-2-2-steps.json` ok:true：两档均「已执行 5 步…」，progressbar 0、「已完成 x%」0，宽 1440/1440 与 375/375；图 `or-steps-{1440x900,375x812}.png`。
  - 自验：tsc(app)=0、`vitest run src/modules/runs` 19 files/227 passed、entry `assets/index-DsV4N7gN.js` 与 9122 对账 200、validate --strict valid。证据 `evidence-2.2.md`。

## 3. 运行构成汇总块

- [x] 3.1 运行 tab 常驻「运行构成」卡：成功/失败/待审批分布条 + 平均耗时 / P95 /
  失败主因 kv（M，依赖：无；先交付结构）
  - 落地：`RunMixCard` 六条分状态计数（`run6-mix-count-*`，缺项「上游未提供」不补 0）、样本数 `run6-mix-samples`、
    成功率 `run6-mix-rate`（仅样本>0 报百分比 + 分子/分母原文；样本 0 写「—（窗口内无样本）」）、
    p95 标签改「95 分位耗时（不是平均耗时）」+ 常显 `run6-mix-no-avg`「上游不提供平均耗时字段」、
    跨域声明 `run6-mix-approvals-note`「待审批属审批域，本页不取。」、空窗口 `run6-mix-empty`「该窗口没有运行记录」。
  - 顺带修真缺陷：`?window=all` 时 `sinceIso` 取纪元起点，读口 day 分桶上限 90 天回 400 `run.stats_range_too_large` ⇒
    整卡失败；改为请求时收窄到近 90 天并在卡内常显 `run6-mix-range-note` 说明（列表窗口语义不变）。
  - 单测 `runs.mixcard.test.tsx` 6 例；变异（样本 0 分支短路）→ 1 failed/4 passed，还原 6 passed。
  - 实机 `readout-3-1-mixcard.json` ok:true（两档 p95 35 ms、样本 85、`100%（成功 85 / 样本 85）`、宽 1440/375 无溢出）。
  - 证据 `evidence-3.1.md`；自验 tsc(app)=0、runs 233 passed、entry `assets/index-BLz_txzU.js`。
- [x] 3.2 空窗口时保留卡并写「窗口内无运行」；与「读取失败」文案分开（S，依赖 3.1）
  - 落地：`runStats.ts` 的 `useRunStats` 加 `reload`（attempt 并入依赖）；空窗口文案逐字「窗口内没有运行记录。」；`totals === null` → `run6-mix-fail`「运行统计读取失败：<原因>」+ `run6-mix-retry` + 否定句；新增 `phase === "empty"` 分支挂 `run5-split-empty` 与 RunMixCard（3.1 时空窗口整卡消失，本次修）。
  - 单测 `runs.mixcard.test.tsx` 8 例（原 6 + 3.2 两例）：空窗口断言六条计数真 0 / 样本 0 / p95「—」/ 卡在 / 无失败块；失败断言原因 + 重试 + 无空窗口块 + 卡标题仍在；两处互斥断言只判卡内（页面筛选器也有「读取失败」状态词）。
  - 变异：`phase === "empty"` 短路 ⇒ 1 failed / 7 passed；删失败块 ⇒ 1 failed / 7 passed；均还原后 8 passed。
  - 实机 `readout-3-2-empty-vs-fail.json` ok:true / fails:[]（两档 × 空窗口 / 500 两腿）；图 `or-32-{empty,fail}-{1440x900,375x812}.png`。
  - 诚实登记：空窗口为真样本；失败腿为 route 合成 500；重试行为只由单测覆盖；列表自身 error/denied 时不出卡。
  - 自验：tsc(app)=0、`vitest run src/modules/runs` 20 files / 235 passed、entry `assets/index-Dl1yLShC.js` 与 9122 对账 200。
- [x] 3.3 样本不足时 P95 位置写样本数不给分位值；失败主因取最高频失败类，分类缺读口
  时写未接入（M，依赖 3.1 与失败分类字段）
  - 落地（2026-12-01，总控 @2915 裁定后改写为两条腿）：
    - 样本不足（`SAMPLE_FLOOR=30`）：`p95` **保留数值**，其后追加「样本 N 条，不足 30 条，P95 仅供参考。」（`run6-mix-p95-note`）；样本充足或无样本数时不出这句，免得把确定的分位值读成区间。
    - 失败主因：上游统计无分类字段 ⇒ 卡内固定写「失败主因：上游未提供分类字段，本卡不归因。」（`run6-mix-reason-gap`）；原「按失败行文案聚类取前二」整段删除（前端措辞不等分类），`RunMixCard` 不再接 `rows`。
  - 单测 `runs.mixcard.test.tsx` 8→11 例（低样本标注、充足不标注、不归因）；变异 `< SAMPLE_FLOOR` → `< 0` ⇒ 1 failed/10 passed，还原 238 passed。
  - 实机 `readout-3-3-samples.json` ok:true：live 两档样本 85 / p95 35 ms / 无仅供参考句 / 归因声明在 / 宽 1440 与 375；synthetic 样本 12 / p95 37 ms / 仅供参考句逐字。图 `or-33-{live-1440x900,live-375x812,synthetic-low-1440x900}.png`。
  - 证据 `evidence-3.3.md`；自验 tsc(app)=0、runs 20 files/238 passed、entry `assets/index-Dpgv0Uzc.js`。

## 4. 用量页三项诚实标注

- [x] 4.1 token、日桶成本、月底预估三格改为「未接入 + 原因」呈现，移除裸「—」（S，
  依赖：无）
  - 落地：`UsageRead.dashboard` 读 `sources.dashboard_usage`；`TokenValue` 三分支——有值照原文 / degraded→「未接入：用量上报超时」+ `usg4-token-degraded`「上游报了 degraded，不是没跑过…不写 0」/ 缺项→「未接入」+ `usg4-token-missing`；成本卡新增 `usg4-no-forecast`「上游没有推算读口，本卡不做预估，也不拿日花费 × 天数外推」。
  - 三种沉默分开：degraded=上游自报数据不全、missing=回包没这项、failed=请求失败（走既有 usg4-error）；degraded 与 missing 的文案互不套用。
  - 成本并存：日桶成本仍取 run-stats buckets.costUsd，tokens 未接入不影响成本显示（单测断言 `$1,284.42` 与三格未接入同屏）。
  - 单测 `usage.tokens.na.test.tsx` 4 例；变异（degraded 判定短路）⇒ 1 failed / 3 passed，还原 4 passed。
  - 实机 `readout-4-1-tokens.json` ok:true / fails:[]：两档 × 两腿（live 真 degraded / synthetic 有值），三格、说明行、成本、预估句、宽 1440/1440 与 375/375 全符合；图 `or-tokens-{1440x900,375x812}-{live,ok}.png`。
  - 自验：tsc(app)=0；`vitest src/modules/duty` 19 files / 261 passed；build entry `assets/index-C7K8nMOx.js`，9122 root/引用/entry 均 200。证据 `evidence-4.1.md`。
- [x] 4.2 合计与推算排除未接入项：token 不进合计、日桶缺失时预估不给数字（S，依赖 4.1）
  - 合计只在三格全有真值时给（`usg4-token-total`「合计 <和> tokens（本页相加…）」）；任一格未接入写「不可合计：<格名>未接入」，页面不存在任何合计数值（实机断言 `合计\s*[\d,]+` 不匹配、精确和不出现）。
  - 上游自带合计 `usg4-token-upstream-total` 标注「上游给的合计，不是本页相加」，含缺项时写明「不能与上方三格对账」，与本页合计不混。
  - 衍生指标：本页无 token 衍生指标（`每 token|日均.*token` grep 0），口径②属不适用；运行侧「日均 N 次」分母为真实读数天数。
  - 单测 `usage.tokens.total.test.tsx` 4 例；变异（永不合计）⇒ 1 failed / 3 passed，还原 4 passed。
  - 实机 `readout-4-2-total.json` ok:true：两档 live=不可合计且无合计数字；两档合成全真值=1,370,245；宽 1440/1440 与 375/375。
  - 自验：tsc(app)=0；`vitest run src/modules/duty` 20 files / 265 passed；entry `assets/index-BSqk2al1.js`（9122 root/entry 200）。证据 `evidence-4.2.md`。

## 5. 测试与证据

- [x] 5.1 行为用例：空窗口运行构成块存在且无 0 均值/0 P95（M，依赖 3.2）
  - 落点 `web/src/modules/runs/runs.behaviour.empty.test.tsx`（3 例）：①空窗口六条计数文本 `"0"`、样本 `"0"`、p95 与平均值位 `"—"`、卡内无 `0 毫秒|0ms|NaN|Infinity`（整页另查 NaN/Infinity）②空窗口腿卡内无「读取失败」、`run6-mix-fail`/`run6-mix-retry` 均 null ③失败腿有失败块与重试、卡内无「窗口内没有运行记录」、六条计数节点不出现（不拿 0 顶）。
  - 配套源码改动：构成卡新增显式「平均耗时 —」行（`run6-mix-average`），此前只有卡底一句声明、没有可断言的「平均值位」。
  - 顺带修测试自身缺陷：`ConsoleCard` 渲染成 `div.console-card` 而非 `<section>`，3.1〜3.3 的 `cardText()` 用 `closest("section")` 导致否定断言恒空过；已改 `.closest(".console-card")`，改后 runs 22 files / **244 passed**（结论仍成立，只是此前没被真正检验）。
  - 变异三条各打红自己那条（p95 空值写 `0 ms` / 空窗口放重试 / 失败壳掺空窗口句），均还原后 3 passed，源码 diff 为空。
  - 真页面腿由 3.2 `readout-3-2-empty-vs-fail.json` 承担；两档截图不在本拍重拍（源码有改动，旧图会缺新行），归 5.4 按新 entry 重拍。
  - 证据 `openspec/changes/console-overview-runs/evidence-5.1.md`；自验 tsc(app)=0、runs 244 passed、build entry `assets/index-BWHMIcNr.js` 与 9122 对账 200。
- [x] 5.2a 行为用例：进度缺总步数时不绘制进度条（含缺号与失败不改状态）（S，依赖 2.2）
  - 落地：`web/src/modules/runs/runs.behaviour.steps.test.tsx` 3 例 ——「① 有执行步数：报告 N 步，且详情块里没有任何进度条形制」「② 缺号：写「上游未提供执行步数」，不写 0 步，也不画进度条」「③ 详情读失败：运行状态不被改写，且给出请求编号」。
  - 判据只判目标块（详情块内 `progress` / `role=progressbar` / 百分比形制；`run5-row-0` 的 `data-status` 与 `aria-label`），不扫整页（3.2 教训）。
  - 变异三条各打红自己那条：给 N 插 progress ⇒ ①红；缺号改成「已执行 0 步」⇒ ②红；失败态丢 requestId ⇒ ③红；均还原后 3 passed。
  - 证据 `evidence-5.2a.md`；自验 tsc(app)=0、runs 21 files/241 passed；零源码改，entry 仍 `assets/index-Dpgv0Uzc.js`。

- [ ] 5.2 行为用例：进展缺总步数时不绘制进度条；下一步提示四种分支各一条（M，
  依赖 1.1、2.2）
  - **拆分（2026-12-01，总控 @2933 裁定）**：5.2a 已落地（见上）；**5.2 剩余分支＝「下一步建议」四支（可派 / 无合适员工 / 预算不足 / 已排期），随 1.1 解阻**（任务读口补候选人与预算判定字段）。不新开 change，解阻后在本条内补齐。
- [x] 5.3 行为用例：三项未接入不进合计、预估依赖缺失不给数（M，依赖 4.2）
  - 落地：新增 `web/src/modules/duty/usage.tokens.nototal.test.tsx` 4 例（缺一项 / degraded / 全真值 / 上游合计单列），判据全部落在 token 卡 `div.console-card` 内（容器用 `must(...closest(".console-card"))`，取不到即抛）。
  - 卡内不出现 `合计\s*[\d,]{1,}` 形制；全页不匹配 `0\s*个?\s*token`、不含「0 输入」；上游合计出现时卡内不出现正向句「（本页相加：输入」（该句含「不是本页相加」的否定态，直接判 `not.toContain("本页相加")` 会自伤）。
  - 变异两条：M1 把不可合计改成部分和 ⇒ 3 failed/1 passed；M2 把上游合计当本页合计 ⇒ 1 failed/3 passed；均还原后 4 passed，`UsagePage.tsx` git diff 为空（零产品改动）。
  - 预估：4.1 已常显「本卡不做预估，也不拿日花费 × 天数外推」，本拍只保证合计位不因预估缺失造数。
  - 证据 `evidence-5.3.md`；自验 tsc(app)=0、`vitest run src/modules/duty` 21 files / 269 passed；零产品改动，9122 仍引 `assets/index-BfRCtSPb.js`。
- [x] 5.4 9122 实机 1440 / 375 两档截图与 DOM 读数，覆盖 board / runs / usage 三页
  - 六张视口图（非 fullPage）：`or-5-4-{board,runs,usage}-{1440x900,375x812}.png`；探针 `docs/_artifacts/overview-runs/_probe-5-4-shots.mjs`，读数 `readout-5-4-shots.json` **ok:true / fails:[]**。
  - 目标块与文案：board `tsk4-plan-gap`「本视图不提供派人建议」、runs `run6-mix-p95-label`「95 分位耗时」、usage `usg4-no-forecast`「本卡不做预估」；每条均 scrollIntoView 后取 boundingBox（top≥0 / h>0 / w>20）并命中 textContent。
  - 宽度：六张 `documentElement.scrollWidth === innerWidth` 且 `body.scrollWidth === innerWidth`（1440=1440、375=375）。
  - 读数：board 1176×57 / 353×111、runs 148×15 / 148×15、usage 530×17 / 293×34。
  - 证据 `evidence-5.4.md`（六图与目标块 / 读数表 / 取图方式逐条对应口径 / 诚实登记：runs 用 window=all 因默认 7 天窗为空、usage 选「不推算」而非随上游状态变的 tokens 三格）。
  - 自验：本拍零源码改动，未重建 dist；tsc(app)=0；9122 仍引 `assets/index-DapzmI7X.js`。
  （M，依赖 1–4）

## 6. 收尾

- [x] 6.1 `openspec archive console-overview-runs`，把 `overview-runs` 并入主 specs
      - 准予留痕：总控 2026-12-01 复核通过（delta 4 Req / 11 Scenario，被删两支 grep 0；proposal 转出段在；scenario 证据闸 OK；list 仍含该 change 说明未抢跑），明确「准予归档」。
      - 执行：`openspec archive console-overview-runs -y --json` → archivedAs `2026-12-01-console-overview-runs`，totals added 4 / modified 0 / removed 0 / renamed 0。
      - 随迁 17 项（proposal / design / tasks / specs/overview-runs/spec.md / evidence-1.2、2.2、3.1、3.2、3.3、4.1、4.2、5.1、5.2a、5.3、5.4、6.1、survey）。
      - 主 specs 新增 `openspec/specs/overview-runs/spec.md`（4 Requirement / 11 Scenario），主 specs 由 8 项变 9 项。
      - 校验：`openspec validate --all` → `Totals: 17 passed, 0 failed (17 items)`；`openspec list | grep -c overview-runs` = 0（不再列）。
      - git 坑照旧：新 archive 路径不暂存旧路径删除，须再 `git add openspec/changes/console-overview-runs`。
  （S，依赖 1–5 完成）
  - **归档前自检（2026-12-01 起为硬步骤）**：
    1. `node scripts/check-scenario-evidence.mjs console-overview-runs` 必须 OK —— 当前读数
       `OK：1 个 change、11 条 Scenario 均有证据引用。`（exit 0）；
    2. `openspec validate --strict console-overview-runs` 必须 valid（当前 valid）；
       未实现的「任务可派 / 任务不可派」两支已删除并转出，详见 `evidence-6.1.md`；
    3. 回执问「准予归档？」，等总控回准予再执行 `openspec archive`。
