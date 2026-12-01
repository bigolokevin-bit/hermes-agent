/**
 * duty 纯函数档（16e4f720cc 删掉 DutyPage 后的覆盖补偿）。
 *
 * 为什么要有这一档：`DutyPage.tsx` 及其 13 个测试随死实现删除，`dutyGates`、
 * `workbench`、`dutySlots` 三个模块从此只剩「被页面间接引用」而没有直接断言。
 * 删代码不该顺手把覆盖删成真空，所以这里按函数逐个钉住两件事：
 *   ① 判定的分支真的按状态走（不是恒开、不是恒关）；
 *   ② **拿不到读数时是 null，不是 0**——0 与「没读到」在屏上是两句话，
 *      折成 0 就是拿 0 冒充实数。
 */
import { describe, expect, it } from "vitest";
import {
  DUTY_GATES_OPEN,
  DUTY_REFRESH_INFLIGHT_REASON,
  DUTY_REFRESH_MIN_INTERVAL_MS,
  dutyGates,
} from "./dutyGates";
import {
  NO_COUNT,
  DUTY_LIST_CAP,
  detailsListNote,
  serverRowsOf,
  truncationClause,
  viewAllText,
} from "./dutySlots";
import {
  isoOrNull,
  queueApprovals,
  queueStats,
  readStamp,
  summaryStats,
  timeseriesStats,
  trimTimeseries,
  WB_TS_METRICS,
  WB_TS_RANGES,
} from "./workbench";

describe("dutyGates：同一状态不允许一处禁用一处可点", () => {
  it("全部空闲时四门皆开，只有日报导出恒占位", () => {
    const g = dutyGates({ loading: false, refreshing: false, allFailed: false });
    expect(g.refresh).toEqual({ enabled: true, title: null });
    expect(g.retry).toEqual({ enabled: true, title: null });
    expect(g.copy).toEqual({ enabled: true, title: null });
    expect(g.link).toEqual({ enabled: true, title: null });
    // 导出没有后端写接口：恒不可点，且原因句写明这不是故障。
    expect(g.exportDaily.enabled).toBe(false);
    expect(g.exportDaily.title).toContain("这不是故障");
    expect(DUTY_GATES_OPEN.exportDaily.enabled).toBe(false);
  });

  it("在飞时刷新与重试都关，原因句带同一句在飞说明", () => {
    const g = dutyGates({ loading: false, refreshing: true, allFailed: false });
    expect(g.refresh.enabled).toBe(false);
    expect(g.refresh.title).toContain(DUTY_REFRESH_INFLIGHT_REASON);
    expect(g.retry.enabled).toBe(false);
    // 复制也一起关：在飞时编号会变。
    expect(g.copy.enabled).toBe(false);
    // 链接只是导航，任何状态都不拦。
    expect(g.link.enabled).toBe(true);
  });

  it("节流窗口内刷新关，原因句写明秒数（由常量换算，不写死）", () => {
    const g = dutyGates({ loading: false, refreshing: false, allFailed: false, cooling: true });
    const seconds = Math.round(DUTY_REFRESH_MIN_INTERVAL_MS / 1000);
    expect(g.refresh.enabled).toBe(false);
    expect(g.refresh.title).toContain(`${seconds} 秒内再点一次`);
    // 节流只拦刷新：重试仍可用，否则一张失败卡要等满窗口。
    expect(g.retry.enabled).toBe(true);
    expect(g.copy.enabled).toBe(true);
  });

  it("首读未回时只拦复制，刷新仍是出路", () => {
    const g = dutyGates({ loading: true, refreshing: false, allFailed: false });
    expect(g.copy.enabled).toBe(false);
    expect(g.copy.title).toContain("还在读取");
    expect(g.refresh.enabled).toBe(true);
  });

  it("整页失败时复制关闭但编号仍留在卡上", () => {
    const g = dutyGates({ loading: false, refreshing: false, allFailed: true });
    expect(g.copy.enabled).toBe(false);
    expect(g.copy.title).toContain("编号仍在卡上可见");
    expect(g.retry.enabled).toBe(true);
  });
});

