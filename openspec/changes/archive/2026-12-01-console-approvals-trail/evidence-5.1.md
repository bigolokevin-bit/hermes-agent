# evidence — console-approvals-trail 5.1（行为用例）

本拍交付的是**面向用户可见行为**的用例，不是实现被调用的断言。范围锁三条（总控给的优先级）：
① 未接通的分组 chip 不许让人以为筛过了；② 「我发起的」不许悄悄回落到全量队列；③ 审计编号查无时不许编造或留空。

## 一、用例与断言对象（测什么、为什么不是测实现）

新增 `web/src/modules/approvals/approvals.behaviour.test.tsx`（3 例，每例对应一条优先行为）：

| 例 | 场景 | 断言的界面事实 |
|---|---|---|
| ① | `/approvals?tab=pending` | `apr5-trail-mine` / `apr5-trail-config-publish` 的 `disabled === true` 与 `aria-disabled="true"`；点它之后地址**不含** `view=mine`；`apr5-trail-note` 的字面含「本页显示全部待办」 |
| ② | `/approvals?tab=pending&view=mine` | `apr5-mine-view` 在；`apr5-board` 不在；`[data-testid^="apr5-row-"]` 计数 **0**（一行队列都不许出现）；标题「我发起的」、原因含「本视图暂未开放」、指引含「按提审人列自行识别」、回程 `href=/approvals?tab=pending` |
| ③ | `/approvals?tab=history&status=approved` | 命中格文本 === 审计自己的 `ev_BEHAVIOUR_HIT` 且 `href=/audit?detail=ev_BEHAVIOUR_HIT`；未命中格文本 === 「审计侧无此事件」且**无链接**、文本不含 `ev_` |

没有任何一条断言「某函数被调用」；读口调用次数只在必要时用作「页面不会因为列表变长而打出一串请求」的旁证，不作为被测目标。

## 二、每条都能红（临时改坏 → 该条红 → 还原 → 全绿）

照 4.1 的办法逐条验，命令统一为 `node_modules/.bin/vitest run src/modules/approvals/approvals.behaviour.test.tsx`：

| 变异 | 改哪里 | 结果 |
|---|---|---|
| M1 chip 变成可点 | `TrailChips.tsx` 的 `disabled={!def.available}` → `disabled={false}` | ① 红（`expected false to be true`）→ `git checkout --` 还原 → 3 passed |
| M2 我发起的回落全量 | `ApprovalsPendingModulePage.tsx` 的 `if (trail === "mine")` → `if (trail === "__never__")` | ② 红（`一行队列都不许出现: expected 2 to be +0`）→ 还原 → 3 passed |
| M3 查无留空 | `ApprovalLedgerRow.tsx` 未命中格文本「审计侧无此事件」→「—」 | ③ 红（`未命中必须给出人话结论: expected '—' to be '审计侧无此事件'`）→ 还原 → 3 passed |

三次变异都只改一行、都被对应那一例单独抓住（另两例仍绿），说明三例各自锁的是不同的行为，不是互相兜底的重复断言。变异后均用 `git checkout -- <file>` 还原，`git status` 无残留。

> 第一次做 M3 时改到了 title 里的同一句（`sed` 首个命中），用例没红——这本身是个教训：**改文字必须改到可见文本那一行**（`ApprovalLedgerRow.tsx:142`），否则「改坏了却没红」会被误当成用例没牙齿。

## 三、真读口腿（不只靠 mock）

`docs/_artifacts/approvals-trail/_probe-5-1-behaviour.mjs`（playwright + chrome + 真登录态 + 1440×900，打 9122 真页面与真 API）：

| 腿 | 页面 | 真实读数 |
|---|---|---|
| ① | `/approvals?tab=pending` | mine/config 均 `disabled=true`、`aria-disabled=true`；note 逐字「这一维度还没接读口：「我发起的」「配置发布」接线后才会按此过滤，本页显示全部待办。」；队列块在；地址无 view/type |
| ② | `/approvals?tab=pending&view=mine` | `view=true`、`board=false`、`rows=0`、`retry=false`；标题「我发起的」；原因「上游 list_approvals 无 requestedBy 参数，本视图暂未开放。」；回程 `/approvals?tab=pending`；地址保留 `view=mine` |
| ③ | `/approvals?tab=history` | 16 格编号：**命中 7 格**给出审计自己的 ev_ 编号并可跳 `/audit?detail=…`（例 `ap_AEEC078E… → ev_E63AF7AEAF084B8AB178DC0EC1`）；**未命中 9 格**一律「审计侧无此事件」且无链接 |

页面宽 1440 = innerW 1440（无横向溢出）。结果写 `readout-5-1-behaviour.json`（`ok: true, fails: []`），三张图 `5-1-chips-pending.png` / `5-1-mine-view.png` / `5-1-audit-refs.png`。

mock 只用在单元用例里造「未接通 / 查无」这类真环境拿不到的状态；三条行为本身在真页面上另验了一遍，所以不是「只靠 mock 过」。

## 四、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **0**
- `vitest run src/modules/approvals/approvals.behaviour.test.tsx` → **3 passed**
- `vitest run src/modules/approvals` → **594 passed / 3 failed（597）**，3 红仍为既有 `ApprovalParity.test.tsx` R78×2 与 `approvals.caliber.test.tsx` R92（非本 change 引入）
- `npm run build` → entry **`assets/index-D3n0ECvs.js`**；9122 `/` 与 entry 均 200

## 五、没覆盖到的

- 「未接通 chip」在**有队列行**的租户下长什么样没有真样本（本租户队列当前 0 行），该分支由 1.2 的单元用例与 2.1 的合成腿覆盖。
- 审计编号命中率低（7/16）是真实现状：审计索引只取 `action=approval.decided` 的最近一窗，窗口外的一律如实报「审计侧无此事件」——不是缺陷，是窗口限制，已在 3.1 证据登记。
