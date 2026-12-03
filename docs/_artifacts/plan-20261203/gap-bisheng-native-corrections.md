# Bisheng 接线缺口文档 · 现查订正（2026-12-04 04:30）

口径同原文档：`已接`=读+写都有 BFF 路由且前端有消费；`只读`=仅某几个读口；`未接`=0 命中。
**订正不覆盖原文**（原文是 2026-12-03 的判据留痕），只在下面逐条给「现查读数 + 证据 + 推翻/维持」。

## 一、被推翻的判定

### 1. 工作流「未接」→ **已接（列表 + 上下线）**
- 原文：`BFF grep workflow=0`、`web/src` 非测试命中仅 2 处注释。
- 现查：`grep -c workflow apps/console/server.py` = **57**；路由常量 `_WORKFLOWS_ROUTE = "/api/workflows"`（server.py:2523），写口 `POST /api/workflow-status`（同文件 `_WORKFLOW_STATUS_PATH`）。
- 前端：`web/src/modules/workflows/workflows.ts:33 WORKFLOWS_PATH = "/agent-api/api/workflows"`、`:471 WORKFLOW_STATUS_PATH`；路由 `App.tsx:231`（lazy import）与 `App.tsx:357`（`"/workflows": WorkflowsModulePage`）。
- 线上实测（带 `v4-auth-state.json` cookie 打 9122）：`GET /agent-api/api/workflows?limit=3` → 200，`items[0] = {flowId:"2139572cd5…", name:"L4V22补证助理", flowType:5, flowTypeLabel:"助手", status:2, statusLabel:"在线", updatedAt:"2026-12-04T02:06:40+08:00", ownerName:"opsadmin"}`。
- 交付留痕：bff `a6e5557d`（上下线写口）、前端 `web/src/modules/workflows/**`（`workflows.write.test.tsx` 9 例）。

### 2. 助手配置「未接」→ **只读已接 + 状态写口已接**
- 原文：`server.py assistant=0`。
- 现查：`grep -c assistant` = **39**；`_ASSISTANTS_ROUTE = "/api/assistant"`（:2545）、`_ASSISTANT_STATUS_PATH = "/api/v1/assistant/status"`（:2569，写口按 flowType 分流：助手走 `/assistant/status`，工作流走 `/workflow/status`，因为 `/workflow/status` 对助手恒 NotFound）。
- 映射 `_assistant_detail()`（:2636）：`flowCount/toolCount/knowledgeCount` 走 `_assistant_count()`——**list 才计数、非 list 记 None（禁把漂移写成 0）**；`modelName` 是 LLM 数字 id，`modelLabel` 只从 `GET /api/v1/llm` 对照表取（取不到 → null + `modelLabelSource` 说明来源），绝不把 "2" 上屏当模型名。
- 线上实测：`GET /agent-api/api/assistant?assistantId=2139572cd5c64a2da2e8b000e57ca7ea` → 200 `{"assistantId":…,"name":"L4V22补证助理","status":2,"statusLabel":"在线","modelName":"2","modelLabel":"seakoi-dashscope-llm","modelLabelSource":"llm_list","maxToken":32000,"temperature":1.0,"flowCount":0,"toolCount":0,"knowledgeCount":0,"guideQuestionCount":0,"canShare":true,"isShared":false,"knowledgeAuth":false}`；`assistantId=1` → 404 `assistant.not_found`（上游 HTTP 200 + biz 10400）。
- 仍缺：助手 **create**（`api/v1/assistant.py:88`）无控制台入口——建档仍只在 Bisheng 里做。

### 3. 「文件级 status 1..7 未单列」→ **已作废**
- 现查：BFF 有 `_parse_status_by_file()` 逐文件解析状态，前端 `knowledge` 模块已消费（`parseStatus` / `parseStatusHint`，早前「列表未返回」已由 `20205216` 收敛）。该行不再是缺口。

### 4. 「模型管理未接」→ **维持未接（但有半个读口）**
- 现查：`grep -c "api/v1/llm"` = 5，全部用于助手详情的 `modelLabel` 对照，不构成清单页；`/api/models/pricing` 仍是占位（上游 Bisheng 404）。模型清单页 **未接**。

## 二、维持「未接」的（现查仍 0 命中）

`grep -c` 于 `apps/console/server.py`（2026-12-04 04:30）：

| 能力域 | 计数 | 代表端点（Bisheng） |
|---|---|---|
| 评测 evaluation | 0 | `evaluation/api/endpoints/evaluation.py:16/27/90` |
| 数据集 dataset | 0 | `api/v1/dataset.py:15/27/41` |
| 标注 mark_task | 0 | `api/v1/mark_task.py:33/93` |
| 分享/引用 share_link | 0 | `share_link/api/endpoints/share_link.py:12` |
| 会话史 chat_session | 0 | `chat_session/api/endpoints/session.py:21`、`chat.py:146` |
| 空间版本/去重 | 0 | `knowledge_version.py:75/115` |
| QA 问答对 | 0 | `qa.py:20/41`、`knowledge.py:673` |
| 知识 chunk/bbox/retry | 未接（知识模块只有列表 + 上传/解析/删除三写口） | `knowledge.py:605/596` |
| 消息/通知 | 0（`message` 计数 222 全是控制台自身错误文案，非 Bisheng message 域） | `message_endpoint.py:22/45` |
| 内容渠道 sources | 0 | `channel_manager.py:129` |
| 工作台 apps | `workstation` 3 命中，均为别义字符串，路由 0 | `workstation/.../apps.py:25` |

## 三、复核方法（下次别信文档，信这个）

```bash
cd ~/Projects/bff-v4-serve
for k in workflow assistant evaluat dataset mark_task share_link chat_session; do
  printf "%-12s %s\n" "$k" "$(grep -c "$k" apps/console/server.py)"; done
grep -n "_WORKFLOWS_ROUTE\|_ASSISTANTS_ROUTE\|_WORKFLOW_STATUS_PATH\|_ASSISTANT_STATUS_PATH" apps/console/server.py
```
前端侧：`grep -rn "agent-api/api/" web/src/modules/<域>/*.ts | grep -v test`。
线上侧：带 `~/.local/state/sekoi-ops/v4-auth-state.json` 的 cookie 打 `http://127.0.0.1:9122/agent-api/api/<路由>`；**读口若 404 `console.unknown_route` 就是真没接**（写口另看 CSRF 门：403 说明路由已注册）。

## 四、结论

原文「工作流/助手 0 命中」已过时，**按它派活会重复造已经存在的东西**。真正还空着的是一整片「非对话式能力域」（评测/数据集/标注/分享/会话史/QA 对/空间版本/消息/内容渠道/工作台），这些不是补一个读口就完，而是每个域都要先定「控制台要不要这块面」——属产品取舍，需拍板，不宜夜班自行开工。
