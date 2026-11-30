# 5.4 两档截图与 DOM 读数（board / runs / usage）

2026-12-01，现役 entry `assets/index-DapzmI7X.js`（本拍零源码改动，未重建 dist）。

## 一、六张图与目标块

| 页 | 路由 | 目标 testid | 预期文案 | 图 |
|---|---|---|---|---|
| board | `/work` | `tsk4-plan-gap` | 本视图不提供派人建议 | `or-5-4-board-1440x900.png` / `-375x812.png` |
| runs | `/work?tab=runs&window=all` | `run6-mix-p95-label` | 95 分位耗时 | `or-5-4-runs-1440x900.png` / `-375x812.png` |
| usage | `/overview?tab=usage` | `usg4-no-forecast` | 本卡不做预估 | `or-5-4-usage-1440x900.png` / `-375x812.png` |

三页各取一个「本 change 新增/改写的关键块」，都是看不见就等于没交付的那一处：看板的能力边界声明、运行卡的分位标签、用量卡的「不推算」声明。

## 二、机器读数（`readout-5-4-shots.json`，`ok:true / fails:[]`）

| 页/视口 | boundingBox（x,y,w,h） | 宽度相等 | 文案命中 | 命中文案（截断） |
|---|---|---|---|---|
| board/1440x900 | 231, 158, 1176×57 | ✔ 1440=1440 | ✔ | 本视图不提供派人建议：上游任务读口没有候选人与预算字段，只有一个截止时间。排期需在任务系统里做。 |
| board/375x812 | 11, 220, 353×111 | ✔ 375=375 | ✔ | 同上（折行后 111px 高，未缩字号） |
| runs/1440x900 | 935, 457, 148×15 | ✔ 1440=1440 | ✔ | 95 分位耗时（不是平均耗时） |
| runs/375x812 | 26, 439, 148×15 | ✔ 375=375 | ✔ | 同上 |
| usage/1440x900 | 839, 463, 530×17 | ✔ 1440=1440 | ✔ | 月底预估：上游没有推算读口，本卡不做预估，也不拿日花费 × 天数外推；本窗口实际实扣见本卡第一格。 |
| usage/375x812 | 41, 430, 293×34 | ✔ 375=375 | ✔ | 同上（折两行 34px） |

每条都满足总控的四项：`top ≥ 0`、`height > 0`、`width > 20`、`textContent` 命中预期句；宽度判据为 `documentElement.scrollWidth === innerWidth` **且** `body.scrollWidth === innerWidth`。

## 三、取图方式（与口径逐条对应）

1. **视口截图，非 fullPage**：`page.screenshot({ fullPage: false })`。这张脸上壳层锁 `h-dvh`、真滚动在内层 pane，`fullPage` 是 no-op，早前踩过。
2. **等待**：`goto(waitUntil: "domcontentloaded")` + 等目标 testid `attached` + 显式 `waitForTimeout(2500)` settle；全程不用 `networkidle`。
3. **先滚动再量**：`locator.scrollIntoViewIfNeeded()` 后 300ms 再取 `boundingBox()`，保证「在视口里」不是靠猜。
4. 两档视口 1440×900（无触摸）与 375×812（`hasTouch` / `isMobile`），`deviceScaleFactor: 1`。

## 四、诚实登记

- 六张都是**现役 entry** 的实机图（`index-DapzmI7X.js`），不是旧图；本拍零源码改动，未重建 dist。
- `runs` 腿用 `window=all`（现役最新 run 停在 11-22，默认 7 天窗是空的）；空窗口态的两档图已由 3.2 的 `or-32-empty-*` 覆盖，本次不重复。
- `usage` 腿的目标块选「不推算」声明而不是 tokens 三格：本环境 `dashboard_usage=degraded`，三格文案会随上游状态变，用它做「文案命中」判据会把环境状态绑进截图判据；三格的两档图已由 4.1 的 `or-tokens-*` 覆盖。
- 目标块之外未做逐元素溢出扫描；横向溢出只用文档/body 宽度判据（375 档两页均 375=375）。

## 五、自验

- 本拍零源码改动：未跑 vitest、未 `npm run build`；`tsc --noEmit -p tsconfig.app.json` = 0（形式门槛）。
- 9122 `/` = 200，仍引 `assets/index-DapzmI7X.js`。
- 探针可重跑：`node docs/_artifacts/overview-runs/_probe-5-4-shots.mjs`（`WB_BASE` 可覆写，`SETTLE_MS` 可调）。