describe("dutySlots：数不到行数就是 null，不是 0", () => {
  it("形状漂移/缺键给 null，真空集合给真 0", () => {
    expect(serverRowsOf([])).toBe(0); // 真的是空集：0 条
    expect(serverRowsOf({ items: [] })).toBe(0);
    expect(serverRowsOf(undefined)).toBe(null);
    expect(serverRowsOf("not a body")).toBe(null);
    expect(serverRowsOf({})).toBe(null); // 上游没带 items：无从而知
    expect(serverRowsOf({ count: 0 })).toBe(null);
  });

  it("深链文案：null 明说没提供，不画 (0)", () => {
    expect(viewAllText(null)).toBe("查看全部 (数量未提供)");
    expect(viewAllText(0)).toBe("查看全部 (0)");
    expect(viewAllText(7)).toBe("查看全部 (7)");
  });

  it("截断披露只在打满请求上限时称非全量", () => {
    expect(truncationClause({ serverRows: null, unreadable: null, requestLimit: 50 })).toBe(
      "本轮返回条数未提供",
    );
    // 没打满：只报本轮条数，不推测「还有更多」。
    expect(truncationClause({ serverRows: 12, unreadable: null, requestLimit: 50 })).toBe(
      "本轮返回 12 条",
    );
    // 打满：明说非全量。
    expect(truncationClause({ serverRows: 50, unreadable: null, requestLimit: 50 })).toBe(
      "本轮返回 50 条（请求上限 50，非全量）",
    );
    // 没有请求上限：不能说非全量。
    expect(truncationClause({ serverRows: 50, unreadable: null, requestLimit: null })).toBe(
      "本轮返回 50 条",
    );
  });

  it("承接句三个数各有源，缺哪个就不说哪个", () => {
    expect(detailsListNote(NO_COUNT, 0)).toBe("本轮返回条数未提供");
    expect(detailsListNote({ serverRows: 20, unreadable: null, requestLimit: 20 }, DUTY_LIST_CAP)).toBe(
      `本轮返回 20 条（请求上限 20，非全量） · 这里列前 ${DUTY_LIST_CAP} 条`,
    );
    expect(detailsListNote({ serverRows: 3, unreadable: 2, requestLimit: null }, 3)).toBe(
      "本轮返回 3 条 · 2 条读不成行形，不计入明细",
    );
    // 无读不成形：不提「0 条读不成形」这种假读数。
    expect(detailsListNote({ serverRows: 3, unreadable: 0, requestLimit: null }, 3)).toBe(
      "本轮返回 3 条",
    );
  });
});

