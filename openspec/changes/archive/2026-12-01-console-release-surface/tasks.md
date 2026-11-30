# Tasks: console-release-surface

工量：S ≤ 0.5 天，M 0.5–1.5 天，L > 1.5 天。

## 0. 拍板（已完成）

- [x] 0.1 拍板：A（2026-11-30，用户）——肯定要做成真正对外上线的动作；配置项存在即代表可用，
  配置之后必须真正生效
- [x] 0.2 把决策记录（A + 2026-11-30 + 用户）同步到
  `docs/_artifacts/parity/PARITY-20261130.md` §六 第 1 项与 IA 台账（S）
  - PARITY §六 第 1 项已改：「已拍板（2026-11-30，用户）：A —— 改成「对外上线动作」保留」，并写明三条约束（保留导航 / 配置即代表可用 / 配置后必须真正生效）与施工登记 change；只改该一行，§六 其余五项未动。
  - **IA 台账在本仓不存在**（`grep -rn "IA 台账\|IA台账" . --include="*.md" --exclude-dir=node_modules` 仅命中本 tasks 自身；`docs/product/design/UI-FOUNDATION-CONTRACT.md` 的「台账」是第五节现算台账，不是 IA 台账）。控制台 IA 台账在 seakoi-agent-os `docs/`（L0 写域，本拍禁改）⇒ 以**交接文本**留档、不代写不声明已同步（全文见 `evidence-0-2.md` 第三节）。
  - 自验：`tsc -p tsconfig.app.json` exit 0；`openspec validate --strict console-release-surface` valid；零源码改未重建 dist。

## 1. 共有：深链不得静默落回全量队列

- [x] 1.1 `?view=release` 渲染真实发布面，不再渲染与 pending 完全同屏且无说明的内容（S）
  - 改前：`routes.ts:249` 有深链，但 `ApprovalsPendingModulePage` 对 `view` 零消费 ⇒ 与待处理逐像素同屏、无一句说明；`/releases` 路由不存在，本 task 只处理 `/approvals?...&view=release`。
  - 落地：新增 `ReleaseSurface.tsx`（`apr5-release-surface`），标题「对外上线」+ 返回队列链接 + 四个**已实测写口**的上线动作入口（生命周期切换 / 访问三态 / 实时配置 / 审批决策）+ 复用 `apr5-release-card` + 三条缺口逐条点名缺哪个口（上线记录=缺读口、回滚=缺写口、通道绑定=双缺）+「不写示例行、不把已保存说成已上线」；Pending 页在 hooks 之后按 `params.get("view")==="release"` 返回上线面。
  - 单测 `approvals.release.surface.test.tsx` 3 例（深链落点、四动作+三缺口、默认队列不外溢）。
  - 实机 `readout-1-1.json` **ok:true/fails:[]**：title=对外上线、back=/approvals?tab=pending、hasPending=false、四动作可见且标「写口已实测」、页面 1440=1440、本页非 2xx=0（外壳既知 404 单列）；图 `release-1440-view-release.png`。
  - 诚实登记：三件缺口仍缺口（待 2.1/2.2/2.4 补口）；模块既存 3 条红（ApprovalParity 2 + caliber 1）已用 stash 复跑验证与本拍无关。
  - 自验：`tsc -p tsconfig.app.json` exit 0；新档 3 passed；`vitest src/modules/approvals` 551 passed / 3 既存红；build entry `assets/index-CskFWgPu.js` 与 9122 root/entry/css 均 200。
