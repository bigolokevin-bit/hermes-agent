# 只读勘查：知识库文件接入（file_list）的形状、落点与 delta 清单

2026-12-01。本拍零产品码改动，只打只读口、只改规格文档。勘查脚本 `docs/_artifacts/knowledge-connectors/_probe-filelist-survey.mjs`，读数 `readout-filelist-survey.json`。

## 一、读口实测（Bisheng `GET /api/v1/knowledge/file_list/{knowledge_id}`）

带 `~/.local/state/sekoi-ops/v4-auth-state.json` 的 `access_token_cookie` 直打 7860，全部为零写入的 GET。

| 空间 | rows | total | writeable | 说明 |
|---|---|---|---|---|
| 1 | 0 | 0 | true | 真空库 |
| 3 | 0 | 0 | true | 真空库 |
| 4 | 3 | 3 | true | 三条历史上传件 |

回包信封：`{status_code, status_message, data}`，**HTTP 恒 200**，业务码在 body。`data = {data: [...], total, writeable}`。

行字段（实测 28 个键）：`id`、`file_name`、`file_type`、`file_source`、`file_size`、`status`、`parse_type`、`create_time`、`update_time`、`user_id`、`user_name`、`knowledge_id`、`level`、`file_level_path`、`abstract`、`md5`、`split_rule`、`preview_file_object_name`、`bbox_object_name`、`object_name`、`user_metadata`、`remark`、`file_encoding`、`simhash`、`similar_status`、`updater_id`、`updater_name`、`tenant_id`、`thumbnails`、`title`、`tags`。

space 4 三行实值：`p08-doc-1794619787.md` / `p08-doc-1794661514.md` / `p08b-reingest-1794717744.md`；`file_source` 均 `space_upload`；`file_size` 164 / 164 / 209；`create_time == update_time`（2026-11-14T09:29:49 / 2026-11-14T21:05:15 / 2026-11-15T12:42:24）；`user_name` 均 `approval.viewer01`；`remark`、`title` 空串，`tags []`，`user_metadata {}`。

### status 是数值码，不是文案

枚举取自 Bisheng 源码 `bisheng/knowledge/domain/models/knowledge_file.py` 的 `KnowledgeFileStatus(int, Enum)`：

| 码 | 含义 |
|---|---|
| 1 | 处理中 |
| 2 | 解析成功 |
| 3 | 解析失败 |
| 4 | 重建中 |
| 5 | 排队等待 |
| 6 | 超 24h 未解析 |
| 7 | 内容安全违规 |

**现网 space 4 三条的 `status` 全是 5（排队等待）**，不是「已解析」——尽管 `create_time` 已是 11-14/11-15。异常集合为 {3, 6, 7}。任何「已入库」措辞都不能由 `status !== 3` 推出。

### 分页：上游 page 参数不可依赖

`page_size=1` 配 `page=0/1/2/3` 四次回包完全相同（都是 `id=1`）；`page=2&page_size=20` 仍返回 3 行。⇒ **一次取全量、用 `total` 核对条数**，界面上不做「第 2 页」这类承诺。

### 错误形制（三种，必须分开呈现）

| 情形 | HTTP | body |
|---|---|---|
| 空间不存在 | 200 | `{status_code: 404, status_message: "This resource does not exist"}` |
| 路径参数非整数 | 200 | `{status_code: 422, status_message: [{type:"int_parsing", loc:["path","knowledge_id"], …}]}` |
| 无登录态 | **401** | `{detail: ""}` |

⇒ 判据不能只看 HTTP：200 也可能是业务失败；401 才是登录态问题。

## 二、前端落点（现查）

- `grep -rn file_list web/src` → **0 命中**：前端还没有任何块吃这个口，接线属新增。
- 文档面吃的是 `DOCUMENTS_URL = /agent-api/api/documents`（BFF → Bisheng `GET /api/v1/knowledge`），**不是 file_list**；空间预览行 `documentsUrl(spaceId)` 只是同口加 `spaceId`，`knowledge.ts:183` 的注释已写明该参数「尚未证实服务端支持」。
- 摄入任务面吃 `INGEST_STATUS_URL`（fail-closed 404），表 `knw5-ingest-tasks` 已有 `unwired / error / empty / ready` 四态与既有用例锁定。
- **BFF 侧 `grep -c file_list apps/console/server.py` = 0**：没有 `/api/.../file_list` 路由。BFF 现有知识路由只有 `_KB_SPACES_ROUTE = /api/knowledge/spaces`（:1421）与 `_KB_DOCS_ROUTES = (/api/knowledge/documents, /api/documents)`（:1598）。
- ⇒ 3.1 的接线要么在 bff-v4-serve 加只读透传路由（**跨 lane**），要么前端直连 7860（不可接受：绕过 BFF 的登录态与错误语义）。本拍判 **BLOCKED（跨 lane）**，解阻条件写进 tasks.md。

