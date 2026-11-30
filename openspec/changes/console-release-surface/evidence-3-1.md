# 3.1 对外上线面两档截图（1440×900 / 375×812）

日期：2026-12-01 ｜ 任务原文：`3.1 1440×900 与 375×812 两档截图（上线面四块可见、无横向溢出；S）`

## 一、取图口径

- 页面：`http://127.0.0.1:9122/approvals?tab=pending&view=release&employeeId=emp_86A81CE8FF6F42E187BCF2B540&action=lifecycle`（深链带员工与动作上下文，即 2.5 值班台链节的落点）。
- 视口：1440×900（无触摸）、375×812（`hasTouch` + `isMobile`），`deviceScaleFactor: 1`；凭据 `docs/_artifacts/parity-own/storageState.json`（凭据不入库）。
- 脚本：`docs/_artifacts/release-surface/_probe-3-1-shots.mjs`；每档新 context，`domcontentloaded` + 等 `apr5-release-surface` attached + 2.5s settle。
- 每档三张图（**视口图 + 两条滚动取证**）：
  - `release-3-1-<vp>.png`：进页面原始位置（顶部）；
  - `release-3-1-<vp>-unobservable.png`：`scrollIntoViewIfNeeded` 到 `apr5-release-unobservable`；
  - `release-3-1-<vp>-rollback.png`：滚到 `apr5-release-rollback-launch`（含下方配置回滚块）。

## 二、取图坑（第一轮被视觉复核打回，已修）

首版只截视口图，@observer 判定「证据不足型不通过」：1440 图里「不可观察」两块与「当前不可回滚」声明**全部在 900px 折叠线以下**，375 图更靠前，停在「有生效版本」一项——机器判据（`visible` = 有布局盒）虽真，但**人看的截图里没有这些块**。

结论：这类长页面验收不能只交视口图，必须对每个验收块 `scrollIntoViewIfNeeded` 后各截一张；机器侧的「visible」判据只能证明有布局，不能证明在取景范围内。已据此补拍 4 张滚动图（见上）。

## 三、机器判据（`readout-3-1-shots.json`，`ok:true / fails:[]`）

| 判据 | 1440×900 | 375×812 |
|---|---|---|
| 上线面渲染 | 是 | 是 |
| 标题含「对外上线」与员工名 | 「对外上线 · AgentOS 产品助理」 | 「对外上线 · AgentOS 产品助理」 |
| 标题可见且宽 > 0 | 是 | 是 |
| 四个动作入口 | 4 个 | 4 个 |
| 上线回滚块存在 | 是 | 是 |
| 上线回滚块写明「对外上线回滚」「当前不可回滚」 | 是 | 是 |
| 上线回滚块内按钮数 | **0** | **0** |
| 配置回滚块存在 | 是 | 是 |
| 不可观察·生效目标 可见/宽度 | 可见 / 1176px | 可见 / 353px |
| 不可观察·回滚基线 可见/宽度 | 可见 / 1176px | 可见 / 353px |
| 不可观察块行数（防竖排单字） | 40px ≈ 3 行 / 40px ≈ 3 行 | 55px ≈ 4 行 / 70px ≈ 5 行 |
| 滚动取证图已产出 | 2 张 | 2 张 |
| 文档 scrollWidth / clientWidth | **1440 / 1440** | **375 / 375** |
| body scrollWidth / innerWidth | 1440 / 1440 | 375 / 375 |

结论：两档均无横向溢出（文档宽 = 视口宽），标题在窄屏仍带员工名，不可观察两块在 375 下宽 353px、各 4–5 行（非竖排单字），上线回滚块写明「当前不可回滚」且块内零按钮。

## 四、视觉复核

四轮 @observer（同一 session），前置：静图能证明版面，不能证明「该块在取景内」——所以每验收块单独拍滚动图，并加机器判据 `logShotHasTable`。

