# 工作流/助手上下线写口（2026-12-04 夜班，P3 gap-2）

## 要解决的问题

治理页能看见「agent 背后是助手还是工作流」，但停不了一个跑偏的 agent —— 全站唯一能改状态的地方
（Bisheng 平台自己的版本页）在工作流详情里，且**助手根本没有版本行**。控制台此前 0 写口。

## 上游真实契约（读码 + 活体）

- 写口有两条，不是一条：
  - 工作流 `PATCH /api/v1/workflow/status` 体 `{flow_id, version_id, status}`；
  - 助手 `POST /api/v1/assistant/status` 体 `{id, status}`。
  - 助手**没有 FlowVersion 行**：`/api/v1/workflow/versions?flow_id=<助手>` 实测回 `{data:[], total:0}`，
    所以「先取 is_current 版本再 PATCH」这条路对助手恒不可用（Bisheng 平台前端同样只在版本页调 workflow/status）。
- 状态码是 `1=离线 / 2=在线`（`FlowStatus`、`AssistantStatus` 同值）。`assistant/status` 的接口 docstring
  写「0 offline, 1 online」是陈旧谎报，代码比较的是枚举 1/2。
- Bisheng 业务错误**恒回 HTTP 200**，真码在 `body.status_code`：403 无权限、404 不存在、
  10526 `WorkFlowInitError`（上线时 `Workflow(...)` 初始化失败）、10401/10425 助手初始化失败。
- 写方法受管理租户闸：`admin_scope` 的 `_EXPECTED_SCOPE_WRITES` 只对写强制 `X-Management-Tenant`，
  缺头 19703、头与 scope 不符 19704（响应头带真实 scope）。真值读口 `GET /api/v1/admin/tenant-scope`
  → `{scope_tenant_id, source}`（本次实测 `scope_tenant_id=1, source=own`）。读口不要头。
- `get_one_flow` 只对 flow_type==10 回（其它类型抛 NotFound）⇒ 助手回读必须走 `assistant/info`。
- 托管应用（flow_type=35）既无写口也无状态回读口，代码里明写「Do not fix」。

## 交付

### BFF（bff-v4-serve `a6e5557d`，推 `lane/console-task-actions`，ls-remote 回读一致）

`POST /api/workflow-status`，体 `{flowId, flowType, status}`（flowType 5/10/35，status `online|offline|2|1`；未知一律 400，不猜）：

1. 三道写门（身份 fail-closed → CSRF 双提交 → Idempotency-Key），与知识写口同一形制；
2. 读管理租户（`/api/v1/admin/tenant-scope`）：读不到 → 409 `workflow.tenant_unresolved`（读口不可达则 502），
   **都不发写**；
3. flowType 5 → `POST /api/v1/assistant/status`；10 → 先取 `is_current==1 且未删` 的版本，无则
   409 `workflow.no_current_version`（不猜版本），再 `PATCH /api/v1/workflow/status`；35 → 422
   `workflow.status_unsupported`；
4. 写后**回读**：5 → `assistant/info`、10 → `get_one_flow`；`verified` 只表示「回读到的 status == 目标」，
   回读失败或不一致时 `verified:false` + `verifyNote` 写清读数，绝不谎报成功；
5. 错误映射：403 `workflow.forbidden`、404/10400 `workflow.not_found`、10401/10425/10526 `workflow.init_failed`、
   19703 `workflow.tenant_required`、19704 `workflow.tenant_changed`，未收录 → 502 带上游 `biz=`。

用例 24 条（`apps/console/tests/test_bff_workflow_status.py`）：写体形状、租户头只在写请求上、
scope 读失败/缺失不写、三条错误码映射、无当前版本零写、托管零上游、6 种坏体、无身份/无 CSRF 零上游、
回读不一致。全量 `apps/console/tests`：**7 failed / 648 passed**，7 条与夜班基线逐名一致，新红 0。

### 线上实测（9122，重启 BFF 后）

助手 `2139572cd5c64a2da2e8b000e57ca7ea`（L4V22补证助理，原 status=2）：

- `offline` → 200 `requestedStatus 1 / status 1 / verified true`；
- `online` → 200 `requestedStatus 2 / status 2 / verified true`，**已恢复在线**；
- 全程 `/api/workflows` 读口照常 200，无 5xx。

### 前端（hermes-agent `web/src/modules/workflows/**`）

- 行内「上线/下线」+ 二次确认；按钮只在「上游可写 + 类型 5/10 + 状态码可判」时出现，
  否则那一格写原因（「上游标记这条不可写」/「这类记录没有上下线写口」/「无法判断切换方向」）；
- 无 CSRF 会话直接不发请求，显示「需要登录后才能切换上下线」；
- 成功且回读一致 → 「已{动作}并回读一致」，回读不一致 → 「已提交{动作}，但回读未确认：{读数}」，
  失败 → 上游原话 + code + 请求编号；**三种结果都重读列表**，以清单为准；
- 新增 9 条用例（`workflows.write.test.tsx`），模块内 45/45 通过；`tsc --noEmit` exit 0。

## 边界与未做

- 未部署构建到 9122：同工作树里还有另一车道的在飞改动，重新构建会把它们一起上屏；本次前端证据
  来自单测 + tsc，BFF 证据来自线上真实写读回（同一路由、同一租户头）。
- 全量 `vitest run src` 现值 9 failed 文件 / 15 failed 例（夜班台账基线 11/18，更低）：失败集中在
  capabilities 计数/筛选、metrics、people、字阶与内联 style 棘轮，均为其它车道在飞改动，与本次
  `modules/workflows/**` 无交集。
- 托管应用上下线、工作流 `run_once`（运行一次）、版本切换 UI 仍未做。
