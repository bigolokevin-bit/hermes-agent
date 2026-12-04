import { describe, expect, it } from "vitest";

import { auditPageFrom } from "@/modules/audit/model";

import {
  RECENT_WINDOW_DAYS,
  recentActionRows,
  recentWindow,
  recentWindowNote,
  recentWindowTitle,
} from "./recentAdminActions";

const WIRE = {
  events: [
    {
      eventId: "ev_1",
      occurredAt: "2026-12-03T12:08:18.790Z",
      actor: { type: "system", id: "employee-api" },
      action: "employee.created",
      resource: { type: "employee_config_proposal", id: "prop_1" },
      outcome: "success",
    },
    {
      eventId: "ev_2",
      occurredAt: "2026-12-01T02:20:56.139Z",
      actor: { type: "human", id: "1" },
      action: "task.created",
      resource: { type: "task", id: "tk_B1703539FF4D47E6859BB960DE" },
      outcome: "denied",
    },
    {
      eventId: "ev_3",
      occurredAt: "2026-11-30T00:00:00.000Z",
      actor: { type: "human", id: "2" },
      action: "something.unmapped",
      // 既无类型也无 id：audit model 的标签是 `—`，这一屏不许铺破折号。
      resource: {},
      outcome: "pending",
    },
  ],
  limit: 8,
  cursor: null,
  hasMore: false,
};

describe("最近管理员操作 · 窗口", () => {
  it("窗口正好是 N 天，两端都是 ISO instant", () => {
    const now = new Date("2026-12-04T01:00:00.000Z");
    const win = recentWindow(now);
    expect(win.days).toBe(RECENT_WINDOW_DAYS);
    expect(win.to).toBe("2026-12-04T01:00:00.000Z");
    expect(win.from).toBe("2026-11-27T01:00:00.000Z");
    expect(Date.parse(win.to) - Date.parse(win.from)).toBe(RECENT_WINDOW_DAYS * 86_400_000);
  });

  it("口径行说「窗口」与「拒绝无过滤扫描」，不说「最近 N 条」", () => {
    const note = recentWindowNote(RECENT_WINDOW_DAYS);
    expect(note).toContain("只取最近 7 天");
    expect(note).toContain("不接受无过滤全表扫描");
    expect(note).toContain("窗口之外的操作不在此列");
    const title = recentWindowTitle(recentWindow(new Date("2026-12-04T01:00:00.000Z")));
    expect(title).toContain("from 2026-11-27T01:00:00.000Z");
    expect(title).toContain("to 2026-12-04T01:00:00.000Z");
  });
});

describe("最近管理员操作 · 行映射", () => {
  it("用审计页已有的中文视图，结果带 pill 色调", () => {
    const rows = recentActionRows(auditPageFrom(WIRE));
    expect(rows).toHaveLength(3);

    expect(rows[0].at).toBe("2026-12-03 20:08:18");
    expect(rows[0].atTitle).toBe("2026-12-03T12:08:18.790Z");
    expect(rows[0].actor).not.toBe("");
    expect(rows[0].action).toBe("新建数字员工");
    expect(rows[0].resource).toContain("prop_1");
    expect(rows[0].outcome).toBe("成功");
    expect(rows[0].tone).toBe("ok");

    expect(rows[1].outcome).toBe("失败（被拒）");
    expect(rows[1].tone).toBe("bad");
    // 未映射的动作码不冒充中文名，原始码也不上屏。
    expect(rows[2].action).toBe("其他事件");
    expect(rows[2].tone).toBe("warn");
    // 有类型无 id 的资源：audit model 给 `—`，这一屏换成「对象未标注」。
    expect(rows[2].resource).toBe("对象未标注");
  });

  it("按 limit 截断，不把截断后的行数说成总数", () => {
    const rows = recentActionRows(auditPageFrom(WIRE), 2);
    expect(rows.map((row) => row.key)).toHaveLength(2);
    expect(rows[1].outcome).toBe("失败（被拒）");
  });

  it("读不到页（null）就是零行，不编占位行", () => {
    expect(recentActionRows(null)).toEqual([]);
    expect(recentActionRows(auditPageFrom({ nope: true }))).toEqual([]);
  });
});
