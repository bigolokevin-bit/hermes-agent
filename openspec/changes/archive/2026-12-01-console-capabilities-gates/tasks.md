# Tasks: console-capabilities-gates

> **只读勘查已完成（2026-12-01）**：22 条逐项定性见 `evidence-survey.md`。要点：
> 9122 把 `/api/tools`、`/api/skills`、`/api/mcp/*`、`/api/messaging/*`、`/api/config` 直通 Hermes 仪表盘 54458，
> 而 `/agent-api/api/*` 才走 BFF 8092 —— 工具/MCP/渠道三块的读口存在，只是不在 `/agent-api` 前缀下。
> 保持未勾（BLOCKED，解阻条件见各条内联）：**1.2 / 2.4 / 3.4 / 4.2 / 5.1**。

工量：S < 0.5 天，M 0.5–1.5 天，L > 1.5 天。依赖写在各条末尾。

## 1. 审计事件「异常」视图

- [x] 1.1 审计事件页增加「异常」筛选 chip 与视图骨架：异常计数、异常事件清单、
  最近拦截三块（M，依赖：无；先交付骨架，数据可后接）
  - 落地：新增 `web/src/modules/audit/anomaly.ts`（纯派生：`anomalyParsedOf` / `anomalyStatsOf` / `anomalyRowsOf` / `anomalyUrl`）+ `AnomalyView.tsx`（`cg1-*`），挂在 `/audit?anomaly=1`（与 `?tab=retention` 同路由另一张面，**不新增路由、不动附录 A**）；审计事件页筛选区下方新增入口 chip `aud01-anomaly-row` / `aud01-anomaly-chip`（只换面，不改筛选）。
  - 派生口径（总控四条）：分母 = 本次读取到、`outcome ∈ {success,denied,failure}` 的调用数；分子 = denied + failure；`outcome` 为空或取其它值（含 `unknown`）**不进分母**，块内点名「另有 K 条未计入：缺 outcome X 条；outcome 为其它取值 Y 条（原样列出）」，不当作成功也不当作异常；分母 0 时占比写「—」不写 0%。
  - 骨架：头（`cg1-title`/`cg1-declaration` 固定句「上游没有异常分类字段，本视图只按 outcome 派生（denied + failure），不做分类」）+ 三档时间窗（`cg1-window-*`，`aria-current`）+ 计数条（`cg1-count-*`）+ 五列清单（时间用 `auditTimeView` 北京秒级；员工只认 `resource.type==="employee"`，否则「未标注（非员工资源）」；原因 `error.code`→`decision`→「记录里没有给出原因」；容器内滚动 `cg1-table-scroll`）+ 「最近拦截」恒缺读口声明（`cg1-recent-missing`，不写 0 拦截、不冒充全绿）。
  - 无读口不画列：**「能力」列不画**（审计事件没有能力/工具标识，`action` 是域动作码），块内明写（`cg1-list-note`）；员工与能力两个**过滤维度**也没有读口，筛选排只画时间窗并写明（`cg1-filters-missing`）。
  - 实机读数（`docs/_artifacts/capabilities-gates/readout-1-1-anomaly.json` `ok:true`，探针 `_probe-1-1-anomaly.mjs`）：7 天窗 **36 条有 outcome / 异常 8 条（denied 8、failure 0）/ 22.2% / 未计入 0**，清单 8 行；同会话独立重算 read 36、inDenominator 36、anomalies 8 —— **屏上与重算逐项相等**；两档 docWidth==innerWidth（1440/375），375 表容器 328/754 `overflow-x:auto`（视觉复核后把时间/员工/动作/outcome 改 nowrap、表最小宽 720，窄屏只靠容器滚，不折行不缩字号）。图 `cg-anomaly-1440x900.png` / `cg-anomaly-375x812.png`。
  - 证据：`openspec/changes/console-capabilities-gates/evidence-1-1.md`（五节：派生公式与四条口径对位 / 视图骨架与 testid / 真窗口读数与对账 / 诚实登记（failure 与 unknown 分支仅单测覆盖） / 自验）。
  - 自验：`tsc -p tsconfig.app.json` **0**；`vitest run src/modules/audit` **98 files / 768 passed**（新增 5 例）；`npm run build` → entry **`assets/index-rTyG_cpP.js`**，9122 root/entry 均 200。
- [ ] 1.2 上游提供异常分类（策略拒绝 / 告警）后按分类取数，异常计数与清单行数
  对齐（M，依赖 1.1 与审计上游分类字段）
  - **BLOCKED（2026-12-01 勘查）**：上游没有「异常分类（策略拒绝 / 告警）」字段或过滤参数 —— 审计事件只有
    `outcome ∈ {success, denied, failure}` 与 `decision`，BFF `/api/audit` 的 `require_any`/`passthrough`
    也没有 outcome/severity。要按「分类」取数需上游新增字段（跨 lane），在此之前 1.1 只呈现 outcome 派生命名。
