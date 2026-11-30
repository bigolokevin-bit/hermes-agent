# 0. 只读勘查：关系链数据在哪、event_id 反查键是否真实存在

日期：2026-12-01 ｜ 性质：开工前勘查（不勾任务，不写产品代码）｜ 依据总控令：「关系链数据到底在哪张表/哪个读口、`event_id → 审计` 的反查键是否真实存在；写不出取证方式的关系线先不做」

## 一、结论速览

| 维度 | 真实可用性 | 取证方式 |
|---|---|---|
| 待办队列（收件人维度） | 可用 | `GET /api/approvals?status=pending`（BFF 注入登录者 assignee）；上游 `/v1/approvals?assignee=human:<id>` |
| 租户全域队列 | 可用 | 上游 `?scope=tenant`（BFF 已透传 scope）；实测 `scope=tenant&status=pending` → `{"items":[]}` |
| 「我发起的」（发起人维度） | **无读口** | 上游 `list_approvals` 只认 `assignee`（收件人）+ `scope`；无 `requestedBy`/`requester` 过滤参数 |
| 审批 → 审计（event_id 反查） | **审批行不带 eventId**，需按 `approvalId` 反查审计 | 审批行（`approval_public`）字段 = approvalId / requestedBy / decisions[] / decidedAt / verdict / status…；审计事件侧 `action=approval.decided` 携带 `resource.id=ap_…`、`approvalId`、`correlationId=ap_…` |
| 审计深链按编号定位 | 可用 | `AuditDetailModulePage` 读 `?detail=` 或 `?id=`；`AuditEventsModulePage` 读 `?event=<eventId>` |

## 二、关系链数据的落点（现查）

### 1) 待办/历史队列读口
BFF `apps/console/server.py` `/api/approvals`：`base=DOMAIN_BASE`，`path=/v1/approvals`，`passthrough=("status","limit","cursor")`，`inject_assignee=True`（AUTH_ENABLED 时以登录者身份注入，客户端 assignee 被忽略），`all_statuses=True`（status=all 或缺省时 BFF 逐状态扇出聚合 `_approvals_all`）。

上游 `l2-dataplane/services/domain/approvals.py`：
- `list_approvals(assignee, status, limit, cursor, scope)`：`assignee` 必填且须 canonical `human:<1-20 digits>`，匹配 `approval_assignee` 表（**收件人**语义）；`scope=tenant` 时 assignee 可省略/忽略，走租户 org 收件箱。
- 无 `requestedBy` / `requester` / `actor` 过滤参数 ⇒ 发起人维度不可筛。

### 2) 审批行形制（`approval_public`）
`approvalId, tenantId, type, status, requestedBy, action, resource, argsDigest, binding, riskLevel, reasonText, approvers, requiredApprovals, decisions[{approvalId,userId,verdict,comment?,decidedAt}], ttlSeconds, expiresAt, remainingSeconds, policyDecisionId, createdAt`，可选 `onBehalfOf, runId, supersededBy, decidedAt, verdict, consumedAt`。

**没有 eventId / event_id 字段。** `services/domain/approvals.py:296`、`:894` 里的 `"event_id": util.new_id("ev")` 是**写入审计事件时**生成的 id（写侧），不是审批行上的可读字段。

### 3) 审计侧的反查键（真实存在）
`GET /api/audit?action=approval.decided&limit=2` 实测（租户 `t_seakoi_pilot`）返回：
```
events[0] = {
  eventId: "ev_954362D9A8FF4DB8AA5430F9E2", occurredAt: "2026-11-22T02:36:49.066Z",
  sourceSystem: "approval", actor: {type:"human", id:"1"}, action: "approval.decided",
  resource: {type:"approval", id:"ap_0C67930A766D4AA49E4B5B44EC"}, outcome: "success",
  decision: "approved", approvalId: "ap_0C67930A766D4AA49E4B5B44EC",
  after: {verdict:"approve"}, correlationId: "ap_0C67930A766D4AA49E4B5B44EC"
}
```
⇒ 审批 → 审计的唯一可用键是 **`resource.id` / `approvalId` / `correlationId` = 审批号**；审计 → 审批方向（`correlationReturn`）本来就有。反查要由调用方**按审批号查审计**，再取 `events[].eventId`。

