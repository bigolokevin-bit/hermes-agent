# evidence-3.2：两清单不一致时以连接明细为准，并分列两个读取时刻

任务原文：`3.2 两清单来源不一致时以连接明细为准并渲染读取时刻（S，依赖 3.1）`

## 一、四条口径对位

| 口径 | 落点 | 读数 |
|---|---|---|
| 1) 不一致时以连接明细为准，界面写明「目录说 X、明细说 Y，以明细为准」，同屏能看到两个来源各自的读数 | `cap-channel-source` 块：`cap-channel-source-authority` 逐字写「两份读数冲突时以连接明细为准…」；同块并列 `cap-channel-source-gateway`（明细侧读数）与 `cap-channel-source-catalog`（目录侧读数）；冲突逐条 `cap-channel-conflict-<id>` | synthetic 腿：`cap-channel-conflict-telegram` = 「目录说 connected，明细未上报连接：以明细为准记「可接入，尚未连接」…」；同屏 `authority=gateway`、`data-conflicts=1` |
| 2) 明细有目录无 ⇒「目录未收录」；目录 connected 明细无 ⇒「明细未上报连接」；两种文案不许合并成「状态未知」 | 前者 `cap-channel-uncataloged-<key>` 打在已连接瓷片上；后者 `cap-channel-conflict-<id>` + 可接入项上的 `data-catalog-state` | synthetic 腿：`cap-channel-notincatalog-slack_probe`（「目录未收录」）与 `cap-channel-conflict-telegram`（「明细未上报连接」）同时在屏；`cap-channel-conflicts` 文本**不含**「状态未知」（探针 `mergedUnknown=false`） |
| 3) 两个来源各自一个时刻：明细取 `updated_at`，目录取本次请求时刻并标注「读取于」不是「生成于」；缺时刻写「上游未提供采集时刻」 | `cap-channel-source-gateway-at` / `cap-channel-source-catalog-at` | live：明细「01/12 05:12」、目录「读取于 01/12 05:12（读取时刻，不是上游生成时刻）」；单测：明细缺 `updated_at` ⇒ 「上游未提供采集时刻」 |
| 4) 机器判据：mock 不一致回包 → 两个来源读数 + 「以明细为准」+ 两个时刻同时在屏；且**无**「状态未知」合并文案 | `capabilities.channels.split.test.tsx` 新增 3 例 + 探针 synthetic 腿 | 单测 3 例全绿；探针 `readout-3-2-conflicts.json` `ok:true / fails:[]` |

## 二、判定权不靠猜：分歧从哪来

两个来源的语义本来就不一样，所以分歧必须显式呈现，不能取平均或取并集：

- `/api/hermes-summary` 的 `gateway.platforms` = **网关实际运行状态**（明细，带 `updated_at`）。
- `/api/messaging/platforms` = **平台目录**（有哪些平台、各自配置态，状态值来自配置而非运行）。

因此冲突时以明细为准，并在界面上把「为什么以它为准」写出来（明细是实际运行态，目录只说明平台存在、理论上可配）。

## 三、代码落点（`web/src/modules/capabilities/ChannelsPane.tsx`）

1. `PlatformSplit` 增两个集合：
   - `catalogConnectedOnly: CatalogRow[]` —— 目录说 `connected`、明细没报（= 明细未上报连接）；
   - `gatewayOnly: Platform[]` —— 明细 connected、目录里没有（= 目录未收录）。
2. 组件内新增 `catalogAt`（目录读取时刻，目录腿 ready 时打一次 `new Date().toISOString()`，**不复用明细的 `updated_at`**）。
3. 新增来源块 `cap-channel-source[data-authority="gateway"][data-conflicts][data-gateway-only]`：authority 句 + 明细时刻 + 目录读取时刻 + 冲突条目 `cap-channel-conflict-<id>`。
4. 已连接瓷片：目录里没有这个平台时加 `cap-channel-uncataloged-<key>`「目录未收录」。
5. 可接入项：目录说 connected 的项加 `data-catalog-state="connected"` 与「明细未上报连接」说明，仍归「可接入，尚未连接」——不与真未配置的平台混为一谈，也不冒充已连接。

## 四、单测与变异

`capabilities.channels.split.test.tsx` 由 4 例扩到 **7 例**，新增 describe「3.2 不一致分支」3 例：

1. 解析：明细多出 `slack_gateway`、目录虚报 `telegram` ⇒ `gatewayOnly` / `catalogConnectedOnly` 各 1。
2. 上屏：`cap-channel-notincatalog-slack_gateway` 含「目录未收录」；`cap-channel-conflict-telegram` 含「目录说 connected，明细未上报连接」与「以明细为准」，且**不含**「状态未知」；来源块三属性正确；两个时刻都在。
3. 明细缺 `updated_at` ⇒ 「上游未提供采集时刻」。

**变异验红**：把 `catalogConnectedOnly = catalog.filter(` 改成 `([] as CatalogRow[]).filter(`（等于回到 3.1 的旧行为）⇒ `2 failed | 5 passed`（解析层与上屏两例红）；反向还原 ⇒ `7 passed`。

## 五、实机读数（`readout-3-2-conflicts.json`，ok:true / fails:[]）

| 腿 | 视口 | 读数 |
|---|---|---|
| live（真读口） | 1440×900 | `authority=gateway`、`conflicts=0`、`gateway-only=0`；明细「01/12 05:12」、目录「读取于 01/12 05:12（读取时刻，不是上游生成时刻）」；可接入 29；`mergedUnknown=false`；doc 1440/1440 |
| synthetic（route 造两种不一致） | 375×812 | `conflicts=1`、`gateway-only=1`；`cap-channel-conflict-telegram` 与 `cap-channel-notincatalog-slack_probe` 同时在；可接入 1；`mergedUnknown=false`；doc 375/375 |

图：`cg-channels-3-2-live.png`（1440 真数据）、`cg-channels-3-2-conflict.png`（375 冲突态）。

## 六、诚实登记

- 现网 `conflicts=0`：本环境的目录与明细目前一致，冲突分支只能靠 synthetic 腿（route 合成 `telegram` 虚报 + `slack_probe` 明细多出）与单测证明，**没有拿真数据伪造冲突**。
- 目录侧没有上游生成时刻字段（`/api/messaging/platforms` 回包无时间戳），因此目录时刻只能记「本次读取时刻」，并在文案里明确「读取时刻，不是上游生成时刻」——这是数据面的限制，不是措辞妥协。
- 明细缺 `updated_at` 时写「上游未提供采集时刻」，不拿页面渲染时间顶替。
- 已连接瓷片上原本还有一个 `platform.connected === null` 的「状态未知」分支（明细没给状态），那是**单一来源缺值**，与本节「两来源冲突」不是一回事；3.2 的「不许合并成状态未知」只约束冲突块，未改动那个分支。

## 七、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **0**。
- `vitest run src/modules/capabilities` → **27 files / 182 passed**。
- `npm run build` → entry **`assets/index-B-cVpoh4.js`**；9122 `/` = 200 且引同一 entry（命中 1）、entry = 200。
- 探针 `readout-3-2-conflicts.json` → `ok:true / fails:[]`。
