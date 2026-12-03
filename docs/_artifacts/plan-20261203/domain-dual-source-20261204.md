# 域服务双源：8101 跑的是哪一份（2026-12-04 03:0x 实测）

## 一句话
8101 上跑的域服务**不是** `l2-dataplane`，而是 `bff-v4-serve` 仓里的那份 `services/domain` 副本；两仓
已各自长出对方没有的新功能，且**迁移编号 023/024 在两仓含义不同**。这意味着「实时配置层已交付」只在
l2 源码成立，在 8101 **未生效**；反过来 l2 也没有线上的配置提案与白名单成员读口。

## 运行源判定（可复现）
- `ps -p 6800`：`uv run --with fastapi --with uvicorn python Projects/bff-v4-serve/ops/domain-dev-server.py`
- `ps -p 6801`（真身）：`.cache/uv/builds-v0/.tmptWi62g/bin/python Projects/bff-v4-serve/ops/domain-dev-server.py`
- `lsof -a -p 6801 -d cwd` → `/Users/kevin_studio/Projects/bff-v4-serve`
- 该脚本 `ROOT = Path(__file__).resolve().parents[1]` ⇒ 导入 bff-v4-serve 的 `services/domain/`。
- 真实库：`~/.local/state/seakoi-ops/domain-dev.db`（1.6 MB，WAL 226 KB，02:00 仍在写）。
  注：`~/.local/state/sekoi-ops/domain-dev.db` 是 0 字节、11-30 的**同名诱饵**，别拿它判活。

## 分叉清单（`diff -rq --exclude=__pycache__`）
仅 l2-dataplane 有：
`access.py`、`access_endpoint.py`、`migrations/023_access_mode.sql`、`023b_access_mode.sql`、
`024_live_config.sql`、`024b_live_config.sql`；`effective_config.py`、`http_app.py` 两仓不同。

仅 bff-v4-serve 有：
`access_members.py`、`access_members_endpoint.py`、`config_proposals.py`、`config_proposals_endpoint.py`、
`migrations/023_task_planned_at.sql`、`023b_task_planned_at_sqlite.sql`、`024_domain_sqlite_pragmas.sql`、
`025_employee_access_mode(.sqlite)`、`026_employee_access_member(.sqlite)`、`027_employee_version_based_on.sql`。

编号撞车：两仓都有 `023`/`024` 但语义不同（access_mode vs task_planned_at；live_config vs pragmas）
⇒ 以后任何"按编号认迁移"的脚本都会误判。

## 后果（分方向）
1. **live_config（l2，11-30 两笔）在 8101 未生效**：l2 的 `effective_config.py` 有
   `LIVE_FIELDS=(knowledgeScopes, skillRefs, grantIds, budget, responsePolicy, memoryScope, jobDescription)`
   + `merge_live_config()`（历史时点不叠加）+ 变更审计；bff 副本一行都没有。
   l2 仓 `lane/L1-access-mode` 本地 HEAD `1702f822ab`，**比远端（42872c4f00）多 2 笔未推**。
2. **配置提案（bff，12-03/04）与白名单成员读口只在 bff 副本**：`services/domain` 的
   `employee_config_proposal` 表在真实库里有 3 行、员工 5 行；`GET /agent-api/api/config-proposals?employeeId=…`
   对该员工回 200 `{"items":[]}`（3 行属别的员工），是真实空集，不是缺表兜底。
   `domain-8101.log` 里 4 次 `no such table: employee_config_proposal` 全在本次启动的 ensure 之前，
   属**旧迹**（日志 504 行，末段即启动横幅），不构成 500。
3. **控制台今天没有可观测故障**：前端读 `effective-config.liveConfig`（缺键即 null → 预算来源落
   `archive`、`versionNo` 不补 0），写预算走**建版本**（`POST /versions`）而非 PATCH 实时层；
   页面早已按 2026-12-02「假状态审计 P0-2」约束生效语义（`EmployeeDetailModulePage.tsx:902-921`
   只在能指出运行时重读路径时才写「立即生效」）。故本格**不改代码**。

## 待裁定（架构所有权，不自作主张）
三选项：a) 以 bff-v4-serve 为唯一运行源，把 l2 的 live_config 层移植进 bff 副本；b) 以 l2-dataplane
为唯一源，bff 的 domain 副本改为依赖/删掉；c) 两仓合并后再统一。无论选哪条，先解决迁移编号撞车。
