# 对外上线动作：可观察字段契约

日期：2026-12-01 ｜ 归属：`console-release-surface` 2.1 ｜ 状态：**冻结口径；2026-12-16 起 3.0 按服务端权威发布面渲染（见 §五，本节以下 2.1/2.2 口径中与之冲突处按 §五 执行）**

本契约回答一个问题：一个「对外上线」动作，页面上到底能写出哪几个字段、每个字段凭什么写。

**四条硬约束**（来自 A 定案与总控 2.1 口径）：

1. 只有能从真写口（写动作）＋真读口（审计）真实取到的字段，才进「可观察」表。
2. 每个字段必须带一列「取证方式」（哪个读口 / 哪张表 / 哪个键）。写不出取证方式的字段，一律移入「不可观察字段」。
3. 不允许为了让表好看而定义上游没有的字段；**不允许造读口、不允许用 fixture 造历史行**。
4. 术语纪律：审计里有一条记录，只代表「已保存 / 已记录」，**不等于「已对客生效」**。页面文案禁止把前者写成后者。

---

## 一、可观察字段（2 / 4）

| 字段 | 是否可观察 | 取值 | 取证方式 |
|---|---|---|---|
| **操作者** | 是 | `actor.type` + `actor.id`（如 `system · employee-api`、`human · 1`）；责任人另见 `responsibleHumanId` | `GET /api/audit?action=<本动作 action>&resourceId=<employeeId>&from&to&limit`（BFF → 域 `GET /v1/audit/events`），取 `events[].actor` / `events[].responsibleHumanId` |
| **生效时刻** | 是 | `occurredAt`（服务端记录的发生时刻，ISO-8601 UTC）；`recordedAt` 仅作旁证，两者不一致时以 `occurredAt` 为准并标注 | 同一审计读口，取 `events[].occurredAt`（缺则 `recordedAt`） |

补充可用的旁证（不单独成列，只进行详情）：`events[].eventId`（可跳审计原文 `?detail=<eventId>`）、`outcome`（success/denied）、`before` / `after`（生命周期动作的字段前后值）、`employeeVersionRef`（该事件发生时的员工版本引用）。

### 动作 → 审计 action 码（实测取值，2026-12-01）

| 上线动作 | 写口（真实可用） | 审计 action（作为取证键） |
|---|---|---|
| 生命周期切换 | `POST /api/employee-transitions`（`{employeeId,to,reason}`） | `employee.lifecycle.transitioned`（被拒：`employee.lifecycle.denied`） |
| 访问三态（谁可访问） | `POST/DELETE /api/employee-access-members`、`POST /api/employee-grants`、`PATCH /api/employee`（access 字段） | `employee.access_mode_changed`；授予另见 `grant.created` |
| 实时配置六字段 | `PATCH /api/employee`、`POST /api/employee-versions` | `employee.live_config_changed`、`employee.version.created` |
| 审批决策 | `POST /api/approval/decision?id=<approvalId>`（→ 域 `/v1/approvals/{id}/decisions`） | `approval.decided`（消费侧 `approval.consumed`；已决/过期见 `approval.already_decided` / `approval.expired`） |

实测样例（`?action=employee.lifecycle.transitioned&limit=1`，域 8101 直连，租户 `t_seakoi_pilot`）：

```json
{"eventId":"ev_A900CB598056484D9CF08BF5B5","occurredAt":"2026-11-14T12:11:31.052Z",
 "recordedAt":"2026-11-14T12:11:31.052Z","actor":{"type":"system","id":"employee-api"},
 "action":"employee.lifecycle.transitioned",
 "resource":{"type":"employee","id":"emp_86A81CE8FF6F42E187BCF2B540","ownerRef":"1"},
 "outcome":"success","responsibleHumanId":"1",
 "before":{"lifecycleState":"onboarding"},"after":{"lifecycleState":"active"}}
```

**读口限制（必须遵守）**：`/api/audit` 在 BFF 与域两侧都拒绝无过滤查询（`require_any: runId|taskId|actorId|resourceId|action|from|to`，否则 400）；`resourceId` 取**裸 id**（`emp_…`），写成 `employee:emp_…` 返回空集 —— 实测确认。分页 `limit` 缺省 50、上限 200。

---

## 二、不可观察字段（2 / 4，本 change 内不得伪造）