- [x] 1.2 回归用例钉住：访问该深链时，页面内容或文案必须能与全量待处理队列区分（S，依赖 1.1）
  - 落地：`web/src/modules/approvals/approvals.release.deeplinks.test.tsx` 4 例——①`resolveHashTarget` 两形制（`#/approvals?tab=pending&view=release` 与 `/approvals?tab=pending&view=release`）解析到同一 `pathname+search`；②hash 形制渲染上线面；③pathname 形制同一判据；④两形制请求集合逐字等于既有三个审批读口（不新增请求）、数量相等、无 `role="alert"`/`.knw5-error`。判据三条：面在 / `apr5-page-pending` 不在 / 非 2xx=0（单测以「请求集合等价 + 无错误态」承接，实机腿量真状态码）。
  - 实机（`docs/_artifacts/release-surface/_probe-1-2-deeplinks.mjs` → `readout-1-2-deeplinks.json`，`ok:true, fails:[]`）：pathname 与 hash 两形制均「上线面 true / 待处理 false / 本页非 2xx 0 / 宽 1440=1440」；hash 形制经桥接改写后 `location.hash===""`、落点 `/approvals?tab=pending&view=release`（历史缺陷正是 hash 那条落上游默认页）。图 `release-1-2-path.png`、`release-1-2-hash.png`。
  - 证据 `evidence-1-2.md`；零源码改动；自验 tsc(app)=0、新用例 4 passed、build entry `assets/index-Bl6ilSPK.js` 与 9122 对账 200。

## 2. A 支线：对外上线动作

依赖：渠道绑定写口（另立 change）——本 change 不改渠道绑定，渠道可达性只作检查项读口。

- [x] 2.1 定义「对外上线动作」的可观察字段：生效目标（渠道/对客面）、生效时刻、操作者、
  回滚基线；落成 `docs/contracts/`（M，依赖上线写口契约）
  - 契约：`docs/contracts/release-surface-observable-fields.md`（可观察字段表 / 动作→审计 action 码 / 不可观察字段与原因 / 2.2 渲染约束 + 复现命令）。
  - 裁定（口径＝写不出取证方式即改「不可观察」）：**可观察 2 项** —— 操作者（`events[].actor{type,id}` + `responsibleHumanId`）与生效时刻（`events[].occurredAt`），取证方式统一为 `GET /api/audit?action=<动作码>&resourceId=<裸 employeeId>&from&to&limit`；**不可观察 2 项** —— 生效目标（无渠道/对客面实体，审计 resource 指不到对外面）、回滚基线（版本读口无「上一生效版本」指针，写侧无对外上线回滚口；`employee.version.rolled_back` 是员工版本回滚，不是本语义）。
  - 动作码实测：生命周期 `employee.lifecycle.transitioned`（拒 `…denied`）、访问三态 `employee.access_mode_changed` / `grant.created`、实时配置 `employee.live_config_changed` / `employee.version.created`、审批决策 `approval.decided`（写口 `POST /api/approval/decision?id=`）。
  - 读口红线实测：`/api/audit` 无过滤 400（`require_any` 七选一）、`limit` 50/200；**`resourceId` 取裸 id，带 `employee:` 前缀回空集**。
  - 诚实登记：本拍零源码改动，不造读口、不摆示例行、不把「已保存」写成「已上线」；渠道绑定与回滚口补齐后另立 change。
  - 自验：`tsc -p tsconfig.app.json` exit 0；`openspec validate --strict console-release-surface` valid；未重建 dist，9122 仍引 `assets/index-Bl6ilSPK.js`。证据 `evidence-2-1.md`。
