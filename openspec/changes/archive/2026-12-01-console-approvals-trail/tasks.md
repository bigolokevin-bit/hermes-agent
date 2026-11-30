# Tasks: console-approvals-trail

工量：S < 0.5 天，M 0.5–1.5 天，L > 1.5 天。依赖写在各条末尾。

> **开工前只读勘查（2026-12-01，不计任务）**：`evidence-0-survey.md`。
> 结论：队列读口只有**收件人**维度（`assignee`/`scope`），**无发起人过滤** ⇒ 1.2 / 2.1 按「不可筛 / 视图未开放」降级交付；
> 审批行**不带 eventId**，审计事件侧才有 `eventId`（按 `resource.id = ap_…` / `approvalId` / `correlationId` 可反查）⇒ 3.1 改为「一次审计查询建 approvalId→eventId 索引」，不做逐行 N+1，也不编编号。

## 1. 关系/类型筛选入口

- [x] 1.1 待处理页增加关系/类型 chips 行（全部待办 / 我发起的 / 配置发布），
  选中态写入查询串并在刷新后复现（M，依赖：无；先交付入口与 URL 语义）
  - 落地：`TrailChips.tsx`（三项 `TRAIL_DEFS` + `trailOf(view,type)`，chips `apr5-trail-{all|mine|config-publish}` 带 `aria-pressed`/`data-selected`）；页面 `pickTrail()` 先删 `view`/`type` 再写回一条（`replace:true`）；chips 行常显 `apr5-trail-row`，选中非默认项时挂 `apr5-trail-note`「这一维度还没接读口：下面仍是全部待办（不是筛选结果）」。
  - URL 语义：全部待办＝无参数；我发起的＝`?view=mine`（关系维，深链行 `shell/routes.ts:248`）；配置发布＝`?type=config-publish`（类型维）。**未用 `?view=config-publish`**：`VIEW_DEEP_LINKS` 无此行时 hash 形制会落 `/overview`，而补一行 `kind:"view"` 会触发附录 A 计数法（routes 52/51、view 6/5）当场抛错，已 checkout 撤销；改 `type` 后 hash 桥接保留剩余参数，实测落 `/approvals?type=config-publish`。
  - 读数：`readout-1-1-trail-chips.json` `ok:true`（初始无 view/type 无说明行 → 点我发起的写 `view=mine` 且说明行出现 → 刷新仍 `view=mine`、宽 1440=1440 → 点回全部两参数均清、说明行消失 → hash 形制 `#/approvals?tab=pending&type=config-publish` 桥接为 `/approvals?type=config-publish` 且「配置发布」选中、`hash===""`）。图 `1-1-path-all.png`/`1-1-path-mine.png`/`1-1-hash-config.png`。
  - 单测：`approvals.trail.chips.test.tsx` 4 例全绿（含 `?view=release` 仍由发布面接管、chips 行不出现）。
  - 诚实登记：本拍只交付入口与 URL 语义，不交付过滤（1.2/2.1 才接读口）；顺带修掉 `ReleaseSurface.tsx` 一处既有禁词红（「同口径」→「同源镜像」）。
  - 自验：tsc(app)=0；`vitest src/modules/approvals src/shell` 702 passed + 3 既存红；build entry `assets/index-CRnf_nxk.js`，9122 root/entry 均 200。证据 `evidence-1-1.md`。
  - **（2026-12-01 1.2 裁定后修正）** 上文「点我发起的写 `view=mine`、说明行随之出现/消失」的交互已被总控裁定废止：两个未接读口维度改禁用不写参数、说明行常显。现行语义以 1.2 / `evidence-1-2-1-3.md` 为准。
