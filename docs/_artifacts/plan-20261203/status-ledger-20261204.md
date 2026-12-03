# 控制台收口 · 状态台账（2026-12-04 01:4x 现查）

口径：只写磁盘/线上能看到的东西。每条给「证据」；没证据的写「未验」。
两个夜班车道同时在 `forks/hermes-agent` 干活（另一车道 PID 17835，会话 `ses_e3b112a09ffeenCqcy9OG1tKUl`），
下面区分「它做的」与「我做的」。

## 一、仓库 tip 快照

| 仓 | 分支 | tip | 说明 |
|---|---|---|---|
| `forks/hermes-agent` | `lane/hermes-console` | `77040c152a` | 我最后一笔；本地=远端（ls-remote 回读一致） |
| `bff-v4-serve` | `lane/console-task-actions` | `c1c16714` | 另一车道三条新提交（Bisheng 工作流清单/BFF MCP 真读/组织目录），工作区仍 6 条未提交 |
| `l7-ops` | `lane/L7-t15` | `5ffd7baeb1` | 我两笔：`4ec8cc7de3`、`5ffd7baeb1`；已 kickstart 生效 |

## 二、本夜实际改变用户可见行为的三件事

1. **共享指标同意横幅能存了**（`4ec8cc7de3`）：反代 `HERMES_API_PREFIXES` 补 `/api/shared-metrics/`。
   实测 `GET /api/shared-metrics/consent` 在 9122 上 **401 → 200**；上游 54458 直连 200。
   刻意没有替用户作答（PUT 会置 `decided=true` 让横幅永久消失），只验证 `PUT` 空体 422 证路由可达。
2. **四处上游读口重新可达**（`5ffd7baeb1`）：`/api/status`、`/api/logs`、`/api/portal`、`/api/system/stats`。
   全部 **401 → 200**（同 URL 同请求），载荷分别是版本/日志/门户/系统统计；`/api/tasks` 仍 401（BFF 面未被劫持）。
   单测 `ops/tests/test_v4_proxy_passthrough.py` 31 passed。
3. **没有第三件**。其余提交都是注释/文档/死代码，见下节。

## 三、被证伪的三条说法（重要，别再重复劳动）

### 1)「`modules/channels/**` 是渠道页的实现」

**假。** 无任何路由挂载它：`grep -rn "modules/channels" web/src`（排除目录自身与 `.test`）0 命中。
`/channels` 挂的是上游 `pages/ChannelsPage.tsx`（1617 行，WhatsApp/Telegram 扫码接入等完整交互）；
能力页渠道槽挂 `capabilities/ChannelsPane.tsx`（数据源是 `/api/hermes-summary`）。
我亲自完整重建（`cd web && node scripts/check-test-helpers.mjs && node ../scripts/build/web.mjs`，exit 0，entry `index-OnfTHSPc.js`）后，
modules/channels 的全部文案仍不在 bundle 里，而同批 employee-detail 的「配置变更提案」在。
⇒ `212414f27f`、`77f0ab3ccf`、`38d0cb19d3` 三笔渠道文案修复对屏幕零效果。
真值表：`docs/_artifacts/plan-20261203/live-vs-dead-surfaces.md`；`App.tsx:185-193` 的失实注释已改实（`77040c152a`）。

### 2)「白名单补 `/api/gateway-connections` 就接通了网关连接清单」

**半假。** 白名单确实放行（另一车道 `7435773a42`），但该路由只在 **webapp 面**挂载
（`hermes_cli/web_server_surface.py` POLICIES：唯一 `gateway_connections=True` 的面；dashboard 面 False，
桌面端读同一份 `gateway-connections.json`、不走 HTTP）。9122 实测返回 FastAPI 的 `{"detail":"Not Found"}`，
即直通生效但上游无此口。**这条口子在控制台不可用是结构性的，不是白名单问题。**

### 3)「Bisheng 知识文件解析状态 1..7 未接」

**假（文档过时）。** BFF `apps/console/server.py` 已有 `_parse_status_by_file()` / `_parse_status_knowledge_id()`，
在列表响应里加性输出 `parseStatus` + `parseStatusSource`；前端 `knowledge.ts:1738,1803-1835`、
`knowledgeUpload.ts:195-209`（七态文案）、`KnowledgeUploadPanel.tsx:147,214-222` 均已消费并上屏。

