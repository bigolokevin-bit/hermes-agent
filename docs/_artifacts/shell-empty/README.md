# shell-empty — EmptyBlock 归位与两处空态迁移的取证

## 结论口径

- `components/console/EmptyBlock.tsx` 是 `pages/EmployeesPage.tsx` 里那个空态块的归位件，
  实现逐字照搬；唯一新增是可选 `testId`（取证/断言锚点），不传时 DOM 与搬前一致。
- 迁移点 1：`web/src/pages/EmployeesPage.tsx` 的员工列表空态（现由公共件渲染，文案未改一个字）。
- 迁移点 2：`web/src/modules/tenant/TenantQuotaPage.tsx` 的空态（强制预览 `?state=empty` 与
  真·空态共用同一处块，两处都换成公共件，文案未改一个字）。

## 未迁的处

- `web/src/modules/employees/EmployeesModulePage.tsx:1924` 的**线上**员工列表空态带「新建员工」
  （以及筛选态下的「清除筛选」）按钮，`EmptyBlock` 表达不了动作，按任务约束保留原样。
  本仓库里 `/employees` 的 live slot 就是这个模块页；`pages/EmployeesPage` 自 R38 起不再是 live slot
  （见 `web/src/App.tsx` 里 `EmployeesModulePage` 上方的注释）。
- `web/src/modules/tenant/TenantQuotaPage.tsx` 的 `?state=error` 预览腿带「重试」按钮，同样保留。

## 图怎么来的

`/tenant-quota` 在本构建里是导航占位页、`/employees` 是 `EmployeesModulePage`，两个迁移点都不是
可直接访问的 live 路由，所以用临时取证入口渲染同一个组件（不是截图旧 dist）：

- `harness/harness.html` + `harness/harness.tsx`：拷回 `web/` 下、跑 `web/node_modules/.bin/vite --port 5199`，
  访问 `/__empty-harness.html?variant=before-employees|after-employees|before-tenant|after-tenant`。
- `before-*` 渲染的是 `git show 04b6176dda:web/src/pages/EmployeesPage.tsx` 与
  `git show 04b6176dda:web/src/modules/tenant/TenantQuotaPage.tsx` 的**原文**（逐字复制成静态片段），
  与 `after-*` 用同一份 `index.css` / `tenant.css`、同一 viewport，差异只剩容器归位本身。
- `probe.mjs` 出图与读数：`node docs/_artifacts/shell-empty/probe.mjs`（默认 BASE=http://127.0.0.1:5199）。
  视口截图（`fullPage` 在这张脸是 no-op），`domcontentloaded` + 正文长度两次采样一致才截。

## 读数

`readout.json` 每条：图路径 / viewport / 选择器 / boundingBox / `scrollWidth` 与 `innerWidth` 是否相等 /
两句文案是否逐字命中。8 张图全部 `equal=true`（375 无横向溢出）、`hits=2/2`。

- employees：搬前搬后像素差 `magick compare -metric AE` = 4.15 px（AA 噪声），文案完全一致。
- tenant：容器从「h2 + p 的 ten4 卡片」变成公共空态（图标 + 标题 + 说明 + 占位条），文案逐字不变。