- [x] 1.2 关系维读口可用时按 actor / 关系过滤队列；不可用时 chips 置不可用并写明
  「该维度暂不可筛」，不得展示未过滤全量冒充筛选结果（M，依赖 1.1 与队列读口的
  关系参数）
  - 总控裁定（2026-12-01）：1.1 首版「我发起的」「配置发布」两个 chip 只写 URL、队列不跟着变 ⇒ 分享给别人会看到全量却以为在筛选，比不做更危险。改为 **`disabled` + `aria-disabled="true"`、不再写 URL 参数**；`title` 逐字「上游 list_approvals 无 requestedBy/类型过滤参数，接线前不可筛」（`TRAIL_UNAVAILABLE_TITLE`）；`data-available="1|0"`；`全部待办` 保持可点、零参数。
  - 历史链接：`?view=mine` / `?type=config-publish` 仍能被 `trailOf()` 识别，chip 文案追加「 · 未接通」、`aria-pressed` 恒 false（不冒充选中），说明行写明「本页仍显示全部待办（不是筛选结果）」。
  - 说明行 `apr5-trail-note` 改**常显**（默认态也在），文案随是否带历史参数切换两句。
  - 单测 `approvals.trail.chips.test.tsx` 扩到 6 例（默认禁用态、点禁用项 URL 不变、两条历史链接、release 不出现 chips、队列 502 保留入口）。
- [x] 1.3 队列读口报错时 chips 保留、队列区呈现失败原因与重试（S，依赖 1.1）
  - 落地：`apr5-trail-row` 内新增 `apr5-trail-fail`——`list.phase==="error"` 写「队列读口这次没读成功：分组入口保留，失败原因与「刷新列表」在下面的队列区。」；`denied` 写授权版。chips 行在 board 之外，报错不随之卸载；重试仍是队列区既有 `apr5-retry`。
  - 读数：`readout-1-2-1-3.json` `ok:true`（默认态两 chip `domDisabled=true/aria-disabled=true/available=0` 且 title 逐字；点禁用项 URL 不变；`?view=mine` 文案「我发起的 · 未接通」+ note「本页仍显示全部待办」；hash `type=config-publish` 桥接后同态、`hash===""`；队列 502 时 chips 在、fail 文案在、`apr5-retry` 在、1440=1440）。图 `1-2-path-default.png`/`1-2-history-mine.png`/`1-2-hash-config.png`/`1-3-queue-error.png`。探针 `_probe-1-2-1-3-trail-chips.mjs`。
  - 诚实登记：本拍**没有实现任何筛选**（上游无 requestedBy/类型参数，只做禁用+说明）；失败态由 route 合成 502，`denied` 分支只做文案分陈。
  - 自验：tsc(app)=0；`vitest src/modules/approvals/approvals.trail.chips.test.tsx` 6 passed；build entry `assets/index-6-532ecu.js`，9122 root/entry 均 200。证据 `evidence-1-2-1-3.md`。

## 2. 「我发起的」视图

- [x] 2.1 `?view=mine` 承接视图：事项 / 类型 / 提交于 / 当前节点 / 状态五列，
  - 落点：新增 `MineView.tsx`（`apr5-mine-view` / `-title` / `-reason` / `-hint` / `-back`）；`ApprovalsPendingModulePage.tsx` 在 release 分支之后早返回 `<MineClosedView/>`，队列与 chips 行都不挂载；`approvals-density.css` 新增 `.apr5-mine*`。
  - 三条硬口径：整页只出标题「我发起的」+ 原因「上游 list_approvals 无 requestedBy 参数，本视图暂未开放。」+ 指引「在全部待办里按提审人列自行识别，或等上游补过滤参数后自动启用。」；无计数/空态/重试（探针断言全页不匹配 `0\s*(条|项)`、`apr5-retry` 为 null）；两形制深链均落该视图、h1 仍「审批与发布门」。
  - 读数：`readout-2-1-mine.json` `ok:true / fails:[]`（pathname 与 hash 两腿：mine-view true、board/pending/chips 全 false、宽 1440/1440、`hash=""`）；图 `2-1-mine-path.png` / `2-1-mine-hash.png`；单测 7 passed（含「落到承接视图」与「不再与全量队列同屏」两例）。
  - 证据：`evidence-2.1.md`（六节）。
  - 自验：tsc(app)=0；vitest approvals 576 passed + 3 既存红（ApprovalParity R78×2 / caliber R92）；build entry `assets/index-CC__ua-l.js`，9122 root/entry 均 200。
  空集写「你还没有发起过申请」（M，依赖 1.1 与发起人筛选读口）
