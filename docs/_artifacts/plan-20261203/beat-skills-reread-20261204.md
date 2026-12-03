# 拍：提案批准后连技能台账一起重读（2026-12-04 02:0x）

## 发现的假读数
`web/src/modules/capabilities/SkillsPane.tsx`（能力槽·技能页）里，批准一条技能提案后只调 `reloadProposals()`。
批准落地的是「员工可用技能」，而页面上的技能台账（状态列、`已发布 N 个` 计数）不重读，停在旧读数；
结果行文案却写着「随后按服务端重读一次列表，状态以后端为准」——文案承诺的重读只发生了一半。

## 改动
- `SkillsPane.tsx`：`if (outcome.ok)` 分支同时 `reloadProposals()` + `reloadSkills()`；结果行文案改为
  「随后按服务端重读提案台账与技能台账，状态以后端为准」。
- `capabilities.proposals.actions.test.tsx`：批准成功用例补 `skillReads()` 前后对比断言。

## 牙齿（反向注入自检）
删掉 `reloadSkills();` 后重跑该用例：
`AssertionError: expected 1 to be greater than 1` → `Tests 1 failed | 3 passed`；文件随即还原（`grep -c reloadSkills` = 1）。

## 门禁读数
- `npx tsc --noEmit -p tsconfig.app.json` → exit 0（本次改动时；02:1x 起 `workflows.ts:509 TS2304 csrfWriteHeaders` 属另一车道在飞）。
- `npx vitest run src/modules/capabilities` → 4 failed files / 8 failed tests。
  对同一命令在 HEAD（`git stash` 我这 2 个文件）复跑：**4 failed files / 8 failed tests，完全同形** ⇒ 新红 0。
  红的族是 R140/R215/R216/R223 三值同源与筛选持久化，属既有基线，不是本次改动。
- `node web/scripts/lint-fake-success.mjs` → `violations: []`, `ok: true`。

## 提交与回读
- `d930d90fa6bac265daef2dc9bf4bd849607ae75c`（`lane/hermes-console`）
- `git ls-remote origin refs/heads/lane/hermes-console` → `d930d90fa6…` 一致。

## 上屏状态：已上屏（02:1x）
构建过程：另一车道在飞的 `workflows.ts`/`WorkflowsModulePage.tsx` 一度让 typecheck 红（TS2304 `csrfWriteHeaders`、TS6133），
首次 `scripts/build/web.mjs` 被自带的 freshness 闸拒收 —— `Build inputs changed during compilation; retry the build`。
等其文件 md5 稳定后重跑：`node scripts/check-test-helpers.mjs && node scripts/build/web.mjs` → **exit 0**。

读数：
- 换代前 dist/9122 都是 `index-CCAGvfGR.js`；换代后 `grep index.html` 与 `curl 9122/` 同为 `index-BvfArrGc.js`（所引一致）。
- 产物命中「重读提案台账与技能台账」1 处；旧文案「随后按服务端重读一次列表」0 处。

注意：这次构建同时把另一车道**未提交**的 workflows 上线/下线写动作带上了 9122（产物内 `上线` 1 处 / `下线` 8 处）。
其代码 typecheck 通过、带 `workflows.write.test.tsx`，但截至本拍仍未提交——上屏先于提交，记录在案。
