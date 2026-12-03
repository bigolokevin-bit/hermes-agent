# 在屏面 vs 死代码面（2026-12-04 01:2x 实测）

用途：本夜有三笔提交（`212414f27f`、`77f0ab3ccf`、`38d0cb19d3`）都在改
`web/src/modules/channels/channels.ts` 的文案，**屏幕上零效果**。原因是该模块未被任何路由挂载。
凡「改文案/改文案测试」的格子，动手前先按本文核对目标文件是否在屏。

## 渠道页（channels）真值表

| 面 | 文件 | 是否挂载 | 证据 |
|---|---|---|---|
| 控制台 `/channels` 路由 | `web/src/pages/ChannelsPage.tsx`（1617 行，上游交互页：WhatsApp/Telegram 扫码接入、env 变量、allowlist、开关） | **是** | `App.tsx:231` `lazy(() => import("@/pages/ChannelsPage"))`；`App.tsx:350` `"/channels": ChannelsPage` |
| 能力面内嵌渠道槽 | `web/src/modules/capabilities/ChannelsPane.tsx`（经 `panes.tsx:11` 转出 `CapChannelsPane`） | **是** | `App.tsx:188-192` `CapChannelsConsolePage` → `App.tsx:1274` `channels: <CapChannelsConsolePage />` |
| V4 只读渠道模块 | `web/src/modules/channels/ChannelsPage.tsx`（440 行，只读「平台接入/数据源」）+ `channels.ts` + `states.tsx` + `useChannelsData.ts` | **否，孤儿** | `grep -rn "modules/channels" web/src`（排除目录自身与 .test）**0 命中**；`App.tsx:186-193` 注释声称该模块「replaces the bare upstream English shell」，但路由实际仍是 `@/pages/ChannelsPage` |

## 由此得出的两条纪律

1. **改前先证明文件在屏**：`grep -rn "<模块路径>" web/src --include=*.ts --include=*.tsx | grep -v '<模块目录>/'`
   命中为空 ⇒ 该模块没有任何路由/页面引用，改它等于改死代码。
2. **只在 bundle 里搜到才算上屏**：重建后 `grep -r "<新文案>" hermes_cli/web_dist/assets/*.js`。
   > 2026-12-04 02:5x 更正：bundle 命中是**必要不充分**。`shell/bridge.ts:192` 的
   > `import.meta.glob` 把每个 `*ModulePage.tsx` 都打成 chunk（如 `AccessModulePage-bzKUgzJb.js`），
   > 但对应路由是重定向、chunk 永不加载。充分条件是**路由可达**。
   > 自动化判据：`node web/scripts/check-orphan-modules.mjs`（棘轮基线
   > `web/scripts/orphan-modules.baseline.json`），真值表见 `orphan-surfaces-20261204.md`。
   2026-12-04 00:5x 本人跑过完整构建（`cd web && node scripts/check-test-helpers.mjs && node ../scripts/build/web.mjs`，exit 0，entry `index-OnfTHSPc.js`），
   `modules/channels` 的全部文案（「网关连接清单」「数据源目录」「只在 Webapp 面挂载」等）**不在产物中**；
   同批 `employee-detail` 的「配置变更提案」文案在产物 `EmployeeDetailModulePage-*.js` 中。⇒ dist 不旧，是模块没被引用。

## 历史文案改动（都是死代码，不代表产品行为）

- `212414f27f`：把 `channels.ts` 的 mcp/gateway 路由注释从幻影 `/agent-api/api/...` 改回真实 dashboard 路由。真实路由确实存在，但**页面不是这个模块**。
- `77f0ab3ccf`（另一夜班车道）：未接入原因改为「surface 策略」。
- `38d0cb19d3`（本人）：未接入原因点名「Webapp 面」，并清掉上一笔遗留的换行注释；测试补三条钉。

结论：这三笔对用户不可见。**不要因为「文案已修」而勾掉任何用户在屏幕上的验收项。**
真正的渠道面文案（`pages/ChannelsPage.tsx`，英文上游壳）尚未汉化，是独立的一格，成本远大于文案替换。

## 能力面四页：在屏的是 `capabilities/panes.tsx`，不是 `modules/<x>/XxxPage`（2026-12-04 04:2x 实测）

`/models` 会 `<Navigate to="/capabilities?tab=models" replace />`（`App.tsx:1360-1366`），
而 `/capabilities?tab=` 四页渲染的是 `@/modules/capabilities/panes.tsx` 转出的四个 pane
（`App.tsx:175-195` 的 `CapSkillsConsolePage` / `CapToolsConsolePage` / `CapModelsConsolePage` /
`CapChannelsConsolePage`）。`modules/capabilities/manifest.ts` 里那三条 `reuse: () => import('../skills/SkillsPage')`
之类**是元数据，从不执行**（`App.tsx:95` 原文：「manifests' reuse loaders stay metadata-only」）。