- [x] 2.2 承接条件不满足时输出「视图未开放 + 原因」，保留 `view=mine` 参数不吞掉
  - 本条按总控 2.2 硬口径执行：**owner 视角只读关系链**（承接视图的「未开放 + 原因」已在 2.1 的 `MineClosedView` 落地，且 `?view=mine` 参数保留）。
  - 落地：新增 `web/src/modules/approvals/ApprovalTrail.tsx`，接在详情分支 `<ApprovalDetailBody …/>` 之后；节点仅 员工 / 审批单 / 审计事件，边仅「提审」「决策」（testid `apr5-trailmap-{node-requester,node-approval,node-audit,edge-request,edge-decide}`）。
  - 取数：审批行 `rawId` / `requester.raw` / `decisions[]`；审计一次 `GET /api/audit?action=approval.decided&from&to&limit=200` 建 `approvalId → eventId` 索引（`indexDecidedEvents` 依次认 `approvalId`/`resource.id`/`correlationId`/`subjectId`），命中才链 `/audit?detail=<eventId>`，未命中写「审计侧无此事件」，单测钉住 `fetch` 只调 1 次（禁 N+1）。
  - 三态分陈：decisions 空 ⇒「尚无决策记录（真 0）」；审计失败 ⇒ `data-audit=error` +「关系链读取失败：<原因>。这一节不画空图冒充已对上。」；转交/抄送不画线并在 `apr5-trailmap-note` 写明「上游无此关系字段」。
  - 读数：`readout-2-2-trailmap.json` `ok:true`（live 腿 `noDetail:true`——本租户零审批单，如实登记；synthetic 三腿 hit/miss/error 分别 `linkHref=/audit?detail=ev_PROBE_HIT`、`审计侧无此事件`、503 失败句；两腿 1440=1440）。图 `2-2-trailmap-{hit,miss,error}.png`；探针 `_probe-2-2-trailmap.mjs`（详情路是单数 `/api/approval`）。
  - 证据：`evidence-2.2.md`。自验：tsc(app)=0；`approvals.trail.map.test.tsx` 4 passed；`src/modules/approvals` 580 passed + 3 既存红；build entry `assets/index-4IlV3ac7.js`，9122 root/entry 均 200。
  （S，依赖 2.1 的判定分支，可与 2.1 同批）

## 3. 历史决策 event_id 反查

- [x] 3.1 历史决策编号列改为指向审计事件的链接，编号取回包原值（S，依赖审计事件页
  接受按编号定位的深链参数）
  - 落地：`useAuditIndex.ts` 的 `useDecidedAuditIndex()` 整页一次
    `GET /api/audit?action=approval.decided&from&to&limit=200`，由 `ApprovalTrail.tsx`
    导出的 `auditIndexUrl` / `indexDecidedEvents` 复用同一建索引口径；`ApprovalLedgerRow`
    的 `LedgerAuditRef` 渲染编号（testid `apr5-auditref-<row.key>`）。
  - 四种落态：命中 → 审计原值 `ev_…` + 链 `/audit?detail=<ev_id>`；未命中 → 「审计侧无此事件」
    + title 说明不编造；整窗未取到 → 单元格「—」+ 列表下方 `apr5-audit-window` 说明一次
    （带窗口日期）；审计读失败 → 决策行照常，编号列统一「审计侧读取失败：<原因>」。
  - 坑：编号格 testid 不能带 `apr5-row-` 前缀（行选择器是 `[data-testid^="apr5-row-"]`，
    会把编号格算成一行）；审计错误原因必须人话化（历史页有「title 不得带外部读数」闸）。
  - 单测 `approvals.history.auditlink.test.tsx` 4 例（含 fetch 只调 1 次）；探针
    `_probe-3-1-auditlink.mjs` → `readout-3-1-auditlink.json` ok:true/fails:[]（live 16 行真实
    决策、首行命中 `ev_954362D9A8FF4DB8AA5430F9E2`；synthetic 命中/空窗/503 三腿）。
  - 证据：`evidence-3.1.md`。自验：tsc(app)=0；模块 584 passed + 3 既存红；build entry
    `assets/index-DUrViv9W.js` 与 9122 root/entry 均 200。
