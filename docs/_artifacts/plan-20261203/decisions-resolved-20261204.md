# 决策处置记录 2026-12-04

编号唯一定义处仍是 `pending-decisions-20261204.md`；本文件只记「已拍板并落地」的结果，按编号追加。

## ④ 余 7 条 Scenario 证据裁定 —— 已落地（2026-12-04 06:0x）

- `employee-live-config` **整包归档** → `openspec/changes/archive/2026-12-04-employee-live-config/`，
  附 `archive-note.md` 逐条裁定三条 SHALL（「单字段即时生效」撤回、「版本退为快照」方向相反撤回、
  「live 审计」撤回）。未勾 2.1/3.1/3.4/4.2 全部撤回不实施。
  归档前过「无未实现 SHALL」闸：三条 SHALL 全部有明确裁定，无悬空实现。
- 基线 `scripts/scenario-evidence.baseline.json` 删除该 change 的 3 条冻结（只准减）。
- 现读数：`node scripts/check-scenario-evidence.mjs` → **46 条 Scenario，1 条冻结（console-employee-soul 的
  「管理员删除受管标记」，待决策⑤），0 条无证据，0 条基线已过期**，exit 0。
- 剩余未做：`console-employee-config-write` 三条补真实用例后打勾（不属归档动作，下一格候选）。

## ② 域服务双源 —— 已裁定（2026-12-04 07:0x）
- **裁定**：`bff-v4-serve/services/domain/` 是唯一真身。证据：8101 进程 cwd=`Projects/bff-v4-serve`、
  导入本仓 `services/domain/`；部署件 `cn.sekoi.domain-8101.service` 指本仓 `ops/domain-dev-server.py`；
  控制台读口经 BFF `PROXY_ROUTES`（22 条打 DOMAIN）一对一映射到 `8101/v1/*`，无前缀转发。
- **另两份副本冻结为参考物**（l2-dataplane 156 文件：缺 26/独有 9/改动 17；l7-ops 147：缺 26/独有 0/改动 11）。
  l2 独有的 9 个文件全是「员工实时配置层」（access_mode + live_config + 三个 test），**按 P1「配置即版本」
  与 ④ 归档不移植**：没有 live 写口就不需要 live 覆盖层，生效配置 = 生效版本。
- **迁移号撞车**：bff 023=`task_planned_at`/024=`pragmas`，l2 023=`access_mode`/024=`live_config`；
  规则本仓新迁移从 `030` 起编，任何来自 l2/l7 的迁移必须重编号。
- **落纸**：`bff-v4-serve/apps/console/DOMAIN-SINGLE-SOURCE.md`（裁定+证据+撞车表+地址默认值表）。
- **可执行闸**：`bff-v4-serve/scripts/check-domain-copies.py`（只读无网，exit 1=漂移）。冻结副本只允许
  「比真身旧」，独有或改动即红——那意味着有人在旧副本上继续开发。当前两行皆红，属已知历史差异，
  删副本须各自仓主动手（l2 无主，l7 属 `lane/L7-t15`）。
- bff 提交 `34ae1b53`，已推 `lane/console-task-actions`（远端 67ebbfa6..34ae1b53，ls-remote 回读一致）。
- **尾款**（2026-12-04 07:2x 已做，bff `472bea18`）：`CONSOLE_DOMAIN_BASE` 默认 `:8000`→`:8101`、
  `CONSOLE_RUNTIME_BASE` 默认 `:8001`→`:8103`（两处都是无人监听的空端口，env 缺失时域读口打空转、
  runs 面静默变「读不到」）；`ops/seakoi.env.example:68-69` 同步（模板原样带错值）；
  `_effective_config_live_map` 与路由 `response_map` 一并删除，回包原样透传——024 live 层已退役，
  BFF 再补 `liveConfig:null`/`overrides:[]` 就是编数据（读者会读成「实时层存在但为空」）。
  新 `apps/console/tests/test_bff_effective_config_passthrough.py` 钉三条：路由无 response_map、
  helper 不存在、上游无 live 键则回包也没有。bff 门禁 `bash scripts/check-python-tests.sh` →
  failed=0 passed=3309（基线 0）。**改动需重启 8092 才生效，本轮不重启（另一车道在用）。**
- **另一条腿待裁**：`ops/runtime-dev-server.py:85` 用 `SEAKOI_DOMAIN_BASE_URL` **直连 8101**，绕过 BFF。
  唯一事实源收敛的只是基址，不是调用拓扑；若产品要求「域读口全经 BFF」，这条必须先拍。
  同族客户端兜底：`ops/budget-ledger-rollover.py:14`、`ops/create-pilot-employee.sh:10` 默认 8101。

## ⑤ 受管标记语义 —— 已落地（2026-12-04 06:5x）
- `ChatModulePage` 原判定 `!content.includes(SOUL_MARKER) && !managedByConsole` 才跳过 ⇒ 控制台建档但
  用户删标记后仍被改写，违反「管理员删除受管标记」Scenario；而既有用例「克隆默认档留下的他人身份」
  要求继续校正。新增 `soulIsOurs(managedByConsole, content)`：正文含 `SOUL_MARKER`
  (`sekoi:employee-profile`) 归控制台；否则非控制台建档不归；控制台建档但无标记时读
  `GET /api/profiles/default/soul`，**逐字等于默认档原文**才归（识别克隆遗留），读不到 fail-closed。
- 新用例「管理员删除受管标记并改写内容」断言无任何 PUT；`console-employee-soul/tasks.md` §6 补记录；
  基线删该条冻结，`items` 现为 `[]`。提交 `8706d44996`，已推送。
