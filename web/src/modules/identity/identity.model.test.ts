// @vitest-environment jsdom
/**
 * 人员与访问读数层（modules/identity/model.ts）纯函数契约。
 *
 * 钉住四件事：
 *  1) 台账行缺 id 或缺姓名的整行丢弃——不造「未命名」占位行；
 *  2) 副行数字全由行派生（在职 = active，待激活 = draft），不补 0；
 *  3) 部门分桶只数台账里写了的部门，未写的单列「未归属」；
 *  4) 404/501/503 = 未接线、403 = 无权限，两条腿互斥。
 */
import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api-error";
import {
  departmentBuckets,
  departmentsFrom,
  deptForest,
  filterMembers,
  isDenied,
  isUnwired,
  lifecyclePill,
  membersFrom,
  memberSummary,
  roleBuckets,
  shortCode,
  toMember,
  type DeptRow,
  type MemberRow,
} from "./model";

const rows: MemberRow[] = [
  { id: "emp_217A91BA995044DFBB3E2E940B", name: "质检助理", title: "质检", department: "客服中心", lifecycle: "active", updatedAt: null, owner: null, role: null },
  { id: "emp_86A81CE8FF6F42E187BCF2B540", name: "产品助理", title: "产品助理", department: "产品部", lifecycle: "active", updatedAt: null, owner: null, role: null },
  { id: "emp_0166858D562149938FBDA22649", name: "数据助理", title: "分析", department: null, lifecycle: "draft", updatedAt: null, owner: null, role: null },
];