- [x] 1.3 分类字段缺失时视图整体声明「异常分类未接入」，不落 0、不把全部事件当异常
  - 块级结论：`AnomalyView.tsx` 新增 `cg1-classification[data-classification=missing]`，标题 `cg1-declaration` = **「本环境没有异常分类能力」**，下挂三行可核对证据——`cg1-evidence-fields`（列出本次回包的实际顶层字段名，并写「其中没有 category / severity 这类分类字段」）/`cg1-evidence-derivation`（只按 outcome 派生 denied + failure）/`cg1-evidence-unavailable`（分类维度的过滤与统计**整块不提供——这不是「即将上线」**）。
  - 两种情形分陈：字段存在性按**顶层键出现**判定（键在即算，哪怕 `null`/空串）。缺字段写死上面那句，并加 `cg1-classification-diff`「这句只断言「上游没有这个字段」；若字段存在而本窗口没有取值，那是真空集，按真 0 处理」；出现分类字段则切 `cg1-classification-found`（「上游已提供分类字段：…」+ `cg1-classification-next`「请另开 change 接入分类视图；在此之前仍只按 outcome 派生」），**只撤声明不实现分类 UI**。
  - 跟着事实走：`anomaly.ts` 新增 `CLASSIFICATION_FIELDS`（category/severity/anomalyCategory/anomaly_category/riskLevel/risk_level）与 `AnomalyParsed.classificationFields`（键存在即记）、`eventFields`（实际键去重）。
  - 变异验红：字段检查临时改 `if (false && …)`（模拟旧代码）→ 用例 2/3/4 红（3 failed / 6 passed），反向替换还原 → 9 passed。
  - 单测：`audit.anomaly.view.test.tsx` 扩到 **9 passed**（缺字段块级结论 + 三行证据；`severity: null` / `severity: ""` / `category: "policy"` 三例切 provided）。实机：`readout-1-1-anomaly.json` 重跑 `ok:true`，两档均 `data-classification=missing`、声明逐字、证据行含 `outcome` 与「没有 category / severity」、「整块不提供」；分母 36 / 异常 8 / 未计入 0，同会话独立重算逐项相等。
  - 证据：`openspec/changes/console-capabilities-gates/evidence-1-3.md`（三条口径对位 / 用例与变异 / 实机读数 / 诚实登记 / 自验）。
  - 自验：`tsc -p tsconfig.app.json` **0**；`vitest src/modules/audit` **98 files / 772 passed**；`npm run build` → entry **`assets/index-BER4eFSa.js`**，9122 root/entry 均 200。
  （S，依赖 1.1）

## 2. 默认设置三表恢复表形制

- [x] 2.1 Provider 密钥表：列头（末四位 / 轮换 / 操作）与行形制落地，读口未接时
  表内写未接入（M，依赖：无）
  - 落地：`web/src/modules/settings/ProviderKeyTable.tsx` 挂进设置页「密钥库」卡（`set5-provkeys`）。六列固定 **供应商 / 已配置 / 当前默认 / 末四位 / 轮换 / 操作**；行 `set5-provkeys-row-<provider>`，单元格 `-name/-configured/-default/-last4/-rotated-<provider>`，写按钮 `set5-provkey-{rotate|remove}-<provider>`。整块只读 `/api/config` 的 `providers`，不新增读口。
  - 五条口径：①`providers {}` → `set5-provkeys-zero`「本环境没有配置任何 provider —— 这是读取成功的真零，不是读取失败」；只有请求失败才 `set5-provkeys-failed`（含 `/api/config` 与原因，并写「不是「没有配置任何 provider」」）。②末四位只认 `last4/last4Key/key_last4/maskedKey/masked_key/mask`，有值只上屏尾部四位 `…XXXX`，原串只进 title，密钥值永不上屏；缺则「上游不返回密钥尾号」。③轮换/删除 `disabled + aria-disabled + data-available=0`，title「上游无密钥写口」，按钮可见但点不动。④缺字段写「上游无此字段」。⑤回归：带 `maskedKey` 必显尾号并撤掉「不返回尾号」句。
  - 变异验红：`hasTail` 条件改 `false && …`（模拟旧代码）→ **3 failed / 2 passed**；还原 → **5 passed**。
  - 单测：`ProviderKeyTable.test.tsx` 5 例（真零 / 读失败 / 掩码与缺掩码两态 / 缺字段与禁用四属性+点击零请求 / 解析层边界）；`vitest run src/modules/settings` **2 files / 10 passed**。
  - 实机：`readout-2-1-provkeys.json` `ok:true / fails:[]`——1440 表容器 1146/1146、页面 1440=1440；375 容器 **323/520 `overflow-x:auto`**、页面 375=375；两档列头逐字、零声明逐字。图 `cg-provkeys-1440x900.png` / `cg-provkeys-375x812.png`。
  - 证据：`openspec/changes/console-capabilities-gates/evidence-2-1.md`（五条对位 / 表形制 / 两档读数 / 诚实登记 / 自验）。
  - 自验：`tsc -p tsconfig.app.json` **0**；`npm run build` → entry **`assets/index-FV_4yzZe.js`**，9122 root/entry 均 200。
