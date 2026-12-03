# 拍 · 能力与接入四页的 503「进程旧代码」不再冒充「读取失败，可重试」

2026-12-04 夜班，一格。

## 之前的问题（可复现）

`web/src/modules/capabilities/paneApi.ts` 的 `readPort` 只分三类失败：404/明确 no-route →
`missing`；其余非 2xx → `error(read_failed)`；parse null → `error(bad_shape)`。
hermes 后台在「进程代码落后于检出」时回 **HTTP 503 + `{"detail":"Restart required: …"}`**，
落进 `read_failed`：屏上是「这次没能读取这项数据，请稍后重试。」+ 一个**永远不会变**的重试钮，
真因（进程要重启）只藏在 title 里的 HTTP 码。同一晚的模型目录就是这样被顶成「读不到」的
（见 `beat-models-catalog-20261204.md`）。

## 改法（只动读口层，不新建第四种 Read.kind）

`ReadFailure` 增加第三类 `stale`，判据唯一：**503 且 detail 命中 `Restart required`**。
`k` 仍是 `error`，所以五个的 `missing || error` 渲染分支、`readout` 的「截至 —」、
计数位的「—」全部不用改；只改两处语义：

- `paneApi.ts`：`isStaleProcess(env)` + 分支，note =「后台服务还在跑旧代码，这项数据要重启服务后才读得到。」
- `PaneBits.tsx`：`retryable` 仍只认 `read_failed`，所以 stale **不画重试钮**；注释补第三类。

工程语言（503 / Restart required / 进程名）不进句子层，符合该文件头部的既有约定。

## 证据

- `node_modules/.bin/vitest run src/modules/capabilities/panes.test.tsx src/modules/capabilities/models.idle.test.tsx`
  → **2 files / 23 tests passed**。原有用例「模型口 503 restart-required 时呈现故障」加三条断言：
  屏上有「后台服务还在跑旧代码」、**没有**「这次没能读取这项数据」、`cap-read-retry` 计数 **0**。
- `npx tsc --noEmit -p tsconfig.app.json` → exit 0。
- 全量 `node_modules/.bin/vitest run src` → **1 failed / 5008 passed (650 files)**，
  唯一红是既有 `components/ui/font-scale.test.ts` 乙条（现算 382 / 基线 292，HEAD 已知红，
  本次改动不含任何字号字面量）。新红 0。
- `node scripts/check-failure-copy.mjs` → 「OK：话术负债未上升。」（新句子没抬高棘轮）。
- `node_modules/.bin/vite build` → 成功；`hermes_cli/web_dist/index.html` 与 9122 实际引用一致：
  `assets/index-BidsaQ1q.js`（两处同读）。

## 边界

- 只覆盖 `/capabilities` 四页共用的 `readPort`。`employee-detail/modelChoice.ts` 早已自己识别
  `Restart required` 并摘出 HTTP 码，不改。其它模块（workflows/learning/…）各有自己的失败话术表，
  若也接 dashboard 新鲜度闸，另开拍。
- 没给 stale 加 title（`error` 分支只有 requestId），所以请求编号不展示——原来 `read_failed`
  会展示；这是有意的取舍：重试钮都没有了，编号的意义也随之下降。