describe("identity 读数层", () => {
  it("缺 id 或缺姓名的台账行整行丢弃，不造占位行", () => {
    expect(toMember({ employeeId: "emp_1" })).toBeNull();
    expect(toMember({ name: "无号成员" })).toBeNull();
    expect(membersFrom({ items: [{ employeeId: "emp_1", name: "甲" }, { employeeId: "emp_2" }] })).toEqual([
      { id: "emp_1", name: "甲", title: null, department: null, lifecycle: null, updatedAt: null, owner: null, role: null },
    ]);
  });

  it("副行数字按生命周期派生：在职=active，待激活=draft，其余计入其它", () => {
    expect(memberSummary(rows)).toEqual({ total: 3, active: 2, pending: 1, other: 0 });
    expect(memberSummary([...rows, { ...rows[0], id: "emp_x", lifecycle: "suspended" }])).toEqual({
      total: 4,
      active: 2,
      pending: 1,
      other: 1,
    });
    expect(memberSummary([])).toEqual({ total: 0, active: 0, pending: 0, other: 0 });
  });

  it("状态胶囊只给人话，未知态不把代码搬上屏", () => {
    expect(lifecyclePill("active")).toEqual({ tone: "ok", label: "在职" });
    expect(lifecyclePill("draft")).toEqual({ tone: "warn", label: "待激活" });
    expect(lifecyclePill("suspended")).toEqual({ tone: "mut", label: "已停用" });
    expect(lifecyclePill("whatever")).toEqual({ tone: "mut", label: "未标注" });
    expect(lifecyclePill(null).label).toBe("未标注");
  });

  it("角色分桶只认台账显式 role，不从岗位推断；没有角色字段就是空集", () => {
    expect(roleBuckets(rows)).toEqual([]);
    expect(
      roleBuckets([
        { ...rows[0], role: "平台管理员" },
        { ...rows[1], role: "平台管理员" },
        { ...rows[2], role: "审批人" },
      ]),
    ).toEqual([
      { name: "平台管理员", members: [{ ...rows[0], role: "平台管理员" }, { ...rows[1], role: "平台管理员" }] },
      { name: "审批人", members: [{ ...rows[2], role: "审批人" }] },
    ]);
  });

  it("部门分桶只数写了部门的行，未写的排最后且标记 unassigned", () => {
    expect(departmentBuckets(rows)).toEqual([
      { name: "产品部", count: 1, unassigned: false },
      { name: "客服中心", count: 1, unassigned: false },
      { name: "未归属", count: 1, unassigned: true },
    ]);
  });

  it("本地检索命中姓名 / 岗位 / 部门，空词返回全量", () => {
    expect(filterMembers(rows, "")).toHaveLength(3);
    expect(filterMembers(rows, "产品").map((r) => r.name)).toEqual(["产品助理"]);
    expect(filterMembers(rows, "客服").map((r) => r.name)).toEqual(["质检助理"]);
    expect(filterMembers(rows, "查无此人")).toHaveLength(0);
  });

  it("工号短码取尾部，完整 id 只留在 title", () => {
    expect(shortCode("emp_217A91BA995044DFBB3E2E940B")).toBe("3E2E940B");
    expect(shortCode("")).toBe("");
  });

  it("部门名册解析：没有名字的行丢弃，预算缺就 null（不写 0）；父引用拆 id/名称两键不混型", () => {
    expect(
      departmentsFrom({
        items: [
          {
            departmentId: "d1",
            name: "内容中心",
            memberCount: 5,
            monthlyBudgetUsd: 320,
            parent_id: "d0",
            path: "/1/",
          },
          { deptId: "d0", name: "根", parentName: "上级组织" },
        ],
      }),
    ).toEqual([
      {
        id: "d1",
        name: "内容中心",
        owner: null,
        members: 5,
        monthlyBudget: 320,
        monthlyFee: null,
        parentId: "d0",
        parentName: null,
        path: "/1/",
      },
      {
        id: "d0",
        name: "根",
        owner: null,
        members: null,
        monthlyBudget: null,
        monthlyFee: null,
        parentId: null,
        parentName: "上级组织",
        path: null,
      },
    ]);
    expect(departmentsFrom({ items: [{ departmentId: "d2" }] })).toEqual([]);
    // SB2 实测形制：dept_id / dept_name / parent_id / path 全部认得。
    expect(
      departmentsFrom({
        items: [
          { dept_id: "BS@root", dept_name: "默认组织", name: "默认组织", id: "BS@root", path: "/1/", has_children: true },
        ],
      }),
    ).toEqual([
      {
        id: "BS@root",
        name: "默认组织",
        owner: null,
        members: null,
        monthlyBudget: null,
        monthlyFee: null,
        parentId: null,
        parentName: null,
        path: "/1/",
      },
    ]);
  });

  it("名册树：按父子链建嵌套，成员先按 id 后按 name 挂靠，零成员部门照常出现", () => {
    const roster: DeptRow[] = [
      { id: "BS@root", name: "默认组织", owner: null, members: null, monthlyBudget: null, monthlyFee: null, parentId: null, parentName: null, path: "/1/" },
      { id: "BS@guest", name: "临时访客", owner: null, members: null, monthlyBudget: null, monthlyFee: null, parentId: "BS@root", parentName: null, path: "/1/2/" },
      { id: "BS@qa", name: "客服中心", owner: null, members: 7, monthlyBudget: null, monthlyFee: null, parentId: "BS@root", parentName: null, path: "/1/3/" },
    ];
    const forest = deptForest(roster, [
      { id: "e1", name: "甲", title: null, department: "BS@qa", lifecycle: "active", updatedAt: null, owner: null, role: null },
      { id: "e2", name: "乙", title: null, department: "客服中心", lifecycle: "draft", updatedAt: null, owner: null, role: null },
    ]);
    expect(forest.roots.map((node) => node.name)).toEqual(["默认组织"]);
    const root = forest.roots[0];
    expect(root.children.map((node) => node.name)).toEqual(["临时访客", "客服中心"]);
    // id 匹配与 name 匹配都挂进客服中心；memberCount 真值优先于现算。
    const qa = root.children[1];
    expect(qa.members.map((m) => m.name)).toEqual(["甲", "乙"]);
    expect(qa.declared).toBe(7);
    // 零成员部门保留（人数只能现算，declared 为 null）。
    expect(root.children[0].members).toEqual([]);
    expect(root.children[0].declared).toBeNull();
    expect(forest.unmatched).toBe(0);
  });

  it("名册树：孤儿按根处理，成环节点提根保留计数，不死循环不丢行", () => {
    const mk = (id: string, name: string, parentId: string | null): DeptRow => ({
      id, name, owner: null, members: null, monthlyBudget: null, monthlyFee: null, parentId, parentName: null, path: null,
    });
    // A→B→A 成环；C 的父 D 不在名册内（悬空孤儿）。
    const forest = deptForest([mk("A", "甲部", "B"), mk("B", "乙部", "A"), mk("C", "三部", "D")], []);
    expect(forest.roots.map((node) => node.name)).toEqual(["甲部", "乙部", "三部"]);
    // 环上节点互不嵌套，悬空孤儿的子链也不会把整行弄丢。
    expect(forest.roots.every((node) => node.children.length === 0)).toBe(true);
    // 环下再挂一层：节点仍在树里，不重复。
    const deep = deptForest([mk("A", "甲部", "B"), mk("B", "乙部", "A"), mk("E", "戊部", "A")], []);
    expect(deep.roots.map((node) => node.name)).toEqual(["甲部", "乙部"]);
    expect(deep.roots[0].children.map((node) => node.name)).toEqual(["戊部"]);
  });

  it("名册树：匹配不上的成员落「未归属」并计数；父引用无 id 时按 parentName 回退", () => {
    const roster: DeptRow[] = [
      { id: "d1", name: "内容中心", owner: null, members: null, monthlyBudget: null, monthlyFee: null, parentId: null, parentName: null, path: null },
      { id: "d2", name: "子中心", owner: null, members: null, monthlyBudget: null, monthlyFee: null, parentId: null, parentName: "内容中心", path: null },
    ];
    const forest = deptForest(roster, [
      { id: "e1", name: "甲", title: null, department: "查无此部", lifecycle: "active", updatedAt: null, owner: null, role: null },
      { id: "e2", name: "乙", title: null, department: null, lifecycle: "active", updatedAt: null, owner: null, role: null },
    ]);
    expect(forest.unmatched).toBe(1);
    const last = forest.roots[forest.roots.length - 1];
    expect(last.name).toBe("未归属");
    expect(last.unassigned).toBe(true);
    expect(last.members.map((m) => m.name)).toEqual(["甲", "乙"]);
    // parentName 回退：子中心挂到内容中心下。
    expect(forest.roots.map((node) => node.name)).toEqual(["内容中心", "未归属"]);
    expect(forest.roots[0].children.map((node) => node.name)).toEqual(["子中心"]);
  });

  it("名册未接线（没有行）：回退按成员部门拼一层，未归属殿后", () => {
    const forest = deptForest([], [
      { id: "e1", name: "甲", title: null, department: "产品部", lifecycle: "active", updatedAt: null, owner: null, role: null },
      { id: "e2", name: "乙", title: null, department: "产品部", lifecycle: "active", updatedAt: null, owner: null, role: null },
      { id: "e3", name: "丙", title: null, department: "客服中心", lifecycle: "active", updatedAt: null, owner: null, role: null },
      { id: "e4", name: "丁", title: null, department: null, lifecycle: "draft", updatedAt: null, owner: null, role: null },
    ]);
    expect(forest.roots.map((node) => [node.name, node.members.length])).toEqual([
      ["产品部", 2],
      ["客服中心", 1],
      ["未归属", 1],
    ]);
    expect(forest.unmatched).toBe(0);
  });

  it("平台未提供与无权限是两条互斥的腿", () => {
    const err = (status: number) => new ApiError("x", { status, body: "{}", url: "/api/departments" });
    expect(isUnwired(err(404))).toBe(true);
    expect(isUnwired(err(501))).toBe(true);
    expect(isUnwired(err(503))).toBe(true);
    expect(isUnwired(err(403))).toBe(false);
    expect(isDenied(err(403))).toBe(true);
    expect(isDenied(err(404))).toBe(false);
    expect(isUnwired(new Error("boom"))).toBe(false);
  });
});