- [x] 2.2 最近轮换表与检查点表按同一形制落地（M，依赖 2.1 的表格组件口径）
  - 先分清读口：**检查点有**（`/api/config` 的 `checkpoints` 是真策略值）；**最近轮换没有**（`/api/providers`、`/api/credentials` 均 404，配置里也无轮换历史）。
  - 检查点表：`ConfigTables.tsx` 的 `CheckpointTable`（挂在设置页「检查点」卡，`set5-checkpoint[data-phase]`），三列 **项 / 值 / 来源字段**，七行 = 保留数量上限 `checkpoints.max_snapshots`、自动创建 `checkpoints.enabled`（false 写「否」）、保留天数 `retention_days`、最小间隔 `min_interval_hours`、总占用 `max_total_size_mb`、单文件 `max_file_size_mb`、超出自动清理 `auto_prune`。缺值单元格「上游无此字段」。
  - 最近轮换：`RotationNote`（`set5-rotation[data-state=absent]`）**只出块级声明**——「上游没有密钥轮换记录读口（/api/providers、/api/credentials 不可达，配置里也没有轮换历史）」+「因此本页不提供轮换历史：这里不放一张永远空的表，空表会被读成「轮换过但没有记录」」，**块内零 table**（空表框架会误导）。
  - 三态分陈：检查点 `ready` / `absent`（回包无 `checkpoints` 段 → 「未接入：… 里没有 checkpoints 这一段 … 不是「没有检查点策略」」）/ `failed`（「这次没读到检查点策略：<原因>。不写「无检查点」，也不补 0」）。
  - 375 容器：`.set5-ctable-scroll{overflow-x:auto}` + `.set5-ftable{min-width:480px}`，实测检查点容器 **323/480 `auto`**、Provider 表 323/520、页面 375=375；1440 均 1146/1146、页面 1440=1440。
  - 单测：`ConfigTables.test.tsx` 6 例（真值七行含 false→否 / 缺段未接入点名 / 失败写原因 / 缺字段 / 轮换零表零请求 / 解析层边界）→ `vitest run src/modules/settings` **3 files / 16 passed**。
  - 实机 `readout-2-2-config-tables.json` `ok:true / fails:[]`：1440 检查点 7 行全有值/字段、轮换 `tables=0`；375 检查点 7 行、容器可横滚、页面 375=375。图 `cg-settings-tables-1440x900.png` / `cg-settings-tables-375x812.png`；探针 `_probe-2-1-2-2-config-tables.mjs`（由 2.1 探针扩写）。
  - 证据：`openspec/changes/console-capabilities-gates/evidence-2-2.md`（读口辨别 / 四条口径对位 / 形制 / 两档读数 / 诚实登记 / 自验）。
  - 自验：`tsc -p tsconfig.app.json` **0**；`npm run build` → entry **`assets/index-BpT6XTOv.js`**，9122 root/entry 均 200。
- [x] 2.3 删除三块现有的 kv 占位呈现，补「未接入 + 原因」文案（S，依赖 2.1、2.2）
  - **不是删，是换**：删 8 行 kv 占位（密钥库 4 行：已配置供应商 / 密钥库 / 最近轮换 / 轮换周期；检查点 4 行：保留数量 / 自动检查点 / 最近检查点 / 占用容量），换成 `ConfigGaps.tsx` 的三块声明（`set5-gap-keystore` / `-rotation` / `-snapshots`），每块都点名读口路径与字段形状（`set5-gap-port-*` / `set5-gap-needs-*`），不写「暂未支持」：密钥库需逐 provider 的 `key_alg` / `key_created_at`（`/api/providers`、`/api/credentials` 实测 404）；轮换需 `last_rotated_at` / `rotation_period_days` 或轮换事件流；快照清单需 `checkpoints.snapshots[]`（`id` / `created_at` / `size_mb`）。
  - **三态分陈**：段在但空写真 0（本环境 `providers: {}` ⇒ 密钥库/轮换 `zero`「没有配置任何 provider」）、没段写 `missing`（`checkpoints` 段在但无 `snapshots`）、请求失败写 `failed` + 原因；三态零 table（空表会被读成「轮换过但没有记录」）。原 2.2 的静态 `RotationNote` 被取代——旧文案无法被事实推翻。
  - **可证伪回归**：解析层按字段存在性判定，回包带 `key_alg` / `last_rotated_at` / `snapshots[]` ⇒ 三块 `provided`、`set5-gap-port-rotation` 与 `-needs-rotation` 消失、改出真值行（`AES-256` / `2026-11-20` / `12.5 MB`）。现网 `provided` 无真样本，只由单测覆盖，不伪造。
  - 页面级不变量同步：`SettingsPage.test.tsx`「每块 2–5 行」对 `set5-card-keys` / `set5-card-checkpoints` 改为「0 行」，其余块不变；`ConfigTables.test.tsx` 删掉 `RotationNote` 那条用例。
  - 页高对照（同脚本两代产物，`_probe-2-3-heights.mjs`）：kv 行 54 → 46；内层滚动容器 scrollHeight 1440 **5072 → 5240（+168）**、375 **6570 → 6529（−41）**；密钥库卡 517→498（1440）/ 725→581（375），检查点卡 412→599 / 526→631（块级说明比占位行信息量高，净变化不写成阈值）；两档 `docScrollWidth == innerWidth`（1440/1440、375/375）。
  - 证据：`openspec/changes/console-capabilities-gates/evidence-2-3.md`（四条口径对位 / 删加清单 / 单测 / 页高表 / 诚实登记 / 自验）。
  - 自验：`tsc -p tsconfig.app.json` **0**；`vitest run src/modules/settings` **4 files / 22 passed**；`npm run build` → entry **`assets/index-pie9cg45.js`**，9122 root/entry 均 200。
