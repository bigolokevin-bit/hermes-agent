# console-a11y-baseline Specification
## Purpose
让控制台在键盘、低视力与动效敏感三类使用者面前可用：焦点序与视觉序一致、折叠状态可读、
辅助文字不小于 12px 且满足对比度、触控目标不小于 44px、动效可降级。

## ADDED Requirements
### Requirement: R-A11Y-1 键盘可达且焦点序与视觉序一致
The system SHALL 让页面上的可交互元素可被键盘依次到达，焦点顺序与视觉顺序一致；
被遮挡、已收起或不可用的元素 SHALL NOT 获得焦点。

#### Scenario: 工具条键盘遍历
- **WHEN** 使用者用 Tab 键遍历页面工具条
- **THEN** 焦点依次经过可见动作，不跳入被收起的筛选项

#### Scenario: 空态下的焦点
- **WHEN** 页面处于空态且没有主操作
- **THEN** 焦点不停留在不可见或已删除的按钮上

### Requirement: R-A11Y-2 折叠与抽屉以可读状态呈现
The system SHALL 用可读的展开状态标注折叠与抽屉入口，并在展开后使内容可达；
仅靠位移或透明度表达开合的控件 SHALL NOT 作为唯一状态信号。

#### Scenario: 窄屏筛选开关
- **WHEN** 使用者在 375 宽度展开筛选
- **THEN** 开关的状态从「收起」变为「展开」，且内容可读可操作

### Requirement: R-A11Y-3 辅助文字不小于 12px
The system SHALL 让可见辅助文字与说明的最小字号为 12px；
成句文案 SHALL NOT 以 10–11px 呈现。

#### Scenario: 页面辅助说明
- **WHEN** 使用者在任一页查看 help 与口径说明
- **THEN** 辅助文字字号不小于 12px

### Requirement: R-A11Y-4 颜色不单独承载状态且满足对比度
The system SHALL 用「圆点或图标 + 文字」表达状态，颜色只作辅助；正文与背景、
辅助文字与背景的对比度 SHALL 达到 WCAG AA 正文要求。

#### Scenario: 状态签
- **WHEN** 页面呈现已连接、待验证与失败
- **THEN** 每个状态都有文字，不只靠红色或绿色区分

#### Scenario: 深色底辅助文字
- **WHEN** 辅助文字位于深色底
- **THEN** 其对比度满足 AA 正文要求，且字号不小于 12px

### Requirement: R-A11Y-5 交互目标不小于 44×44 CSS 像素
The system SHALL 让按钮、开关与行内动作的可点区域不小于 44×44 CSS 像素；
窄屏下主操作 SHALL 整行宽或吸底呈现。

#### Scenario: 窄屏行内动作
- **WHEN** 使用者在 375 宽度点击行内动作
- **THEN** 可点区域不小于 44×44，且不与相邻动作重叠

#### Scenario: 保存在窄屏
- **WHEN** 表单变脏后保存可用
- **THEN** 保存以整行宽或吸底出现，一次只有一个主按钮

### Requirement: R-A11Y-6 动效尊重减少动态偏好
The system SHALL 在系统声明减少动态时停用非必要动效；
状态反馈与折叠动效 SHALL 保持短时且不阻塞操作。

#### Scenario: 系统要求减少动态
- **WHEN** 使用环境声明减少动态
- **THEN** 保存反馈与折叠不再播放位移或淡入过渡
- **AND** 状态结果仍可读
