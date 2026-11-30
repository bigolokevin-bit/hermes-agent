# evidence-2.3：三处 kv 占位清零，换「未接入 + 原因 + 需要什么」声明

任务原文：`2.3 删除三块现有的 kv 占位呈现，补「未接入 + 原因」文案（S，依赖 2.1、2.2）`

## 一、四条口径对位

| 口径 | 落点 | 读数 |
|---|---|---|
| 1) 不是删，是换：点名叫哪个读口（路径原文）与什么形状的字段，禁「暂未支持」 | `ConfigGaps.tsx` 的三块声明各带 `set5-gap-port-<id>`（路径原文）与 `set5-gap-needs-<id>`（字段形状） | 密钥库 → `/api/config` 的 `providers[]` 逐 provider 需 `key_alg` / `key_created_at`；`/api/providers`、`/api/credentials` 实测 404。轮换 → 需 `last_rotated_at` / `rotation_period_days`（或轮换事件流）。快照清单 → `checkpoints.snapshots[]`，每项 `id` / `created_at` / `size_mb` |
| 2) 三态分清：段在但空 → 真零写「无」；没段/404 → 未接入；请求失败 → 写原因 | 每块 `data-state` ∈ `missing` / `zero` / `provided` / `failed`，文案分陈 | 本环境 `providers: {}` ⇒ 密钥库与轮换 `zero`（「本环境没有配置任何 provider（真 0）」）；`checkpoints` 段在但无 `snapshots` ⇒ 快照清单 `missing`（「里面没有 snapshots 数组」）。两者不共用一句话，块内各有一句差异说明 |
| 3) 可证伪回归：mock 带真实字段的回包 → 声明消失并出真数据 | 解析层 `keystoreGap` / `rotationGap` / `snapshotGap` 按字段存在性判定；`provided` 时渲染 `set5-gap-rows-*`，**不渲染** port/needs 两行 | 用例：`providers.deepseek{key_alg,last_rotated_at}` + `checkpoints.snapshots[{id,created_at,size_mb}]` ⇒ 三块 `provided`、`set5-gap-port-rotation` / `set5-gap-needs-rotation` 为 null、真值行含 `AES-256` / `2026-11-20` / `12.5 MB` |
| 4) evidence 统计：删多少 kv 行、新增多少声明、三块各缺哪个读口、页面高度变化 | 见二～四节 | 删 **8** 行 kv（密钥库 4 + 检查点 4），新增 **3** 块声明；页高见第四节 |

## 二、删了什么、加了什么

删（`settings.ts` 两个块的 `fields` 置空，`SettingsPage.test.tsx` 相应改为「这两块 0 行」断言）：

- 密钥库：`key-providers`（已配置供应商）、`key-store`（密钥库 · AES-256 加密存储）、`key-last`（最近轮换）、`key-cycle`（轮换周期 · 建议 90 天）
- 检查点：`cp-keep`（保留数量）、`cp-auto`（自动检查点）、`cp-last`（最近检查点）、`cp-size`（占用容量）

加（`ConfigGaps.tsx`，`ConfigGapNotes scope="keys" | "checkpoints"`）：

| 块 | testid | 本环境状态 | 缺的读口 |
|---|---|---|---|
| 密钥库 | `set5-gap-keystore` | `zero`（无 provider，真 0） | 逐 provider 的 `key_alg` / `key_created_at`（`/api/config.providers[]` 内无此字段；`/api/providers`、`/api/credentials` 404） |
| 最近轮换 | `set5-gap-rotation` | `zero`（同上） | 逐 provider 的 `last_rotated_at` / `rotation_period_days`，或轮换事件流 |
| 检查点快照清单 | `set5-gap-snapshots` | `missing`（`checkpoints` 段在、无 `snapshots` 数组） | `checkpoints.snapshots[]`，每项 `id` / `created_at` / `size_mb` |

原 2.2 的 `RotationNote`（静态声明）被 `set5-gap-rotation` 取代：旧实现固定写「上游没有轮换记录读口」，旧实现无法被事实推翻；新实现按字段存在性判定，回包一带字段就让位。

「不放永远空的表」这条纪律保留：三块在 `missing` / `zero` / `failed` 三态下**零 table**（用例断言 `container.querySelector("table")` 为 null，断言范围是 gaps 容器）。

## 三、单测与自验