## 四、计划各阶段状态

| 阶段 | 状态 | 依据 |
|---|---|---|
| P0 飞书凭据 | **卡在凭据本身** | 探针与三态已落地；`gateway.log` 仍刷 `app_id or app_secret is invalid`。需要新 app secret，agent 无法代办 |
| P1.1 identity（部门） | 未动 | 属 `employee-detail` 写域，本夜被另一车道占用 |
| P1.2 knowledge 随版本 | 未动 | 同上 |
| P1.3 accessMode | 未动 | 需域侧加字段，属 bff/域仓 |
| P1.4 access-members | 未动 | 需域 `POST/DELETE /v1/employees/{id}/access-members` |
| P2 配置提案 | **另一车道已交付 UI**（`02518ddd0d`） | 我因写域冲突让位；未复核其实现 |
| P3 按员工模型+写门 | 未动 | — |
| P4 反代白名单 | **本夜收口** | 共享指标 + 四裸口已通；剩余候选（`/api/audio/`、`ui-preferences`）前端 0 消费＝死配置，判不做；`/api/ops/`、`/api/gateway/` 前缀已覆盖 |
| P5 台账收口 | **本文** | — |
| P6 部署准备 | 另一车道在写迁移清单（`c18260df8d`） | 部署机选型仍待用户拍板 |

## 五、待用户拍板（未擅自决定）

1. bff-v4-serve 本地未提交/未推的提交是否 push（计划里原有此问，本夜又多三条）。
2. 部署机：SB2(16G) 还是生产机；16G 上是否叠 Bisheng。
3. 飞书新 app secret（P0 唯一阻塞）。
4. `console-employee-soul` 5.2 是否准予归档。
5. 是否要把 `pages/ChannelsPage.tsx`（上游英文交互页）汉化——这是渠道面唯一真实的用户可感缺口，
   成本远大于文案替换，属产品取舍。

## 六、本夜门禁快照（01:5x，全量 vitest）

`cd web && npx vitest run src` → **exit 1，15 failed 文件 / 32 failed 例，626 passed 文件 / 4859 passed 例**（共 641 文件 / 4891 例）。
计划记的基线是 11 failed 文件 / 18 failed 例。**差的 4 文件 / 14 例未归因**：本 worktree 有另一车道的在飞改动（employee-detail / channels / capabilities 取证），无法在不 stash 别人工作的情况下做干净对照。
分文件：`components/ui/{font-scale,inline-style-ratchet,scrollbar-utility}`、`approvals/{ApprovalParity,approvals.caliber}`、`capabilities/{counts,counts.drilldown,cross,export,filter.persist,requests}`、`metrics/crosspage.time`、`people/EmployeeDetail`、`tools/ToolsPage`、`workflows/workflows`。

- 棘轮类失败的直接来源可定位：`web/src/modules/duty/UsagePage.tsx` 有 **27** 处 `style={{`（现算 48 vs 参考 18），该文件最后改动是 **Dec 2**（`42742e2499`），早于本夜 ⇒ 这两个棘轮在今晚之前就是红的，应计入原基线，不是今晚新增。
- 我自己的改动不涉及上述文件；`npx tsc --noEmit -p tsconfig.app.json` 在 `77040c152a` 上是 **exit 0 / 0 行输出**，`node web/scripts/lint-fake-success.mjs` violations 0。
- 结论：**本夜没有拿到全量绿**，谁接手都要先跑一次全量再判。

## 七、下夜建议的下一格

按「修假接 > 配置提案 > Bisheng 接入 > 部署准备」，且避开另一车道写域（employee-detail / channels / bff Bisheng）：

- 复核另一车道 `02518ddd0d` 配置提案面板的**假状态**风险：批准后是否真重读生效版本、`base≠head` 409 是否如实上屏。
  这是「验收别人的交付」，不是抢写域。
- 或做 P1.4 的域侧端点（bff-v4-serve），但需先与另一车道约定写域，避免同文件并发。
- 不要做的事：再改 `modules/channels/**` 任何文案（死代码）；再给 `/api/gateway-connections` 加白名单（已结构性不可用）。
