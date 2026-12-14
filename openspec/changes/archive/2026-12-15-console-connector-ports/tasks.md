# Tasks: console-connector-ports

> 状态：**0.1 完成即停**。上游勘查证明 Bisheng 不存在「连接器」能力族，按总控硬线不造
> 假路由；1.x–4.x 全部阻塞在「产品侧另定」上（见 `proposal.md` 末节两条路）。

## 0. 上游勘查（开工前置）

- [x] 0.1 带当前有效 Bisheng cookie 直打 7860，确认数据源 / 连接器族是否存在、方法与回包形状，落 evidence
  - 方法：`docs/_artifacts/connector-ports/_probe-upstream.mjs`（读 `~/.local/state/sekoi-ops/v4-auth-state.json` 的 `access_token_cookie` 直打 7860，不经 BFF）。
  - 读数：`GET /openapi.json` → 200，`paths` **728**；路径含 `connector` **0**、含 `probe` **0**、`sync`∧knowledge/source/channel **0**、`disable`∧同族 **0**；含 `reauthor/relink` 的 2 条全是 `/api/v1/internal/departments/relink*`（部门同步，无关）。
  - 定向实打 17 条全部 404 `{"detail":"Not Found"}`（清单/探测/同步/停用/重授权 + `/api/v1/knowledge/sources`、`/api/v1/knowledge/ingest-status`）。
  - 存在的沾边面：`channel/manager/list_sources`（业务码 **19002**，上游依赖 500）、`channel/manager/add_website_source|add_wechat_source`（body 仅 `{url}`）、`knowledge/file_list/{space}`（含 `file_source`/`status` 数值码/`update_time`，**无连接器级任务**）、`knowledge/status`（只回 success）、`knowledge/space/{id}/info`（无连接器/目标库/负责人字段）。
  - **结论：上游不存在「连接器」能力族** ⇒ 本 change 不再往下做，等产品侧在「自建连接器服务 / 改由员工域承接」之间拍板。
  - 证据：`openspec/changes/console-connector-ports/evidence-upstream-survey.md`、`docs/_artifacts/connector-ports/readout-upstream.json`。

## 1. 只读清单（阻塞）

- [ ] 1.1 连接器清单读口（`GET /api/connectors`）——**BLOCKED：上游无连接器实体**，任何行都只能伪造
- [ ] 1.2 清单状态码语义（缺登录态 503 / 上游不可达 502 / 真 0 200）——**BLOCKED：无上游可映射**

## 2. 摄入状态（阻塞，唯一部分可行的派生口径待裁定）

- [ ] 2.1 摄入任务读口（`GET /api/connectors/{id}/ingest`）——**BLOCKED：上游无任务实体**
- [ ] 2.2 文件级派生口径（`GET /api/v1/knowledge/file_list/{space_id}` → `status` 数值码）——**待裁定**：这是「空间内文件状态」不是「连接器摄入任务」，是否允许改叙事需产品侧定

## 3. 写口（阻塞）

- [ ] 3.1 单条探测 `POST /api/connectors/{id}/probe`——**BLOCKED：上游无 probe 路径，「探测」语义需先定义**
- [ ] 3.2 同步触发 `POST /api/connectors/{id}/sync`——**BLOCKED：上游只有 file_list 读与 channel add，无可触发的同步**
- [ ] 3.3 停用 / 重新授权 `POST /api/connectors/{id}/{disable,reauthorize}`——**BLOCKED：上游无此概念**
- [ ] 3.4 写口通用纪律（fail-closed、字段白名单、审计只记字段名）——**待写口存在后再落**

## 4. 验收（阻塞）

- [ ] 4.1 两档截图与真值往返——**BLOCKED：无真值可拍**
- [ ] 4.2 `openspec validate --strict` + 归档——**待 1.x–3.x 解阻后**
