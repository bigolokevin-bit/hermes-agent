# console-ui-consolidation

## 背景

控制台 25 个可见页签（9 个模块组）在 2026-12 的多轮检修后仍有 22 处一致的呈现问题：
窄屏（375）双栏塌陷与表格叠字、桌面工具条互相遮挡、表格列错位、趋势卡在「已确认没有」
时仍画无坐标骨架、每区域重复刷新与重复空态、正文直出接口路径与英文开发日志、辅助文字
10–11px、全站状态词有「真 0 / 未读到 / 缺读口 / 骨架 / 未接入」多套说法，以及员工配置
页把 10 个分类（含只读的提案与版本）铺成默认视图。

这些不是单页 bug，而是**同一套呈现口径没落地**：信息层级、响应式布局、文案与状态词、
无障碍基线。本 change 把口径写成可判定的行为规格，并按可独立派工的小批排在串行依赖上。

## 依据

- 视觉审 22 条（P0 0 / P1 6 / P2 16）：`docs/_artifacts/` 对应的 1440/375 截图族与
  `/private/var/folders/2b/bnpsyz450pn98w375q_803yw0000gn/T/opencode/ui-visual-audit-20261219.md`。
- 本轮补取证（whoami=200、375、overflow=0）：`docs/_artifacts/ui-usability-walkthrough-20261218/wave4g-open/`
  覆盖此前缺 375 的 `capabilities?tab=channels`、`identity?tab=departments`、
  `knowledge?tab=evidence`、三张 not-wired 页（calendar/integrations/forms）、以及员工详情
  `zone=tasks|runs|evidence`。同批取证发现员工证据区在 375 直出 `limit must be an integer…`
  原始报错串（400 `/agent-api/api/approvals`），归入文案口径条款。
- 配置页减法设计：`/private/var/…/ui-agent-config-redesign-20261218.md`（10 节 → 6 类、
  五态词表、逐条重写表、375 版式）。
- 现行正典：`openspec/specs/` 14 个能力（strict 全绿），本 change 不复制其条款，
  只补四个横切面：视觉层级、响应式布局、文案口径、无障碍基线。

## 本 change 只做一件事

把「同一套呈现口径」写成三份横切能力规格 + 一份无障碍基线，并按批次落到现有页面，
**不改路由语义、不新增读口与写口、不动后端契约**。

## 范围与分母

- 分母 = `web/src/shell/routes.ts` 的 **25 个可见页签**（9 模块组；`ROUTE_TABLE` 计数 60 行，
  其中可见 tab 25、detail-zone 4、view 深链 5、compat 19、not-wired 3、模块级兼容 7 等）。
- 另含 4 个员工详情分区（`?zone=config|tasks|runs|evidence`）与 3 张 not-wired 页（只做文案与
  375 可读，不承诺功能）。
- 明确排除：`/access` 与 `/identity?tab=roles` 的结构合并（需产品裁定，另案）；工作项详情
  六阶段条与证据结构；`StateChips` 五态映射的数据语义；已有「平台未提供」诚实口径的读口
  事实本身（本 change 只统一措辞，不改读数）。

## 未纳入本次变更（转出）

- 角色/访问两面合并（改 IA，超出「不搬结构」的边界）→ 另案。
- 服务端 400 根因（员工证据区 `limit` 参数）→ 属 BFF/域侧读口问题，本 change 只要求界面
  不直出原始串，并在取证任务里留复现命令。

## 非目标

- 不重命名路由、不改权限模型、不改 `routes.ts` 的 60 行台账计数。
- 不新增业务页、不新增写能力、不改后端接口。
- 不引入第三方设计系统或品牌配色；保留现有配色与三态分离。
- 不为「好看」改数据语义；「已确认没有」不得变成 0，缺口不得变成猜值。

## 产品裁定（暂定，可推翻）

1. 员工配置「配置变更提案 / 历史版本」移入证据区「变更记录」，配置栏只留一行链接；
   版本创建只在对应节内以「保存为新版本」出现。（理由：写口已撤，配置页无动作可做。）
2. `/access` 与 `/identity?tab=roles` 本波只统一文案，不合并结构。
3. 系统默认不可写字段：**不画控件**，只在该页「平台未提供」清单里一行。