| 字段 | 状态 | 原因（为什么写不出取证方式） |
|---|---|---|
| **生效目标（渠道 / 对客面）** | **3.0 起可观察（原「当前不可观察」作废）** | SB2 上线 `GET /agent-api/api/release/overview`：每员工返回 `targets[]`（`id`/`bindingType`/`channel`/`externalRef`/`status`，即 active 工位）。2.1 时「控制台与上游都不存在渠道/对客面实体」的取证结论已被该读口推翻；渠道绑定的**写口**仍缺（见 §五）。 |
| **回滚基线（上一生效版本）** | **当前不可观察** | 版本读口只给 `currentVersionId` 与历史列表（`GET /api/employee-versions`），没有「上一生效版本」指针或「回滚目标」字段；写侧也没有「对外上线回滚」动作（审计里 `employee.version.rolled_back` 属员工版本回滚的既存标签，**不是**对外上线回滚口）。审计事件里的 `employeeVersionRef` 只是「那一刻的版本引用」，不能反推成「可回滚到它」。 |

**连带结论**：既然「生效目标」与「回滚基线」不可观察，本 change 内任何「已上线 / 已回滚 / 已恢复」的对客叙述都缺乏证据基础 —— 页面只允许写「已保存 / 已记录（审计编号 …）」。

---

## 三、2.2 起的渲染约束

1. 上线动作清单每条至少显示：动作名、操作者、生效时刻、（可跳转的）审计编号；缺 `occurredAt` 时写「记录里没有给出发生时刻」，不拿 `recordedAt` 冒充。
2. 「生效目标」「回滚基线」两列**不渲染数据格**，改为渲染缺口说明（「当前不可观察」+ 一句原因）；不得用「—」充当取值。
3. 读口失败（401/403/404/5xx）时整块进入既有 `Surface` 三态（login / unwired / error），不得显示空表当作「没有上线动作」。
4. 审计读口必须带过滤（`action` + `resourceId` + 时间窗），禁止全表扫描。

---

## 四、复现命令

```bash
TOK=$(grep -o '^SEAKOI_DOMAIN_INTERNAL_TOKEN=.*' ~/.sekoi/domain.env | sed 's/.*=//' | tr -d '"')
# 某员工的全部上线相关审计（裸 id 作 resourceId）
curl -s -H "X-Tenant-Id: t_seakoi_pilot" -H "X-Internal-Token: $TOK" \
  "http://127.0.0.1:8101/v1/audit/events?resourceId=emp_86A81CE8FF6F42E187BCF2B540&limit=40"
# 按动作过滤（无过滤会被拒：400 audit.query_too_broad / request.missing_filter）
curl -s -H "X-Tenant-Id: t_seakoi_pilot" -H "X-Internal-Token: $TOK" \
  "http://127.0.0.1:8101/v1/audit/events?action=employee.lifecycle.transitioned&limit=1"
```

实测动作分布（同一员工最近 40 条，2026-12-01）：`employee.live_config_changed` 2、`employee.access_mode_changed` 1、`employee.version.created` 1、`employee.updated` 8、`employee.lifecycle.denied` 2、`grant.create.denied` 1、`budget.ledger_entry_applied` 24、`budget.ledger_ensured` 1。

---

## 五、3.0（2026-12-16）：服务端权威发布面（SB2 实测）

发布面（`/approvals?view=release`）不再由前端汇总 + 前端本地预检规则拼结论，改为服务端权威接口。**前端不做任何本地补偿/降级合并冒充服务端结果。**

### 读口：`GET /agent-api/api/release/overview`（登录态）

```json
{
  "employees": [{
    "employeeId": "emp_…", "name": "…", "title": "…",
    "lifecycleState": "draft|onboarding|active|paused|offboarding|archived",
    "published": true,
    "currentVersionId": "empv_…", "currentVersionNo": 2,
    "checks": [
      {"key": "version", "label": "配置版本存在", "state": "pass|fail|unknown", "detail": "当前版本 v2"},
      {"key": "model", "label": "主模型路由可读", "state": "…", "detail": "…"},
      {"key": "channel", "label": "生效渠道已绑定", "state": "…", "detail": "…"},
      {"key": "access", "label": "访问边界有效", "state": "…", "detail": "…"},
      {"key": "budget", "label": "预算有效", "state": "…", "detail": "…"}
    ],
    "targets": [{"id": "ws_…", "bindingType": "dm|group|app|…", "channel": "feishu|…", "externalRef": "…", "status": "active"}]
  }],
  "releases": {
    "state": "ok|unavailable",
    "items": [{"eventId": "…", "occurredAt": "…", "actor": {"type": "…", "id": "…"}, "responsibleHumanId": "…", "action": "…", "employeeId": "…", "employeeVersionRef": "…", "beforeLifecycleState": "…", "afterLifecycleState": "…"}],
    "detail": "审计读口返回 HTTP 503"
  },
  "asOf": "2026-12-16T02:51:04Z"
}
```