- [x] 3.2 审计页按编号定位唯一事件；查无时显示「审计侧无此事件」+ 编号 + 返回审批台
  - 落地：`AuditEventsModulePage.tsx` 新增 `NoSuchEvent`（`aud10-no-event`：结论「审计侧无此事件」+ `aud10-event-id` 原编号逐字回显 + `aud10-checked`「已核对：窗口内 + 编号直查」+ `aud10-back-to-approvals` → `/approvals?tab=history`，块内零 button 不给重试键）；`detail.phase==="denied"` 分支只对审计编号形制 `/^ev_[0-9A-Fa-f]{8,}$/` 且不在本页窗口时渲染该块，其它形制与列表点开的记录仍走通用 `aud02-detail-denied`（403/404 在审计读口合流，这样既不把权限受限说成不存在，也不给枚举探测留差别）。
  - 入口只认 `/audit?detail=`，读口 `GET /api/audit-detail?id=` 按 id 取一条无搜索参数；`closeDetail` 只删 `detail`/`id`，窗口与类型筛选原样保留。
  - 单测 `audit.detail.approvals.test.tsx` 3 例（命中 / 查无三件事+0 button+列表1次直查1次 / 本页窗口 404 走通用面板）；`vitest run src/modules/audit` 97 files / 763 passed（既有「403 与 404 同体」用例保持绿）。
  - 实机 `readout-3-2-audit-detail.json` `ok:true/fails:[]`：live 真编号展开；注入 404 的 `ev_` 编号出三件事+回链；带 `window=30d&type=task.created` 进入三参数同时在、目标不被过滤；三腿 1440=1440。图 `3-2-audit-{live,missing,filtered}.png`。
  - 自验：tsc(app)=0；`npm run build` → entry `assets/index-r_aTcT56.js`，9122 root/entry 均 200。证据 `openspec/changes/console-approvals-trail/evidence-3.2.md`。
  入口，不回落审计首页（M，依赖 3.1）
- [x] 3.3 历史表写出「已加载 N 条，非全量」口径，续读不重复计数（S，依赖 3.1；
  可与历史列表既有游标逻辑合并）
  - 落地：页头新增 `apr5-history-count`，ready 文本固定「已加载 N 条，非全量」（关键字过滤中追加「命中 M 条」），title 恒含「计数随筛选窗口变化」「读口没有给总数的字段，这里只报已加载」。
  - 去重：`useApprovalsData.ts` append 分支改按 `row.rawId` 判重（原 `row.key` 对无 id 行是 `approval-<序号>` 兜底值，会跨页吞真行）；存在无 id 行时 title 追加「含可能重复——有行没带稳定单据标识，无法跨页判重。」。
  - 假警报（已查明）：body 文本里的「已加载 N 条已加载 N 条」来自 sr-only 播报位 `apv-live`（`gates.ts` 的 `announcement()` 在 ready 相位就返回该句），视觉只有一处，未改 `gates.ts`；测试改按 `apr5-history-count` 元素取值。
  - 单测：`ApprovalsHistoryModulePage.test.tsx` 7 处旧断言改新口径（含「不含共 N 条 / 全部已列」负向断言）；新增 `approvals.history.counts.test.tsx` 4 例（首屏 / 两页重复 ap_p3 → 4 条 / 无 id 行 title / 切筛选重算），筛选按钮真实 testid = `apv5-filter-status-rejected`。
  - 实机：`docs/_artifacts/approvals-trail/_probe-3-3-counts.mjs` → `readout-3-3-counts.json` **ok:true / fails:[]**：聚合视图 `已加载 16 条，非全量`、`hasTotal:false`、1440=1440；「加载更多」在聚合视图禁用并自带说明（跨状态无游标），探针如实记 skipped。
  - 诚实登记：续读去重在本环境无真数据（聚合无跨状态游标、单一状态当量为空），由单测承接，不拿合成点击冒充实机续读。
  - 自验：tsc(app)=0；counts 测试 4 passed；`src/modules/approvals` 588 passed / 3 既存红（ApprovalParity R78×2 + caliber R92）；`npm run build` → entry `assets/index-CS2O8TK9.js`，9122 root/entry 均 200。证据 `openspec/changes/console-approvals-trail/evidence-3.3.md`。

## 4. 引用门口径

