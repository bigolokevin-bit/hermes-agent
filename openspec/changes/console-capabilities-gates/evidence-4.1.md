# evidence-4.1：技能提案行的批准 / 驳回与审批依据

任务原文：`4.1 提案行操作接真写口：批准 / 驳回 / 要求补充，动作结果可验（M，依赖 4.0 提案台账）`

## 一、五条口径对位

| 口径 | 落点 | 读数 |
|---|---|---|
| 1) 只接已实测存在的写口；「要求补充」无端点 ⇒ disabled + aria-disabled + data-available=0 + title | `SkillsPane.tsx` 三个按钮 | `cap-proposal-supplement-<id>` 恒 `disabled` + `aria-disabled="true"` + `data-available="0"` + title「上游无此端点：提案服务只有批准与驳回两个动作，没有「要求补充」」；探针 force 点击后写请求 **0** |
| 2) 每条提案能看出「凭什么批」：标题 / 来源 / 生成时刻 / 当前状态，逐字来自回包，缺字段写「上游无此字段」 | 提案格内 `cap-proposal-meta-<id>` | 实机 synthetic 行显示「来源 emp_probe · 生成 01/12 09:30 · 状态 待审」；任一字段缺失时该位置写「上游无此字段」 |
| 3) 动作结果可验：行内显示服务端返回后的真实状态（刷新后仍是该状态），失败写原因且状态不变 | `cap-proposal-result-<id>[data-phase]` + 成功后 `reloadProposals()` | 单测②断言 POST 后列表 GET 次数增加、结果含「服务端返回状态 已批准」；③断言失败时行内仍「状态 待审」、该行不含「已批准」 |
| 4) 4.2 保持 BLOCKED，块内写明「点不进详情：上游无详情端点」 | 「提案差异」卡 `GapNote` + `tasks.md` 4.2 内联 | 卡文案「点不进详情：上游无详情端点（提案服务只有列表与批准/驳回两个动作），这一卡没有可对照的两版内容与评测读数。」 |
| 5) 三态真值腿：approve 成功 / approve 失败不改状态 / 无端点按钮不可点；失败腿断言状态未变且不出「已批准」 | 单测 4 例 + 实机两腿 | 见第二、三节 |

## 二、写口契约（现查，不是推断）

- 路由：BFF `SKILL_PROPOSALS_PREFIX = "/api/skill-proposals/"`，动作表 `{approve: 无必填字段, reject: 必填 reason}`；转发到 8104 `/v1/skill-proposals/<id>/<action>`。
- BFF 写门序（缺一即拒）：身份 → 同源 CSRF（头 `X-Console-CSRF` 必须等于 cookie `console_csrf`）→ `Idempotency-Key` 必填 → 体校验（reject 的 reason 非空，否则 400 `console.invalid_body`）→ `X-Console-Write: 1`。
- approve 体 `{}` 合法；上游要求「具名人类审批人」，agent 自批返回 403 `skill.approver_required`——这是上游判定，前端只如实显示。
- **8104 没有 `{id}` 详情端点**（openapi 只有 list、approve、reject）⇒ 4.2 继续 BLOCKED。

## 三、落地与 testid

| 元素 | testid | 说明 |
|---|---|---|
| 驳回理由输入 | `cap-proposal-reason`（容器 `cap-proposal-reason-row`） | 驳回必填；空时驳回按钮禁用并 title 说明「驳回需要理由」 |
| 所在行 | `cap-proposal-row` | 保持既有 |
| 审批依据 | `cap-proposal-meta-<id>` | 来源 / 生成时刻（`beijingMinute`）/ 当前状态 |
| 批准 | `cap-proposal-approve-<id>` | `POST …/<id>/approve`，体 `{}` |
| 要求补充 | `cap-proposal-supplement-<id>` | 恒禁用，上游无端点 |
| 驳回 | `cap-proposal-reject-<id>` | `POST …/<id>/reject`，体 `{reason}` |
| 结果行 | `cap-proposal-result-row-<id>` / `cap-proposal-result-<id>[data-phase]` | `ok` / `fail`；成功文案带服务端回的状态，失败带原因与请求编号 |

