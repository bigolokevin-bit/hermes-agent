# evidence-5.3：服务器行可展开工具清单

任务原文：`5.3 服务器行可展开工具清单形制落地（当前 0 服务器，先交付展开态与真零口径）`

## 一、四条口径对位

| 口径 | 落点 | 读数 |
|---|---|---|
| 1) 展开只读已有 payload，不临时额外请求；字段缺失写「上游未在此接口返回工具清单」并点名读口，不编「加载中」或空清单 | `ToolsPane.tsx` 的展开子行 `cap-server-tools-<key>` 四支渲染，全部来自 `parseServers` 已解析的本行 `tools`；`absent` 支写「未接入：上游未在此接口返回工具清单。接展开需要 /api/mcp/servers 的 tools 字段，或一份单独的服务器工具清单读口。」 | 单测断言展开前后 `calls.length` 不变（零请求）；探针三腿 `writes 0`；`absent` 支无「加载中」字样、无空表 |
| 2) 工具名逐字来自回包，描述缺失写「上游未提供描述」，不拿名称回填 | `cap-server-tool-<key>-<i>` 内含 `-name-` / `-desc-`；`description` 取 `description|desc`，缺失留 null 并上屏「上游未提供描述」 | three 腿三行名称逐字 `search_pages` / `read_page` / `append_block`；缺描述两行显示「上游未提供描述」 |
| 3) `tools: []` ⇒ 真 0；无 `tools` 字段 ⇒ 未接入；两者不互换 | `ToolListMode = listed \| empty \| all \| absent`；`empty` → 「这个服务器没有注册任何工具（真 0）。」；`all`（`tools: null`）→ 「该服务器未限制工具：回包里 tools 为 null，表示全部工具对它可用。」；`absent` → 未接入句 | empty 腿只出现真 0 句、无未接入/未限制句；absent 腿反向；`all` 由单测覆盖（`tools: null`） |
| 4) 三条判据同存，旧代码红、新代码绿 | `capabilities.server-tools.test.tsx` 第①②④例分别锁三形状 | 变异（`toolMode` 恒非数组）⇒ **2 failed / 3 passed**；还原 ⇒ **5 passed** |

## 二、四种形状（上游回包 → 屏上）

| `tools` 形状 | 模式 | 屏上 |
|---|---|---|
| 非空数组 | `listed` | 展开后逐行：名称（回包原值）+ 描述（缺失「上游未提供描述」） |
| 空数组 `[]` | `empty` | 「这个服务器没有注册任何工具（真 0）。」 |
| `null`（字段在、值为 null） | `all` | 「该服务器未限制工具：回包里 tools 为 null，表示全部工具对它可用。」 |
| 字段不存在 | `absent` | 「未接入：上游未在此接口返回工具清单。接展开需要 /api/mcp/servers 的 tools 字段，或一份单独的服务器工具清单读口。」 |

依据：`_mcp_server_summary`（`hermes_cli/web_server_mcp.py:84`）的 `tools` 是「启用的工具名列表或 null（= 不限制）」，不是单个对象；`absent` 只在上游改形状时才可能出现，属于防御分支。

## 三、落地与 testid

- 操作格：`cap-server-toggle-<key>`（`aria-expanded` / `aria-controls="cap-server-tools-<key>"`，文案「展开工具 / 收起工具」）与 5.2 的 `cap-server-remove-<key>` 并排。
- 展开子行：`cap-server-tools-<key>`（`colSpan={serverCols}`）；`listed` 内 `cap-server-tool-list-<key>` + `cap-server-tool-<key>-<i>`（`-name-` / `-desc-`）；其余三支各一个 testid（`-empty-` / `-all-` / `-absent-`）。
- 0 服务器空态：`cap-server-tools-none`「没有服务器，就没有可展开的工具清单。」（在原有真零句之下，不改原句）。
- 展开状态只存在组件内 `expandedServers: Record<string, boolean>`，不写 URL、不发请求。

## 四、单测与变异

`web/src/modules/capabilities/capabilities.server-tools.test.tsx`（5 例，`// @vitest-environment jsdom`）：

1. 三工具：点开 `cap-server-toggle-<key>` 后 `aria-expanded=true`、三行名称逐字、缺描述两行写「上游未提供描述」、`calls.length` 前后一致；
2. `tools: []`：`cap-server-tools-empty-<key>` 在、「未接入」「未限制」两串不在；
3. `tools: null`：`cap-server-tools-all-<key>` 在，不是真 0 也不是未接入；
4. 无 `tools` 字段：`cap-server-tools-absent-<key>` 在且点名 `/api/mcp/servers`，无空清单；
5. `{servers:[]}` 真零：`cap-server-tools-none` 在，且没有任何 toggle（无行可展开）。

变异验红：`toolMode` 判定的数组分支临时短路为 `false`（等价「都当没字段」）⇒ **2 failed / 3 passed**；`cp /tmp/tp53-bak.tsx` 还原 ⇒ **5 passed**。

## 五、实机读数（`readout-5-3-server-tools.json`，`ok:true / fails:[]`）

探针 `docs/_artifacts/capabilities-gates/_probe-5-3-server-tools.mjs`（1440×900 + storageState，四腿各点开首行 toggle）：

| 腿 | 看到的 | 备注 |
|---|---|---|
| live（真读口） | `rows 0`、`toggles 0`、`cap-server-tools-none` = 「没有服务器，就没有可展开的工具清单。」、写请求 0、`docScrollWidth 1440 == innerWidth` | 现网 `{servers:[]}` 真零 |
| synthetic 三工具 | `cap-server-toggle-notion-mcp` `aria-expanded=true`；三行 `search_pages` / `read_page` / `append_block`；缺描述两行「上游未提供描述」 | 名称逐字来自合成回包 |
| synthetic `tools: []` | `cap-server-tools-empty-*` 真 0 句；无未接入/未限制 | |
| synthetic 无 `tools` 字段 | `cap-server-tools-absent-*` 未接入句 + 点名读口 | |

图：`cg-server-tools-live.png`、`cg-server-tools-three.png`、`cg-server-tools-empty.png`、`cg-server-tools-absent.png`。

## 六、诚实登记

- 现网 0 服务器，所以「展开态」在真机上没有样本：三种展开形状全部由 `page.route` 合成回包 + 单测覆盖，不伪造真机读数。
- 工具描述字段名 `description|desc` 是**候选名**（上游 `_mcp_server_summary` 的 `tools` 只有名字），真实描述字段是否存在未验证；因此在真机上一旦有服务器且回包只给名字，屏上会逐行显示「上游未提供描述」——这是如实呈现，不是缺陷。
- 展开零请求：三腿 `writes 0`，单测以 `calls.length` 不变钉住。

## 七、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **0**。
- `vitest run src/modules/capabilities` → **202 passed**（5.2 时 197 + 新 5）。
- `npm run build` → entry **`assets/index-DTS4W8Tt.js`**；9122 `/` = 200、页面引用命中 1、entry = 200。
- 探针 `readout-5-3-server-tools.json` → `ok:true / fails:[]`。
