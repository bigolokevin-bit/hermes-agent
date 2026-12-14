// @vitest-environment jsdom
/**
 * 名册四桶的读数纪律：任何一个分桶缺数，整组就不给——不能用 `?? 0` 把缺桶
 * 补成「这一桶确实是 0 人」，更不能让三桶相加冒充名册合计（禁假 0 / 禁部分和）。
 */
import { createElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ fetchJSON: vi.fn() }));
vi.mock("@nous-research/ui", () => ({
  Badge: ({ children }: { children?: ReactNode }) => createElement("span", null, children),
  Button: ({ children }: { children?: ReactNode }) => createElement("button", null, children),
  Card: ({ children }: { children?: ReactNode }) => createElement("div", null, children),
  CardContent: ({ children }: { children?: ReactNode }) => createElement("div", null, children),
}));

import { readRosterCounts } from "./EmployeesModulePage";

function body(patch: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    total: 12,
    byLifecycle: {
      active: 7,
      paused: 2,
      offboarding: 1,
      draft: 1,
      onboarding: 1,
      suspended: 0,
      archived: 0,
      ...((patch.byLifecycle as Record<string, unknown> | undefined) ?? {}),
    },
    ...patch,
  };
}

describe("readRosterCounts", () => {
  it("七个分桶齐全时按口径相加（受限=暂停+离职中+草稿+入职中，停用=暂停用+归档）", () => {
    const got = readRosterCounts(body());
    expect(got).toEqual({ total: 12, active: 7, limited: 5, stopped: 0 });
  });

  it("任一分桶缺数就整组返回 null，不把缺桶当成 0", () => {
    const missing = body();
    delete (missing.byLifecycle as Record<string, unknown>).draft;
    expect(readRosterCounts(missing)).toBeNull();
  });

  it("分桶不是数字（字符串/布尔）也不认", () => {
    expect(readRosterCounts(body({ byLifecycle: { paused: "2" } }))).toBeNull();
    expect(readRosterCounts(body({ byLifecycle: { paused: true } }))).toBeNull();
  });

  it("缺 total 或 byLifecycle 不是对象时返回 null", () => {
    expect(readRosterCounts({ byLifecycle: { active: 1 } })).toBeNull();
    expect(readRosterCounts({ total: 3, byLifecycle: [] })).toBeNull();
  });
});
