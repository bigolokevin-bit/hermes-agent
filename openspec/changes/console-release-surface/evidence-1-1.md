# 1.1 `?view=release` 渲染真实上线面

日期：2026-12-01 ｜ 任务：`1.1 ?view=release 渲染真实发布面，不再渲染与 pending 完全同屏且无说明的内容（S）`

## 一、改前现状（先查再动手）

- 深链只有一条：`web/src/shell/routes.ts:249` `{ hash: '#/approvals?tab=pending&view=release', path: '/approvals', module: 'approvals', tabId: 'pending', kind: 'view', ... view: 'release' }`，另有 `:271` 兼容别名 `#/approvals?tab=release → ...&view=release`。
- **`/releases` 路由不存在**（`grep -n "releases" web/src/shell/routes.ts` 零命中），所以「`/releases?view=release`」无落点，本 task 只处理 `/approvals?...&view=release`。
- 改前 `ApprovalsPendingModulePage.tsx` 对 `view` **零消费**（`grep -n "view" … ` 只命中 `previewKey` 等无关词）；即：打开深链渲染的是与「待处理」逐像素相同的队列，没有一句说明——正是本 task 要修的缺陷。
- 该页已有一张 `apr5-release-card`「配置发布审批」骨架卡（`PendingCards.tsx:376`），本就写「缺读口：配置发布审批没有列表读口……只保留骨架列形，不写示例行」，可复用。

## 二、落地

- 新增 `web/src/modules/approvals/ReleaseSurface.tsx`（`data-testid="apr5-release-surface"`）：
  - 头：`apr5-release-title`「对外上线」+ `apr5-release-back`「← 回到待处理队列」（`/approvals?tab=pending`）+ `apr5-release-sub`「这里是「对外上线」面，不是待处理队列…」。
  - 块 A `apr5-release-actions`「可执行的上线动作」：只列**已实测写口**的四条入口（`apr5-release-action-<key>` / 端口说明 `apr5-release-port-<key>`）：
    | key | 动作 | 判据源（写口） | 入口 |
    |---|---|---|---|
    | lifecycle | 切换 lifecycle（上岗/停用） | `POST /agent-api/api/employee-transitions` | `/employees` → 配置 → 生命周期 |
    | access | 调访问三态 | `PATCH /agent-api/api/employee` + `access-members` | `/employees` → 配置 → 权限与授权 |
    | live-config | 改实时配置六字段 | `PATCH` 员工实时配置 | `/employees` → 配置 → 身份与组织 / 模型与提示词 |
    | decision | 做审批决定 | `POST /agent-api/api/approval/decision` | `/approvals?tab=pending` |
  - 块 B：复用 `ReleaseGateCard`（缺读口声明）。
  - 块 C `apr5-release-gaps`「暂无读口或写口的上线环节」，逐条点名缺哪个口：
    - `apr5-release-gap-history`：上线记录 —— **缺读口**（生效目标/时刻/操作者都读不到，不摆历史行）；
    - `apr5-release-gap-rollback`：回滚 —— **缺写口**（没有「上一生效版本」可回，不给点不动的按钮）；
    - `apr5-release-gap-channel`：通道绑定 —— **缺读口也缺写口**（渠道绑定不属本 change，只可作上线前检查项）。
  - `apr5-release-no-fixtures`：「本页不写示例行，也不把一次『已保存』说成一次『已上线』」。
- `ApprovalsPendingModulePage.tsx`：全部 hooks 之后、主 `return` 之前加
  `if (params.get("view") === "release") return <ReleaseSurface />;`（**放在 hooks 之后**，避免 hook 顺序随 URL 变化；`params` 是该页既有的 `useSearchParams()` 返回值）。
- 未新增任何请求：上线面不读新口，四张卡的数据仍来自各自现有页面。

## 三、单测（`approvals.release.surface.test.tsx`，3 例）

1. 深链 `/approvals?tab=pending&view=release` → `apr5-release-surface` 在、`apr5-page-pending` 不在、标题「对外上线」、副行含「不是待处理队列」、返回链接逐字 `/approvals?tab=pending`。
2. 四个动作入口都在且每个都写「写口已实测」；三条缺口分别含「缺读口」「缺写口」「缺读口也缺写口」；`apr5-release-no-fixtures` 含「不写示例行」；既有 `apr5-release-card` 仍在且 foot 含「缺读口」。
3. 默认 `/approvals?tab=pending` 仍渲染 `apr5-page-pending`、上线面不外溢。

## 四、实机读数（`docs/_artifacts/release-surface/readout-1-1.json`，`ok:true / fails:[]`，2026-12-01 01:47，1440×900，登录态 storageState）

`_probe-1-1-view-release.mjs` 打开深链后读到：

- `title「对外上线」`、`back=/approvals?tab=pending`、`hasRelease=true`、`hasPending=false`；
- 四个动作 key 齐（lifecycle/access/live-config/decision），每个都有 href 且端口说明含「写口已实测」；
- 三条缺口文本分别命中「缺读口」「缺写口」「缺读口也缺写口」；
- 页面 `scrollWidth 1440 = innerWidth 1440`、`bodyScrollHeight 900`；
- 非 2xx：**0**（外壳级既知 404：`/api/shared-metrics/consent`、`/api/status`、`/dashboard-plugins/{hermes-achievements,kanban}/dist/*` 已单列到 `knownShell404`，workbench-ia 4.1 已登记，与本页无关）。
- 截图 `release-1440-view-release.png`。

## 五、诚实登记

- **上线记录 / 回滚 / 通道绑定三件仍是缺口**：Bisheng 与 BFF 都没有对应读口或写口；本拍只做「写明缺哪个口 + 给现有可执行动作入口」，不造读口、不摆示例行（2.1/2.2/2.4 待补口后的独立拍）。
- **`/releases` 无路由**：总控口径里提到的「`/releases?view=release`」在本仓不存在，本 task 只交 `/approvals?...&view=release`；若后续要 `/releases` 独立落点，属路由层新决定，另立。
- **模块测试有 3 条既存红**：`vitest run src/modules/approvals` 为 94 passed / 2 failed（`ApprovalParity.test.tsx` 2 例、`approvals.caliber.test.tsx` 1 例）。已用 `git stash push -u -- <本拍三个文件>` 后重跑同名两文件验证：**同样 3 条红、7 条绿**，与本拍改动无关（属共享分支既有状态），不在本拍修。

## 六、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**。
- `node_modules/.bin/vitest run src/modules/approvals/approvals.release.surface.test.tsx` → **3 passed**。
- `vitest run src/modules/approvals` → 96 files，**551 passed / 3 failed**（上述既存红）。
- `npm run build` → `hermes_cli/web_dist/index.html`（1250 bytes，01:45），entry **`assets/index-CskFWgPu.js`** + css `index-lsZO16Vn.css`；9122 `/` = 200 且引同一 entry，entry/css 取回均 200。
