# evidence 2.1：Provider 密钥表（列头与行形制，读口未接时写未接入）

任务原文：`2.1 Provider 密钥表：列头（末四位 / 轮换 / 操作）与行形制落地，读口未接时表内写未接入（M，依赖：无）`

## 一、五条口径对位

| 总控口径 | 落点 | 读数 / 用例 |
|---|---|---|
| 1) `providers {}` 是真零不是未接入：空对象写「本环境没有配置任何 provider」并注明「不是读取失败」；只有请求失败才写「未接入 + 点名读口」 | `ProviderKeyTable.tsx`：`phase==="ready" && rows.length===0` → `set5-provkeys-zero`；`fetchJSON` 抛错 → `set5-provkeys-failed`（含 `/api/config` 与原因，并写「不是「没有配置任何 provider」」） | 实机：`zero` = 「本环境没有配置任何 provider —— 这是读取成功的真零，不是读取失败。」`failed` = null；单测两例分别钉住这两种态 |
| 2) 末四位不许编：上游没给 `maskedKey/last4` 写「上游不返回密钥尾号」，不用 id 截断或 hash 冒充；密钥值永不上屏，连占位符都不给 | `readProviderRows` 只认 `last4 / last4Key / key_last4 / maskedKey / masked_key / mask`；有值时只取尾部四位上屏（`…1a2b`），原串只进 title | 单测：`maskedKey: "sk-live-9f3c1a2b"` → 单元格 `…1a2b` 且页面**不含** `sk-live-9f3c1a2b`；无掩码 → 「上游不返回密钥尾号」 |
| 3) 轮换 / 新增 / 删除全部禁用：`disabled + aria-disabled + data-available=0`，title 写「上游无密钥写口」，按钮保持可见 | `WriteButton` 两颗（轮换 / 删除） | 单测逐颗断言四属性齐；点击后 `fetchJSON` 调用次数不变（1 次），页面零 `input` |
| 4) 每行只写上游真字段（provider 名 / 是否已配置 / 是否当前默认），缺字段写「上游无此字段」 | 行键 `configured|is_configured|isConfigured`、`default|is_default|isDefault|current`、`lastRotatedAt|rotatedAt|lastRotated` | 单测：`moonshot: {}` → 三列均「上游无此字段」；`zhipu: {last4:"77bd"}` → `…77bd` |
| 5) 回归能红：mock 带 `maskedKey` 必须显示尾号并撤掉「上游不返回密钥尾号」；不带必须出现 | 同一用例里两态分段断言 | **变异验红**：`const hasTail = tailText !== null;` → `false && tailText !== null`（模拟旧代码）→ **3 failed / 2 passed**；还原后 **5 passed** |

## 二、表形制（2.2 复用的口径）

列头固定六列：**供应商 / 已配置 / 当前默认 / 末四位 / 轮换 / 操作**。
容器 `set5-provkeys-scroll`（`max-width:100%; overflow-x:auto; overscroll-behavior-x:contain`）+ 表 `min-width:520px`：窄屏靠容器内滚，不缩字号、不撑破页面。
testid 形制：块 `set5-provkeys[data-phase]`、表 `-table`、行 `-row-<provider>`（真零占位 `-row-empty`）、单元格 `-name/-configured/-default/-last4/-rotated-<provider>`、写按钮 `set5-provkey-{rotate|remove}-<provider>`。

## 三、实机读数（`readout-2-1-provkeys.json`，`ok:true / fails:[]`）

真登录态 + chrome，打 9122 现网产物 `/system?tab=defaults`（设置页是系统的 defaults 子标签）：

| 档 | phase | 零声明 | 列头 | 表容器 | 页面宽 |
|---|---|---|---|---|---|
| 1440×900 | ready | 「本环境没有配置任何 provider —— 这是读取成功的真零，不是读取失败。」 | 六列逐字相符 | 1146/1146（无需滚） | 1440 = 1440 |
| 375×812 | ready | 同上 | 六列逐字相符 | **323 / 520，`overflow-x:auto`** | 375 = 375 |

本环境 `providers` 为 `{}`（读口 200、真零），所以真机腿里没有真实 provider 行、也就没有真写按钮；按钮的禁用四属性与点击零请求由单测覆盖（`Button` 是组件级 mock，属性是生产代码给出的）。
图：`cg-provkeys-1440x900.png`、`cg-provkeys-375x812.png`。

## 四、诚实登记

- 本环境没有配置任何 provider，所以「有行时的完整渲染」只有单测样本（含掩码/缺字段/写按钮），不是现网数据。
- 轮换时刻列取上游 `lastRotatedAt` 一类字段；本环境无行，未做真值核对（2.2 的「最近轮换表」会一起验）。
- 未新增读口：整块只读 `/api/config`（9122 → 54458 直通），与既有设置页同一来源。
- 密钥值路径：解析层只读掩码/尾号字段名，**从不读取 `value`/`apiKey` 一类字段**，上屏只能是 `…XXXX` 或声明句。
- 另：`evidence-1-1.md` 里时间列第 5 行「02:11:58」已与上游原始 `occurredAt=2026-11-30T18:11:58.508Z`（+8h）核对一致，视觉复核提出的 01/02 出入是抄录误读。

## 五、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **0**。
- `vitest run src/modules/settings` → **2 files / 10 passed**（SettingsPage 5 + ProviderKeyTable 5）。
- `npm run build` → entry **`assets/index-FV_4yzZe.js`**；9122 `/` 200 且引同一 entry、entry 200。
- 探针 `readout-2-1-provkeys.json` → `ok:true / fails:[]`（两档）。

## 六、补记（2026-12-01，2.2 扩写探针）

2.2 把本拍探针 `_probe-2-1-provkeys.mjs` 扩写为 `_probe-2-1-2-2-config-tables.mjs`（同一次会话同时读三块：Provider 密钥表 / 检查点策略表 / 最近轮换声明，两档）。本拍（2.1）的读数仍以 `readout-2-1-provkeys.json` 与 `cg-provkeys-{1440x900,375x812}.png` 为准，未重跑覆盖；2.2 的读数在 `readout-2-2-config-tables.json`。


## 六、真数据腿覆盖情况（6.4 复核补记，2026-12-02）

本环境 `/api/config` 的 `providers` 为 `{}`（真零），因此「密钥表有配置行」这一分支**没有真机样本**：
它的行渲染、末四位掩码与轮换/操作禁用只由 `ProviderKeyTable.test.tsx` 的单测覆盖，6.4 的两档实机图拍到的是
真零文案（`set5-provkeys-zero`）。这一点在归档评估时按「未覆盖分支」对待，不当作已验收的真数据腿。
