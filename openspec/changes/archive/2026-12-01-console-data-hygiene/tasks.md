# Tasks: console-data-hygiene

## 1. 清理探针/验收任务

- [x] 1.1 枚举看板中的 `L6 TSK03` 系列任务，导出 ID 清单与字段快照
  （任务名、负责人、状态、创建时间），作为回滚依据｜工量 S｜无依赖
- [x] 1.2 按 1.1 的 ID 清单移除测试任务；只按 ID 操作，禁止按名称/关键字批量删（实测 pilot 租户 20 行全部是探针，比审计稿的「约 13 条」更多；逐行判据见 `docs/_artifacts/parity/DATA-HYGIENE-CANDIDATES.md`，留存 11 行 demo 业务种子）
  ｜工量 S｜依赖 1.1
- [x] 1.3 回读核对：看板任务数、今日完成数与该租户真实任务台账一致，
  记录清理时刻与前后计数｜工量 S｜依赖 1.2

> 实测与提案的差异：库内 TSK-03 系列 14 行（多 `tk_E283D08D614…`「L0 TSK-03 迁移复验」），
> 另有 6 行 2026-11-16 `tsk-pilot-*` 验收种子，共 20 行全部为测试用途任务；
> 按 20 个 ID 逐个删除。清单与逐行判据见 `docs/_artifacts/parity/DATA-HYGIENE-CANDIDATES.md`，
> 回滚快照见 `docs/_artifacts/parity/data-hygiene-removed-20261130.json`。

## 2. 构建标识

- [x] 2.1 构建时注入短提交号与构建时间（同一份构建只产生一组值）
  ｜工量 S｜无依赖
- [x] 2.2 页脚与「关于」处显示注入的提交号与构建时间
  ｜工量 S｜依赖 2.1
- [x] 2.3 三处指认「发布管线」的占位文案改为读取同一构建标识，去掉无提交号的占位
  ｜工量 S｜依赖 2.1
- [x] 2.4 未注入场景显示「未注入构建标识」，不出现空白或编造值
  ｜工量 S｜依赖 2.2

## 3. 验收

- [x] 3.1 比对页面提交号与 `git rev-parse --short HEAD`：相等记「本次构建」，
  不等记「服务端构建落后于检出」，二者都写进证据｜工量 S｜依赖 2.2、2.3
- [x] 3.2 清理后的看板 1440×900 与 375×812 两档截图，任务数与台账计数同图可读
  ｜工量 S｜依赖 1.3
- [x] 3.3 归档本 change，并把 `console-data-hygiene` 能力并入主 specs
  ｜工量 S｜依赖 3.1、3.2
  - 归档：总控 2026-12-01 准予（独立核过 9/10 已勾、唯一未勾即本条、`validate --strict` valid、远端 tip c2719b99d2）。
  - 命令与读数：`openspec archive console-data-hygiene -y --json` → `archivedAs: 2026-12-01-console-data-hygiene`，`specsUpdated: true`，totals **added 4 / modified 0 / removed 0 / renamed 0**。
  - 随迁：本目录 4 个文件（`proposal.md`、`design.md`、`tasks.md`、`specs/console-data-hygiene/spec.md`）全部在位，无丢失。
  - 主 specs 新文件：`openspec/specs/console-data-hygiene/spec.md`（`## Requirements`，`### Requirement:` 共 **4** 条）；主 specs 现为 agent-config-parity / console-data-hygiene / employee-list / employee-workbench / knowledge-space。
  - `openspec validate --all` 全绿（总数见本拍回执）；`openspec list` 不再列该 change；归档项在本文件打 `[x]` 并内联本条。
  - git 坑（沿用）：`git add` 新 archive 路径不会暂存旧路径删除，必须再 `git add openspec/changes/console-data-hygiene`。
