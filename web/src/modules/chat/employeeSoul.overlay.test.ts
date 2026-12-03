// 覆盖规格 Scenario: 查看某员工的补充说明
//
// 补充说明层（Hermes 的 `agent.system_prompt`）承载组织上下文，不承载身份：
// 身份、职责边界、说话方式一律以 SOUL.md 为准。这条用例钉住三件事——
// ①内容是员工/岗位/生效版本；②显式让位给身份正文；③层不被置空。
import { describe, expect, it } from "vitest";
import { composeEmployeeOverlay } from "@/modules/chat/employeeSoul";

const source = {
  name: "小鲤",
  title: "质量岗",
  department: "质量部",
  jobDescription: "负责控制台契约与回归。",
  triggers: ["被指派"],
  mode: "sync",
  versionNo: "3",
  effectiveFrom: "2026-11-20T00:00:00Z",
};

describe("补充说明层（组织上下文）", () => {
  it("写清员工、岗位与当前生效版本，并显式让位给身份正文", () => {
    const text = composeEmployeeOverlay(source);
    expect(text).toContain("## 组织上下文");
    expect(text).toContain("- 员工：小鲤");
    expect(text).toContain("- 岗位：质量岗（质量部）");
    expect(text).toContain("- 当前生效版本：v3（自 2026-11-20 起）");
    expect(text).toContain("身份、职责边界与说话方式以 SOUL.md 为准");
  });

  it("带受管标记（手改会被下次打开覆盖），且不为空——这一层不许被删成空串", () => {
    const text = composeEmployeeOverlay(source);
    expect(text.startsWith("<!--")).toBe(true);
    expect(text).toContain("控制台维护");
    expect(text.trim().length).toBeGreaterThan(40);
  });

  it("没有版本号时不编一个版本出来", () => {
    const text = composeEmployeeOverlay({ ...source, versionNo: null });
    expect(text).not.toContain("当前生效版本");
    expect(text).toContain("- 员工：小鲤");
  });
});