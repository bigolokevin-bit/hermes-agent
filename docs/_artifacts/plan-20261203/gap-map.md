# 能力地图 × 当前缺口（2026-12-03，2026-12-04 复核第 10/12 行）

口径：只写盘上可核的状态。`已闭`=端到端真跑过；`半`=读通写不通或只覆盖一态；`未开`=无实现；`上游缺`=引擎/域没有该对象，需自建或转出。

## 一、能力地图十二域

| # | 能力域 | 状态 | 证据 / 缺口 |
|---|---|---|---|
| 1 | 员工档案（建/改/停/删） | 半 | 建档、改身份、生命周期、批量流转已通；**身份里的 `department` 曾整单 400**，已随 P1 修（`versions.py` PATCHABLE + 校验） |
| 2 | 员工配置（七节） | 半 | 预算/知识走版本；accessMode/白名单已通；**写口已过 BFF 写门**（技能提案 `SkillsPane.tsx:171`、MCP 工具 `ToolsPane.tsx:44`、通信桥 `commBridgeWrite.ts:240` 三处均带 `x-console-write`+`Idempotency-Key`+`X-Console-CSRF`，2026-12-04 复核）；模型节已接 `/api/model/set?profile=`；**仍不随版本**（写 `config.yaml`，下一次新会话才生效，见五条阻塞④） |
| 3 | 通信桥（按员工绑飞书/企微） | 已闭 | 建档即填 AppID/secret → `verify` 真拨号 → `reconnect` 单 profile 重建；白名单须 **open_id + 平台 user_id 双写**；`gateway.unauthorized_dm_behavior: pair` |
| 4 | 任务派发与执行 | 已闭 | 真实 run（带 `taskId`、`attemptNo`、`policySnapshotRef`）；task `open→in_progress→done`；审计 `task.transitioned`；派发器 `cn.seakoi.task-dispatch` 30s 常驻 |
| 5 | 运行观测（runs/统计/成本） | 半 | runs 列表与详情真；P95 样本标注、token 三态、合计只加真值已做；**冷启已不是问题**（2026-12-04 三跑全新 context：DOM 35–64ms、KPI 落定 302–482ms，原「~5.7s」是退役 9119 时代的读数，已随 `HERMES_METRICS_BASE` 修复消失，见 `pending-decisions` ⑪）；**新开一条**：`ov6-asof`「采集时刻」在本部署恒为「—」，因为 summary 与其四来源顶层都不带时间戳键（诚实空口径，非编造），补齐需 runtime 加 `generated_at` + 重启 8103 |
| 6 | 审批与审计链 | 已闭 | 审批号反查审计事件链；审批统计失败不拿页长顶 |
| 7 | 知识库（Bisheng） | 半 | 空间/文件读、上传/解析/删除写、登录态状态条+一键重连均已上线；**`ingest-status` 上游无此对象（诚实 404）**；openfga 曾周期崩溃（已关 `OPENFGA_LIST_OBJECTS_PIPELINE_ENABLED`，盯 24h） |
| 8 | 能力/工具面（工具集、技能、MCP） | 半 | 开关能写（profile 级）；**非 2xx 已分缺读口/读取失败并补真重试**；但工具组不随版本、不进审计 |
| 9 | 发布与回滚 | 半 | 员工配置回滚=旧版再发一版（`basedOnVersionId`）；**对外上线的真回滚仍缺「上一生效版本指针」**（BLOCKED） |
| 10 | 配置提案 | 已闭（副本库端到端） | 域表 `employee_config_proposal` + 建/列/详情/批/驳五端点（`8ac6e337`），审批复用 E4 版本写口并记 `basedOnVersionId` 溯源（`9243dd8e`）；BFF 五路由 `07a8414d`/`8e66ac75`；前端面板含服务端 diff（`e69007d3e1`）。**副本库（sqlite3 .backup）实测 proposal→approve→v7 budget 7.5 全链通**；现网库写入仍待用户批准（待决策④） |
| 11 | 定时任务 | 已闭 | `/cron` 页真读数（`l7-state-backup`）；反代白名单已放开 `/api/cron` |
| 12 | 部署与运维 | 半（模板就绪，未上机） | `docs/_artifacts/plan-20261203/systemd/` 已出 14 个单元（12 service + 2 timer，含 console-beat.timer），`verify-units.py` → problems=0；runtime 指标腿已按现网修复同步进模板（`e47ee02681`）。剩：SB2 16G 是否带 Bisheng（7.3GiB）决策、`lscpu/free/df` 读数、上机执行（部署上线需用户） |

## 二、三仓改动面（这是过去台账漏记的）

| 仓 | 主要未完成 |
|---|---|
| hermes-agent | 工具组/技能/通信桥写口**已收口到 BFF 写门（12-04 复核，见第一节第 2 行）**；剩技能 lock/新建/改写无 UI（`#/skills` 重定向 `#/capabilities`，台账只读）；页头 h1 字体统一（口味项） |
| bff-v4-serve | 三条代理路由**已在线上注册**：8092 进程环境含 `CONSOLE_DASHBOARD_WRITE_ENABLED=1`（pid 56516 实测，2026-12-04），`server.py:298-308` 仅在启动期为 `\"1\"` 时注册；提案实体与五路由已交付 |
| l7-ops | 反代白名单已扩 9 族；`CONSOLE_SESSION_WRITE_EXACT` 含 `/api/pairing`、`/api/webhooks`、`/api/ops`，POST 走「同源 CSRF → 控制台会话 → 直通 54458」三段（`ops/v4_proxy.py`）；**`/ops` 无前端路由（App.tsx 无此路由，SPA 兜底跳 `/overview`）**，不存在「按 GET 调 404」的活体问题 |

## 三、五条真阻塞（不是没做，是上游/契约没有）

1. 对外发布回滚：无上一生效版本指针（`release-rollback` A3 已转出）。
2. 知识「入库状态/连接器」：Bisheng 无 sources/collections/datasets 对象（404 为设计内）。
3. 员工级 access-members 之外的「权限组」：域无该实体（只有 grant 与 allowlist）。
4. 工具组/技能的员工级生效时机：写 `config.yaml`，**下一次新会话才被读到**，无运行时读径可证。
5. 飞书凭据：`gateway.log` 4894 次 `app_id or app_secret is invalid`，用户侧配置问题，开发不受阻。

## 四、与最初能力地图的差异（诚实口径）

- 最初地图假设「页面齐 = 能力齐」。实际差的是**写口与生效语义**，不是页面数量。
- 已补齐：配置即版本（预算/知识）、accessMode/白名单、按员工模型、回滚、反代白名单、知识上传族、证据闸真覆盖。
- 仍缺：技能 lock/新建/改写的 UI（上游端点 `POST /api/skills`、`PUT /api/skills/lock` 存在但无控制台面）、部署上机（等容量决策与窗口）。配置提案与部署模板已从「未开」转为「已闭/已就绪」，见第一、二节。