# 知识模块读口真值表（2026-12-04 复测）

夜景拍 · 候选 2「39 处无读口文案复核」的取证底稿。
探针：`kb-port-probe.mjs`（读 `~/.local/state/sekoi-ops/ui-qa-auth-state.json`，
对 9122 逐路由 fetch，先断 `/api/employees` 200 证登录态）。复测时刻
`2026-12-04T01:03:04Z`。

## 实测

| 路由 | 状态 | code / 形态 |
|---|---|---|
| `/api/knowledge/spaces` | 200 | 真行（含 `seakoi-p0-8-probe`），R45 per-id 扇出 |
| `/api/knowledge/documents?limit=20` | 200 | 真行 |
| `/api/documents?limit=20` | 200 | 真行（文档 2 `is_released=false`）|
| `/api/knowledge/citations?limit=20` | 200 | `wired:true, count:0, total:1`；`policy.wired:false`（强制引用策略上游无读口）|
| `/api/knowledge/files?knowledgeId=1` | 200 | `items:[] count:0`，源 `bisheng:/api/v1/knowledge/file_list` |
| `/api/knowledge/auth-state` | 200 | `ok:true state:valid` |
| `/api/knowledge/sources?limit=20` | 404 | `knowledge.not_wired` |
| `/api/knowledge/ingest-status?limit=20` | 404 | `knowledge.read_not_wired`（归 L0/BFF 读口）|
| `/api/knowledge/ingest?limit=20` | 404 | `console.unknown_route` |
| `/api/knowledge/tasks?limit=20` | 404 | `console.unknown_route` |
| `/api/knowledge/search?...` | 404 | `console.unknown_route` |
| `/api/knowledge/space-tree?knowledgeId=1` | 404 | `console.unknown_route` |
| `/api/knowledge/chunks?fileId=1` | 404 | `console.unknown_route` |
| `/api/connectors` | 404 | `console.unknown_route` |

`2xx 且非 not_wired = 7/15`（另 1 条是登录态自证的 `/api/employees`）。

## 判定

- **已接（200）**：spaces / documents（两拼写）/ citations / files / auth-state。
- **诚实未接**：sources（`not_wired`）、ingest-status（`read_not_wired`）、
  ingest / tasks / search / space-tree / chunks / connectors（`unknown_route`）。

## 本拍改动（只改与实测矛盾者）

用户可见文案复核结论：**未发现把已接读口写成「缺读口」的页面**。知识模块里
「无读口/缺读口」的站点对应的上游确实没有读口（索引列、向量数、命中率、检索诊断、
引用策略、权限写入、保留策略、记忆冲突、清洗规则、检索参数、连接器列），故不动措辞。

改的是**会把下一个人带偏的陈旧事实**：

1. `web/src/modules/knowledge/knowledge.ts` — `TASKS_URL` 注释原称 BFF 三名
   fail-closed 路由（spaces/sources/citations）都回 `not_wired`，且把
   `/api/knowledge/documents` 列为 unknown_route；实测 spaces/citations 已 200、
   documents 已 200。改为「集合只剩 sources」并单列 documents 属文档面。
2. 同文件 `INGEST_STATUS_URL` 注释原称本路径回 `console.unknown_route`、并用
   spaces 的 `not_wired` 作对比；实测本路径回专属 `knowledge.read_not_wired`。
   改为按实测重写。
3. `web/src/modules/knowledge/KnowledgeModulePage.tsx` — SourcesPane 注释原称
   「连接器读口是唯一真接的源」；实测 `sources` 是 404 `not_wired`（页面本身
   走 failureCopy，是诚实的）。改为实况描述。
4. BFF `apps/console/server.py` — `_KNOWLEDGE_NOT_WIRED_ROUTES` 仍列
   spaces/sources/citations，但 spaces(R45)/citations(R53) 有更早的真处理分支，
   保留两项是**到不了的死配置**，且是上述前端注释引用的「权威」。收窄为
   `{"/api/knowledge/sources"}`，并补门禁测试钉住集合 == 实际 fail-closed 面。

## 门禁

- BFF：`uvx pytest apps/console/tests/test_bff_knowledge_not_wired.py` 6 passed；
  `test_bff_r45_read_ports.py + test_bff_r51_envelopes.py` 9 passed。
- 前端：`npx tsc --noEmit -p tsconfig.app.json` 退出 0；
  `npx vitest run src/modules/knowledge` 86 文件 / 380 例全过。
