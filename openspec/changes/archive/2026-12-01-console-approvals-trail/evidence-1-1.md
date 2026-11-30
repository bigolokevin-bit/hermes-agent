# 1.1 关系/类型 chips 行：入口与 URL 语义

日期：2026-12-01 ｜ 任务原文：`1.1 待处理页增加关系/类型 chips 行（全部待办 / 我发起的 / 配置发布），选中态写入查询串并在刷新后复现（M，依赖：无；先交付入口与 URL 语义）`

## 一、落地

- 新增 `web/src/modules/approvals/TrailChips.tsx`：
  - `TRAIL_DEFS` 三项：`全部待办`（不带参数）/ `我发起的`（`view=mine`）/ `配置发布`（`type=config-publish`）。
  - `TrailChips({selected,onPick})` → `[data-testid="apr5-trail-chips"]`，三个按钮 `apr5-trail-{all|mine|config-publish}`，带 `aria-pressed` 与 `data-selected`（不只靠颜色区分选中）。
  - `trailOf(view, type)` 由查询串反推选中项。
- `ApprovalsPendingModulePage.tsx`：`pickTrail()` 写 URL（先删 `view`/`type`，再按选中项写回一条，`replace: true`）；chips 行常显在页头之下（`apr5-trail-row`）；选中非默认项时挂 `apr5-trail-note`：「这一维度还没接读口：下面仍是全部待办（不是筛选结果），接线后才会按此过滤。」
- `approvals-density.css`：`.apr5-trail-row/.apr5-trail__chip[data-selected="1"]/.apr5-trail__note`。

## 二、URL 语义（两形制同源）

| chip | pathname 形式 | hash 形式（桥接后） | 参数维度 |
|---|---|---|---|
| 全部待办 | `/approvals?tab=pending` | `#/approvals?tab=pending` → 同左 | 无 |
| 我发起的 | `/approvals?tab=pending&view=mine` | `#/approvals?tab=pending&view=mine` → `…&view=mine` | 关系维（`view`，深链行见 `shell/routes.ts:248`） |
| 配置发布 | `/approvals?tab=pending&type=config-publish` | `#/approvals?tab=pending&type=config-publish` → `/approvals?type=config-publish` | 类型维（`type`） |

### 为什么类型维用 `type` 而不是第二个 `view` 值

先试过 `?view=config-publish`：hash 形制落到 `/overview`（`VIEW_DEEP_LINKS` 里没有这一行，桥接判为未知 view）。想补一行 `kind:"view"` 时，`shell/routes.ts` 的**附录 A 计数法**当场抛错——`routes=52 (want 51) … view=6/5`（附录 A 是 PRD 的逐行转录，不允许为前端便利加行），已 `git checkout` 撤销。

改用 `type` 参数后实测：hash 桥接会保留路由声明之外的查询参数（`#/approvals?tab=pending&type=config-publish` → `/approvals?type=config-publish`），页面照常渲染 chips。两个维度本来就是两回事（关系维 vs 类型维），用两个参数名反而比硬塞进 `view` 更清楚。

## 三、实机读数（`docs/_artifacts/approvals-trail/readout-1-1-trail-chips.json`，`ok:true / fails:[]`）

| 步骤 | 地址 | 选中 |
|---|---|---|
| 初始 | `/approvals?tab=pending` | 全部待办（`aria-pressed=true`），无 view/type，无说明行 |
| 点「我发起的」 | `/approvals?tab=pending&view=mine` | 我发起的；说明行出现（含「不是筛选结果」） |
| 刷新 | `/approvals?tab=pending&view=mine` | 我发起的（复现）；`scrollWidth 1440 = innerWidth 1440` |
| 点回「全部待办」 | `/approvals?tab=pending` | 全部待办；view/type 均被清掉，说明行消失 |
| hash 形制 | `#/approvals?tab=pending&type=config-publish` → `/approvals?type=config-publish` | 配置发布（`aria-pressed=true`）；`hash === ""`（桥接已消费） |

图：`1-1-path-all.png`、`1-1-path-mine.png`、`1-1-hash-config.png`（1440×900）。

## 四、单测

`web/src/modules/approvals/approvals.trail.chips.test.tsx`（4 例，全绿）：
① 默认全部待办、URL 不带 view/type、无说明行；② 点「我发起的」→ `view=mine` + 说明行含「还没接读口」「不是筛选结果」；③ `?type=config-publish` 重新渲染 → 该 chip 选中 + 说明行在，点回全部后两参数都被清掉；④ `?view=release` 仍由发布面接管、chips 行不出现。

## 五、诚实登记

- **本拍只交付入口与 URL 语义，不交付过滤**：选中 `view=mine` / `type=config-publish` 后，下面仍是全部待办，页面用常显说明行明说这一点（1.2 接读口后才会真正过滤；1.2 还要把不可筛的 chip 禁用并写原因）。
- 「我发起的」缺发起人读口（`evidence-0-survey.md` 已证：上游 `list_approvals` 只认 `assignee`/`scope`），「配置发布」缺类型参数——两者都要等读口或补口。
- 顺带修掉一处既有红：`ReleaseSurface.tsx:271` 的 `同口径` 命中 `approvals.copy.infohint` 的禁词契约（口径/说明：/注：），改为「同源镜像（同一张状态迁移表）」。该红自 2.3 引入，非 1.1 新增。

## 六、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**。
- `vitest run src/modules/approvals src/shell` → **3 failed / 702 passed（117 files）**；3 红为既存（`ApprovalParity.test.tsx` R78 两例 + `approvals.caliber.test.tsx` R92 一例），与 1.1 无关。
- `npm run build` → `hermes_cli/web_dist/index.html`，entry **`assets/index-CRnf_nxk.js`**；9122 `/` = 200、entry = 200。
- 实机探针 `docs/_artifacts/approvals-trail/_probe-1-1-trail-chips.mjs` → `ok:true / fails:[]`。