- [ ] 2.4 配置读口开放后接真数据并核对行数（M，依赖：配置读写接口排期）

  - **BLOCKED（2026-12-01 勘查）**：没有按行的配置读口 —— `/api/config` 只给全局默认值与
    `providers: {}`、`checkpoints:{…策略级字段…}`，给不了「供应商行 / 轮换记录行」；`/api/providers`、
    `/api/credentials` 均 404。解阻：上游提供逐行读口（含末四位与轮换时刻）。
## 3. 平台接入状态与发送门

- [x] 3.1 已连接清单与可接入渠道清单做集合互斥：以连接明细扣除目录，飞书只出现
  在已连接侧（S，依赖：无）
  - **两个数据源分开解析**（不合并成一个「平台列表」再猜状态）：已连接取 `/api/hermes-summary` 的 `gateway.platforms`（对象，键为平台代号，`state` 原文进证据字段，`updated_at` 作采集时刻）；可接入取 `/api/messaging/platforms` 的 `platforms[]`（目录全集）。两份回包形状不同源，只在渲染前做一次集合运算 `splitPlatforms(gateway, catalog)`。
  - **互斥规则**：`connectable` = 目录里不在已连接键集合中的项；目录说 `connected` 而连接明细未报的项记入可接入（以明细为准）；`state` 不在已知集合（`connected/disconnected/disabled/error/needs_auth/not_configured/unconfigured/pending/stopped/idle`）时单列 `cap-channel-unknown-<id>`「上游返回了未识别的状态：<原值>」，**不归任何一边**。
  - **已连接三件证据**：`cap-channel-name` + `cap-channel-state-<key>`「上游状态 <原文>」+ `cap-channel-at-<key>`「采集时刻 <gateway.updated_at 北京时间到分>」；缺状态写「上游未提供状态值」，采集时刻缺失落「—」，不拿页面时钟顶替。
  - **可接入侧措辞**：`cap-channel-connectable-<id>[data-state]` 写「可接入，尚未连接」（禁「不可用」），计数 `cap-channel-connectable-count`「N 个可接入」，空态 / 读失败 / 未识别各有独立 testid。
  - 实机两档（`readout-3-1-channels.json` `ok:true / fails:[]`）：已连接 `api_server` / `feishu` 各带上游状态 connected 与采集时刻 01/12 05:04；可接入 **29 项**（全 `disabled`）；**两份清单重叠 0**（飞书只在已连接侧）；未识别 0；目录 31 = 2 + 29；`docScrollWidth == innerWidth`（1440/1440、375/375），视口外元素 0；补图显示可接入卡在 375 为 323 宽、右缘 349 ≤ 375、无需内部横滚。
  - 单测 `capabilities.channels.split.test.tsx` 4 例（解析层互斥 / 目录 connected 但明细未报 / 上屏三证据+互斥+未识别 / 目录 404 只出已连接侧）。
  - 视觉复核（@observer 两主图 + 两补图）：瓷片三件齐全、1440 可接入卡排版完整、375 无裁切重叠；三条轻微观察已裁定 —— 375 折行孤字属中文断行合规（不改，缩字号会违反「不缩字号硬塞」）、375 收起「限流 / 分钟」列属 `panes.css` 的 `.cap-sm-hide` 有意行为且该列无读口已在数据可用性声明（非缺陷）、1440 标签左缘参差为观感项（改对齐会挤掉窄屏状态值）。
  - 证据：`openspec/changes/console-capabilities-gates/evidence-3-1.md`（八节：两数据源 / 互斥规则 / 三证据字段 / 实机读数 / 单测 / 诚实登记 / 自验 / 视觉复核与三条观察处置）。
  - 自验：`tsc -p tsconfig.app.json` **0**；`vitest run src/modules/capabilities` **179 passed**；`npm run build` → entry **`assets/index-DbftvMLK.js`**，9122 root/entry 均 200。