- [x] 4.1 值班台逐门明细中引用门保持「未接入·不进分母」标注，确认该门既不显示 0
  也不计入通过数与分母（S，依赖：无；为回归保护项，读口接入前不得删标注）
  - 落地（2026-12-01，只加回归档、零产品源码改动）：`web/src/modules/approvals/approvals.v3-denominator.test.ts`
    打真聚合 `buildReadiness`（不是复刻公式）三例——①V3 从「未接入」改成真「失败」（wired:true,count:0）：
    分母仍 2、分子不变、百分比不变、decidableGateCount 仍 3；②三重读数（未接/失败/通过）分母恒 2、
    分子恒 2、百分比恒 100%，`excludedGates` 均 `[V3]` 且 reason 写「读口」；③V3 行 decidable 恒 false
    （屏上只能写「未接策略」，唯一开关），现网未接线档连原始读数都没有（pass/fail null、state unknown）。
    提示语一致性由既有 `EmployeeDetailWorkbench.gates.test.tsx`「V3 恒未接策略」承接，本次未改。
  - **牙齿证明**：临时把 `GATE_READ_PORTS.V3.decidable` 改成 true 跑一次 → 三例全红
    （`decidableDenom` 变 null），随后还原（`readiness.ts` 无 diff）、再跑 3 passed。
    证据：`openspec/changes/console-approvals-trail/evidence-4.1.md`。
  - 自验：`tsc -p tsconfig.app.json` **0**；本档 **3 passed**；`vitest run src/modules/approvals`
    **591 passed / 3 failed（594）**，3 红为既存（ApprovalParity R78×2 / caliber R92）；`npm run build`
    → entry **`assets/index-DjP6ACw5.js`**，9122 root/entry 均 200。
- [ ] 4.2 引用门读口接入后改为真实分子/分母并附读取时刻，从「未接入」标注中移除
  （M，依赖：引用门读口排期，不在本 change 内可完成）
  - **BLOCKED（2026-12-01，不硬做）**：上游没有引用门读口 —— BFF `_KNOWLEDGE_NOT_WIRED_ROUTES`
    对 `/api/knowledge/citations` fail-closed 404，`v3Verdict` 的 pass 分支需要
    `policy.wired === true`，而强制引用策略腿在整个 BFF 无任何端点。**没有取证方式 ⇒ 接线前不做**；
    理由与实测见 `evidence-0-survey.md`（关系链落点 / 审计反查键两节）与 `evidence-4.1.md` 第五节。
    解阻条件：BFF 或域侧新增「强制引用策略」只读口，并能给出读取时刻。
  - **转出（2026-12-01，总控裁定）**：delta 里「读口接入后显示真实分子/分母并计入总数」那个
    Scenario 已从 `specs/approvals-trail/spec.md` 删掉，理由是该状态今天不可能发生、无实现也无取证，
    并入主 spec 会变成无人守的承诺；转出说明写在 `proposal.md` 的「未纳入本次变更（转出）」节，
    待上游有带读取时刻的引用门只读口后另开 change 承接。delta 现保留 4 条 Requirement / 8 个 Scenario，
    只含已实现、已取证的一支。

## 5. 测试与证据

- [x] 5.1 行为用例：`view=mine` 落点不再是全量队列；关系维不可筛时不呈现全量结果
  - 落地：新增 `web/src/modules/approvals/approvals.behaviour.test.tsx`（3 例，锁三条用户可见行为）：①两个未接通 chip `disabled`+`aria-disabled`、点它地址不变、页面字面含「本页显示全部待办」；②`?view=mine` 下 `apr5-board` 不在且 `[data-testid^="apr5-row-"]` 计数 0（一行队列都不许出现）、标题/原因/回程齐；③历史页命中格给审计自己的 `ev_` 编号与 `/audit?detail=` 链接、未命中格一律「审计侧无此事件」且无链接不含 `ev_`。断言对象全是界面的字/状态/可点性，不断言函数被调用。
  - 每条都能红（临时改坏 → 该条红 → 还原 → 全绿，写进 evidence 第二节）：M1 `TrailChips` 的 `disabled={!def.available}`→`false` ⇒ ①红；M2 `if (trail === "mine")`→`"__never__"` ⇒ ②红（`expected 2 to be +0`）；M3 `ApprovalLedgerRow.tsx:142` 未命中文本「审计侧无此事件」→「—」⇒ ③红。三次变异各只打红一条、另两条仍绿。
  - 真读口腿（不只靠 mock）：`docs/_artifacts/approvals-trail/_probe-5-1-behaviour.mjs`（真登录态 + 1440×900 打 9122）→ `readout-5-1-behaviour.json` `ok:true/fails:[]`：待办页两 chip `disabled=true/aria-disabled=true` + note 逐字；`?view=mine` 下 `board=false/rows=0/retry=false` 且地址保留 `view=mine`；历史页 16 格中 **7 格**给真 `ev_` 链接（例 `ap_AEEC078E…→ev_E63AF7AEAF084B8AB178DC0EC1`）、**9 格**「审计侧无此事件」；1440=1440。三图 `5-1-chips-pending.png`/`5-1-mine-view.png`/`5-1-audit-refs.png`。
  - 诚实登记：本租户待办队列当前 0 行 ⇒「未接通 chip 在有行队列上」无真样本（由 1.2 单测与 2.1 合成腿覆盖）；审计命中 7/16 是窗口限制（索引只取 `action=approval.decided` 最近一窗），命中率低不是缺陷。
  - 自验：`tsc -p tsconfig.app.json` **0**；本档 **3 passed**；`vitest src/modules/approvals` **594 passed / 3 failed（597）**（3 红为既存 ApprovalParity R78×2 / caliber R92）；build entry **`assets/index-D3n0ECvs.js`**，9122 root/entry 均 200。证据 `evidence-5.1.md`。
  （M，依赖 1.2、2.2）
