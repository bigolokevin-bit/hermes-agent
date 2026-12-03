# employee-live-config Specification

## ADDED Requirements

### Requirement: 单字段即时生效

The system SHALL 允许管理员单独修改员工的预算、知识范围、技能、授权、响应策略与记忆范围，
保存后立即成为该员工的生效配置，不要求发布新版本。

#### Scenario: 调整预算上限
- **WHEN** 管理员在「预算与成本」修改上限并保存
- **THEN** 返回成功并显示新的生效上限
- **AND** 不产生新版本，历史版本列表条数不变

#### Scenario: 调整知识范围
- **WHEN** 管理员增删该员工可访问的知识分区并保存
- **THEN** 生效配置立即反映新范围
- **AND** 界面标明该字段已覆盖当前版本的同类字段

### Requirement: 版本退为快照

The system SHALL 保留版本发布作为历史快照，且不再作为上述字段的唯一修改通道。

#### Scenario: 主动固化
- **WHEN** 管理员选择「把当前配置固化为新版本」
- **THEN** 生成一个包含当前实时配置的新版本
- **AND** 实时配置层清空覆盖，生效值与该版本一致

### Requirement: 改动可追溯

The system SHALL 为每次实时配置改动写一条审计，只记录字段名与来源，不记录字段正文。

#### Scenario: 改预算
- **WHEN** 管理员修改预算上限
- **THEN** 审计出现一条来源为 live 的记录，包含被改字段名
- **AND** 记录中不含预算数值正文以外的敏感内容