- [x] 3.2 两清单来源不一致时以连接明细为准并渲染读取时刻（S，依赖 3.1）
  - 判定权：明细（`/api/hermes-summary` 的 `gateway.platforms`）= 网关实际运行状态，目录（`/api/messaging/platforms`）= 平台存在性与配置态；冲突时以明细为准，界面上把理由写出来（`cap-channel-source-authority`）。
  - 两个不一致方向文案分开：`gatewayOnly`（明细有、目录没有）→ 已连接瓷片挂 `cap-channel-uncataloged-<key>`「目录未收录」；`catalogConnectedOnly`（目录说 connected、明细未上报）→ 可接入项挂 `cap-channel-conflict-<id>`「目录说 connected，明细未上报连接：以明细为准记「可接入，尚未连接」」+ `data-catalog-state="connected"`。**不合并成「状态未知」**（探针 `mergedUnknown=false`）。
  - 两个读取时刻分别上屏：`cap-channel-source-gateway-at` 取明细 `updated_at`（缺 ⇒「上游未提供采集时刻」）；`cap-channel-source-catalog-at` 取目录腿 ready 时的本地时刻并标注「读取时刻，不是上游生成时刻」（目录回包无生成时刻字段）。
  - 单测 `capabilities.channels.split.test.tsx` 4 → **7 例**（解析两集合 / 上屏三证据与两时刻且无合并文案 / 明细缺时刻兜底）；变异把 `catalogConnectedOnly` 改回空集 ⇒ **2 failed / 5 passed**，还原 **7 passed**。
  - 实机 `readout-3-2-conflicts.json` `ok:true / fails:[]`：live 1440×900 `conflicts=0`、明细「01/12 05:12」、目录「读取于 01/12 05:12（读取时刻，不是上游生成时刻）」、可接入 29、doc 1440/1440；synthetic 375×812 `conflicts=1`、`gateway-only=1`、冲突与「目录未收录」同时在屏、可接入 1、doc 375/375。图 `cg-channels-3-2-live.png` / `cg-channels-3-2-conflict.png`。
  - 诚实登记：现网冲突 0，冲突分支只由 synthetic 腿与单测覆盖；目录侧无上游生成时刻，只能记本地读取时刻。
  - 证据：`openspec/changes/console-capabilities-gates/evidence-3-2.md`（七节）。
  - 自验：`tsc -p tsconfig.app.json` **0**；`vitest run src/modules/capabilities` **27 files / 182 passed**；`npm run build` → entry **`assets/index-B-cVpoh4.js`**，9122 root/entry 均 200。
- [x] 3.3 发送门 / 熔断 / 最近拦截三块在无读口时整块声明未接入，移除任何 0 拦截与
  静态全绿（M，依赖：无）
  - 落地：新增 `web/src/modules/capabilities/ChannelGates.tsx`（`sendGateGap`/`breakerGap`/`recentBlocksGap`/`gateGaps` + `GateGapNote`/`GateRows`），三块各判各的段（`send_gate` / `circuit_breaker` / `recent_blocks`），四态 `missing|zero|provided|failed`。`ChannelsPane.tsx` 的 `Gateway` 增 `raw`（gateway 段原文），发送门卡 `cap-send-gate`、熔断卡 `cap-breaker`、拦截表 `cap-blocks-table[data-state]` 改用声明块。
  - **声明形制**：块标题 + 「未接入：本环境无法读取这一块。」+ 点名缺的读口（`/api/messaging/gate`、`/api/gateway`、`/api/messaging/status`、`/api/gateway/status`、`/api/messaging/events`、`/api/messaging/queue`，均 404）+ `-needs` 逐字段列形状 + 「既不能读成「没有拦截」，也不能读成一个恒为 0 的数字」。
  - **撤掉假绿**：原发送门/熔断卡的 `cap-dash` 占位与拦截表静态空行全部移除；文案刻意避开「拦截 0 次」「熔断未触发」字面，单测断言 `body` 不匹配 `拦截\s*0\s*次`，探针 live 两档 `zeroCountShown=false`。
  - **三块独立可推翻**：只给 `send_gate` ⇒ 发送门 `provided`（真值行）而另两块仍 `missing`；只给 `circuit_breaker` ⇒ 反之；`recent_blocks: []` ⇒ 该块 `zero`（tag「无（真 0）」）；网关摘要 502 ⇒ 三块 `failed`（写原因 + 「不把缺数补成 0」）。禁承诺词（单测断言无「即将支持」「后续版本」）。
  - 单测 `capabilities.channels.gates.test.tsx` 5 例全绿；变异（`SEND_GATE_KEYS` 改 `["__never__"]`）⇒ 1 failed / 4 passed，还原 5 passed。
  - 实机：`readout-3-3-gates.json` `ok:true`——live 两档三块全 `missing`、`sgRows 0`、`blkRows 0`、承诺词 0、doc 1440/1440 与 375/375、视口外元素 0；synthetic 只注入 `send_gate` ⇒ `provided`（3 行）+ 另两块仍 `missing`。图 `cg-gates-{live-1440x900,live-375x812,synthetic}.png`。
  - 证据：`openspec/changes/console-capabilities-gates/evidence-3-3.md`（四条口径对位 / 落地 / 单测与变异 / 实机表 / 诚实登记（三段现网都不存在，provided 只由 mock 与 synthetic 覆盖；字段名单是候选名不是上游契约）/ 自验）。
  - 自验：`tsc -p tsconfig.app.json` **0**；`vitest run src/modules/capabilities` **187 passed**；`npm run build` → entry **`assets/index-BExonmtR.js`**，9122 root/entry 均 200。
- [ ] 3.4 网关账读口接入后按回包渲染拦截数、放行/拦截/超时与触发条件，附读取时刻
  （M，依赖 3.3 与网关读口排期）

  - **BLOCKED（2026-12-01 勘查）**：网关账/拦截读口不存在 —— `/api/messaging/{gate,status,queue,events}`
    与 `/api/gateway{,/status}` 全 404，`hermes-summary` 只有 `gateway.metrics_today{requests,messages,tokens}` 与
    `platforms`，没有拦截/放行/超时计数。解阻：上游提供发送门账读口。
