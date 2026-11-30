import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * 上岗四门门名契约（console-employee-workbench-ia 2.5）。
 *
 * 1.1 取证结论：全站门名统一为「V1 群@ / V2 ReBAC / V3 引用 / V6 审批」。
 * 曾经的另一套称呼（群@可达 / 授权有效 / 引用合规 / 发送审批）已从配置页移除；
 * 本闸门按文件逐字钉住，避免又长回第二套叫法。
 *
 * 只扫具名文件、不做 repo 级全文扫描（否则会命中本文件的注释自身）。
 */
const read = (file: string): string => readFileSync(new URL(file, import.meta.url), "utf8");

const LEGACY_NAMES = ["群@可达", "授权有效", "引用合规", "name: \"发送审批\""];

describe("上岗四门门名口径（1.1 / 2.5）", () => {
  it("配置页四门：key + 短名逐字取全站口径", () => {
    const src = read("./EmployeeDetailModulePage.tsx");
    const rows: Array<[string, string]> = [
      ["V1", "群@"],
      ["V2", "ReBAC"],
      ["V3", "引用"],
      ["V6", "审批"],
    ];
    for (const [key, name] of rows) {
      expect(src).toContain(`{ key: "${key}", name: "${name}"`);
    }
  });

  it("配置页不再出现另一套称呼", () => {
    const src = read("./EmployeeDetailModulePage.tsx");
    for (const legacy of LEGACY_NAMES) {
      expect(src).not.toContain(legacy);
    }
  });

  it("工作台 chips 与值班台/矩阵/员工列表同口径", () => {
    const workbench = read("./EmployeeDetailWorkbench.tsx");
    for (const name of ["V1 群@", "V2 ReBAC", "V3 引用", "V6 审批"]) {
      expect(workbench).toContain(`name: "${name}"`);
    }
    expect(read("../../modules/matrix/matrix.ts")).toContain('label: "V1 群@"');
    expect(read("../../modules/employees/employeeStatus.ts")).toContain('V1: "V1 群@"');
    expect(read("../../modules/duty/aggregate.ts")).toContain('"群@"');
  });
});
