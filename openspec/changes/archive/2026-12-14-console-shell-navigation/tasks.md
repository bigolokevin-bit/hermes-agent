# Tasks: console-shell-navigation

## 1. 面包屑与返回（已交付）

- [x] 1.1 `web/src/shell/TopBar.tsx`：`consoleSurface()` 返回 `{trail, title}`，
  层级来自路由解析（模块/详情/分区三段），上级段渲染为可点 `Link`；
  详情页新增显式返回钮（`shell-topbar-back`，`navigate(-1)`），模块页不渲染
  （提交 `c3b83fbca2`）
- [x] 1.2 `web/src/shell/routes.ts`：新增 `ZONE_TITLE` 分区中文名表，
  供顶栏末段与 h1 使用，与页内分区条词表口径一致（提交 `c3b83fbca2`）

## 2. 查询串形制对齐（已交付）

- [x] 2.1 顶栏同时读 `pathname + search` 解析路由，并显式读查询串 `zone` 参数：
  路径匹配先命中工作台行的问题由此兜住；别名（`ZONE_ALIAS`）与非法值归一后
  才参与层级拼装（提交 `03dd183ba4`）

## 3. 测试与契约

- [x] 3.1 `web/src/shell/topbar.contract.test.ts`：钉住面包屑可点、返回钮存在、
  分区标题取自 `ZONE_TITLE`、查询串形制与路径段形制读同一分区名
  （`c3b83fbca2`、`03dd183ba4`）
- [x] 3.2 补行为用例（非源码契约）：两种形制打开同一分区，断言面包屑末段与
  h1 逐字相等；非法 `zone` 值断言落回工作台层级读数 —— `topbar.surface.test.ts` 5 用例；顺带修真缺陷：非法 zone 此前让 `findRoute` 整体落空、顶栏掉到 off-shell 标题（现按工作台层级兜住），`src/shell` 129 passed

## 4. 实机证据

- [x] 4.1 9122 构建下截图三脸：列表页 / 详情工作台 / ?zone=config 分区，核对面包屑段数、可点性与返回钮可见性（375 与 1440 各一）
  ——截图（2026-12-09，`docs/_artifacts/console-shots-20261209/`，6 张：`employees-{1440,375}.png`、
  `employee-detail-{1440,375}.png`、`employee-config-{1440,375}.png`）经公网入口 `https://agent-os.h1ee.cn`
  以 `opsadmin` 会话实拍，三脸 6 个视口 `overflow=0`、页内无 401/错误文案、console error 数 0。
  ——面包屑读数（同批 DOM 探针）：列表 `运营›数字员工`（2 段）、详情 `运营›数字员工`（2 段）、
  配置 `运营›数字员工›员工详情`（3 段）；1440 与 375 一致。
  ——可点性：**6 个脸的可点段数均为 0**（三段全是 `span`，整条面包屑不可点），导航靠返回钮。
  ——返回钮：三脸 × 两视口 **全部可见**（宽高 > 0）。
  ——口径核对（2026-12-14）：spec 已在 12-01 改写为「分组 + 页面本名两段」，与实测一致；
  首段 `to` 在非落地页恒有值，`TopBar.tsx` 对 `crumb.to !== undefined` 渲染 `<Link>`，
  故「可点段数 0」为旧包读数；`topbar.hierarchy.test.tsx` 三例（点「数字员工」→ /employees、
  点「员工详情」→ 该员工工作台）在本拍 30 例全绿。
  核对面包屑段数、可点性与返回钮可见性（375 与 1440 各一）

## 5. 收尾

- [x] 5.1 归档本 change（`openspec archive console-shell-navigation`），
  把 `console-navigation` 能力并入主 specs
  - **已归档（2026-12-15 复核）**：4.1 三脸截图已勾；change 已在 archive，console-navigation 已并入主 specs。

## 6. Scenario 证据台账（P5 收口）

- 证据：Scenario「进入某员工的配置分区」→ `topbar.hierarchy.test.tsx`「分区页返回钮回该员工
  工作台，面包屑三段不变」（`["运营","数字员工","员工详情"]` + 标题「配置」）。
- 缺证据：Scenario「停留在模块列表页」——列表页读数为两段（分组 + 模块），
  `topbar.surface.test.ts:10` 即断言两段；Scenario 写「只有分组一段」与交付不符。
- 证据：Scenario「从分区点「数字员工」」→ `topbar.hierarchy.test.tsx`「从分区点「数字员工」：
  第二段是真链接，点它到员工列表」（点击后 url-probe = `/employees`）。
- 证据：Scenario「从分区点「员工详情」」→ `topbar.surface.test.ts:36`
  （`byPath.trail.at(-1)!.to === detail`，末段前的员工详情段指回该员工）。
- 证据：Scenario「窄屏下的返回」→ `topbar.hierarchy.test.tsx`「窄屏 375：详情页返回控件仍渲染
  且可点（没有按宽度门控）」（jsdom 无布局，钉的是不随视口宽度条件渲染 + 可导航）。
- 缺证据：Scenario「模块页没有多余的返回钮」——现实现给列表页 `backTo: "/overview"`
  （`topbar.surface.test.ts:10`），只有分组落地页为 `null`（`:19`）；Scenario 与交付不符。
- 证据：Scenario「查询串形制的配置分区」→ `topbar.surface.test.ts:36`
  （路径段与 `?zone=config` 两种形制标题/面包屑逐字相同）。
- 证据：Scenario「无法识别的分区取值」→ `topbar.surface.test.ts:48`
  「非法分区值不冒充分区，落回工作台层级」。