写请求头：`content-type: application/json`、`x-console-write: 1`、`idempotency-key: proposal-<action>-<id>-<base36 时刻>`、有 csrf cookie 时 `x-console-csrf`；`credentials: "include"`。

## 四、单测与变异

`web/src/modules/capabilities/capabilities.proposals.actions.test.tsx`（4 例，全绿）：

1. 审批依据三项 + 「要求补充」四属性（disabled / aria-disabled / data-available=0 / title 含「上游无此端点」）+ 批准可点 + 驳回无理由不可点 + 点「要求补充」零请求；
2. 批准成功：URL `…/ap_1/approve`、体 `{}`、三枚头齐、结果 `data-phase=ok` 含「服务端返回状态 已批准」、列表重读次数 +1；
3. 批准失败（403 + `x-console-request-id: rid-403-abc`）：`data-phase=fail` 含「批准没有成功」「状态未变」「rid-403-abc」，行内仍「状态 待审」且该行不含「已批准」，只发 1 次 POST；
4. 驳回：空理由禁用 → 填理由后启用 → 体 `{"reason":"评测未过门槛"}` → 结果含「服务端返回状态 已驳回」。

变异验红：把 `if (outcome.ok) reloadProposals();` 改成 `if (outcome.ok && false) …`（模拟「不重读」）⇒ **1 failed / 3 passed**；`cp /tmp/sk-bak.tsx` 还原 ⇒ **4 passed**。
另同步改 `panes.test.tsx`：表头多一列「操作」，提案格多一行 meta——旧断言按单元格下标改为新形状。

## 五、实机读数（`readout-4-1-proposals.json`，`ok:true / fails:[]`）

探针 `docs/_artifacts/capabilities-gates/_probe-4-1-proposals.mjs`（真登录态 + chrome + 1440×900，页面 `/capabilities?tab=skills`，**两条腿都不点批准/驳回**——遵守「不得对真实环境做写探测」）：

| 腿 | 读数 |
|---|---|
| live | 本租户提案台账真零：`rows 0`、三按钮数组空、写请求 `[]`；真零文案在；卡底含「「要求补充」上游没有对应端点」；`docScrollWidth 1440 == innerWidth` |
| synthetic（route 注入一行 `ap_probe_41` pending_review / emp_probe / 2026-12-01T01:30Z） | `rows 1`；批准可点；「要求补充」`disabled=true / aria-disabled=true / data-available=0 / title 含「上游无此端点」`；驳回 `disabled=true / data-available=0 / title 含「驳回需要理由」`；meta「来源 emp_probe · 生成 01/12 09:30 · 状态 待审」；force 点「要求补充」后 `writesAfterSupplement 0` |

图：`cg-proposals-4-1-live-1440x900.png`、`cg-proposals-4-1-synthetic-1440x900.png`。

## 六、诚实登记

- 本租户提案台账是**真零**，所以「批准成功」「批准失败」两条真机腿不可能存在；它们由单测的 mock 回包覆盖（含 403 `skill.approver_required` 这一上游真实约束），不伪造真机读数。
- 未对真实环境点批准或驳回：会真的改台账状态，且 agent 自批本就会被上游 403——写探测禁令在 2026-12-01 起对所有写口生效。
- 「要求补充」不是「暂未支持」：上游确实只有两个动作端点（openapi 实证），按钮不可用并在 title 与卡底两处说明原因。
- 4.3（动作成功后按服务端状态刷新、失败显示原因与请求编号、不乐观改状态）的实现已随本条落地并被用例②③覆盖，但 4.3 的依赖含 4.2（BLOCKED），本拍**不替它勾选**，留总控裁定。

## 七、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **0**。
- `vitest run src/modules/capabilities` → **191 passed**（3.3 时 187 + 新 4）。
- `npm run build` → entry **`assets/index-Bs_S5G0I.js`**；9122 `/` = 200 且引同一 entry、entry = 200。
- 探针 `readout-4-1-proposals.json` → `ok:true / fails:[]`。