| 轮次 | 看图 | 结论 | 处置 |
|---|---|---|---|
| 1 | 两档顶部图 | 部分通过：标题、四动作卡、无横溢均过；但不可观察两块与「当前不可回滚」在折叠线下未入镜；小节标题写作「回滚」而非「上线回滚」 | 探针加两条滚动取证（`-unobservable` / `-rollback`）+ 两条文案判据（含「对外上线回滚」「当前不可回滚」），重跑 ok:true |
| 2 | 四张滚动图 | 通过 3 项（1440 不可观察全宽 1176 单行；1440 回滚块零按钮 + 两句原因；375 不可观察宽 353 自然折行）；**挂口 1 项**：375 审计表右缘被裁（「生效时刻」只剩「生效时」、「审计编号」整列不可见） | 判为真缺陷：表无滚动容器 + 壳层 `overflow-x-hidden` ⇒ 表外包 `apr5-release-log-scroll`（`overflow-x:auto`）+ 表 `min-w-[520px]`；重建 entry |
| 3 | 重拍的两张 `-log-scrolled` | B/C 通过；A 不通过，但**原因是补拍没拍到表**（页面停在回滚区） | 探针改为先 `scrollIntoViewIfNeeded` + 400ms 再拉 `scrollLeft` 再截；加判据 `logShotHasTable`；重跑 ok:true |
| 4 | 375 `-log-scrolled` 放大核验 | **通过**：表头行 y≈318、5 行数据 y≈340–530；「审计编号」表头 x≈165–215 完整，5 条 ev_ 编号逐条与 1440 版字符级一致；「生效时刻」四字完整、5 个时间值各折两行且秒数不越界；无竖排、无页面级溢出（右侧文字止于 x≈340）。口径说明：拉满态左缘「动作」列滚出、「操作者」只剩末字属容器内滚动裁切，与左端帧合证「可横滚、两端各自完整」 | 收口 |

三轮里抓到 **1 个真缺陷**（审计表无滚动容器，窄屏被壳层裁切）与 **1 个探针取证错误**（补拍没拍到目标块，靠 `logShotHasTable` 才暴露）；两者都修在源头，不带缺陷勾选。

## 五、与总控四条判据的对应

1. 两档整页图，文件名带视口：`release-3-1-1440x900.png` / `release-3-1-375x812.png`，另有 4 张滚动取证图；375 文档宽 375 = 视口宽。
2. 两档都能看到「对外上线 · AgentOS 产品助理」：标题文本与 `visible` 均实测。
3. 不可观察两列在 375 下宽 353px、各 4–5 行，非竖排单字；判据含「宽度 ≥ 120px」「行数 ≤ 6 行」两条硬闸。
4. 两图路径与两档 scrollWidth/clientWidth 读数见第三节表。

## 六、诚实登记

- 图为视口截图（非 fullPage）：页面在外壳内滚动，`fullPage` 在该壳下是 no-op 且易超时（此前 change 已记录）。因此对折叠线以下的验收块另拍滚动图，不靠 fullPage。
- 图内不含任何账号口令；登录态文件未入库。
- 本拍零源码改动；上线回滚块仍是「当前不可回滚 + 原因」的说明块，块内按钮数实测 0（与 2.4a 的 blocked 状态一致）。

## 七、自验

- `npx tsc --noEmit -p tsconfig.app.json` → **exit 0**（本拍零源码改，未重建 dist，9122 仍引 `assets/index-KMz5vUWA.js`）。
- 探针可重跑：`node docs/_artifacts/release-surface/_probe-3-1-shots.mjs`。

## 补证（第三轮复核后）：记录表窄屏改为容器内横向滚动

第二轮复核给出「有条件通过」：四块（不可观察·生效目标 / 不可观察·回滚基线 / 对外上线回滚 / 配置回滚）两档都完整可读、按钮边界正确，但 375 下「上线动作记录」表右缘被裁、「审计编号」列不可见，静图无法证明它是不是滚动容器。

- 真实情况：表原本是 `w-full min-w-0`，**没有滚动容器**，窄屏列被挤压、壳层 `overflow-x-hidden` 把右缘裁掉 ⇒ 属真实缺陷（不是「设计上可滚」）。
- 修复（`ReleaseSurface.tsx`）：表外包 `<div data-testid="apr5-release-log-scroll" data-scroll="x" class="overflow-x-auto" tabIndex={0}>`，表改为 `min-w-[520px]`。页面级宽度不受影响（仍 375），表格在容器内横向滚动。
- 机器读数（`readout-3-1-shots.json` 重跑 `ok:true / fails:[]`）：

| 视口 | 容器 clientW | 表 scrollW | overflowX | 滚动腿 before→after（max） | 最右列 |
|---|---|---|---|---|---|
| 1440×900 | 1176 | 1176 | auto | 0 → 0（max 0，无需滚动） | 「审计编号」完整在容器内 |
| 375×812 | 353 | 627 | auto | 0 → 274（max 274） | 「审计编号」完整进入容器视野 |

- 新增判据三条（两档都跑）：容器存在且 `overflow-x` 为 auto/scroll；表头第三列逐字「生效时刻」；滚到最右后第四列表头逐字「审计编号」且右缘落在容器内。
- 新增图：`release-3-1-{1440x900,375x812}-log-scrolled.png`。
