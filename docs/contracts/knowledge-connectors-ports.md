# 知识连接器：读口 / 写口契约（knowledge-connectors 0.1）

日期：2026-12-01 ｜ 取证口径：经 9122 → console BFF（`apps/console/server.py`），带浏览器登录态；上游直连 8101（domain）/ 8103（runtime）带 `X-Tenant-Id: t_seakoi_pilot` + `X-Internal-Token`。

本文件只记录**现查事实**与**目标形制**，不预先声明任何未接通的读口已可用。数值与路径的唯一凭据是
`docs/_artifacts/knowledge-connectors/readout-0-1-ports.json`（脚本 `_probe-ports-0-1.mjs`）。

## 通则

1. 五个口分别独立判定：**路由存在但 fail-closed**（404 + 专属 code）与**路由根本不存在**（404 + `console.unknown_route`）不是同一回事，页面文案必须区分。
2. 缺读口时写「缺读口」并点名缺的是哪个口；不以 0、空表或样例连接器顶替。
3. 探测腿（0.2）必须是一次真实握手；`enabled` 字段、配置里的 `status` 都不算探测结果。

## 一、连接器清单（读）

| 项 | 内容 |
|---|---|
| 前端现用口 | `GET /agent-api/api/knowledge/sources?limit=20`（`knowledge.ts` 的 `TASKS_URL`，数据源 pane「连接器」块 + 「最近摄入」块共用 `readTasks`） |
| BFF 状态 | **在场但 fail-closed**：`_KNOWLEDGE_NOT_WIRED_ROUTES` 命中 → 404 `knowledge.not_wired`（「本环境未接入知识库读口」） |
| 别名候选 | `GET /api/connectors`、`GET /api/knowledge/connectors` → 404 `console.unknown_route`（**无此路由**） |
| 上游直连 | 8101 `/v1/knowledge/sources`、`/v1/connectors`、`/v1/knowledge/connectors` → 均 404 `{"detail":"Not Found"}`；8103 同路径同 404 |
| 目标列（1.1） | 名称 / 类型 / 目标 / 连接状态 / 最近同步 / 负责人 |
| 行形（`readTasks` 现认字段） | id：`taskId, task_id, jobId, job_id, sourceId, source_id, id`；名称：`name, title, sourceName, source_name, displayName, display_name`；类型：`kind, type, sourceType, source_type, provider, mimeType`；状态：`status, state, taskStatus, jobStatus, syncStatus, phase`；时间：`lastSyncAt, syncedAt, lastIndexedAt, lastRunAt, finishedAt, startedAt, createdAt`（按序取第一个）；计数：`itemCount, items, entryCount, recordCount, objectCount, totalItems, documentCount, docCount, total, count`；失败原因：`failure, error, message, reason`；字节：`sizeBytes, storageBytes, bytes` |
| **缺口** | 行形里**没有「目标库」与「负责人」字段**，也没有探测时刻字段 ⇒ 1.1 须先裁定这两列的读口归属（补口或声明缺读口），不得由名称猜 |

## 二、探测腿（真实握手）

| 项 | 内容 |
|---|---|
| 候选路径 | `GET /api/connectors/{id}/probe`、`GET /api/knowledge/sources/{id}/probe` → 均 404 `console.unknown_route`（**路由不存在**） |
| 目标形制 | `POST /api/knowledge/connectors/{id}/probe`（或 BFF 裁定名）→ `{ ok, probedAt, latencyMs, code?, message? }`；`probedAt` 必回，供 1.2「无时刻即未探测」判定 |
| 现状结论 | **不存在探测口**。0.2 的「声明已启用但探测失败」实跑**当前无法做**（没有可调用的探测腿）；0.2 到拍时必须先报阻塞，改由 1.1/1.2 先落地「未探测」态 |

## 三、写口：新建 / 停用 / 重新授权

| 项 | 内容 |
|---|---|
| 候选路径 | `POST /api/connectors`、`POST /api/connectors/{id}/disable`、`POST /api/connectors/{id}/reauthorize` → 均 404 `console.unknown_route`（**路由不存在**） |
| 目标形制 | 新建 `{ name, type, target, credentialRef }` → `{ id, status:"unprobed" }`；停用 `{}` → `{ id, status:"disabled", disabledAt }`；重新授权 `{ credentialRef }` → `{ id, status:"unprobed", previousProbeVoided:true }` |
| 现状结论 | 无任何写口；且 BFF 写白名单（`RESOURCE_WRITE_ROUTES`）里没有连接器族 ⇒ 2.2/2.3 的按钮必须先禁用并说明原因（2.4），不允许静默无反应 |

## 四、同步触发

| 项 | 内容 |
|---|---|
| 候选路径 | `POST /api/connectors/{id}/sync`、`/api/knowledge/sources/{id}/sync` → 均 404 `console.unknown_route`（**路由不存在**） |
| 目标形制 | `{ idempotencyKey? }` → `{ taskId, acceptedAt }`；`taskId` 用于 3.2「同步产出可在任务表定位」 |
| 现状结论 | 无触发口；3.2 在补口前无法成立，3.1 只能读任务表（若任务读口接通） |

## 五、摄入任务（读）

| 项 | 内容 |
|---|---|
| 前端现用口 | `GET /agent-api/api/knowledge/ingest-status?limit=20`（`INGEST_STATUS_URL`，「最近摄入」/ 摄入面板） |
| BFF 状态 | **在场但 fail-closed**：`_R51_NOT_WIRED` → 404 `knowledge.read_not_wired`（「摄取状态无可用上游端点，归 L0/BFF 读口」） |
| 别名候选 | `GET /api/knowledge/ingest/tasks` → 404 `console.unknown_route`（**无此路由**） |
| 上游直连 | 8101 `/v1/knowledge/ingest-status`、`/v1/ingest/tasks`；8103 `/v1/ingest/tasks` → 均 404 |
| 目标列（3.1） | 连接器 / 开始时刻 / 进度或结果 / 失败原因（现 `readTasks` + `TaskTable` 已认这些字段） |

## 六、跨 change 依赖（写清给后续拍）

- 0.2（探测腿）**被第二节阻塞**：没有探测口就没有「真实握手」可跑。可做的替代是 1.2 的「未探测」态与 4.2 的反例（配置 enabled 但无探测时刻 ⇒ 页面必须写「未探测」，而不是「已连接」）。
- 2.x（写操作）全部被第三节阻塞；2.4 的「禁用并说明原因」是唯一当前可交付的形态。
- 3.2 被第四节阻塞。
- 补口（BFF + 域服务加路由）属跨仓跨 lane，本 change 不擅自改；如总控要补，另立条目。

## 复现命令

```bash
# 经 9122（浏览器登录态）
node docs/_artifacts/knowledge-connectors/_probe-ports-0-1.mjs

# 上游直连（8101/8103）
TOK=$(grep -o '^SEAKOI_DOMAIN_INTERNAL_TOKEN=.*' ~/.sekoi/domain.env | sed 's/.*=//' | tr -d '"')
curl -s -H "X-Tenant-Id: t_seakoi_pilot" -H "X-Internal-Token: $TOK" \
  'http://127.0.0.1:8101/v1/knowledge/sources?limit=3'   # 404 {"detail":"Not Found"}
```
