# evidence-0-1：五口契约落档（knowledge-connectors）

日期：2026-12-01 ｜ 任务：`0.1 连接器清单读口、探测腿、写口（新建/停用/重新授权）、同步触发口、摄入任务读口，逐条落成 docs/contracts/ 契约，标明方法、请求形制、回包字段（M，无阻塞）`

## 一、产物

| 文件 | 说明 |
|---|---|
| `docs/contracts/knowledge-connectors-ports.md` | 五节契约（清单读 / 探测腿 / 写口 / 同步触发 / 摄入任务读）+ 跨 change 依赖 + 复现命令 |
| `docs/_artifacts/knowledge-connectors/_probe-ports-0-1.mjs` | 经 9122 → BFF 的 11 条候选口探针（登录态来自 `parity-own/storageState.json`） |
| `docs/_artifacts/knowledge-connectors/readout-0-1-ports.json` | 探针原始读数 |

## 二、实测读数（`readout-0-1-ports.json`，2026-12-01）

| 候选口 | 路径 | http | code | 判定 |
|---|---|---|---|---|
| 清单（页面现用） | `GET /api/knowledge/sources?limit=5` | 404 | `knowledge.not_wired` | 路由在场、fail-closed |
| 清单别名 | `GET /api/connectors?limit=5` | 404 | `console.unknown_route` | 无此路由 |
| 清单别名 | `GET /api/knowledge/connectors?limit=5` | 404 | `console.unknown_route` | 无此路由 |
| 摄入任务（页面现用） | `GET /api/knowledge/ingest-status?limit=5` | 404 | `knowledge.read_not_wired` | 路由在场、fail-closed |
| 摄入任务别名 | `GET /api/knowledge/ingest/tasks?limit=5` | 404 | `console.unknown_route` | 无此路由 |
| 探测腿 | `GET /api/connectors/c1/probe` | 404 | `console.unknown_route` | 无此路由 |
| 探测腿别名 | `GET /api/knowledge/sources/c1/probe` | 404 | `console.unknown_route` | 无此路由 |
| 同步触发 | `GET /api/connectors/c1/sync` | 404 | `console.unknown_route` | 无此路由 |
| 同步触发别名 | `GET /api/knowledge/sources/c1/sync` | 404 | `console.unknown_route` | 无此路由 |
| 停用 | `GET /api/connectors/c1/disable` | 404 | `console.unknown_route` | 无此路由 |
| 重新授权 | `GET /api/connectors/c1/reauthorize` | 404 | `console.unknown_route` | 无此路由 |

脚本判定口径：`404 + console.unknown_route` ⇒ 路由不存在；`404 + 其它 code` ⇒ 路由在场但 fail-closed。上表按此口径标注。

上游直连（8101/8103，带租户头与内部 token）：`/v1/knowledge/sources`、`/v1/connectors`、`/v1/knowledge/connectors`、`/v1/knowledge/ingest-status`、`/v1/ingest/tasks` **全部 404 `{"detail":"Not Found"}`**。

## 三、结论

1. **五个口里没有一个处于可用状态**：两个「在场但 fail-closed」（清单、摄入任务），三个「路由根本不存在」（探测腿、写口族、同步触发）。
2. 页面现用的清单口与摄入任务口共用同一个 `readTasks` 行映射；其认得的字段别名已写进契约第一节，供 1.1/3.1 判断「补口后能否直接吃回包」。
3. **目标列与行形有缺口**：契约要求「目标（库）」与「负责人」两列，但 `readTasks` 行形里没有对应字段 ⇒ 1.1 必须先裁定（补口或明确写缺读口），不能用名称猜。
4. **0.2 被阻塞**：没有探测腿就没有真实握手可跑，0.2 的「声明已启用但探测失败」实跑当前不可能完成。到拍时先报阻塞，改做 1.1/1.2 的「未探测」态与 4.2 的反例（enabled 但无 `probedAt` ⇒ 页面写「未探测」）。
5. 补口属跨仓跨 lane（BFF `_KNOWLEDGE_NOT_WIRED_ROUTES` / `_R51_NOT_WIRED` + 域服务加路由），本 change 不擅自改。

## 四、自验

- 本拍零源码改动：`npx tsc --noEmit -p tsconfig.app.json` → exit 0；未 `npm run build`，9122 `/` 仍 200 引 `assets/index-DkaS0XD_.js`。
- 探针可重跑：`node docs/_artifacts/knowledge-connectors/_probe-ports-0-1.mjs`（需有效 `docs/_artifacts/parity-own/storageState.json`）。
