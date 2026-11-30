# 4.1 规格校验与证据索引

日期：2026-12-01 ｜ 任务：`4.1 openspec validate --strict console-knowledge-space 通过，evidence 目录补齐命令与读数（S）`

## 一、规格校验（本次实跑）

```
cd /Users/kevin_studio/Projects/forks/hermes-agent
openspec validate --strict console-knowledge-space
```

读数：`Change 'console-knowledge-space' is valid`，**exit 0**。
（对照：`openspec validate --all` 在上一 change 归档时 15 passed / 0 failed；本 change 未归档前用 --strict 只校本变更。）

## 二、证据索引（每条任务的证据文件与关键读数）

| 任务 | 证据文件 | 关键读数 |
|---|---|---|
| 0.1 四读口契约 | `evidence-0-1.md` | 契约落 `docs/contracts/knowledge-space-read-ports.md`；`/api/knowledge/spaces` 404 `knowledge.not_wired`、`/api/documents` 404 `documents.read_not_wired`、`grants`/`memory` 404 `console.unknown_route`；7860 `/api/v1/knowledge` = 401 ⇒ 上游在跑但 BFF 未带登录态 |
| 0.2 检索诊断归口边界 | `evidence-0-2.md` | 三不（不搬家/不改路由/不下判）+ 越界判据（`shell/routes.ts:264`、`TAB_ALIAS.knowledge.retrieval`、`panel="retrieval"`）；拍板后另立 delta |
| 1.1 四块常驻块位 | `evidence-1-1.md` | 四块 `knw5-block-{spaces,docs,grants,memory}`、`data-block-count=4`；状态取 `useKnwSources()` 台账（块位零自请求） |
| 1.2 三态文案 | `evidence-1-2.md` | 已接入/真空集/缺读口/故障（+ 需重新登录）互不冒充；`countRowsOf` 读不出返 null 不当 0；故障重试 `knw5-block-retry-<key>` 点击才请求 |
| 2.1 空间瓦片 | `evidence-2-1.md` | 名/库数/条目数/索引状态 + 与库明细同源核对 `data-check=match|diff|unknown` |
| 2.2 库明细 | `evidence-2-2.md` | 按空间归组、五列（名称/来源类型/条目数/索引状态/最近更新）；空库 `knw5-lib-empty-<id>` 与读失败 `data-state=error` 分陈；条目数缺写「—」不拿 size 顶 |
| 2.3 权限边界 | `evidence-2-3.md` | 四列表格 `data-auth=unwired`、每空间三列「未接入」；无授权路由时不写默认放行 |
| 2.4 记忆条目 | `evidence-2-4.md` | 四列表头 + 按空间 chips（`aria-pressed`）+ 表体仅 1 行「未接入」+ 计数不拿零顶 |
| 3.1 两档截图 | `evidence-3-1.md` | `readout-3-1-shots.json` `ok:true`；四块两档齐、页面 1440=1440 / 375=375；库明细容器 `scrollW 420 > clientW 251/295`，滚动腿 0→169 / 0→125，分组标题 549→549 不移位；6 张 png |
| 3.2 断网/5xx/真零 | `evidence-3-2.md` | `readout-3-2-faults.json` `ok:true`；三情形四块全在；断网/5xx=故障+重试、真零=真空集+无重试；`distinct` 三项 true；重试实发 1 次仍记故障 |

## 三、复现命令（都能本机重跑）

```bash
# 类型与单测（真信号是 app 那份；根 tsconfig 只做 project references，恒 0）
cd web && npx tsc --noEmit -p tsconfig.app.json && node_modules/.bin/vitest run src/modules/knowledge

# 构建 + 9122 对账
npm run build           # 写 hermes_cli/web_dist，不是 web/dist
grep -o 'assets/index-[A-Za-z0-9_-]*\.\(js\|css\)' ../hermes_cli/web_dist/index.html | sort -u

# 登录态（Bisheng 7860 RSA；whoami==200 才写，凭据不入库）
node web/scripts/login-refresh.mjs

# 取证探针（均需 docs/_artifacts/parity-own/storageState.json）
node docs/_artifacts/knowledge-space/_probe-ports.mjs        # 0.1 四读口契约实测
node docs/_artifacts/knowledge-space/_probe-shots-3-1.mjs    # 3.1 两档截图 + 滚动手腿
node docs/_artifacts/knowledge-space/_probe-faults-3-2.mjs   # 3.2 断网 / 5xx / 真零三态
```

- 探针输出：`readout-0-1-ports.json`、`readout-3-1-shots.json`、`readout-3-2-faults.json`。
- 截图：`kn-space-{1440,375}-blocks.png`、`kn-space-{1440,375}-blocks-full.png`、`kn-space-{1440,375}-lib-scrolled.png`、`kn-space-{1440,375}-lib-block-scrolled.png`（3.1/3.2）。

## 四、本拍自验

- `tsc -p tsconfig.app.json` **exit 0**；`-p tsconfig.json` exit 0（空跑）。
- `vitest run src/modules/knowledge` → **81 files / 335 tests passed**（3.2 补证新增 2 例）。
- `npm run build` → entry **`assets/index-DkaS0XD_.js`** + css `index-lsZO16Vn.css`（00:50）；9122 `/` = 200 且引同一 entry，entry/css 取回均 200。

## 五、诚实登记

- 现网三块有真数据只限 spaces（3 行）/ docs（1 行）；grants 与 memory 无路由，恒「缺读口」，本 change 只声明不补口（补口要改 BFF + 域服务，跨仓跨 lane）。
- 3.1 两档快照取自不同次拉数（`asOf` 不同、同名空间出现两枚 chip），属上游命名与拉数时点差异，非前端去重缺陷。
- 3.2 的真空集为拦截后合成 `200 {items:[]}`；现网真数据非空，故只证三态可分，不宣称线上出现过真空集。