## 三、空库时的三态口径（每块统一）

| 态 | 触发 | 屏上文案 | 机器标记 |
|---|---|---|---|
| 真空 | 业务码 200 且 `total == 0` 且 `data[]` 空 | 「空库（真 0）：这个空间还没有文件。」 | `data-state="empty"` |
| 未接入 | 业务码 404（空间不存在）或 422（参数形制） | 「未接入：这个空间的文件清单读不到（上游说 <原话>）」 | `data-state="unwired"` |
| 登录态 | HTTP 401 或 `knowledge.upstream_unauthorized` | 「需重新登录：上游拒绝了这个会话。」 | `data-state="auth"` |
| 加载 | 请求未落 | 「—」 | `data-state="loading"` |
| 故障 | 网络错 / 5xx | 「这次读取没有成功：<原因>」+ 重试 | `data-state="error"` |

判据要点：**真空不许写「未接入」**，**未接入不许写「空库」**，`total` 与行数不一致时按「上游说 N 条，本次取到 M 条」如实并列，不互相顶替。

## 四、写口族口径草案（本拍不施工，仅供拍板）

1. **文件怎么传**：`POST /api/v1/knowledge/upload`（multipart：`file` + `knowledge_id`），成功回包给 `file_id`；随后 `POST /api/v1/knowledge/process`（body 含 `file_list` 或 `knowledge_id` + `file_ids`）触发解析。两段之间文件处于 `status` 1/5，属正常中间态。
2. **传失败怎么回滚**：upload 成功但 process 失败时，文件会停在库里（`status` 1 或 3）。回滚只能是「再调一次 process」或删除该 file（`DELETE /knowledge/file` 类端点**尚未证实存在**，需在上游 openapi 里核实）。在没有删除口之前，界面只能写「已在库里但未解析完，可重新触发解析」，**不得声称已回滚**。
3. **处理中状态从哪读**：只从 `file_list` 的 `status` 读（1 处理中 / 4 重建中 / 5 排队），配合 `update_time` 判断是否有推进；**没有独立的「任务进度百分比」读口**，所以不画进度条（与 overview-runs 2.2 同口径）。
4. **重建**：`POST /api/v1/knowledge/process/rebuild`，语义是「按新切分规则重跑」；重建后只能观察 `status` 与 `update_time` 的变化，不能汇报「重建进度 N%」。

## 五、delta 清单（待准予，先看再施工）

| # | 条目 | 类型 | 落地路径 / 依据 |
|---|---|---|---|
| 1 | 清单读口不可用时声明缺读口，不以空表冒充真零 | **保留**（已实现） | `web/src/modules/knowledge/KnowledgeModulePage.tsx` 连接器卡 + `sourceReads` 台账；evidence-1-1-1-2-4-2 / evidence-1-3 |
| 2 | 连接状态只来自探测时刻；配置启用不得当已连接 | **保留**（已实现） | `knowledge.ts` `connectionOf()`；evidence-1-1-1-2-4-2 |
| 3 | 缺字段逐列标「未标注（上游无此字段）」 | **保留**（已实现） | 连接器表 `-target` / `-owner` 列；evidence-1-1-1-2-4-2 |
| 4 | 写口未接通时禁用并说明原因 | **保留**（已实现） | `knv-connector-actions`；evidence-2-4 |
| 5 | 连接器清单真数（名称/类型/目标/负责人/最近同步） | **转出** | 上游无连接器族（openapi 728 路径 0 命中）；`console-connector-ports` 0.1 已勘 |
| 6 | 测试连接触发真实探测 | **转出** | 同上，无探测端点 |
| 7 | 新建连接器 / 行操作（停用、重新授权、同步） | **转出** | 无写口 |
| 8 | 摄入任务表真数（连接器级任务） | **转出**（改语义） | 上游只有文件级 `status`；移交 3.x 库文件表 |
| 9 | 库文件表（file_list 只读接线 + 五态分陈） | **BLOCKED（跨 lane）** | 解阻：bff-v4-serve 新增只读透传 `/api/knowledge/spaces/{id}/files`（或等价），字段直通不改形 |
| 10 | 重建后状态与更新时刻可观察 | **BLOCKED（依赖写口族）** | 解阻：写口族（upload/process/rebuild）另拍拍板后 |

> 第 9、10 条解阻前**不写进 delta**（写了就是无人守的承诺），只在 tasks.md 内联 BLOCKED 与解阻条件。

## 六、自验

- `tsc --noEmit -p tsconfig.app.json` = 0；本拍零产品码改动，未重建 dist，9122 仍引 `assets/index-DapzmI7X.js`。
- `openspec validate --strict console-knowledge-connectors` 与 `node scripts/check-scenario-evidence.mjs console-knowledge-connectors` 读数见回执。
