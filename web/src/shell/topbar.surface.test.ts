// 顶栏面包屑的**行为**用例（不是源码契约）：同一分区两种地址形制必须给出同一读数，
// 非法分区值不得被当成一个分区。锁的是 `consoleSurface` 的纯函数输出。
// 覆盖规格 Scenario: 从分区点「员工详情」
// 覆盖规格 Scenario: 查询串形制的配置分区
// 覆盖规格 Scenario: 无法识别的分区取值
import { describe, expect, it } from "vitest";

import { consoleSurface } from "./TopBar";

const detail = "/employees/emp_217A91BA995044DFBB3E2E940B";

describe("consoleSurface · 分区读数", () => {
  it("模块页只出分组一段：本页名归 h1，末段不自指", () => {
    const s = consoleSurface("/employees", "")!;
    expect(s.trail.map((c) => c.label)).toEqual(["运营"]);
    // 第一段必须有站内 href（旧形制「只有一段且无 href」是这次的回归对象）。
    expect(s.trail[0].to).toBe("/overview");
    expect(s.title).toBe("数字员工");
    expect(s.backTo).toBe("/overview");
  });

  it("分组落地页自己不链自己，也不给返回钮", () => {
    const s = consoleSurface("/overview", "")!;
    expect(s.trail.map((c) => c.label)).toEqual(["运营"]);
    expect(s.trail[0].to).toBeUndefined();
    expect(s.backTo).toBeNull();
  });

  it("面包屑不含当前页名：全站模块页不得出现与 h1 同字的一段", () => {
    const routes: Array<[string, string]> = [
      ["/overview", ""],
      ["/employees", ""],
      ["/audit", ""],
      ["/work", "?tab=runs"],
      ["/metrics", ""],
    ];
    for (const [pathname, search] of routes) {
      const s = consoleSurface(pathname, search)!;
      // 祖先段至少一段（回得去），且一段都不许等于本页名（否则 h1 会被念两遍）。
      expect(s.trail.length).toBeGreaterThan(0);
      expect(s.trail.map((c) => c.label)).not.toContain(s.title);
    }
  });

  it("裸详情落工作台层级：末段是员工详情，标题也是员工详情", () => {
    const s = consoleSurface(detail, "")!;
    expect(s.trail.map((c) => c.label)).toEqual(["运营", "数字员工"]);
    expect(s.title).toBe("员工详情");
    expect(s.trail[0].to).toBe("/overview");
    expect(s.trail[1].to).toBe("/employees");
    // 返回钮回父列表，不是回分组落地页。
    expect(s.backTo).toBe("/employees");
  });

  it("路径段形制与查询串形制给出同一分区读数", () => {
    const byPath = consoleSurface(`${detail}/config`, "")!;
    const byQuery = consoleSurface(detail, "?zone=config")!;
    expect(byPath.title).toBe("配置");
    expect(byQuery.title).toBe("配置");
    expect(byQuery.trail.map((c) => c.label)).toEqual(byPath.trail.map((c) => c.label));
    expect(byPath.trail.at(-1)!.to).toBe(detail);
    // 分区页的返回钮回该员工工作台（最深的一段可点祖先），不是回分组落地页。
    expect(byPath.backTo).toBe(detail);
    expect(byQuery.backTo).toBe(detail);
  });

  it("非法分区值不冒充分区，落回工作台层级", () => {
    const s = consoleSurface(detail, "?zone=not-a-zone")!;
    expect(s.title).toBe("员工详情");
    expect(s.trail.map((c) => c.label)).toEqual(["运营", "数字员工"]);
  });

  it("五个分区各自有中文名，且末段都指回该员工", () => {
    const zones = ["workbench", "config", "tasks", "runs", "evidence"];
    const titles = zones.map((z) => consoleSurface(detail, `?zone=${z}`)!.title);
    expect(titles).toEqual(["员工详情", "配置", "任务", "运行", "证据"]);
  });
});
