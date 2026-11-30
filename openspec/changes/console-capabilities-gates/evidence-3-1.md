# evidence-3.1：已连接清单与可接入渠道清单集合互斥

任务原文：`3.1 已连接清单与可接入渠道清单做集合互斥：以连接明细扣除目录，飞书只出现在已连接侧（S，依赖：无）`

## 一、两个数据源（分开写清来处，不合并成一个「平台列表」再猜状态）

| 清单 | 读口 | 回包形状（2026-12-01 现查） | 用途 |
|---|---|---|---|
| 已连接 | `GET /api/hermes-summary` → `gateway.platforms`（对象，键为平台代号） | `{feishu:{state:"connected",needs_attention:false}, api_server:{state:"connected",…}}` + `gateway.updated_at` | 只认 `state==="connected"`（另识别 `ok`/`running`）为已连接；`state` 原文进证据字段 |
| 可接入 | `GET /api/messaging/platforms` → `platforms[]` | 每项 `{id,name,description,docs_url,enabled,…}`；实测 31 项，其中 2 项 `state` 为 connected、29 项为 disabled | 目录全集；用 it 扣除已连接键后为可接入 |

两份回包字段名不同（`platforms` 对象 vs `platforms` 数组，`state` 都在项内但含义不同源），所以在代码里**两个读口分开解析**（`parseGateway` / `parseCatalog`），只在渲染前做一次集合运算 `splitPlatforms(gateway, catalog)`。

## 二、集合互斥规则（`splitPlatforms`）

1. `connected` = 连接明细里 `connected===true` 的行（飞书、API 服务）。
2. `connectable` = 目录里**不在** connected 键集合中的项，且状态值在已知集合内（`connected/disconnected/disabled/error/needs_auth/not_configured/unconfigured/pending/stopped/idle`）。
3. `unknownState` = 目录里状态值不在已知集合的项，单列「上游返回了未识别的状态：<原值>」，**不归到任何一边**。
4. 目录说 `connected` 但连接明细没报的项 → 记入 `connectable`（以连接明细为准），并保留原文 `connected` 作为 `data-state`，不静默当成已连接（3.2 的口径在此已预先满足）。

## 三、已连接侧的三个证据字段（缺一写「上游未提供 X」）

每张瓷片：`cap-channel-name` 平台名 + `cap-channel-state-<key>`「上游状态 <state 原文>」+ `cap-channel-at-<key>`「采集时刻 <gateway.updated_at 北京时间到分钟>」。

- `state` 原文缺失 → 「上游未提供状态值」；
- `updated_at` 缺失 → 采集时刻落 `—`（`beijingMinute(null)`），不拿页面时钟顶替。

## 四、实机读数（`readout-3-1-channels.json`，`ok:true / fails:[]`）

两档（1440×900 / 375×812）真登录态 + 9122 现网产物：

| 项 | 1440×900 | 375×812 |
|---|---|---|
| 已连接 | `api_server`「上游状态 connected」/「采集时刻 01/12 05:04」；`feishu` 同值 | 同 |
| 可接入 | **29 项**（全部 `disabled`：telegram / discord / slack / mattermost / matrix / whatsapp / signal / bluebubbles / email / sms / dingtalk / google_chat / wecom / wecom_callback / weixin / qqbot / webhook / a2a / buzz / photon / irc / line / msgraph_webhook / teams / ntfy / raft / relay / simplex / whatsapp_cloud） | 同 |
| 可接入计数 | 「29 个可接入」 | 同 |
| 未识别状态 | 0 项（本环境没有不认识的值） | 同 |
| 两清单重叠 | **0**（飞书只出现在已连接侧） | **0** |
| 页面宽 | `docScrollWidth 1440 == innerWidth 1440` | `375 == 375` |
| 视口外元素 | 0 | 0 |

目录 31 项 = 2 已连接 + 29 可接入 ⇒ 互斥在真实数据上成立（对应任务原文「飞书只出现在已连接侧」）。

页头读数仍为「平台 2 · 已连接 2」（网关侧读数），与目录 31 项不是同一口径，两者在各自卡里标注来源，不合并成一个数字。

## 五、单测（`capabilities.channels.split.test.tsx`，4 例）

