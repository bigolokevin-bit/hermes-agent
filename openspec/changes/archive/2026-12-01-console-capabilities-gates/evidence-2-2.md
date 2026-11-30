# evidence 2.2：最近轮换表与检查点表按同一形制落地

任务原文：`2.2 最近轮换表与检查点表按同一形制落地（M，依赖 2.1 的表格组件口径）`

## 一、先分清哪张表有读口

| 表 | 读口 | 取证 | 结论 |
|---|---|---|---|
| 检查点策略 | **有**：`GET /api/config` 的 `checkpoints` | 实打回包 `{enabled:false, max_snapshots:20, max_total_size_mb:500, max_file_size_mb:10, auto_prune:true, retention_days:7, min_interval_hours:24}` | 做成「项 / 值 / 来源字段」三列表，七行全部来自真值 |
| 最近轮换 | **没有**：`/api/providers`、`/api/credentials` 均 404，`/api/config` 无轮换历史 | 1.1 勘查（`evidence-survey.md`）与 2.1 实机 | **整块只出块级声明**，不建空表 |

## 二、总控四条口径对位

| 口径 | 落点 | 读数 / 用例 |
|---|---|---|
| 1) 检查点表读 `/api/config` 的 `checkpoints` 真值；20 条上限、自动创建 false、保留 7 天要显示成事实（值 + 来自哪个字段） | `ConfigTables.tsx` 的 `CheckpointTable`：七行 `项/值/来源字段`，布尔 `false → 否`、`true → 是` | 实机：`保留数量上限 20`（`checkpoints.max_snapshots`）、`自动创建 否`（`checkpoints.enabled`）、`保留天数 7`（`checkpoints.retention_days`）、`超出自动清理 是`、`最小间隔 24`、总占用 500、单文件 10；7/7 行值非空、字段前缀全部 `checkpoints.` |
| 2) 最近轮换先确认有没有读口；没有就整块只出块级声明 + 「因此本页不提供轮换历史」，**不建空表框架** | `RotationNote`：`set5-rotation[data-state=absent]` + `set5-rotation-declaration` + `set5-rotation-notice`，**块内零 `<table>`** | 实机：`state=absent`、声明「上游没有密钥轮换记录读口（/api/providers、/api/credentials 不可达，配置里也没有轮换历史）。」、`rotation.tables = 0`；单测断言 `container.querySelector("table") === null` 且零请求 |
| 3) 两张表同一套三态：真零写「无」、缺读口写「未接入 + 点名读口」、失败写原因 | 检查点：`ready` / `absent`（回包没有 `checkpoints` 段 → 「未接入：… 里没有 checkpoints 这一段 … 这不是「没有检查点策略」」）/ `failed`（「这次没读到检查点策略：<原因>。不写「无检查点」，也不补 0」）；字段缺值单元格「上游无此字段」 | 单测四例分别钉住 ready / absent / failed / 缺字段；实机为 ready |
| 4) 375 每张表有可滚容器，`docWidth==innerWidth` | `.set5-ctable-scroll{max-width:100%;overflow-x:auto}` + `.set5-ftable{min-width:480px}` | 实机 375：检查点容器 **323 / 480 `overflow-x:auto`**、Provider 表 **323 / 520**、页面 375=375；1440：检查点 1146/1146、页面 1440=1440 |

## 三、形制（与 2.1 一致）

- 块头：标题 + 「来源：/api/config 的 checkpoints」。
- 表：`set5-checkpoint-table`，行 `set5-checkpoint-row-checkpoints.<key>`，单元格 `-label-/-value-/-field-<field>`。
- 容器：`set5-checkpoint-scroll`（`tabIndex=0`，可键盘横滚）。
- 底部一句 `set5-checkpoint-foot`：快照列表（每条快照的时刻与大小）没有读口，本表只呈现策略值；「无」只在上游真给空集合时出现。

## 四、实机读数（`readout-2-2-config-tables.json`，`ok:true / fails:[]`）

| 档 | 检查点 | 最近轮换 | 容器 | 页面宽 |
|---|---|---|---|---|
| 1440×900 | ready，7 行全有值/字段 | absent，声明 + 不提供历史，**表格数 0** | 1146 / 1146 | 1440 = 1440 |
| 375×812 | ready，7 行 | 表格数 0 | **323 / 480 `auto`** | 375 = 375 |

图：`cg-settings-tables-1440x900.png`、`cg-settings-tables-375x812.png`；探针 `_probe-2-1-2-2-config-tables.mjs`（由 2.1 的探针扩写而来，含两档 × 三块判据）。

## 五、诚实登记

- 检查点表读的是**策略值**，不是快照列表；快照列表没有读口，块底已明写，不用空表/0 冒充。
- 抽查复核：只读 `/api/config`，未新增读口；轮换块的「无读口」结论来自 1.1 勘查的 404 记录，本次未重跑写探测（2026-12-01 起禁止对真实环境做写探测）。
- 375 档 `min-width:480px` 的检查点表在容器内横滚属预期；不缩字号。

## 六、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **0**。
- `vitest run src/modules/settings` → **3 files / 16 passed**（SettingsPage 5 + ProviderKeyTable 5 + ConfigTables 6）。
- `npm run build` → entry **`assets/index-BpT6XTOv.js`**；9122 `/` 200 且引同一 entry、entry 200。
- 探针 `readout-2-2-config-tables.json` → `ok:true / fails:[]`。