### 4) 审计深链形制（已存在于前端）
- `web/src/modules/audit/AuditDetailModulePage.tsx:35`：`const id = params.get("detail") ?? params.get("id");`
- `web/src/modules/audit/AuditEventsModulePage.tsx:781,888`：`selected = detail ?? id`；`deepLinkId = params.get("event")`；`:1072` 有 `if (params.get("event"))` 的定位分支。
- 既有证据页链接形制：`/audit?detail=<eventId>`（`EvidenceModulePage` 行链接）。

## 三、据此收敛的动手范围（本 change 的可交付/需降级项）

| 任务 | 制定口径 | 理由（取证方式） |
|---|---|---|
| 1.1 chips 行 + URL | **做** | 纯前端 + 查询串，无读口依赖；`?relation=all\|mine\|release` 语义可写入并复现 |
| 1.2 关系维按 actor/关系过滤 | **降级**：chips 置不可用 + 写明「该维度暂不可筛」 | 上游无 requester 过滤；不得用全量冒充筛选结果（proposal 明令禁止） |
| 1.3 队列读口报错态 | **做** | 现有 Surface 三态可复用 |
| 2.1 `?view=mine` 承接 | **降级**：出「视图未开放 + 原因」 | 依赖发起人筛选读口，现无 |
| 2.2 未开放时保留参数 | **做** | 纯前端，参数不吞 |
| 3.1 历史决策编号 → 审计链接 | **做（换键）**：一次 `GET /api/audit?action=approval.decided&from&to&limit=200` 建 `approvalId → eventId` 索引；命中则链 `/audit?detail=<eventId>`，未命中不编 | 审批行无 eventId；审计侧按审批号可反查；一次请求覆盖可见页，不做 N+1（每行一条会 50 次，禁止） |
| 3.2 查无事件文案 | **做** | 索引未命中 ⇒ 「审计侧无此事件」+ 编号 + 返回审批台 |
| 3.3 已加载 N 条非全量口径 | **做** | 既有游标逻辑 |
| 4.1 引用门标注回归保护 | **做** | 现状正确，钉成判据 |
| 4.2 引用门读口接入 | **不做（阻塞）** | 无引用门读口（`duty/readiness.ts` v3Verdict `decidable:false`），排期不在本 change |
| 5.x 用例与两档截图 | **做** | 依赖 1–4 |
| 6.1 归档 | 须先问「准予归档」 | 归档纪律 |

**不做（写不出取证方式）**：任何凭 `requestedBy` 现算的「我发起的」结果、任何按部门/关系的二级聚合、任何把审计事件按 action 之外维度猜出来的编号。

## 四、诚实登记

- 「我发起的」之所以降级，不是前端懒，而是**上游没有发起人维度的读口**；若日后要真做，需在域侧给 `list_approvals` 加 `requestedBy` 过滤（跨 lane，本 change 不做）。
- 3.1 的索引窗口（默认近 7 天 / limit 200）会漏更早的决定；漏了就显示「审计侧无此事件」，**不**退化成「按审批号在审计页里搜一搜」这种含糊链接。
- `scope=tenant&status=pending` 实测为空集，属真空集（该租户当前无待办），不是读口故障。

## 五、复现命令

```bash
TOK=$(grep -o '^SEAKOI_DOMAIN_INTERNAL_TOKEN=.*' ~/.sekoi/domain.env | sed 's/.*=//' | tr -d '"')
curl -s -H "X-Tenant-Id: t_seakoi_pilot" -H "X-Internal-Token: $TOK" \
  'http://127.0.0.1:8101/v1/approvals?status=pending&limit=2'          # 400 assignee is required
curl -s -H "X-Tenant-Id: t_seakoi_pilot" -H "X-Internal-Token: $TOK" \
  'http://127.0.0.1:8101/v1/approvals?scope=tenant&status=pending&limit=2'   # {"items":[]}
curl -s -H "X-Tenant-Id: t_seakoi_pilot" -H "X-Internal-Token: $TOK" \
  'http://127.0.0.1:8101/v1/audit/events?action=approval.decided&limit=2'    # eventId + resource.id=ap_…
grep -n 'requested_by\|assignee' /Users/kevin_studio/Projects/l2-dataplane/services/domain/approvals.py
grep -n 'params.get("detail")\|params.get("event")' web/src/modules/audit/*.tsx
```
