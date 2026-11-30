# 证据：1.2 关系维不可筛时的降级 + 1.3 报错保留入口

任务原文：
- `1.2 关系维读口可用时按 actor/关系过滤；不可用时 chips 置为不可用并写明「该维度暂不可筛」`
- `1.3 队列读口报错时，chips 保留并给出失败原因与重试，不得让分组入口一起消失`

## 一、为什么改（总控 2026-12-01 裁定）

1.1 首版让「我发起的」「配置发布」两个 chip 只写 URL 参数、队列不跟着变。分享 `/approvals?type=config-publish` 给别人，对方看到的是全量待办，却以为看的是筛选结果——这比不做更危险。

裁定要求：未接通读口的两个维度改为 `disabled` + `aria-disabled="true"`，不再写 URL 参数；`title` 写「上游 list_approvals 无 requestedBy/类型过滤参数，接线前不可筛」；说明行改常显；`全部待办` 保持可点、零参数。历史链接 `?view=mine` / `?type=config-publish` 仍可识别，但只标「未接通」并说明本页仍显示全部待办，不静默假装筛选。

URL 语义按裁定保留分法：关系维 `?view=`、类型维 `?type=`，两者都经 hash 桥接保留，不改附录 A 计数法。

## 二、读口依据（沿用勘查 evidence-0-survey.md）

- 上游 `list_approvals(assignee, status, limit, cursor, scope)`：只认**收件人**与 scope，无 `requestedBy`、无类型过滤参数。
- BFF `/api/approvals`：`inject_assignee=True`，以登录者注入收件人；客户端传 assignee 被忽略。
- ⇒ 「我发起的」与「配置发布」在当前环境**根本无法服务端筛选**，任何 chip 点击产生的都只是 URL 装饰。

## 三、落地

### 3.1 `web/src/modules/approvals/TrailChips.tsx`

- `TrailDef` 增 `available: boolean`；导出 `TRAIL_UNAVAILABLE_TITLE = "上游 list_approvals 无 requestedBy/类型过滤参数，接线前不可筛"`（逐字）。
- `TRAIL_DEFS`：`all` available=true；`mine`（param `view`）与 `config-publish`（param `type`）available=false。
- 渲染：每钮 `disabled={!available}`、`aria-disabled`、`data-available="1|0"`、`title={hint}`、`onClick` 仅可用项挂；不可用项 `aria-pressed` 恒 `false`（不把禁用维度渲染成选中），但当 URL 带着它时文案追加 ` · 未接通`、`data-selected="1"` 仅用于证明链接被识别。
- `trailOf()` 未改语义：识别历史链接只为标注未接通。

### 3.2 `web/src/modules/approvals/ApprovalsPendingModulePage.tsx`

- 说明行 `apr5-trail-note` 改**常显**：默认态写「这一维度还没接读口：「我发起的」「配置发布」接线后才会按此过滤，本页显示全部待办。」；带历史参数时写「…本页仍显示全部待办（不是筛选结果），接线后才会按此过滤。」
- 1.3：同一 `apr5-trail-row` 内新增 `apr5-trail-fail`——`list.phase==="error"` 写「队列读口这次没读成功：分组入口保留，失败原因与「刷新列表」在下面的队列区。」；`denied` 写授权版文案。chips 行在 board 之外，报错时不随之卸载；重试入口仍是队列区既有的 `apr5-retry`。

## 四、单测（`approvals.trail.chips.test.tsx`，6 passed）

1. 默认态：`all` 可点选中、两参数皆无；`mine`/`config-publish` `disabled` + `aria-disabled=true` + `data-available=0` + title 逐字等于原因句；说明行在默认态就存在。
2. 点禁用的「我发起的」：URL 不变、不写 `view=mine`。
3. 历史 `?view=mine`：文案含「未接通」、`aria-pressed=false`、说明含「本页仍显示全部待办」「不是筛选结果」。
4. 历史 `?type=config-publish` 同理；点「全部待办」清掉残留参数。
5. `?view=release` 仍由发布面接管，chips 行不出现。
6. 队列 502：`apr5-trail-chips` 仍在、`apr5-trail-fail` 文案在、`apr5-retry` 存在。

## 五、实机读数（`docs/_artifacts/approvals-trail/readout-1-2-1-3.json`，2026-12-01 03:14，`ok:true / fails:[]`）

| 腿 | 读数 |
|---|---|
| 默认 `/approvals?tab=pending` | all `pressed=true, available=1`；mine/config-publish `domDisabled=true, aria-disabled=true, available=0`，title 逐字为不可筛原因；note「这一维度还没接读口：…本页显示全部待办。」；1440=1440 |
| 点禁用 mine | URL 仍 `/approvals?tab=pending`（未写 `view=mine`） |
| 历史 `?view=mine` | mine 文案「我发起的 · 未接通」、`pressed=false`、`selected=1`（仅证明被识别）；note「…本页仍显示全部待办（不是筛选结果）…」 |
| hash `#/approvals?tab=pending&type=config-publish` | 桥接落点 `/approvals?type=config-publish`、`hash=""`；文案「配置发布 · 未接通」；note 同上 |
| 1.3 队列 502（route 合成） | chips 仍在；fail「队列读口这次没读成功：分组入口保留，失败原因与「刷新列表」在下面的队列区。」；`apr5-retry` 存在；1440=1440 |

图：`1-2-path-default.png`、`1-2-history-mine.png`、`1-2-hash-config.png`、`1-3-queue-error.png`。探针：`_probe-1-2-1-3-trail-chips.mjs`。

## 六、诚实登记

- 本拍没有实现任何筛选：两个维度在上游就没有过滤参数，只做「禁用 + 说明」，避免用 URL 装饰冒充筛选。
- 真过滤需上游补 `requestedBy`/类型参数（或改由 `scope=tenant` 全量 + 前端过滤，但那会破坏「非全量口径」纪律），属另一条接线工作，不在本 change。
- 1.3 的失败态由 route 合成 502 制造（现网队列读口正常）；`denied` 分支同样只是文案分陈，未造真 403。
- 队列 502 时表格行数 `0` 是读口失败，不是真空集；页面另有真零/未接入的分陈。

## 七、自验

- `cd web && npx tsc --noEmit -p tsconfig.app.json` → **app=0**；`npx tsc --noEmit -p tsconfig.json` → 0（空跑）。
- `node_modules/.bin/vitest run src/modules/approvals/approvals.trail.chips.test.tsx` → **6 passed**。
- `npm run build` → entry **`assets/index-6-532ecu.js`** + css `index-lsZO16Vn.css`；9122 `/` 200 且引同一 entry、entry 200。
- 零 `package.json` 改动、零安装、`web/src/shell/routes.ts` 未动。