describe("workbench：采集时刻只认真 ISO，缺读数保持 null", () => {
  it("isoOrNull 只认带时区的 ISO-8601", () => {
    expect(isoOrNull("2026-12-01T10:00:00Z")).toBe("2026-12-01T10:00:00Z");
    expect(isoOrNull("2026-12-01T10:00:00+08:00")).toBe("2026-12-01T10:00:00+08:00");
    expect(isoOrNull("2026-12-01T10:00")).toBe(null); // 无时区：不是采集时刻
    expect(isoOrNull("2026-12-01")).toBe(null);
    expect(isoOrNull(1750000000000)).toBe(null);
    expect(isoOrNull(null)).toBe(null);
  });

  it("readStamp 多键择一，degraded 逐条取原因", () => {
    const s = readStamp({
      collected_at: "2026-12-01T02:00:00Z",
      available: false,
      degraded: [{ error: "审批读口超时" }, { source: "queue" }, "junk"],
    });
    expect(s.asOf).toBe("2026-12-01T02:00:00Z");
    expect(s.available).toBe(false);
    expect(s.degraded).toEqual(["审批读口超时", "queue"]);
    expect(readStamp({}).asOf).toBe(null);
  });

  it("summaryStats 缺 KPI 给 null，不退化成 0", () => {
    const body = {
      asOf: "2026-12-01T02:00:00Z",
      kpis: [
        { key: "runs", value: 12 },
        { key: "failed", value: 0 },
      ],
    };
    const stats = summaryStats(body);
    expect(stats.totals?.runs).toBe(12);
    expect(stats.totals?.failed).toBe(0); // 真 0：KPI 明确给了 0
    expect(stats.totals?.costUsd).toBe(null); // 没给：null
  });

  it("timeseriesStats 桶缺读数保 null，且**任一桶缺就不给合计**", () => {
    const partial = timeseriesStats({
      asOf: "2026-12-01T02:00:00Z",
      points: [
        { ts: "2026-11-30T00:00:00Z", value: 3 },
        { ts: "2026-12-01T00:00:00Z", value: null },
      ],
      window: { start: "2026-11-30T00:00:00Z", end: "2026-12-01T00:00:00Z" },
    });
    expect(partial.buckets?.map((b) => b.runs)).toEqual([3, null]);
    expect(partial.totals).toBe(undefined); // 部分和不是合计
    expect(partial.from).toBe("2026-11-30T00:00:00Z");

    const whole = timeseriesStats({
      points: [
        { ts: "2026-11-30T00:00:00Z", value: 3 },
        { ts: "2026-12-01T00:00:00Z", value: 4 },
      ],
    });
    expect(whole.totals?.runs).toBe(7);

    // 上游自带合计时以它为准；但它与点值不一致也不改写成部分和。
    const withTotals = timeseriesStats({
      points: [{ ts: "2026-12-01T00:00:00Z", value: 4 }],
      totals: { value: 99 },
    });
    expect(withTotals.totals?.runs).toBe(99);
  });

  it("trimTimeseries 保留日期轴并丢掉更宽窗口的合计", () => {
    const trimmed = trimTimeseries(
      { points: [{ ts: "a" }, { ts: "b" }, { ts: "c" }], totals: { value: 30 } },
      2,
    ) as { points: unknown[]; totals: unknown };
    expect(trimmed.points).toHaveLength(2);
    expect(trimmed.totals).toBe(null);
    // 形状漂移原样返回，不造空数组。
    const raw = { unexpected: true };
    expect(trimTimeseries(raw, 7)).toBe(raw);
  });

  it("queueStats 读失败不当空队列", () => {
    const failed = queueStats({ asOf: "2026-12-01T02:00:00Z", available: false, degraded: [{ error: "超时" }] });
    expect(failed.pending).toBe(undefined); // 不给 0
    expect(failed.reason).toBe("超时");

    const empty = queueStats({ asOf: "2026-12-01T02:00:00Z", total: 0 });
    expect(empty.pending).toBe(0); // 真 0 可以显示
    expect(empty.reason).toBe(undefined);

    // 没有 total 也没有错误原因：仍是未提供，不是 0。
    expect(queueStats({ asOf: "2026-12-01T02:00:00Z" }).pending).toBe(undefined);
  });

  it("queueApprovals 丢掉没有 id 的行，时刻只认真 ISO", () => {
    const rows = queueApprovals({
      items: [
        { id: "ap_1", title: "发消息", createdAt: "2026-12-01T02:00:00Z", timeoutAt: "bogus" },
        { title: "无 id" },
      ],
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].approvalId).toBe("ap_1");
    expect(rows[0].createdAt).toBe("2026-12-01T02:00:00Z");
    expect(rows[0].expiresAt).toBe(undefined); // 非法时刻不当成有效时间
  });

  it("时序读口接受的范围与指标是常量单一定源", () => {
    expect(WB_TS_RANGES).toEqual(["24h", "1d", "7d", "30d"]);
    expect(WB_TS_METRICS).toEqual(["runs", "failed", "costUsd"]);
  });
});
