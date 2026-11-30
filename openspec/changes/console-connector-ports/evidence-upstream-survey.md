# 证据：Bisheng 上游连接器族勘查（console-connector-ports 0.1）

日期：2026-12-01 ｜ 方法：直打上游 7860（不经 BFF），带当前有效 Bisheng cookie。

## 一、前置与凭据

- 登录态文件：`~/.local/state/sekoi-ops/v4-auth-state.json`（2026-11-30 09:45 那份，会话仍有效）。
- 其中仅 1 枚 cookie：`access_token_cookie`，`domain=127.0.0.1`，`expires=-1`（session cookie，靠服务端会话有效期，不是 JWT exp）。
- 以 `Cookie: access_token_cookie=<v>` 直打 `127.0.0.1:7860`：多条知识接口回 200 业务码，证明凭据可用的口径是**上游 200 + `status_code:200`**，不是 HTTP 码单独。
- 脚本：`docs/_artifacts/connector-ports/_probe-upstream.mjs`；输出 `docs/_artifacts/connector-ports/readout-upstream.json`。

## 二、为什么先扫 openapi，而不是逐个猜路径

`GET /openapi.json` → **HTTP 200**，`paths` **728** 条。上游自报的路由表是全的，猜路径容易把「拼错」当成「不存在」，所以先全量扫族名，再对候选实打。

## 三、族命中（openapi 全量扫）

| 族 | 命中数 | 说明 |
|---|---|---|
| `connector` | **0** | 上游没有「连接器」这个词 |
| `probe` | **0** | 没有探测端点 |
| `sync` ∧ knowledge/source/channel | **0** | 没有同步触发 |
| `disable` ∧ knowledge/source/channel | **0** | 没有停用 |
| `reauthor` / `relink` | 2 | `/api/v1/internal/departments/relink`、`/relink/resolve-conflict` —— 部门同步，与本主题无关 |
| `source` | 30 | 真「信息源」只有 `channel/manager/{list_sources,search_sources,add_website_source,add_wechat_source}`；其余是权限/资源族路径里含 "resource" 的子串命中 |
| `ingest`/`process`/`status` ∧ knowledge | 5 | `knowledge/preview/status`、`knowledge/process`、`knowledge/process/rebuild`、`knowledge/qa/status_switch`、`knowledge/status` |

## 四、定向实打（17 条，全部 404 或业务失败）

| 方法 | 路径 | HTTP | 回包 |
|---|---|---|---|
| GET | `/api/v1/connectors` | 404 | `{"detail":"Not Found"}` |
| GET | `/api/v1/connector` | 404 | 同上 |
| GET | `/api/v1/knowledge/sources` | 404 | 同上 |
| GET | `/api/v1/knowledge/connectors` | 404 | 同上 |
| GET | `/api/v1/knowledge/ingest-status` | 404 | 同上 |
| POST | `/api/v1/connectors/c1/probe` | 404 | 同上 |
| POST | `/api/v1/connectors/c1/sync` | 404 | 同上 |
| POST | `/api/v1/connectors/c1/disable` | 404 | 同上 |
| POST | `/api/v1/connectors/c1/reauthorize` | 404 | 同上 |
| POST | `/api/v1/knowledge/sources/c1/probe` | 404 | 同上 |
| GET | `/api/v1/knowledge/status` | **200** | `{status_code:200,status_message:"SUCCESS",data:{status:"success"}}` |
| GET | `/api/v1/knowledge/space/mine` | **200** | `{status_code:200,data:[]}`（当前账号无自建空间） |
| GET | `/api/v1/knowledge/space/1/info` | **200** | `data:{user_id,tenant_id,name,type:3,description,model,collection_name,index_name,state:null,is_released,auth_type:"public",is_shared,…}` |
| GET | `/api/v1/knowledge/file_list/4` | **200** | `data:{data:[{file_name:"p08-doc-1794619787.md",file_source:"space_upload",status:5,parse_type:"local",file_size:164,create_time:"2026-11-14T09:29:49",update_time:"…",user_name:"approval.viewer01",md5,split_rule}],total:1,writeable:…}` |
| GET | `/api/v1/knowledge/file_list/1` | **200** | `total:0` |
| GET | `/api/v1/knowledge/file_list/3` | **200** | `total:0` |
| GET | `/api/v1/channel/manager/list_sources?business_type=website&page=1&page_size=10` | 200 | **业务码 19002**：`{status_code:19002,status_message:"Failed to list information sources: 500 - {}",data:{exception}}` |
| GET | `/api/v1/channel/manager/search_sources?keyword=test` | 200 | **业务码 19002**：`Failed to search information sources: 500 - {}` |

`readout-upstream.json` 的 `verdict`：

```json
{"connectorFamilyExistsUpstream":false,"probeEndpointExists":false,"syncEndpointExists":false,
 "disableEndpointExists":false,"reauthorizeEndpointExists":true,"channelSourcesFamilyExists":true}
```

（`reauthorizeEndpointExists:true` 指的是部门 `relink`，与连接器无关，已在正文标注。）

## 五、结论

1. **连接器的六个动作（清单 / 探测 / 同步 / 停用 / 重授权 / 摄入任务）在 Bisheng 上游都不存在。**
   前四项在 openapi 里连词都没有；能对上的只有「空间内文件列表」这一读口。
2. **channel 信息源不是替代品**：只有 list/search/add，没有探测与同步；且 list/search 现在因上游依赖返回 19002，连读都读不到。
3. **摄入状态只能文件级派生**（`file_list/{space}` 的 `status` 数值码 + `update_time` + `file_source`），语义是「某个空间里某个文件的状态」，不是「某个连接器这次摄入的任务」。
4. 按总控硬线：**不造只有两仓认识的假路由**。本 change 停在勘查，等产品侧在两条路里拍板（自建连接器服务 / 改由员工域承接，见 `proposal.md`）。
5. 对 `console-knowledge-connectors` 的影响：0.2 的阻塞理由由「无探测读口」升级为「上游不存在该能力族」；连接器页现有的「缺读口」诚实态是事实陈述，不是占位债务。

## 六、自验

- 勘查脚本可重跑：`node docs/_artifacts/connector-ports/_probe-upstream.mjs`（读 auth state，不写库、不改任何服务）。
- 本拍**零源码改动**：未动 `web/**`、未动 `dist`、未动 `bff-v4-serve` / `l2-dataplane`。
- `tsc --noEmit -p tsconfig.app.json` → exit 0（形式门槛）。
