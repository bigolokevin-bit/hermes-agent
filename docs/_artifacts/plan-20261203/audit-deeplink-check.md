# 审批历史 →「在审计里打开这条已决事件」链路核查（2026-12-04 02:40）

结论：**深链是通的，不是假接。** 证据在手，别再当缺陷修。

## 链路
`ApprovalLedgerRow.tsx:147-160` 渲染 `<Link className="apr5-minilink apr5-lrow__auditlink"
to={`/audit?detail=${encodeURIComponent(eventId)}`}>`（path 形式，`/audit`，不是 hash）。
`AuditEventsModulePage.tsx:818` `const selected = params.get("detail") ?? params.get("id");`
（R31：地址是唯一事实源，`?id=` 保留旧链接兼容）→ `useAuditDetail(selected, null)`（:915）
→ 详情槽 `aud02-detail` 渲染 `AuditEventDetailBody`。

## 真机读数（9122，storageState=v4-auth-state.json，1440×900）
- 入口页 `#/approvals?tab=history`：3 条 minilink，href 形如
  `/audit?detail=ev_954362D9A8FF4DB8AA5430F9E2`，锚文本就是编号全 29 字符（375 折行修复后完整可见）。
- 直接打开 `/audit?detail=ev_954362D9A8FF4DB8AA5430F9E2`：
  `location.href` 保留 detail 参数；出现 `aud02-detail` / `aud02-detail-request-id` /
  `aud02-detail-details` / `aud02-detail-close` / `aud8-back-to-list`；
  详情正文含「审批单 · 4B5B44EC」「同一次操作 · 4B5B44EC」「本条摘要 ah_d0bd678…」
  「上一条摘要 ah_661db52…」（摘要链在详情里，不在列表）。
- 因此「点编号 → 审计里打开这一条」成立；列表页 hash 为空是 SPA 用 pathname+search 承载，
  **不能**用「main 里是否出现该编号字符串」当判据（详情槽以字段呈现，不回显编号原文）。

## 两个取证坑（下次别再踩）
1. 拼 URL 用 `BASE + href`，别 `BASE + "/" + href` —— 双斜杠会让 SPA 落到 overview，
   看起来像「链接失效」，其实是探针假阴性。
2. `?detail=` 在 path 形式上生效；判断详情是否打开看 `aud02-detail` 是否存在，
   不要 grep 编号字符串。