- `ConfigGaps.test.tsx`（7 例）：解析层 3 例（`{}` 真零 / 字段出现判 provided / 段缺失判 missing）＋ 上屏 4 例（真零两块+零表 / 快照 missing 与空数组 zero 分陈 / 字段出现声明让位出真值 / 请求失败写原因且不出真值行）。
- 现有 `SettingsPage.test.tsx`：「每块 2–5 行」的页面级不变量对 `set5-card-keys` / `set5-card-checkpoints` 改为「0 行」（并保留其余块 2–5 行），避免把「删了占位行」当成回归。
- `ConfigTables.test.tsx`：删掉 `RotationNote` 那条用例（组件已移除）。
- 读数：`npx tsc --noEmit -p tsconfig.app.json` → **0**；`vitest run src/modules/settings` → **4 files / 22 passed**。

## 四、页面高度变化（真两代对照，同脚本同视口）

方法：`_probe-2-3-heights.mjs` 同一份读数脚本打两代产物——现役（9122，entry `assets/index-pie9cg45.js`）与「2.3 之前」的 `77f7eecc80` 单独出包（`git worktree` + `vite build --outDir` 到临时目录 + 自写静态服 19082，`/agent-api/*` 剥前缀转 8092）。用完 `pkill` + `git worktree remove --force`（已核 `worktree list | grep -c cg-old` = 0）、删临时 dist，**未触碰 `hermes_cli/web_dist`**。

| 视口 | 读数 | 2.3 之前 | 现役 | 变化 |
|---|---|---|---|---|
| 1440×900 | 页面 `documentElement.scrollHeight` | 900 | 900 | 0（外壳 `h-dvh` 锁页，真滚动在内层） |
| 1440×900 | 内层滚动容器 scrollHeight | 5072 | 5240 | +168 |
| 1440×900 | `.set5-fields` kv 行数 | 54 | 46 | −8 |
| 1440×900 | 密钥库卡高 | 517 | 498 | −19 |
| 1440×900 | 检查点卡高 | 412 | 599 | +187 |
| 375×812 | 内层滚动容器 scrollHeight | 6570 | 6529 | −41 |
| 375×812 | kv 行数 | 54 | 46 | −8 |
| 375×812 | 密钥库卡高 | 725 | 581 | −144 |
| 375×812 | 检查点卡高 | 526 | 631 | +105 |

两档 `documentElement.scrollWidth == innerWidth`（1440/1440、375/375），无横向溢出。
说明：页高变化不是单一方向——删 8 行 kv 让密钥库卡变矮，但块级声明带「需要的读口 + 需要什么」两行说明，检查点卡因此变高；净变化 1440 +168、375 −41，属「用可核对的说明替换无信息的占位行」的代价，不写成规格阈值。

## 五、诚实登记

- 「密钥库」与「最近轮换」在本环境都是 **`zero`**（`providers: {}`），不是 `missing`：上游确实没有这两个字段，但当前没有 provider 对象，声明里同时写清「真 0」与「接入时要哪两个字段」，两块都不写「无」了事。
- `provided` 分支现网无真样本（本环境没有任何 provider，也没有 snapshots），只由单测的 mock 回包覆盖；这是「可证伪」的证明方式，不伪造真机读数。
- 声明里点名的路径是**实测过的**：`/api/providers`、`/api/credentials` 均 404（2.1 勘查已记）；`/api/config` 的 `providers` / `checkpoints` 两段形状来自 2.1 / 2.2 现查回包。
- 本拍未新增读口：声明所用的唯一请求是 `/api/config`，与 2.1 / 2.2 同源。

## 六、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **0**；`-p tsconfig.json` → 0（空跑）。
- `vitest run src/modules/settings` → **4 files / 22 passed**。
- `npm run build` → `hermes_cli/web_dist/index.html`，entry **`assets/index-pie9cg45.js`**；9122 `/` = 200 且引同一 entry、entry = 200。
- 页高探针：现役 `readout-2-3-heights-current.json`、旧包 `readout-2-3-heights-old.json`，均两档、均记录卡片级行数/高度。


## 七、6.4 复核修正（2026-12-02）

`ConfigGaps.tsx` 的读口常量原为 `/agent-api/api/config`（BFF 无此路由 ⇒ 404），导致三块声明在实机上一律落
`failed`，与同页 Provider 表 / 检查点表的 `ready` 自相矛盾。已改为 `/api/config`；修后实机三块为
`keystore=zero` / `rotation=zero` / `snapshots=missing`。详见 `evidence-6.md` 第五节。