## 4. 技能提案审核链

- [x] 4.1 提案行补三个审核动作（批准 / 要求补充 / 驳回），详情读口未接时禁用并写
  「详情读口未接入」（M，依赖：提案详情读口，见 4.2）
  - **动作只接已实测写口**：批准 `POST /agent-api/api/skill-proposals/<id>/approve`（体 `{}`）、驳回同路径 `/reject`（体 `{reason}`，上游要求 reason 非空，空理由时按钮禁用并 title 说明）。两枚按钮走 BFF 完整写门：身份 → CSRF（`X-Console-CSRF` == cookie `console_csrf`）→ `Idempotency-Key: proposal-<action>-<id>-<base36 时刻>` → `X-Console-Write: 1`。
  - **「要求补充」无端点**：8104 openapi 只有 list / approve / reject，故 `cap-proposal-supplement-<id>` 恒 `disabled` + `aria-disabled="true"` + `data-available="0"` + title「上游无此端点：提案服务只有批准与驳回两个动作，没有「要求补充」」；探针 force 点击后写请求 0，不做「点了才报错」。
  - **审批依据**：`cap-proposal-meta-<id>` 显示「来源 · 生成时刻（北京时间）· 当前状态」，逐字来自回包，缺字段写「上游无此字段」。
  - **结果可验**：行内结果 `cap-proposal-result-<id>[data-phase=ok|fail]`——成功文案带服务端返回的状态并随即重读列表（状态以后端为准）；失败写原因 + 请求编号 + 「这一行状态未变，不当作已批准」，不乐观改状态。
  - 单测 `capabilities.proposals.actions.test.tsx` 4 例（依据三项 / 批准成功含请求头与重读 / 批准 403 失败不改状态且不出「已批准」/ 驳回理由必填与请求体）；变异（去掉 `reloadProposals()`）⇒ 1 failed / 3 passed，还原 4 passed；`panes.test.tsx` 同步表头与格位。
  - 实机 `readout-4-1-proposals.json` `ok:true`：live 本租户提案真零（rows 0、无写请求）；synthetic 注入一行 ⇒ 批准可点、要求补充四属性齐且 force 点后 0 写请求、驳回无理由禁用、meta 三项齐；`docScrollWidth 1440 == innerWidth`。图 `cg-proposals-4-1-{live,synthetic}-1440x900.png`。
  - 4.2 仍 BLOCKED；「提案差异」卡文案已改为「点不进详情：上游无详情端点（提案服务只有列表与批准/驳回两个动作）」，不是默默不给链接。
  - 证据：`openspec/changes/console-capabilities-gates/evidence-4.1.md`；自验 `tsc -p tsconfig.app.json` **0**、`vitest run src/modules/capabilities` **191 passed**、`npm run build` → entry **`assets/index-Bs_S5G0I.js`**（9122 root/entry 均 200）。
  - **注**：4.3 的实现（成功后按服务端状态刷新、失败写原因与请求编号、不乐观改状态）已随本条落地并被用例②③覆盖，但 4.3 依赖含 4.2，本拍未替它勾选，留总控裁定。
- [ ] 4.2 提案详情端点接通（8104 现无详情端点；先定端点契约再接前端）（M，
  依赖 l2-dataplane 提案服务）
  - **BLOCKED（2026-12-01 勘查）**：8104 的 openapi 只有 `GET/POST /v1/skill-proposals` 与
    `{id}/approve`、`{id}/reject`，**没有 `{id}` 详情端点**；要接详情须先在 l2-dataplane 定端点契约（跨 lane）。
  - **屏上已明写（4.1 起）**：「提案差异」卡文案为「点不进详情：上游无详情端点（提案服务只有列表与批准/驳回两个动作）」，
    不是默默不给链接；解阻后只需把该卡换成真对照内容，不动声明位置。
- [ ] 4.3 审核动作成功后按服务端状态刷新行，失败显示原因与请求编号、不乐观改状态
  （M，依赖 4.1、4.2）
  - **4.3a 已随 4.1 落地**：成功后按服务端返回状态重读列表、失败不改状态并给请求编号（单测 `capabilities.proposals.actions.test.tsx` 用例②③覆盖）。
  - **4.3 保持未勾**：剩余分支（详情内联对照）依赖 4.2 的提案详情端点，4.2 解阻时一并收；不新开 change、不拿一半实现顶整条验收（同 release-surface A3、approvals-trail 引用门两次的教训）。

## 5. 工具与 MCP 治理列

- [ ] 5.1 工具表补风险分级 / 沙箱 / 默认三列，按读口有则画、无则整列不画并声明
  （M，依赖工具清单上游治理字段）
  - **BLOCKED（2026-12-01 勘查）**：治理三列在上游不存在 —— `GET /api/tools/toolsets` 行字段只有
    `name/label/description/platform/platform_label/enabled/available/configured/tools`，没有 risk/sandbox/default；
    `GET /api/tools` 本身 404。按「有则画、无则整列不画」的口径，本 change 只能整列不画 + 声明，不能补列。
