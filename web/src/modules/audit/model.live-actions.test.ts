// @vitest-environment node
// The 2026-12-04 live sample: every `action` the running BFF really carried in
// a 14-day window either has a Chinese label or is deliberately left verbatim.
// The audit page used to print 其他事件 for the config-proposal rows the
// identity card was showing; the fix is the label table plus the filter list,
// and these two tests are what keeps the pair from drifting apart again.
import { describe, expect, it } from "vitest";
import { actionView, eventTypeChoices, LIVE_ACTION_CODES, OTHER_ACTION_LABEL } from "./model";

// Distinct `action` values, counted off /agent-api/api/audit over 2026-11-20 →
// 2026-12-04 (388 events, 26 actions). Sample script:
// docs/_artifacts/plan-20261203/audit-action-codes-probe.mjs
const SAMPLED: [code: string, label: string][] = [
  ["dispatch.event", "其他事件"],
  ["budget.ledger_entry_applied", "记录一笔预算流水"],
  ["recognition.unknown", "未识别的消息来源"],
  ["employee.updated", "修改数字员工配置"],
  ["approval.expired", "审批超时未处理"],
  ["employee.lifecycle.denied", "驳回员工生命周期变更"],
  ["employee.live_config_changed", "变更员工实时配置"],
  ["employee.version.created", "发布数字员工新版本"],
  ["employee.config_proposal.created", "提交配置变更提案"],
  ["grant.revoked", "收回权限"],
  ["grant.created", "授予权限"],
  ["task.created", "创建任务"],
  ["employee.access_mode_changed", "变更员工访问范围"],
  ["employee.create.denied", "驳回新建数字员工"],
  ["channel.event_ingested", "接收渠道事件"],
  ["budget.ledger_ensured", "核对预算账本"],
  ["employee.config_proposal.approved", "采纳配置变更提案"],
  ["employee.created", "新建数字员工"],
  ["task.transitioned", "变更任务状态"],
  ["budget.soft_alert_sent", "发出预算提醒"],
  ["employee.config_proposal.rejected", "驳回配置变更提案"],
  ["employee.access_member_removed", "移除员工白名单成员"],
  ["employee.access_member_added", "添加员工白名单成员"],
  ["grant.create.denied", "驳回授予权限"],
  ["approval.decided", "给出审批结论"],
  ["approval.denied", "驳回审批"],
];

describe("audit action vocabulary · 2026-12-04 live sample", () => {
  it.each(SAMPLED)("reads %s as %s", (code, label) => {
    const view = actionView(code);
    expect(view.label).toBe(label);
    expect(view.raw).toBe(code);
    // 其他事件 is the one code the table may refuse to name; everything else
    // must be a real reading, not the fallback.
    expect(view.known).toBe(label !== OTHER_ACTION_LABEL);
  });

  it("offers every sampled code in the filter, and offers each one under its own Chinese word", () => {
    const choices = eventTypeChoices();
    for (const [code, label] of SAMPLED) {
      expect(LIVE_ACTION_CODES).toContain(code);
      expect(choices.find((choice) => choice.value === code)?.label).toBe(label);
    }
  });

  it("never offers a filter choice that would render 其他事件 — except the one code deliberately left verbatim", () => {
    const unmapped = LIVE_ACTION_CODES.filter((code) => !actionView(code).known);
    expect(unmapped).toEqual(["dispatch.event"]);
  });
});