- [x] 5.2 行为用例：编号链接触发审计深链、查无事件时出说明文案（M，依赖 3.2）
  - 落地：新增 `web/src/modules/approvals/approvals.detail.jump.test.tsx`（3 例，`MemoryRouter` + `PathProbe` 记落点）：①真点真跳（点历史行编号链接 → `seenPath` 含 `/audit?detail=ev_LIVE…`、`aud02-detail` 在、`audE-link` 复制值含同一编号）；②查无（`aud10-no-event` + 编号逐字回显 + 回程 `/approvals?tab=history` + `aud02-detail` 为 null + 该编号审计行 0）；③窄窗不吃 detail（点 `aud01-filter-window-24h` 后详情仍在、地址仍带 detail）。只复用 3.2 的审计详情页，不加路由、不加读口。
  - 逼出一个真缺陷并修复：行主体是 `role="button"`（`onClick=onOpen`），行内编号 `<Link>` 未拦冒泡 ⇒ 真点击时链接导航与行把手同时生效，地址变成 `/approvals?…&id=ap_…`，人停在审批台抽屉里到不了审计页。修法：`ApprovalLedgerRow.tsx` 给该 `<Link>` 加 `onClick={(event) => event.stopPropagation()}`。只有「真点真跳」用例能发现，只断言 href 会全绿。
  - 两处变异各验红一次（写进 evidence）：M1 `to={`/audit?detail=…`}` → `to="/audit"` ⇒ 例①红；M2 删掉 `aud10-back-to-approvals` ⇒ 例②红；各只打红自己那条，反向替换还原后 3 passed（不用 `git checkout`，会冲掉未提交的修复）。
  - 实机：`readout-5-2-jump.json` `ok:true`——历史页 7 条编号链接且 label 与 href 目标逐字相同；真点击落 `…/audit?detail=ev_954362D9A8FF4DB8AA5430F9E2`（无 `id=ap_` 泄漏）、`aud02-detail` 1；查无腿编号回显、回程正确、`detailCount 0`、该编号审计行 0（页面自身普通列表仍 36 行，清空列表反而是另一种谎）。图 `5-2-jump-history.png`/`-detail.png`/`-missing.png`。
  - 证据：`openspec/changes/console-approvals-trail/evidence-5.2.md`（五条硬口径对位 / 变异表 / 真缺陷与修法 / 实机读数 / 诚实登记 / 自验）。
  - 自验：`tsc -p tsconfig.app.json` **0**；本档 **3 passed**；`src/modules/approvals` **597 passed / 3 failed（600）**（3 红为既存 ApprovalParity R78×2 / caliber R92）；`npm run build` → entry **`assets/index-CGGZq564.js`**，9122 root/entry 均 200。