- **五项必过检查**（version / model / channel / access / budget）由服务端权威计算；`state` 三态：`pass`=通过、`fail`=未通过、`unknown`=未能确认。**`unknown` 同样阻断发布，页面不得显示成通过。**
- **生效目标现可观察**：`targets[]` 即 active 工位（active workstations），页面逐条列出 channel / bindingType / externalRef；`published = true` 当且仅当 `lifecycleState=active` 且至少一个生效目标。
- **发布记录**：`releases.items` 取代 2.2 的逐动作码扫审计口；每行展示发生时刻（只认 `occurredAt`）、操作者（`actor.type·actor.id`，缺则 `responsibleHumanId`，再缺写「记录里没有给出操作者」）、动作、前后生命周期。`releases.state==="unavailable"` 时页面展示 `detail` 的读取失败原因，**不拿空列表冒充「没有记录」**。
- 502/401/403/5xx 按既有失败态三态展示（login / unwired / error），不冒充空数据。

### 写口：`POST /agent-api/api/release/publish`

体 `{"employeeId": "emp_…"}`；要求 `credentials:"include"`、`content-type: application/json`、头 `x-console-write: 1`、`...csrfWriteHeaders()`（无 CSRF cookie 时不发送写请求，如实落「需要登录后才能提交。」）、唯一 `Idempotency-Key`（`release-publish-${Date.now()}-${seq}`）。

| 响应 | 页面行为 |
|---|---|
| 200 `{ok:true, lifecycleState:"active", previousLifecycleState, targets, checks, audit:{recorded, eventId?, reason?}}` | 显示已上线 + 审计结果；重读 overview。**`audit.recorded===false` 必须如实提示审计上报失败及原因，不假装已审计**（audit 段缺失写「没有回传审计结果」）。 |
| 409 `release.precheck_failed`（带 `failures[]`） | 展示未通过/未能确认项，**不显示为已上线**；不改服务端状态、不重发。 |
| 409 `release.already_active`（带 `targets`） | 如实写「已经在岗，本次没有重复上线」，重读 overview。 |
| 409 `release.not_publishable`（带 `lifecycleState`） | 如实写不可发布与当前生命周期，重读 overview。 |
| 409/502 `release.publish_partial`（`lifecycleState:"onboarding"`, `upstreamStatus`） | 如实写「已进入待上岗，但正式上线未通过——没有上线」，重读 overview。 |
| 502 `release.write_unverified`（`observedLifecycleState`） | 如实写「上线后回读未确认」+ 观察到的生命周期；不当作已上线、不盲目重发，重读 overview。 |
| 400/401/403/CSRF 错、`console.upstream_unavailable` 等 | 简洁中文 + code（+ rid 如可得）；403 CSRF 走 `csrfFailureCopy` 公共句。 |

可发布状态：`draft` / `onboarding` / `paused` 按钮可点；`published` / `active` / `offboarding` / `archived` 与读不出的生命周期一律禁用并给说明；请求中禁用。

### 审计动作码（发布面相关）

- `employee.release.published` —— 发布上线成功落审计。
- `employee.lifecycle.transitioned` —— 生命周期切换（含发布引起的 onboarding→active）。
- 认不出的 action 码原样展示，不猜标签。

### 不变项

- 对外上线的**回滚写口仍然没有**：页面继续如实声明，不造假写口；「回滚基线（上一生效版本）」仍不可观察（§二）。
- 一次「配置已保存」永远不说成「已上线」；「已上线」只认服务端 `published` 与发布写口回读。
- A4 链节 `?employeeId=` / 值班台上下文入口行为保持（深链两种形制落同一上线面，见 `approvals.release.deeplinks.test.tsx` / `approvals.release.link.test.tsx`）。
