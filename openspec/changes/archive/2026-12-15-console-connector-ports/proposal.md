# Proposal: 连接器读口（console-connector-ports）

## 背景

控制台「知识与数据 → 数据源」页的连接器块与摄入状态块当前都接在
`/api/knowledge/sources` 与 `/api/knowledge/ingest-status` 上：两者在 BFF 里是
fail-closed（`knowledge.not_wired` / `knowledge.read_not_wired`），而「探测 / 同步 /
停用 / 重新授权」一族的路径根本不存在（`console.unknown_route`，见
`console-knowledge-connectors` 0.1 实测）。

原计划是在 BFF + 域侧补这六条真实路由。开工前按总控要求先做上游勘查，用当前有效
Bisheng cookie 直打 7860，并把 `openapi.json` 全量扫了一遍（728 条路径）。

## 勘查结论（决定性）

**Bisheng 上游不存在「连接器」这一能力族。**

| 族 | 命中 |
|---|---|
| 路径含 `connector` | 0 |
| 路径含 `probe` | 0 |
| `sync` 且 knowledge/source/channel | 0 |
| `disable` 且 knowledge/source/channel | 0 |
| `reauthor/relink` | 2 条，均为 `/api/v1/internal/departments/relink*`（部门同步，与本主题无关） |

定向实打全部 404：`/api/v1/connectors`、`/api/v1/connector`、`/api/v1/knowledge/sources`、
`/api/v1/knowledge/connectors`、`/api/v1/knowledge/ingest-status`、
`POST /api/v1/connectors/c1/{probe,sync,disable,reauthorize}`、
`POST /api/v1/knowledge/sources/c1/probe`。

上游仅有的沾边面：

1. **channel 信息源**（`/api/v1/channel/manager/{list_sources,search_sources,add_website_source,add_wechat_source}`）：
   只有「列 / 搜 / 加」，没有探测、同步、停用、重新授权；且 `list_sources` 现在返回业务码
   **19002**（上游自身依赖 500），拿不到可用读数；`add_*` 的请求体只有 `{url}`。
2. **空间内文件列表**（`GET /api/v1/knowledge/file_list/{space_id}`）：回包有
   `file_name / file_source / status(数值码) / parse_type / file_size / create_time /
   update_time / user_name`，即**摄入状态只能文件级派生**，没有「连接器级任务」概念。
3. `GET /api/v1/knowledge/status` 只回 `{status:"success"}`；`/api/v1/knowledge/space/1/info`
   的空间信息里没有「连接器 / 目标库 / 负责人」字段。

## 决定（本 change 停在勘查，不建路由）

按总控硬线：**不造只有我们两仓认识的假路由**。因此：

- 本 change 的 1.x（清单）、2.x（摄入状态）、3.x（探测/同步/停用/重授权写口）**全部阻塞**，
  阻塞原因是「上游不存在该能力」，不是「没来得及做」。
- 不新增任何 BFF 路由、不改 `bff-v4-serve`、不改 `l2-dataplane`。
- 前端不需要改：`console-knowledge-connectors` 已把这几块做成「缺读口」诚实态
  （1.1/1.2/1.3/4.2 已交付），在能力不存在时它们显示的是事实。

## 需要产品侧决定的两条路（择一或都否）

1. **自建连接器服务**：由我方维护一张连接器台账（名称 / 类型 / 目标空间 / 负责人 /
   凭证引用 / 探测时刻与结果），同步动作落到自建服务再调用 Bisheng 的
   `channel/manager` 或 `file_list` 侧接口。代价：多一个需要运维的常驻服务，
   且「探测」的真实含义要自己定义（网络可达 ≠ 授权有效）。
2. **改由员工域承接**：把「员工能读哪些知识空间」当作唯一的连接语义，连接器页面
   退化为「空间 × 员工授权」视图，不再有独立连接器实体。代价：失去第三方源（网页 /
   微信）的接入叙事。

在第 1 条被批准前，任何实现都只能靠合成数据，按本项目纪律不构成交付。

## 未纳入本次变更（转出）

以下 8 条从本 change 转出：不是「没来得及做」，而是上游不具备该能力族；在本 change 的
`tasks.md` 中保持未勾（`[ ]`），不得在解阻前新增路由或用 fixture 造读数。

| 任务（tasks.md 行） | 转出项 | 为什么做不了 | 等什么解阻 |
|---|---|---|---|
| 1.1（L18） | `GET /api/connectors` 清单读口 | 上游 `paths` 728 条里含 `connector` 为 0（`tasks.md` 0.1 实打读数） | 产品拍板「自建连接器服务」或「改由员工域承接」 |
| 1.2（L19） | 清单状态码语义 | 无清单路由可映射 | 同上 |
| 2.1（L23） | `GET /api/connectors/{id}/ingest` | 上游 `sync`∧knowledge/source/channel = 0 | 同上 |
| 2.2（L24） | file_list `status` 派生口径 | 唯一沾边面是「空间内文件状态」，不是「连接器摄入任务」，须产品改叙事 | 同上 |
| 3.1（L28） | `POST …/probe` | 上游含 `probe` 路径 0 | 同上 |
| 3.2（L29） | `POST …/sync` | 上游只有 file_list 读与 channel add，无同步动作 | 同上 |
| 3.3（L30） | 停用 / 重新授权 | 上游无此概念；`reauthor/relink` 2 条属部门同步 | 同上 |
| 4.1（L35） | 两档截图与真值往返 | 无真值可拍，`docs/_artifacts/connector-ports/readout-upstream.json` 只有 404 读数 | 同上 |

保留未转出的 3.4（写口通用纪律）与 4.2（validate + 归档）同样保持未勾：它们依赖上表解阻。

## 影响

- `console-knowledge-connectors` 的 0.2 阻塞原因由本条勘查坐实（原文只写「无探测读口」）。
- 期望「连接器页能列真实源」的验收项，应改判为「诚实缺读口态可验收」。

## 产品裁定（2026-12-15，不实现连接器实体）
产品侧决定：**控制台不提供连接器实体**（清单 / 探测 / 同步 / 停用 / 重新授权）。

- 依据：上游 Bisheng 没有 connector、probe、sync 这类实体；`/api/knowledge/sources`
  在本仓 BFF 恒为「未接入」，任何连接器行都只能伪造。
- 替代路径（已上线）：外部资料走知识库的**空间导入**——上传文档，或把网页链接导入为文档；
  知识页「数据接入」首行已改为「本控制台不提供连接器：外部资料请走知识库的空间导入
  （上传文档或贴网页链接）」。
- 结论：本 change 关闭为「产品裁定：不实现」，不写任何关于连接器能力的 SHALL。
  若上游将来提供连接器实体，以新 change 重新提交。