- [x] 2.2 发布面渲染上线动作清单与详情：目标、时刻、操作者、当前生效版本（L，依赖 2.1）
  - 落地：`ReleaseSurface.tsx` 137→约 430 行。新增 `RELEASE_AUDIT_ACTIONS`（四码字面量）/ `RELEASE_AUDIT_WINDOW_DAYS=7` / `RELEASE_AUDIT_LIMIT=20` / `releaseAuditUrl()`（action→resourceId→from→to→limit，resourceId 裸 id）；范围选择器 `apr5-release-picker`（chips `apr5-release-pick-<id>`，未选 `apr5-release-needs-scope`）；记录块 `apr5-release-log`（loading / fail 三态 / `apr5-release-log-empty` 带窗口与过滤条件）；表 `apr5-release-log-table` 四列（动作 / 操作者 / 生效时刻 / 审计编号 → `/audit?detail=`），缺 `occurredAt` 写「记录里没有给出发生时刻」不拿 recordedAt 冒充；不可观察两块 `apr5-release-unobservable-target|-baseline`。
  - 按总控三条：只渲染两列可观察字段（另两列写「不可观察 + 原因」不补占位）；空态写「所选窗口内没有上线动作。」+ 条件行；动作码与裸 resourceId 写死为常量并有单测逐字钉住 URL。
  - 实机抓到的真 bug（已修）：员工台账行键是 `employeeId` 不是 `id`，`useEmployees()` 原先只读 `row.id` ⇒ 台账 200 却零 chip；改为 `str(row.employeeId) ?? str(row.id)`，测试夹具同步改真形状并断言 chip `aria-pressed=true`。
  - 读数：`readout-2-2.json` `ok:true`（picked 1 枚；live 腿 3 行真审计：改实时配置 11:52:13 / 11:49:44、调访问三态 10:49:06，均 actor=employee-api 带 `/audit?detail=ev_…`；empty 腿空态句 + 条件行含窗口与四个动作码；4 次审计请求均带正确 action+裸 resourceId、无 `employee%3A`；页面 1440=1440）。图 `release-2-2-live.png` / `release-2-2-empty.png`。
  - 证据：`evidence-2-2.md`（含 1.2「零新增请求」已被 2.2 取代的说明：deeplinks 白名单新增 `/agent-api/api/employees?limit=50`；3 既存红同名同文件，非本拍引入）。
  - 自验：tsc(app)=0；三个 release 测试文件 3 files / 12 passed；build entry `assets/index-iF1EDQP4.js` + css `index-lsZO16Vn.css`，9122 root/entry 均 200。
- [x] 2.3 上线前检查：未过项列出并阻止上线，对客状态不变（M，依赖 2.1、检查项读口）
  - 服务端闸查实：`l2-dataplane/services/domain/lifecycle.py` `transition()` 事务前 `_guard`，失败 `DomainError("employee.transition_guard_failed", 409)`，不写生命周期、不落审计（`to=onboarding` 需版本+工位；`to=active` 需 active 工位+active 身份绑定）。前端不置灰、不拦点击——拒绝发生在服务端。
  - 五项检查与取证：lifecycle（`/api/employee?id=` lifecycleState+LEGAL 镜像）/ version（`/api/employee-versions?id=` 行数>0）/ workstation（`/api/workstations?id=` 任一 active）三项 `data-blocks=1` 参与判定；identity（无读口，只有建立/撤销写口）与 approval（无读口也无闸）降级「提示，不参与拦截」`data-blocks=0`，界面逐项显示「取证方式：」。
  - 端到端取证（`readout-2-3-precheck.json` `ok:true`）：before `draft` → POST → **409 `employee.transition_guard_failed`**「onboarding requires version and workstation」→ after 仍 `draft`（对客状态未变），审计 0 条；草稿员工五项 pass/pass/fail/hint/hint，结论「…会被服务端拒绝，先把未通过项补齐」。
  - 证据 `evidence-2.3.md`（闸位置与状态机、五项取证表、409 端到端、诚实登记：身份绑定无读口 / 审批无闸 / LEGAL 镜像维护责任）。
  - 自验：tsc(app)=0；`vitest run src/modules/approvals/approvals.release` 4 files / 15 passed（precheck 3 例含「读不到不冒充通过」）；build 与 9122 entry 对账见回执。
- [ ] 2.4a 对外上线回滚：回到上一生效版本并留痕（BLOCKED —— 无写口，按总控 2026-12-01 裁定拆半）
  - **转出（2026-12-01，总控裁定）**：delta 原 A3「上线动作可回滚」已从 `specs/release-surface/spec.md` 移除（否则归档会把未实现的 SHALL 并入主 specs），改由新 change `console-release-rollback` 承接（其 0.1 即 BLOCKED，写明需先有回滚写口或改由员工域承接）。本 change 只在发布面如实写「当前不可回滚 + 原因」，零按钮。
  - **BLOCKED 理由**：2.1 契约已取证「没有对外上线的回滚写口，也没有『上一生效版本』指针」（`docs/contracts/release-surface-observable-fields.md` 不可观察字段节）。没有写口就无法「回到上一生效版本」，更谈不上留痕；写口需产品侧另定（自建上线服务或改由员工域承接），不在本 change 内。
  - 界面义务（已落地）：页内「回滚 → 对外上线回滚」块写明「当前不可回滚 + 原因」，**不放按钮**（点了没反应的按钮等于假装能回滚）。
  - 保持未勾，等写口拍板后另起一拍。