- [x] 5.2 MCP 服务器区补「添加服务器」入口，未接线时禁用 + 计划中说明（S，依赖：无）
  - **先核清写口**：写口是通的（`POST /api/mcp/servers`、`DELETE /api/mcp/servers/{name}`，源码 `hermes_cli/web_routers/mcp.py`；形状 `MCPServerCreate`：name 必填、url 与 command 二选一，重名 409、插件占用 409、安全校验 400、删除不存在 404），故按真写口交付而非禁用 + 计划中说明。
  - **表单**：`cap-server-add` 三项（`-name` / `-transport` stdio|http-sse / `-target` 命令或地址）；按钮旁复述「将添加：<名称>（<stdio 本地命令 | http / sse 远程地址>）」；空名称/空目标 `disabled` + `aria-disabled` + `data-available="0"` + 原因（名称必填 / 本地命令必填 / 远程地址必填）。请求体按选择给 `{name,command}` 或 `{name,url}`。
  - **删除二次确认**：行内「移除」只展开确认行 `cap-server-confirm-<key>`，文案带名称与服务端当前状态（「确认移除 probe-srv（当前状态：已连接）？移除后这个服务器的工具在员工侧立即不可见。」），确认才发 DELETE，取消零请求。
  - **写后按服务端重读**（`servers.reload()`，不乐观改行）；失败行内写服务端原因 + 请求编号 + 「清单未变，不当作已添加 / 已删除」，输入保留便于改名重试。
  - **不做真写探测**：live 腿只读（页面写请求 0），成功/409/404 三腿全用 `page.route` 合成回包；契约形状来自源码与 Pydantic 模型。
  - 单测 `capabilities.server-writes.test.tsx` 6 例；变异（删 `servers.reload()`）⇒ 1 failed / 5 passed，还原 6 passed；`panes.test.tsx` 服务器表头加「操作」、首行末位加「移除」；`vitest run src/modules/capabilities` **197 passed**。
  - 实机 `readout-5-2-mcp-writes.json` `ok:true`：live 表单四项齐、空名称禁用、hint 带原因、**写请求 0**、doc 1440=1440；synthetic 成功回执「已添加：probe-mcp…按服务端重读清单」；409 回执含服务端原因与「清单未变，不当作已添加」；删除确认文案带名称与状态；DELETE 404 后行仍在、无「已移除：」。图 `cg-mcp-add-live-1440x900.png` / `cg-mcp-writes-synthetic-1440x900.png`。
  - 证据：`openspec/changes/console-capabilities-gates/evidence-5.2.md`；自验 `tsc -p tsconfig.app.json` **0**、`npm run build` → entry **`assets/index-BvgXXp69.js`**（9122 root/entry 均 200）。
- [x] 5.3 服务器行可展开工具清单形制落地（当前 0 服务器，先交付展开态与真零口径）
  （S，依赖 5.2）
  - **只读已有 payload**：展开子行 `cap-server-tools-<key>` 全部取自 `parseServers` 已解析的本行 `tools`，零额外请求（单测断言 `calls.length` 不变、探针三腿写请求 0）。操作格新增 `cap-server-toggle-<key>`（`aria-expanded` / `aria-controls`，文案「展开工具 / 收起工具」）。
  - **四形状分陈**：非空数组 → 逐行名称（回包原值）+ 描述（缺失「上游未提供描述」，不拿名称回填）；`[]` → 「这个服务器没有注册任何工具（真 0）。」；`null` → 「该服务器未限制工具：回包里 tools 为 null，表示全部工具对它可用。」；字段不存在 → 「未接入：上游未在此接口返回工具清单。接展开需要 /api/mcp/servers 的 tools 字段，或一份单独的服务器工具清单读口。」。0 服务器空态加 `cap-server-tools-none`「没有服务器，就没有可展开的工具清单。」（原真零句不动）。
  - 单测 `capabilities.server-tools.test.tsx` 5 例（三工具逐字 + 零请求 / `[]` 真 0 / `null` 未限制 / 无字段未接入点名读口 / 真零无 toggle）；变异（`toolMode` 数组分支短路为 false）⇒ 2 failed / 3 passed，还原 5 passed；`panes.test.tsx` 同步操作格两项按钮。
  - 实机 `readout-5-3-server-tools.json` `ok:true`：live 真零（rows 0、toggles 0、`cap-server-tools-none` 在、doc 1440=1440）；synthetic 三腿分别为 3 行逐字（`search_pages`/`read_page`/`append_block`，缺描述两行「上游未提供描述」）、`tools: []` 真 0 句、无字段未接入句。图 `cg-server-tools-{live,three,empty,absent}.png`。
  - 诚实登记：现网 0 服务器，展开态无真机样本，三形状由 route 合成 + 单测覆盖；描述字段名 `description|desc` 是候选名，真机若只给名字会逐行显示「上游未提供描述」。
  - 证据：`openspec/changes/console-capabilities-gates/evidence-5.3.md`；自验 `tsc -p tsconfig.app.json` **0**、`vitest run src/modules/capabilities` **202 passed**、`npm run build` → entry **`assets/index-DTS4W8Tt.js`**（9122 root/引用/entry 均 200）。

## 6. 测试与证据

