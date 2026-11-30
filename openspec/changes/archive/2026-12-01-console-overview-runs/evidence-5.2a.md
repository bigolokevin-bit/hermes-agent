# 5.2a 行为用例：进度不画 / 缺号不写 0 / 失败不改状态

2026-12-01。按总控 @2915 ① 与 @2933 四条：5.2 拆开，**5.2a 落地但不勾 5.2**；剩「派人下一步」分支随 1.1。

## 一、5.2a 覆盖的三件，各由哪条用例证明

测试文件：`web/src/modules/runs/runs.behaviour.steps.test.tsx`（jsdom + `createRoot` + `MemoryRouter`，`vi.mock("@/lib/api")` 的 `fetchJSON`）。

| 覆盖项 | 用例 | 判据（只判目标块，不扫整页） |
|---|---|---|
| 不画进度条 | ①「有执行步数：报告 N 步，且详情块里没有任何进度条形制」 | 详情块（`run5-detail` / `run5-detail-error`）内 `querySelector("progress")` 与 `[role="progressbar"]` 均为 null；块内不匹配 `已完成\s*\d+\s*%`；同时文本为「已执行 7 步（上游不提供总步骤数，故不画进度条）」。 |
| 缺号不写 0 步 | ②「缺号：写「上游未提供执行步数」，不写 0 步，也不画进度条」 | `run6-steps-executed` 为 null；`run6-steps-unknown` 文本含「上游未提供执行步数」；块内不匹配 `已执行\s*0\s*步`；progress / progressbar 仍为 null。 |
| 失败不改状态 + 请求编号 | ③「详情读失败：运行状态不被改写，且给出请求编号」 | 详情 500（`ApiError` 带 `requestId: "rid-run-500-behaviour"`）后：列表行 `run5-row-0` 的 `data-status` 仍为 `running`、`aria-label` 仍含「运行中」（状态来自列表读数，失败不补假状态）；详情块内含该 requestId；且**不先报步数**（`run6-steps-*` 均 null、块内不匹配 `已执行\s*\d+\s*步`）。 |

## 二、变异验红（三条各打红自己那条）

| 变异 | 改法 | 结果 |
|---|---|---|
| M1 给 N 加一条 progress | `StepsLine` 有值分支插入 `<progress value={lastEventSeq} max={lastEventSeq+1} />` | ① 红（`1 failed / 2 passed`） |
| M2 把缺号读成 0 步 | 缺号分支改成渲染「已执行 0 步」（同一 testid） | ② 红（`1 failed / 2 passed`） |
| M3 失败态丢请求编号 | 详情错误分支 `failure={{...detail.failure, requestId: null}}` | ③ 红（`1 failed / 2 passed`） |

三次均 `cp /tmp/rm52a-bak.tsx` 还原，之后 **3 passed**；`git diff --stat` 该源文件为空（改动只留在测试档）。

## 三、5.2 未覆盖分支与依赖

- 5.2 原文还要求「下一步提示四种分支各一条」（可派 / 无合适员工 / 预算不足 / 已排期）。
- 这四支依赖**任务读口给出候选人与预算判定**；该读口目前只有 `dueAt`，四支全无取证方式 ⇒ **5.2 保持未勾**，内联「5.2a 已落地；剩余分支（下一步建议）随 1.1 解阻」。
- 不新开 change：解阻时在同一 change 内补齐 5.2，避免换皮规避。

## 四、诚实登记

- 三条用例全部走 jsdom mock；真页面腿已由 2.2 的 `_probe-2-2-steps.mjs`（两档真运行、progressbar 0）与 3.2 的失败腿承担，本节不重复截图。
- 第 ③ 条不是「真写腿」：本 change 三处都无写口，「不改状态」指**前端不因读失败改写状态读数**；用 requestId 在场证明这是可追溯的一次失败读数。

## 五、自验

- `npx --prefix web tsc --noEmit -p web/tsconfig.app.json` = 0。
- `vitest run src/modules/runs` → **21 files / 241 passed**（原 20/238 + 新 3）。
- 本拍零源码改动（变异已还原），未重建 dist；9122 仍引 `assets/index-Dpgv0Uzc.js`。
