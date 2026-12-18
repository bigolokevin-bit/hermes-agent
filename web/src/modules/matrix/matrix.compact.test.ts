/**
 * 375 精简视图契约（wave-4G b5 / P2-7）。
 *
 * 精简列只做「渲染时隐藏」，不丢数据：buildPeopleRows 仍为全部列建格，
 * 展开「显示全部列」即可见工具、知识范围与部门。这里钉住精简集合与全量集合。
 */
import { describe, expect, it } from "vitest";

import { compactColumns, PEOPLE_COLUMNS } from "./matrix";

describe("matrix compact columns", () => {
  it("精简视图保留技能、四道门与缺口", () => {
    const keys = compactColumns([...PEOPLE_COLUMNS]).map((column) => column.key);
    expect(keys).toEqual(["skills", "v1", "v2", "v3", "v6", "gap"]);
  });

  it("全量列仍包含工具、知识范围与部门（隐藏不等于删除）", () => {
    const all = PEOPLE_COLUMNS.map((column) => column.key);
    for (const key of ["tools", "kb", "dept"]) expect(all).toContain(key);
    expect(all.length).toBeGreaterThan(compactColumns([...PEOPLE_COLUMNS]).length);
  });
});