- [x] 6.1 行为用例：三表在无读口时保留列头且不出现 kv 占位（M，依赖 2.x）
  - 证据指针：`web/src/modules/settings/settings.behaviour.gaps.test.tsx` → 「配置读口不可用时三块各自声明，且页面上没有任何 kv 占位行与 0 行计数」（无读口时三块声明、无 kv 容器/`dl`/表、无「0 行」）、「配置读口给出检查点策略时保留固定列头，行数与策略项一致」（列头逐字 `项/值/来源字段`，7 行）。
  - 形制判据说明：kv 不能按词表判（「最近轮换」「保留数量」也是检查点行名），故按无 kv 容器、无 `dl`、无表判。
  - 自验：`vitest run src/modules/settings` **5 files / 24 passed**。
- [x] 6.2 行为用例：飞书不在可接入清单重复出现；发送门无读口时不渲染 0 拦截
  （M，依赖 3.x）
  - 证据指针：`web/src/modules/capabilities/capabilities.behaviour.manifest.test.tsx` → 「飞书已连接时只出现在已连接侧，可接入清单里没有第二次」（`cap-channel-connectable-feishu` 为 null、可接入 2 项）、「发送门等三块无读口时只出声明，不出现 0 拦截或假绿结论」（三块 `missing` 且点名读口；全页不匹配 `拦截 0 次`/`0 次拦截`，不含「全部放行」「熔断未触发」及承诺词）。
  - 自验：`vitest run src/modules/capabilities` **32 files / 204 passed**。
- [x] 6.3 行为用例：异常视图在分类缺失时不出 0 且不列全量事件（M，依赖 1.x）
  - 证据指针：`web/src/modules/audit/audit.anomaly.behaviour.test.tsx` → 「五条事件里两条 denied：只列这两条，声明分类缺失，且不出现「0 条异常」」（`data-classification=missing`、声明逐字、分母 5/异常 2、清单 2 行、`employee.updated` 不在清单、全页不匹配 `异常 0 条`）。
  - 自验：`vitest run src/modules/audit` **99 files / 773 passed**。
- [x] 6.4 9122 实机 1440 / 375 两档截图与 DOM 读数，覆盖 events / defaults / channels /
  tools 四页（M，依赖 1–5）
  - 图（8 张视口图，`fullPage:false`，外壳锁页）：`docs/_artifacts/capabilities-gates/cg-6-4-{events,defaults,channels,tools}-{1440x900,375x812}.png`；读数 `readout-6-4-shots.json`（`ok:true, fails:[], count:8`，逐张带 `docWidth/bodyWidth/innerWidth/docHeight`）。
  - 两档读数：8/8 `docWidth==bodyWidth==innerWidth`（1440/1440、375/375），页高 900 / 812。events 分类 missing + 分母 36/异常 8；defaults 两表 ready、三块声明 `zero/zero/missing`；channels `authority=gateway`、conflicts 0、可接入 29、三块 `missing`；tools 添加表单在、空名称提交禁用、0 服务器真零句在。
  - **实机抓到真缺陷并修**：`ConfigGaps.tsx` 原读 `/agent-api/api/config`（BFF 无此路由 ⇒ 404），三块永远显示「读取失败」，与同页两表 `ready` 矛盾；改为 `/api/config` 后落 `zero/zero/missing`。详见 `evidence-6.md` 第五节。
  - 自验：`tsc -p tsconfig.app.json` 0；`npm run build` → entry **`assets/index-DHgKr8ZQ.js`**，9122 root/引用/entry 均 200。

## 7. 收尾

- [x] 7.1 `openspec archive console-capabilities-gates`，把 `capabilities-gates`
  并入主 specs（S，依赖 1–6 完成）
  - **准予留痕**：2026-12-01 总控独立核过 tip `4d77ef383c`、delta 7 条 Requirement / 15 条 Scenario、
    三支未实现 Scenario 在 spec.md 0 命中、`proposal.md` 的「## 未纳入本次变更（转出）」在盘、
    三个 6.x 行为用例文件在、entry `assets/index-DHgKr8ZQ.js` 与 9122 一致后准予归档。
  - **命令与结果**：`openspec archive console-capabilities-gates -y --json` →
    `archivedAs: 2026-12-01-console-capabilities-gates`，`specsUpdated: true`，
    totals `added 7 / modified 0 / removed 0 / renamed 0`。
  - **随迁文件 17 个**（design / proposal / tasks / specs/capabilities-gates/spec.md /
    evidence-1-1、1-3、2-1、2-2、2-3、3-1、3-2、3-3、4.1、5.2、5.3、6、survey），无丢失。
  - **主 specs 新增** `openspec/specs/capabilities-gates/spec.md`（7 条 Requirement / 15 条 Scenario，
    `有分类数据|读口可用|含治理字段` grep 0 命中）；主 specs 现 8 项。
  - **校验**：`openspec validate --all` → `Totals: 17 passed, 0 failed (17 items)`；
    `openspec list` 已不再列该 change。
  - **git 坑**：`git add` 新 archive 路径不暂存旧路径删除，须再 `git add openspec/changes/console-capabilities-gates`；
    看暂存用 `git diff --cached --name-status`。
