# 知识空间读口契约（四块：空间台账 / 库明细 / 权限边界 / 记忆条目）

日期：2026-11-30　登记来源：`openspec/changes/console-knowledge-space` task 0.1
适用面：员工控制台「知识空间」页（`web/src/modules/knowledge/`）与员工详情「知识与范围」节。

> 落点说明：本条目落在 `hermes-agent`（控制台前端仓）的 `docs/contracts/`。seakoi-agent-os 侧的 `docs/contracts/` 属 L0 写域，同主题若需归档由 L0 另立条目，本文件不代其声明。

## 0. 通则：读口未就绪时怎么上屏

- 四块**块位常驻**，读口未就绪时不隐藏、不塌陷，在块内声明「未接入 / 故障 + 原因」。
- 三态互不冒充：**真零**（读口成功且集合为空）／**缺读口**（路由不存在或未接线）／**故障**（读口存在但上游失败）。
- 禁止用 0、空白、「—」或「全员可见」冒充任何一态。

## 1. 空间台账

| 项 | 内容 |
|---|---|
| 调用路径 | `GET /agent-api/api/knowledge/spaces?limit=N`（BFF 8092 `_KB_SPACES_ROUTE`） |
| 上游 | Bisheng 7860 **无空间列表端点**（`GET/POST /api/v1/knowledge/space*` 列表族 405）；唯一通道是逐 id 扇出 `GET /api/v1/knowledge/space/{id}/info` |
| id 集 | env `CONSOLE_KB_SPACE_IDS`（默认 `1,3,4`） |
| 登录态 | env `CONSOLE_BISHENG_STATE_FILE`（playwright storageState 里的 `access_token_cookie`），缺省 `~/.local/state/sekoi-ops/v4-auth-state.json` |
| 归属 | BFF（`bff-v4-serve/apps/console/server.py`）；前端只消费 |
| 形制 | 行含 `name / file_num / update_time` 等；逐 id 失败按业务码区分（25021 = OpenFGA 未就绪，18000 = 不存在） |
| 现测（2026-11-30） | **404 `knowledge.not_wired`**「逐 id 读口不可达（枚举 id 全部失败）」。同刻直探 `7860/api/v1/knowledge` = **401** ⇒ Bisheng 在跑但未带登录态，即 **BFF 侧 cookie 缺失/过期**是本口 404 的直接原因 |
| 缺什么 | BFF 侧 Bisheng 登录态（重登 Bisheng 后刷新 state 文件）；空间 id 枚举策略与 OpenFGA 授权就绪度 |

## 2. 库明细

| 项 | 内容 |
|---|---|
| 调用路径 | `GET /agent-api/api/documents?limit=N[&spaceId=<id>]`，别名 `GET /agent-api/api/knowledge/documents`（BFF `_KB_DOCS_ROUTES`，两路同一实现） |
| 上游 | Bisheng `GET /api/v1/knowledge`（行 = `id / name / type / state / update_time`，时间为北京 naive） |
| 归属 | BFF；前端只消费 |
| 现测（2026-11-30） | **404 `documents.read_not_wired`**「无可用知识文档端点（不可达或行形漂移）」；根因同上（上游 401 未登录） |
| 缺什么 | 同上（登录态）；另需确认行形未漂移 |

## 3. 权限边界（空间授权）

| 项 | 内容 |
|---|---|
| 调用路径 | **无**。现有候选 `/agent-api/api/knowledge/grants` → 404 `console.unknown_route`（BFF 无此路由） |
| 上游 | 未见授权读口；员工侧只有 `version.knowledgeScopes`（授权结果，不是「谁可读」的主体清单） |
| 归属 | **未立项**：需要域/BFF 新增「空间 × 主体 × 权限」读口 |
| 现测 | 路由不存在（不是上游失败） |
| 上屏要求 | 块内声明「权限读口未接入」，**禁止**渲染「全员可见」之类默认放行 |

## 4. 记忆条目

| 项 | 内容 |
|---|---|
| 调用路径 | **无**。候选 `/agent-api/api/memory/entries`、`/agent-api/api/memories` → 404 `console.unknown_route` |
| 上游 | 未见逐条记忆读口；员工侧只有 `memoryScope{employeeScope, retentionDays}`（有效配置字段） |
| 归属 | **未立项**：需要记忆服务提供「条目 + 归属员工 + 来源会话 + 写入时刻」读口 |
| 现测 | 路由不存在 |
| 上屏要求 | 块内声明「记忆读口未接入」，不写「0 条」冒充真零 |

## 5. 附带登记（同页相邻口，不属四块）

- `/api/knowledge/sources` → 404 `knowledge.not_wired`（本环境未接入）。
- `/api/knowledge/citations` → 404 `knowledge.read_not_wired`（依赖文档口）。
- `/api/knowledge/ingest-status` → 404 `knowledge.read_not_wired`（无上游端点）。
- `/api/mcp/servers`、`/api/tools` 仍是未接线口（见 `console-employee-list-reads` 归档的 evidence-2-2）。

## 6. 复现命令

```bash
# 经 9122 用已登录 storageState 同源取（探针脚本）
node docs/_artifacts/knowledge-space/_probe-ports.mjs
# 或直探上游判断登录态
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:7860/api/v1/knowledge   # 401 = 未登录
```
