# 证据 0.1 — 四个读口的契约与归属

日期：2026-11-30　工作仓 `hermes-agent`，分支 `lane/hermes-console`
任务原文：`0.1 确认四个读口的契约与归属（空间台账 / 库明细 / 空间授权 / 记忆条目），落成 docs/contracts/ 条目；读口未就绪的块按「缺读口」先行上屏`

## 一、产物落点

- 契约条目：`docs/contracts/knowledge-space-read-ports.md`（本仓 `docs/contracts/` 为本拍新建；seakoi-agent-os 的 `docs/contracts/` 属 L0 写域，未触碰，文内已注明）。
- 实测探针：`docs/_artifacts/knowledge-space/_probe-ports.mjs` → `readout-0-1-ports.json`（经 9122 已登录 storageState 同源 fetch）。

## 二、四行契约表

| 读口 | 调用路径 | 上游 | 归属 | 现测（2026-11-30） | 缺什么 |
|---|---|---|---|---|---|
| 空间台账 | `GET /agent-api/api/knowledge/spaces` | Bisheng 逐 id `GET /api/v1/knowledge/space/{id}/info`（id 集 env `CONSOLE_KB_SPACE_IDS`，默认 `1,3,4`；Bisheng 无列表端点，列表族 405） | BFF `_KB_SPACES_ROUTE` | **404 `knowledge.not_wired`**「逐 id 读口不可达」 | BFF 侧 Bisheng 登录态（`CONSOLE_BISHENG_STATE_FILE` → `v4-auth-state.json`，mtime Nov 26 09:45 已旧）；id 枚举与 OpenFGA 就绪度 |
| 库明细 | `GET /agent-api/api/documents`（别名 `/api/knowledge/documents`，同实现） | Bisheng `GET /api/v1/knowledge` | BFF `_KB_DOCS_ROUTES` | **404 `documents.read_not_wired`**「不可达或行形漂移」 | 同上（登录态）；行形复核 |
| 权限边界 | 无路由；候选 `/api/knowledge/grants` → `console.unknown_route` | 未见授权读口（员工侧只有 `version.knowledgeScopes` 结果） | **未立项** | 路由不存在 | 需域/BFF 新增「空间 × 主体 × 权限」读口 |
| 记忆条目 | 无路由；候选 `/api/memory/entries`、`/api/memories` → `console.unknown_route` | 未见逐条记忆读口（员工侧只有 `memoryScope{employeeScope,retentionDays}`） | **未立项** | 路由不存在 | 需记忆服务提供条目读口（摘要/归属员工/来源会话/写入时刻） |

## 三、根因分辨（关键，别写成「没有上游」）

- 同刻直探上游：`curl 127.0.0.1:7860/` → 404（SPA 后端正常）；`curl 127.0.0.1:7860/api/v1/knowledge` → **401**。
- ⇒ Bisheng **在运行但未带登录态**；BFF 空间/文档两口的 404 是 **BFF 侧 cookie 缺失/过期**导致的上游 401，而**不是**「上游不存在该能力」。契约条目里据此写成「缺登录态」而非「无读口」，避免把可修复的运维问题登记成产品缺口。
- 授权/记忆两口不同：它们是 **BFF 根本没有路由**（`console.unknown_route`），属真「缺读口」，与登录态无关。
- 附带登记（同页相邻口）：`/api/knowledge/sources` 404 `knowledge.not_wired`、`/api/knowledge/citations` 404 `knowledge.read_not_wired`、`/api/knowledge/ingest-status` 404 `knowledge.read_not_wired`；`/api/mcp/servers`、`/api/tools` 仍未接线。

## 四、对后续任务的口径

1. 四块**块位常驻**；空间台账与库明细按「故障（上游未登录/不可达）+ 原因 + 重试」呈现，权限边界与记忆条目按「缺读口（路由不存在）」呈现——三态文案不得互换（1.1、1.2 依此设计）。
2. 空间 tile 的库数一旦有数据，须与库明细同源核对（2.1）；库明细读失败不得记为「该空间没有库」（2.2）。
3. 权限边界在授权读口接入前**不设默认放行**（2.3）；记忆条目在无读口时不写「0 条」（2.4）。
4. 本 change 不改外层三 Tab、不裁检索诊断归口（0.2 另行划界）、不做新建/删除。

## 五、自验

- `cd web && npx tsc --noEmit -p tsconfig.app.json` → exit 0；`-p tsconfig.json` → exit 0。
- 零源码改动，未 `npm run build`，9122 仍引 `assets/index-PdblU5Dq.js`（`/` 200）。