- [x] 2.4b 配置回滚（可做的一半）：把某个实时配置字段写回历史版本的值，写前写后各读一次生效配置对照，审计留 `employee.live_config_changed`
  - 落地：`ReleaseSurface.tsx` 新增 `RollbackPanel`（「配置回滚」块）；字段可选六个实时配置字段（知识范围 / 预算 / 响应策略 / 记忆范围 / 技能引用 / 授权引用），按版本历史逐行列历史值，与当前生效值相同的行禁用并写「与当前相同」；点击「回退到此值」走新导出的 `saveEmployeeLiveField()`（`employeeEdits.ts`，复用 PATCH `/api/employee?id=` + If-Match/幂等键/CSRF + 写门三头，体里只带该字段）。
  - 写后读回：重新拉 `/api/effective-config?id=`，结果行写「写前 X → 写后 Y（vN 的历史值）。这是配置回滚，不是对外上线回滚」；失败写「回退没有成功：<原因>。当前生效值未变，不要当作已回退」，不出结果行。
  - 界面标注：块头写明「这是配置回滚：把某个字段写回历史版本的值，走实时配置写口并留审计。它不是对外上线回滚，两者不混为一谈。」
  - 单测：`approvals.release.rollback.test.tsx` 4 例（无按钮声明 / 真写只带该字段且写后读回 / 写失败不出「已回退」/ 历史为空不猜）。
  - 证据：`evidence-2-4.md`（服务端写口、真写读数与审计事件、恢复写、诚实登记）。
- [x] 2.5 值班台「发布」链节改指发布面并携带对象上下文，不再落回 `/approvals` 全量（S，依赖 2.2）
  - 活面勘误：值班台 duty 面渲染 `modules/overview/OverviewPage`（`App.tsx:101-106`），`/duty` 经 `routes.ts:124` 别名重定向；`duty/DutyPage.tsx` 仅为保留文件（测试面锚定），对其改动线上无效、已 `git checkout` 撤销。链节落 `OverviewPage.ChainStrip()`。
  - 实现：`ChainStrip` 增 `employees: Loadable<EmployeeRow[]>`（取自页面既有 `data.employees`，零新增请求）；候选 = 首个 `lifecycleState∈{draft,onboarding}`；`ov5-chain-release` 带 `?view=release&employeeId=<enc>&action=lifecycle` + `data-employee-id`/`data-release-action`；尾注 `ov5-chain-release-go`「· 去上线 <名>」；title「去上线：<名>（生命周期切换）· 待批 … 发布链读口未接入」；无候选回退不带 employeeId 并在 title 说明「花名册里没有草稿或入职中的员工」。
  - 发布面侧：读 `action` 参数给对应动作打 `data-picked="1"`；标题「对外上线 · <名或短码>」（名取员工台账，缺失回退短 id）。
  - 读数：`readout-2-5.json` ok:true——链节 text 含「去上线 QA2 契约验证 1794894768」、href 带 `employeeId=emp_217A…&action=lifecycle`；点击后 url 保留三参数、标题「对外上线 · QA2 契约验证 1794894768」、`pickedLifecycle=1`/`pickedAccess=null`、1440=1440、非 2xx 为空。图 `release-2-5-duty.png` / `release-2-5-after.png`。
  - 自验：tsc(app)=0；`vitest run src/modules/overview` 78 passed、`approvals.release` 6 files/21 passed、`src/modules/duty` 257 passed；build entry `assets/index-BfQtEOx3.js` 与 9122 root/entry 均 200。
