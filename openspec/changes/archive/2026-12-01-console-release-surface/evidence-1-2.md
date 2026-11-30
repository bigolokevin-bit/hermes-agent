# 1.2 深链回归：hash 与 pathname 两种形制都落到同一上线面

日期：2026-12-01 ｜ 任务：`1.2 回归用例钉住深链可与全量队列区分（S，依赖 1.1）`
总控本拍硬要求（原文要点）：深链回归用例**必须同时覆盖 hash 与 pathname 两条形制**，只测一条按未修好处理——历史上深链空白就栽在只验 pathname、hash 那条仍落上游默认页。断言三条：①上线面在；②待处理卡不在（证明不是同屏复用）；③非 2xx 请求数为 0（不靠失败兜底渲染）。

## 一、两种形制各自的解析路径

| 形制 | 入口 | 解析者 | 落点 |
|---|---|---|---|
| hash | `#/approvals?tab=pending&view=release` | `resolveHashTarget()`（`web/src/shell/bridge.ts:69`，经 `routes.ts:249` 的 `kind:"view"` 行）→ `useConsoleHashBridge` 以 `replace` 改写为 pathname+search | `/approvals?tab=pending&view=release` |
| pathname | `/approvals?tab=pending&view=release` | 浏览器地址直接命中 → 页面 `useSearchParams` | 同上 |

兼容别名 `#/approvals?tab=release`（`routes.ts:271`）指向同一上游入口，未另立落点。

## 二、单测（`web/src/modules/approvals/approvals.release.deeplinks.test.tsx`，4 例）

1. **两种形制解析同源**：`resolveHashTarget(HASH_FORM, AUTH)` 与 `resolveHashTarget(PATH_FORM, AUTH)` 的 `pathname+search` 逐字相等，且 `pathname=/approvals`、`view=release`、`tab=pending`。
2. **hash 形制渲染上线面**：用解析结果作为 `MemoryRouter` 入口 → `apr5-release-surface` 在、`apr5-page-pending` 不在、标题「对外上线」。
3. **pathname 形制渲染上线面**：同一判据三条。
4. **不靠失败兜底**：两种形制下请求集合逐字等于页面既有三个审批读口（`/agent-api/api/approvals?status=pending&limit=50`、`/agent-api/api/approval-stats`、`/agent-api/api/approvals?limit=50`），数量相等 ⇒ 上线面自身零新增请求；且无 `role="alert"`、无 `.knw5-error`。

`expectReleaseSurface()` 收口三条：①面在 ②待处理卡不在 ③无错误态渲染。

## 三、实机取证（`docs/_artifacts/release-surface/_probe-1-2-deeplinks.mjs` → `readout-1-2-deeplinks.json`，`ok:true, fails:[]`）

1440×900，真登录态，两形制各一个新 context：

| 形制 | 入口 URL | 上线面 | 待处理卡 | 非 2xx（本页） | 落点（settle 后） | `location.hash` | 宽 |
|---|---|---|---|---|---|---|---|
| pathname | `http://127.0.0.1:9122/approvals?tab=pending&view=release` | true | false | **0** | `/approvals?tab=pending&view=release` | `""` | 1440/1440 |
| hash | `http://127.0.0.1:9122/#/approvals?tab=pending&view=release` | true | false | **0** | `/approvals?tab=pending&view=release` | **`""`（已桥接改写）** | 1440/1440 |

- 四动作均在场且端口行写「写口已实测」；三缺口文案非空；`apr5-release-no-fixtures` 含「不写示例行」。
- 非 2xx 计数排除外壳既知 404（`/api/shared-metrics/consent`、`/api/status`、`/dashboard-plugins/{hermes-achievements,kanban}/dist/*`，workbench-ia 4.1 已登记）；白名单外任何非 2xx 都会判红。
- 截图：`release-1-2-path.png`、`release-1-2-hash.png`。

## 四、诚实登记

- 本拍只加回归用例与探针，**零源码改动**（页面与路由沿用 1.1 的落点）。
- 「非 2xx = 0」在实机腿测量；单测腿无法产生真实状态码，改以「请求集合逐字等于既有三读口 + 无错误态渲染」等价钉住，避免用 mock 伪造 2xx 读数。
- `/releases` 仍无路由（1.1 已登记），本拍不涉及。

## 五、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **0**。
- `vitest run src/modules/approvals/approvals.release.deeplinks.test.tsx` → **4 passed**。
- `npm run build` → `hermes_cli/web_dist/index.html`，entry **`assets/index-Bl6ilSPK.js`** + css `index-lsZO16Vn.css`；9122 `/` 引同一 entry（命中 1 次）、entry 200。
- 探针 `readout-1-2-deeplinks.json`：`ok:true, fails:[]`。
