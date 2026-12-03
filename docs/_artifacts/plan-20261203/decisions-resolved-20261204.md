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