1. 解析层：连接明细扣除目录 —— connected=[feishu, api_server]、connectable=[telegram]、unknownState=[quantum]；并断言可接入侧不含已连接键。
2. 目录说 connected 而明细未报 → 以明细为准记可接入。
3. 上屏：瓷片带「上游状态 connected」与「采集时刻」；可接入项写「可接入，尚未连接」且 `data-state=disabled`；`cap-channel-connectable-feishu` 为 null（互斥）；未识别状态单列且不在可接入侧。
4. 目录读口 404 → 只出已连接侧，`cap-channel-connectable-gap` 写缺读口，不出现可接入计数。

## 六、诚实登记

- 「可接入」在本环境是目录里的 29 个 `disabled` 平台：**它们是目录条目，不是本环境的配置**；页面写「可接入，尚未连接」而不是「不可用」，也不把它们算进已连接数。
- 未识别状态分支现网无真样本（31 项全是 `disabled`/`connected`），只由单测覆盖。
- 已连接侧的采集时刻取网关 `updated_at`（网关状态刷新时刻），不是本页请求时刻；两者含义不同，页面上不写「数据截至」以免混淆。
- 未新增读口：`/api/messaging/platforms` 早已由 `web/src/lib/api.ts:1068` 消费，本次只是把它接进本卡。

## 七、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **0**；`-p tsconfig.json` → 0。
- `npx vitest run src/modules/capabilities` → **179 passed（含新档 4 例）**。
- `npm run build` → entry **`assets/index-DbftvMLK.js`**；9122 `/` = 200 且引同一 entry、entry = 200。
- 探针 `_probe-3-1-channels.mjs` 两档 `ok:true / fails:[]`；四张图：`cg-channels-1440x900.png` / `cg-channels-375x812.png`（主图）、`cg-channels-1440x900-connectable.png` / `cg-channels-375x812-connectable.png`（滚到可接入卡再拍，补折叠线以下）。

## 八、视觉复核（@observer，两张主图 + 两张补图）

| 问项 | 结论 | 处置 |
|---|---|---|
| A 已连接瓷片三件证据完整 | 通过（两档）：平台名 + 「上游状态 connected」+「采集时刻 01/12 05:04」齐全，值右对齐等宽，无截断/重叠 | 无改动 |
| B 1440 可接入卡标签与状态排版 | 通过：头部「29 个可接入」，来源句整行不折，7 行可见项文字完整、状态值右对齐 | 无改动 |
| C 375 无裁切/重叠/挤压 | 通过：顶部标签行与说明单行排下，表头五列完整，无右缘裁字 | 无改动 |
| D 其他排版 | 三条轻微观察，见下 | 两条记录不改、一条裁定为有意行为 |

三条观察与处置：

1. **375 两处折行孤字**（「…不返回任何明 / 文」、「…本表没有可填真读 / 数的行。」）：中文按字断行合规，属排版毛刺而非裁切。**不改**——要彻底消除只能缩字号或改文案长度，前者违反「不缩字号硬塞」，后者会削掉说明信息。
2. **375 表头收起「限流 / 分钟」列**：这是 `panes.css` 的 `@media (max-width: 560px) { .cap-sm-hide { display: none } }` **有意收列**（该列在 1440 是次要列），且该列本来就无读口——整列单元格都是「未接入」，同时「数据可用性」里已单列声明「列「限流 / 分钟」」。**裁定：非缺陷**，收掉不丢任何可读数据，声明仍在。
3. **1440 可接入行小标签左缘参差**（标签跟随平台名宽度、未对齐成一列）：观感项，不影响可读性。**记录不改**——对齐需给标签列设固定宽，窄屏会挤掉状态值。

补图（为「375 折叠线以下的区无法判」补证）：探针滚动到 `cap-channel-connectable` 后再拍一张，两档各一张 `cg-channels-<vp>-connectable.png`，并记录容器盒与内部可滚元素：

| 视口 | 容器 left/right/width | 最后一个子元素右缘 | innerWidth | 内部可滚元素 |
|---|---|---|---|---|
| 1440×900 | 246 / 1392 / 1146 | 1392 | 1440 | 无 |
| 375×812 | 26 / 349 / 323 | 349 | 375 | 无 |

⇒ 375 的可接入列表在视口内、无需内部横滚（没有超宽容器），与主图的「docScrollWidth 375 == innerWidth 375」互为印证。