- [x] 2.6 反例验收（按 2.4 拆分同步收窄，总控 2026-12-01）：①未过检查执行上线 → 被阻止且对客状态不变；②配置回滚失败 → 不显示「已回滚」
  - 探针 `docs/_artifacts/release-surface/_probe-2-6-counterexamples.mjs` → `readout-2-6.json`（`ok:true / fails:[]`）+ 三图 `release-2-6-a-before.png` / `release-2-6-a-after.png` / `release-2-6-b-rollback-failed.png`。
  - 反例①（服务端拒绝，不是前端置灰）：草稿员工 `emp_217A…` 页内真写门 `POST /api/employee-transitions {to:"onboarding"}` → **409 `employee.transition_guard_failed`**「onboarding requires version and workstation」；`lifecycleState` `draft` → `draft`；审计 `employee.lifecycle.transitioned` **0 条**；刷新后五项检查逐项不变。检查项前置读数：workstation fail(blocks=1)，identity/approval hint(0)。
  - 反例②（失败不谎称成功）：在岗员工 `emp_86A8…` 点历史值 `apr5-release-rb-apply-knowledgeScopes-4`（跳过「与当前相同」的禁用键），实时配置写口被拦成 409 `employee.precondition_failed` ⇒ `apr5-release-rb-result` **不存在**、`apr5-release-rb-fail` = 「回退没有成功：版本前置条件不满足。当前生效值未变，不要当作已回退。」、页面**无「已回滚」**、失败态类名 `mt-2 text-xs`（无 success/green）、1440=1440。
  - 分工：单测钉分支形态（precheck 3 例 + rollback 4 例），本拍实机两腿钉真实链路（真 409 + 真状态不变 + 真不渲染成功态）。上线回滚那条反例随 2.4a BLOCKED 挂起。
  - 证据：`evidence-2-6.md`。自验：tsc(app)=0；`vitest run src/modules/approvals/approvals.release src/modules/duty` **24 files / 278 passed**；build entry `assets/index-KMz5vUWA.js`，9122 root/entry 均 200。
  - **范围调整**：原「回滚失败」反例只保留**配置回滚**失败这一半（上线回滚随 2.4a BLOCKED 一起挂起，无写口可做反例）。
  - 依赖：2.3（已勾）+ 2.4b（已勾）；两腿都要有可复现判据与读数。

## 3. 验收与收尾

- [x] 3.1 1440 / 375 两档截图：深链落点、关联链节行为、发布面无残留假读数（S，依赖 1.1、2.2）
  - 取图：`docs/_artifacts/release-surface/_probe-3-1-shots.mjs`，两档 1440×900 / 375×812（375 带 hasTouch+isMobile，dsf=1），页面 `/approvals?tab=pending&view=release&employeeId=emp_86A81CE8FF6F42E187BCF2B540&action=lifecycle`，产物 8 张图：`release-3-1-{1440x900,375x812}{,-unobservable,-rollback,-log-scrolled}.png` + `readout-3-1-shots.json`。
  - 判据（`ok:true / fails:[]`）：上线面在、标题 startsWith「对外上线」且含员工名、四动作入口各 4 个、回滚块零按钮且含「对外上线回滚」「当前不可回滚」、不可观察两块宽≥120px 且行数≤6、审计表容器 `overflow-x:auto` 且拉满后最右列完整、两档文档/body 的 scrollWidth ≤ innerWidth+1。
  - 两档宽度读数：文档与 body 均 **1440/1440** 与 **375/375**；375 上不可观察两块各 353px（4–5 行自然折行，非竖排单字）；审计表容器 353 / 表 627，滚动腿 `0→274`（max 274），最右列「审计编号」完整，1440 档容器 1176 / 表 1176（不需滚动）。
  - 修了一个真缺陷：375 下审计表原无滚动容器、被壳层 `overflow-x-hidden` 裁掉右缘 ⇒ 表外包 `apr5-release-log-scroll`（`overflow-x:auto`、`tabIndex=0`）+ 表 `min-w-[520px]`；另修一处探针取证错误（补拍没拍到表 ⇒ 先 `scrollIntoViewIfNeeded` 再拉 `scrollLeft`，并加 `logShotHasTable` 判据）。
  - 视觉复核四轮（@observer）：第 1 轮判定取景不足 → 补滚动取证；第 2 轮挂口 375 审计表裁切（真缺陷，已修）；第 3 轮发现补拍没拍到表（探针错误，已修）；第 4 轮 375 拉满帧通过——四列表头与 5 条 ev_ 编号逐条与 1440 版字符级一致、生效时刻列完整、无竖排无页面级溢出。
  - 自验：`tsc -p tsconfig.app.json` exit 0；`npm run build` → entry `assets/index-ClRexotC.js` + css `index-lsZO16Vn.css`，9122 root/entry 均 200。证据：`evidence-3-1.md`（含「补证（第三轮复核后）」段）。
