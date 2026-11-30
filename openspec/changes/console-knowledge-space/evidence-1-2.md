# 证据 1.2 — 三态文案落地（真零 / 缺读口 / 故障互不冒充，故障带原因与重试）

日期：2026-11-30　change：console-knowledge-space　依赖 1.1

任务原文：`1.2 三态文案落地：真零 / 缺读口 / 故障互不冒充，故障态带原因与重试｜S｜依赖 1.1`

## 一、三态定义（互不借用文案）

| 态 | 判据 | 状态词 | `data-state` | 块体文案 | 重试 |
|---|---|---|---|---|---|
| 真空集 | 台账 `ok`/`degraded` 且 **回包行数 == 0** | 真空集 | `empty` | 「读口已接通，本次回包 0 条——真空集（不是缺读口，也不是故障）」+ 采集时刻 | 无 |
| 已接入 | 台账 `ok`/`degraded`，行数 > 0 | 已接入 | `ok` | 「读口已接通，数据截至 …」+「本次回包 N 条」 | 无 |
| 已接入（形状不认识） | 回包没有可识别的行数组（`countRowsOf` = null） | 已接入 | `ok` | 只写接通，不写条数、**不当 0 条** | 无 |
| 缺读口 | 台账 `unwired`（403/404 反枚举同一句）或两个无路由块 | 缺读口 | `unwired` | 「这条读口没有接通：页面不拿 0 或样例顶替。」 | 无（无路由的块点了也只会再得 404） |
| 故障 | 台账 `failed`（非 403/404） | 故障 | `error` | 「这次读取没有成功：不拿 0 或样例顶替。原因：<台账人话原因>」 | **有** |

未读取 / 读取中保持 1.1 的 `idle` / `loading`，不与上述三态混用。

## 二、代码改动

1. `web/src/modules/knowledge/knowledge.ts`：新增 `countRowsOf(body): number | null` —— 只数行、不解析行内容；读不出行数组返回 `null`（形状不认识不能当 0）。复用私有 `rowsOf`。
2. `web/src/modules/knowledge/sourceReads.ts`：`KnmRow` 增 `rowCount: number | null`；`settleKnwOk` 写 `countRowsOf(body)`；`idleRow`/`markKnwLoading`/`settleKnwFail` 写 `null`。**台账仍不发请求**。
3. `web/src/modules/knowledge/KnowledgeSpaceBlocks.tsx`：
   - `BlockState` 增 `empty` 与 `ok.count`；`STATUS_LABEL` 增「真空集」。
   - `stateOf()`：`ok/degraded` 且 `rowCount === 0` → `empty`；`rowCount === null` → `ok` 但不写条数。
   - `bodyOf()` 增 empty 文案；error 文案拼上台账 `statusReason`（人话，原文 `statusDetail` 仍只进 title）。
   - **重试**：`error` 态的 spaces/docs 块给 `knw5-block-retry-<key>`，点击才 `fetchJsonStrict(同一条读口)` → `markKnwLoading` → `settleKnwOk/Fail`，结果回写台账，块位随之刷新；渲染本身请求数仍为 0。重试进行中显示 `knw5-block-pending`。
4. `web/src/modules/knowledge/knowledge.css`：`.knw5-block[data-state="empty"] { border-style: dashed; }`（与 `unwired` 同为虚线，状态词区分）。

## 三、测试（`knowledge.space-blocks.test.tsx`，台账驱动；重试用例只替 fetch 层）

- 1.1 三例更新：`items: [{…}]` → `ok` + 「本次回包 1 条」；`doc-search` 空 → `empty`；5xx → `error` + 原因 + 重试按钮存在；404 态确认**无**重试按钮。
- 1.2 新增三例：
  1. 同屏三态：spaces `empty`（「真空集」/「不是缺读口，也不是故障」）、docs `error`（「故障」，body 不含「真空集」）、grants `unwired`（「缺读口」，body 不含「真空集」「故障」）。
  2. 点重试才发请求：渲染后 `fetchMock` 未被调用；点击后 `fetchMock` 收到 `SPACES_URL`，块转 `ok` + 「本次回包 1 条」，重试按钮消失。
  3. 形状不认识（`{asOf, meta:{note}}`，无行数组）→ `ok` / 已接入，body 不含「真空集」也不含「本次回包」。

## 四、自验读数

- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**；`-p tsconfig.json` → exit 0（空跑）。
- `node_modules/.bin/vitest run src/modules/knowledge` → **81 files / 320 tests passed**（1.1 的 317 + 3）。
- `npm run build` → `hermes_cli/web_dist/index.html`（1250 bytes，mtime 22:43），entry **`assets/index-OViFb8UP.js`**；9122 `/` = **200** 且引同一 entry、entry = **200**。

## 五、诚实登记

- 本环境实况：spaces / documents 因 BFF 侧 Bisheng 登录态缺失返回 404 → 页面两块显示「缺读口」；grants / memory 无路由恒「缺读口」⇒ **本环境看不到「真空集」与「故障」真样本**，两态由台账注入的单测覆盖（测试同上）。
- 重试只重读同一条读口，不重读整页；页面其余主表面的重试机制不变。
- 块内容（空间 tile、库明细分组、权限边界表、记忆条目表）仍归 2.1–2.4。
