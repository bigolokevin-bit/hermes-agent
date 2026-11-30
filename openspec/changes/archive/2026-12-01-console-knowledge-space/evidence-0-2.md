# 证据 0.2 — 与「检索诊断归口」待拍板项划界

日期：2026-11-30　任务：`0.2 与「检索诊断归口」待拍板项（PARITY §六 #4）划清边界：本 change 不动检索面板，拍板结果另立 delta`

本文件不裁定归口，只把「谁在什么时候可以动它」写死，防止本 change 在施工中顺手搬家。

## 一、待拍板项原文（两处出处）

- `docs/_artifacts/parity/PARITY-20261130.md` §六 表第 4 行：**「knowledge 检索诊断归口｜归 evidence / 归 knowledge」**；同文件 :43 行：「knowledge 读口契约｜检索诊断归 evidence 还是 knowledge，两处都像｜**定一处，另一处删**」。
- `docs/_artifacts/parity/AUDIT-identity-knowledge.md:16`：检索面板 `/knowledge?tab=retrieval`（深链落 `tab=spaces&panel=retrieval`）被作为独立面板挂在「知识空间」外层 tab 下，**与骨架 TAB_ALIAS 冲突**（骨架把检索诊断归 evidence tab 内），定级 **P1**，处置建议「随知识空间行一并改写承接映射」。

## 二、实现现状（本拍现查，不是拍板结论）

| 事实 | 位置 / 读数 |
|---|---|
| 页内分组为四项 `spaces / ingest / retrieval / evidence` | `KnowledgeModulePage.tsx` `TAB_ORDER`，按钮 testid `knw5-tab-<key>`（:4443） |
| retrieval 分组渲染 `SearchSurface` + `RecordsSurface` | `KnowledgeModulePage.tsx:4557-4560` |
| 外壳兼容行把 `?tab=retrieval` 落到知识空间内层 | `shell/routes.ts:264`：`#/knowledge?tab=retrieval` → `#/knowledge?tab=spaces&panel=retrieval` |
| 别名表同样落在知识模块 | `shell/routes.ts:367`：`TAB_ALIAS.knowledge = { scope:'spaces', ingest:'sources', retrieval:'spaces', citations:'spaces' }` |
| 已有回归断言钉住「检索落在 knowledge，不落 evidence」 | `shell/console.test.tsx:175`「P0 n1 ②: ?tab=retrieval resolves onto the knowledge module tab, not evidence」 |

结论：**现实现事实上把检索诊断归在 knowledge**，但这是施工既成（P0 n1 修复时定的），不是 §六 #4 的拍板结论；骨架旁证相反（归 evidence），故该项**仍属待拍板**。本 change 既不为此背书、也不推翻。

## 三、本 change 的边界：三不

1. **不搬家**：不改 retrieval 分组的挂载位置、可见性与标签（`knw5-tab-retrieval` 保持原样）；不把检索块移进 evidence 页。
2. **不改路由**：不动 `shell/routes.ts:264` 兼容行、不动 `TAB_ALIAS.knowledge.retrieval`、不动 `console.test.tsx` / `routeContract.test.ts` 中相关断言。
3. **不下判**：不把「检索诊断归 knowledge（或 evidence）」写进本 change 的任何 Requirement / Scenario；proposal 的「不改什么」与 design 的「已知边界」保持原文。

## 四、越界判据（可机器核，供 3.x / 归档前自检）

本 change 的提交若出现下列任一，即视为越界，必须拆出另立 delta：

- diff 触及 `web/src/shell/routes.ts`、`web/src/shell/console.test.tsx`、`web/src/shell/routeContract.test.ts`；
- diff 触及 `KnowledgeModulePage.tsx` 中 `panel="retrieval"`、`commitQuery`、`knw5-tab-retrieval` 相关行；
- 新增/删除/改名 `TAB_ORDER` 中的 `retrieval` 项。

## 五、对 1.1（四块常驻块位）的接口约束

- 四块（空间 / 库明细 / 权限边界 / 记忆条目）落在 **spaces 分组内**的块位容器里；`TAB_ORDER` 仍为四项，不借机增删分组。
- 若块位容器与外层分组结构冲突，优先**新增容器**，不动现有 tab 顺序与检索分组 DOM。

## 六、拍板后的移交

- 建议另立 delta：`console-knowledge-retrieval-home`，范围＝tab 承接映射 + 深链兼容 + 相关回归断言迁移；**本 change 归档前不预建**。
- 三种拍板结果（归 evidence / 归 knowledge / 拆两处）的具体改动清单由该 delta 承担，本 change 只保证「拍板前无人动它」。

## 七、自验

- 本拍零源码改动：只新增本文件与 tasks.md 勾选。
- `cd web && npx tsc --noEmit -p tsconfig.app.json` → **exit 0**；未 `npm run build`，9122 仍引 `assets/index-PdblU5Dq.js`（`/` 200）。