| 能力页签 | 在屏实现 | 死代码（改它零屏幕效果） |
|---|---|---|
| 技能 | `capabilities/SkillsPane.tsx` | `modules/skills/SkillsPage.tsx` |
| 工具与 MCP | `capabilities/ToolsPane.tsx` | `modules/tools/ToolsPage.tsx` |
| 模型与单价 | `capabilities/ModelsPane.tsx` | `modules/models/ModelsModulePage.tsx` + `modules/models/models.ts` |
| 平台接入 | `capabilities/ChannelsPane.tsx` | `modules/channels/**`（见上节） |

判据（可复跑）：把模块路径塞进 `grep -rn "<路径>" src --include=*.ts --include=*.tsx | grep -v '^src/<模块目录>/'`，
除 `capabilities.stateanchor.test.tsx:250-251`（只 `readFileSync` 读文本当契约锚）与
`manifest.ts` 那条不执行的 `reuse()` 外 **0 命中** ⇒ 无路由可达。

> 2026-12-04 04:2x 本人踩过一次：把 `ModelsModulePage` 的目录读口从 404 的
> `/agent-api/api/models` 换成 `/api/model/options`，单文件测试 + tsc + 全量 vitest + build 全绿、
> 375 腿 PASS，**屏幕零变化**——在屏的 `ModelsPane.tsx` 早在 2026-11-26 就读
> `/api/model/options` 了。改动已回退。⇒ 动手前先跑上表判据，再跑门禁。

## 读数红 ≠ 产品红：dashboard「Restart required」守卫

`/api/model/*` 与 `/api/model/options` 在上游进程落后于磁盘代码时返回 **503 `Restart required: ...`**
（`hermes_cli/web_routers/models.py:154,395`）。此时能力面「可用模型 / 当前单价」两张卡显示
「这次没能读取这项数据，请稍后重试。请求编号 上游未提供」——**重试永远无效**，因为要重启进程：

```bash
launchctl kickstart -k gui/$UID/cn.seakoi.hermes-dashboard
```

本仓每有新提交，守卫就会再次触发（开发期常态）。2026-12-04 04:1x 实测：重启前
`/models` 页 211→4 行、两张卡读失败；重启后 211 行、价目真值（`openai/gpt-6-sol $1.60 / $8.00 USD 上游价目表`）、
0 条 4xx/5xx 请求。⇒ 看到这两张卡红，先查进程 commit 与 `git rev-parse HEAD` 是否一致，别当产品缺陷。

## 其它已核实的孤儿/死配置（本夜顺带排除）

- `web/src` 对 `/api/audio/*`（13 个上游端点，含 transcribe/speak/voice-config）**0 消费** ⇒ 反代白名单不缺，是死配置，不补。
- `ui-preferences`：前端 0 消费，同上。

## 2026-12-04 处置：`modules/channels/**` 已删（孤儿 8 → 7）

- 删除 6 文件：`ChannelsPage.tsx`、`ChannelsPage.test.tsx`、`channels.ts`、
  `channels.test.ts`、`states.tsx`、`useChannelsData.ts`。
- 依据：模块外 import 0 命中（`grep -rn "modules/channels" web/src` 只命中 `App.tsx` 注释），
  `/channels` 挂的是 `@/pages/ChannelsPage`，能力面 channels 页签挂
  `capabilities/ChannelsPane.tsx` ⇒ 三处都不指向它。
- 同步：`scripts/orphan-modules.baseline.json` 删 channels 条目（否则闸报陈旧豁免）；
  `App.tsx` 那段 R11 注释改写为「该 V4 只读体已作为死代码删除」，避免后人照着注释去改一个
  不存在的页面。闸读数 32 表面 / 7 孤儿 / 冻结 7 一致。
- 未删的三个（models / skills / tools）不是「懒得删」：`modules/models/fetchJson.ts` 是共享
  严格读器（被 metrics/sessions/knowledge/tenant 等源码 import，且约 130 个测试
  `vi.mock("@/modules/models/fetchJson")`）；`modules/skills/skills.ts`、`modules/tools/tools.ts`
  是 `capabilities/counts.tsx` 的 `SKILLS_GAP` / `TOOLS_GAP` 常量来源 ⇒ 删除这些目录必须改
  `capabilities/**`，属跨写域，单独裁定。
