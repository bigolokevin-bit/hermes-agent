# 对外上线动作：可观察字段契约

日期：2026-12-01 ｜ 归属：`console-release-surface` 2.1 ｜ 状态：**冻结口径，2.2 起按此渲染**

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
| **生效目标（渠道 / 对客面）** | **当前不可观察** | 控制台与上游都不存在「渠道 / 对客面 / 通道绑定」实体：无 `/api/channels` 族、无 connector 族、审计 `resource.type` 只有 `employee` / `task` / `grant` 之类，没有可指向的对外面。审计能回答「对哪个员工做了什么」，回答不了「哪个渠道收到了」。2.1 不定义该字段；等渠道绑定写口另立 change 后再补。 |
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
