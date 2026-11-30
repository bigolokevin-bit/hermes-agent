# 2.2 详情下方只读关系链（owner 视角）

日期：2026-12-01 ｜ 任务原文：`2.2 承接条件不满足时「视图未开放 + 原因」，保留 view=mine 参数不吞（S）` → 实际按总控 2.2 硬口径执行：**owner 视角只读关系链**。

## 一、四条硬口径对位

| 硬口径 | 落地 |
|---|---|
| 1) 只用已证实的取数：审批行 `approvalId/requestedBy/decisions`；关系线只来自 `approval_public` 字段 + 审计 `action=approval.decided` 的 correlationId；取不到的（转交/抄送）不画线 | 节点值取 `detail.rawId` / `detail.requester.raw ?? label` / `detail.decisions[]`；审计事件键依次认 `approvalId` → `resource.id` → `correlationId` → `subjectId`。页内 `apr5-trailmap-note` 常显：「转交、抄送这类关系：上游无此关系字段，本节不画线。」 |
| 2) 拓扑不发明：节点仅 员工 / 审批单 / 审计事件；边仅「提审」「决策」 | `apr5-trailmap-nodes` 恰好三个 `.apr5-trailmap__node`（`node-requester` / `node-approval` / `node-audit`）与两条 `.apr5-trailmap__edge`（`edge-request`「— 提审 →」/ `edge-decide`「— 决策 →」），无其它节点或边 |
| 3) 空关系与读失败分开 | decisions 为空 ⇒ `apr5-trailmap-decisions-empty`「尚无决策记录（真 0）：这张单还没有人给出结论。」；审计查询失败 ⇒ `data-audit="error"` + `apr5-trailmap-audit-fail`「关系链读取失败：<原因>。这一节不画空图冒充已对上。」 |
| 4) 一次审计查询建索引（limit ≤ 200），命中才连线，未命中标「审计侧无此事件」，禁 N+1 | `auditIndexUrl()` 固定 `action=approval.decided&from&to&limit=200` 一条；`indexDecidedEvents()` 建 `approvalId → eventId`；单测断言 `fetch` 只调用 1 次 |

## 二、取数来源

- 审批单：`ApprovalDetail`（`web/src/modules/approvals/model.ts:110/561/748`）——`rawId`、`requester: {label, raw}`、`decisions: {who, verdict, at}[]`。
- 审计：`GET /agent-api/api/audit?action=approval.decided&from=<now-30d>&to=<now>&limit=200`；事件里可用的键：`eventId`、`resource.id`、`approvalId`、`correlationId`。

## 三、落地与 testid

新增 `web/src/modules/approvals/ApprovalTrail.tsx`（导出 `auditIndexUrl` / `indexDecidedEvents` / `ApprovalTrail`），接在详情分支：

```tsx
<>
  <ApprovalDetailBody detail={detail.detail} actions={actions} />
  <ApprovalTrail detail={{ approvalId, requestedBy, decisions }} />
</>
```

testid：`apr5-trailmap`（`data-audit`）、`-scope`、`-nodes`、`-requester`、`-approval`、`-audit-loading`、`-audit-link`、`-audit-missing`、`-audit-fail`、`-decisions`、`-decisions-empty`、`-decision-list`、`-decision-{i}`（含 `-actor-/-verdict-/-at-`）、`-note`。

## 四、实机读数（`docs/_artifacts/approvals-trail/readout-2-2-trailmap.json`，`ok:true / fails:[]`）

| 腿 | 结果 |
|---|---|
| live | `rows 0`、`opened false`、**`noDetail: true`** —— 本租户当前没有任何审批单（域侧 `status=all` 需要 `assignee=human:<id>`，该租户无单），故实机无详情可开；本节行为由 synthetic 腿覆盖 |
| synthetic · hit | `audit=ok`、`linkHref=/audit?detail=ev_PROBE_HIT`、无 missing、`requester=human:1001`、note 逐字、1440=1440 |
| synthetic · miss | `audit=ok`、`missing=审计侧无此事件`、无链接 |
| synthetic · error | `audit=error`、`fail=关系链读取失败：审计读口返回 503。这一节不画空图冒充已对上。`、无链无 missing |

图：`2-2-trailmap-hit.png`、`2-2-trailmap-miss.png`、`2-2-trailmap-error.png`。
探针：`docs/_artifacts/approvals-trail/_probe-2-2-trailmap.mjs`（synthetic 腿用 `page.route("**/agent-api/api/approval**")`——**详情路径是单数 `/api/approval`**，用复数匹配会漏到真后端）。

## 五、诚实登记

- 本租户没有审批单，live 腿只能证明「无单时不出现关系链区块」；hit / miss / error 三态为 route 合成的真实回包形状（审计事件仍走真读口 URL，只是响应被替换）。
- 关系链是**只读展示**，不提供任何写操作；「转交 / 抄送」类关系上游没有字段，明确不画线。
- 30 天窗口内没有 `approval.decided` 事件时会落「审计侧无此事件」，这是真实结论，不是读取失败（两者在界面上分开）。

## 六、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**。
- `vitest run src/modules/approvals/approvals.trail.map.test.tsx` → **4 passed**；`vitest run src/modules/approvals` → 3 failed / 580 passed（583），3 红为既存 `ApprovalParity` R78×2 与 `approvals.caliber` R92，非本拍引入。
- `npm run build` → entry **`assets/index-4IlV3ac7.js`** + css `index-lsZO16Vn.css`；9122 `/` = 200 且引同一 entry、entry = 200。