- [x] 5.3 9122 实机两档（1440/375）截图与 DOM 读数，证明 chips 可见、mine 视图可达、
  引用门无 0 值（M，依赖 1–4）
  - 落地：探针 `docs/_artifacts/approvals-trail/_probe-5-3-shots.mjs`，两档 × 四面 = 8 张视口图（`fullPage:false`，壳层 `h-dvh`）：`5-3-history-{1440x900,375x812}.png`（目标 `apr5-history-count` + 16 个 `apr5-auditref-*`）、`5-3-audit-live-*`（`aud02-detail`）、`5-3-audit-missing-*`（`aud10-no-event`/`-event-id`/`-back-to-approvals`）、`5-3-pending-trail-*`（`apr5-trailmap`）。审批详情用真 `approvalId`（会话内读 `/api/approvals?status=all&limit=5` 取首条 `ap_0C67930A766D4AA49E4B5B44EC`），关系链审计腿 `data-audit=ok` + 真 `ev_` 链接。
  - 机器判据：8/8 图 `docWidth == bodyWidth == innerWidth`（1440 / 375）；目标 testid 命中且文本非空；逐元素判据只报「画到视口右缘外且无可滚祖先」与「表宽于容器却滚不动」两类，有意截断（ellipsis/trunc/sr-only/absolute）豁免；`tables: []` 逐张为空（本 change 两面用 div 栅格，无 `<table>`，故「表格容器内滚动」无适用对象）；375 查无页三件 `horizontallyInside` 全 true。
  - 视觉复核两轮各抓一处真缺陷，均已修：①375 历史表原把「编号」列 `display:none`（历史决策在窄屏失去审计反查入口）⇒ 改四列常驻 `time/item/status/ref`（`48px minmax(0,1fr) 52px 88px`），只让两人列/耗时/备注/操作让位；②关系链 chip 被长编号挤成竖排单字 ⇒ `.apr5-trailmap__kind { flex:0 0 auto; white-space:nowrap }`。另修首轮发现的「发布链状态机串 375 撑破视口」（`PendingCards.tsx` 加 `apr5-wrap` + `.apr5-wrap{white-space:normal;overflow-wrap:anywhere}`）。两条新判据已钉进探针（chip `nowrap` 且高 ≤24；`apr5-lrow__ref` 可见、宽 >20、右缘 ≤ 视口）。
  - 读数：修后 chip 32/42/52 × 20px `nowrap`；375 编号列宽 88、右缘 355；`readout-5-3-shots.json` **ok:true / fails:[]**。第二轮复核两张 375 图 A/B/C 全通过，遗留仅「→」孤行与长 ID 串中折行（旧状）。
  - 证据：`openspec/changes/console-approvals-trail/evidence-5.3.md`（六节，含两轮视觉表与总结账）。
  - 自验：`tsc -p tsconfig.app.json` **0**；`vitest run src/modules/approvals` **597 passed / 3 failed（600）**（3 红为既存 ApprovalParity R78×2 / caliber R92）；`npm run build` → entry **`assets/index-DY7LxLCH.js`**、主样式 `assets/index-DzgkZGVJ.css`、density 块 `assets/approvals-density-C9vysrWv.css`，9122 `/` 引同一 entry 且三者均 200。

## 6. 收尾

- [x] 6.1 `openspec archive console-approvals-trail`，把 `approvals-trail` 并入主
  specs（S，依赖 1–5 全部完成）
  - 准予留痕：总控 2026-12-01 独立核过盘（delta `### Requirement` 4 条、`#### Scenario` 8 条、
    `读口接入后` 0 命中、`proposal.md` 第 48 行「## 未纳入本次变更（转出）」在、`validate --strict` valid）
    后回「准予归档」。
  - 执行：`openspec archive console-approvals-trail -y --json` → `archivedAs: 2026-12-01-console-approvals-trail`，
    `specsUpdated: true`，totals **added 4 / modified 0 / removed 0 / renamed 0**。
  - 随迁 **16 个文件**（design / 13 份 evidence / proposal / specs/approvals-trail/spec.md / tasks），无丢失。
  - 主 specs 新增 `openspec/specs/approvals-trail/spec.md`：`### Requirement` **4** 条、`#### Scenario` **8** 条；
    `接入后` / `读取时刻` 在该文件 grep **0 命中**（未实现的 SHALL 未随归档带进主 spec）。
  - `openspec validate --all` 尾行：`Totals: 17 passed, 0 failed (17 items)`；`openspec list` 不再列该 change。
  - git 坑：`git add` 新 archive 路径不暂存旧路径删除，须再 `git add openspec/changes/console-approvals-trail`；
    看暂存用 `git diff --cached --name-status`。