- [x] 3.2 `openspec validate --strict console-release-surface` 通过，evidence 补齐命令与读数（S）
  - 校验原始输出：`Change 'console-release-surface' is valid`，`echo $?` = 0。
  - evidence 补齐：发现 **0.1 拍板无独立证据文件**（此前只在 tasks 内联与 0.2 的 PARITY 同步里），已新增 `evidence-0-1.md`（拍板内容 / 三条可执行约束 / 约束→任务落点表 / 同步去向 / 未被拍板覆盖的事）。逐条对照后：**已勾 10 条任务全部有证据文件**（0.1↔evidence-0-1、0.2↔0-2、1.1↔1-1、1.2↔1-2、2.1↔2-1+契约、2.2↔2-2、2.3↔2-3、2.4b↔2-4、2.5↔2-5、2.6↔2-6、3.1↔3-1+readout）；唯一未勾 2.4a 有 BLOCKED 理由与契约依据。
  - 证据索引与复现命令：`evidence-3-2.md`（校验输出 / 任务↔证据对照表 / tsc+vitest+build 命令与读数 / 8 个探针↔readout 表）。
  - 读数：tsc(app)=0；`vitest run src/modules/approvals/approvals.release src/modules/duty src/modules/overview` → **35 files / 356 passed**；8 份 readout 全部 `"ok": true`（`grep -c` 各 1）；零源码改动，未重建 dist，9122 仍引 `assets/index-ClRexotC.js`。
- [x] 3.3 归档：把 `release-surface` 能力并入主 specs（S）
  - 准予留痕：总控 2026-12-01 独立核对后回「准予归档 console-release-surface」（远端 `997e9c7d74`、`validate --all` 17 passed、spec 内无 A3 Requirement）；归档前已按裁定移除未实现的 A3 SHALL 并转出至 `console-release-rollback`。
  - `openspec archive console-release-surface -y --json` → `archivedAs: 2026-12-01-console-release-surface`，`specsUpdated: true`，totals added 4 / modified 0 / removed 0 / renamed 0。
  - 随迁文件 **16 个**（proposal / design / tasks / specs/**、evidence 0-1、0-2、1-1、1-2、2-1、2-2、2-3、2-4、2-5、2-6、3-1、3-2，以及 evidence-3-2 补充段），无丢失。
  - 主 specs 新增 `openspec/specs/release-surface/spec.md`：4 条 Requirement = `[共有] view=release 深链不得静默落回全量待处理队列`、`A1 对外上线是可执行且可追溯的动作`、`A2 上线前必须通过检查`、`A4 发布链节指向真实发布面`；**无 A3**（未实现的回滚 SHALL 不并入，转出由 `console-release-rollback` 承接）。
  - `openspec validate --all` → `Totals: 17 passed, 0 failed (17 items)`。
  - git 坑：`git add` 新 archive 路径不暂存旧路径删除，须再 `git add openspec/changes/console-release-surface`；看暂存用 `git diff --cached --name-status`。
