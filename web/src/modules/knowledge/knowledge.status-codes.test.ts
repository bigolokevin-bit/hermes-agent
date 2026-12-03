/**
 * 行状态的数字口径：Bisheng 的解析/索引状态是 1..7 的数字码，历史上 statusLabel 只认
 * 英文词表，于是 `status: 3` 被 pickString 变成 "3" 后落进「待核实」——把上游明确给出的
 * 「解析失败」说成「不知道」。这里钉住四条：数字码按码表翻译、字符串数字同样认、
 * 上游声明 not_applicable 时写「不适用」、真的认不出才写「待核实」。
 */
import { describe, expect, it } from "vitest";
import { readLibraryRows, readRowOf } from "./knowledge";

const status = (row: Record<string, unknown>) => readRowOf(row, "spaces");

describe("行状态的数字码", () => {
  it("数字码按 Bisheng 语义翻译，不落「待核实」", () => {
    expect(status({ id: "d1", status: 3 }).status).toBe("解析失败");
    expect(status({ id: "d2", status: 1 }).status).toBe("处理中");
    expect(status({ id: "d3", status: 2 }).status).toBe("解析成功");
    expect(status({ id: "d4", parseStatus: 6 }).status).toBe("超 24h 未解析");
  });

  it("上游把码当字符串发时同样按码认", () => {
    const row = status({ id: "d5", status: "2" });
    expect(row.status).toBe("解析成功");
    expect(row.statusRaw).toBe("2");
  });

  it("parseStatus 优先于状态词，避免两处口径打架", () => {
    expect(status({ id: "d6", status: "active", parseStatus: 3 }).status).toBe("解析失败");
  });

  it("未识别的码原样报码，不猜成成功", () => {
    const row = status({ id: "d7", status: 9 });
    expect(row.status).toBe("9 · 未识别的状态码");
    expect(row.statusReason).toBeNull();
  });

  it("认不出的词仍写「待核实」", () => {
    expect(status({ id: "d8", status: "weird" }).status).toBe("待核实");
  });

  it("上游声明不跟踪解析状态时写「不适用」，原因直说是上游口径", () => {
    const row = status({ id: "d9", status: null, parseStatus: null, parseStatusSource: "not_applicable" });
    expect(row.status).toBe("不适用");
    expect(row.statusReason).toContain("not_applicable");
  });

  it("确实没给状态时才落到「上游未提供状态」", () => {
    const row = status({ id: "d10" });
    expect(row.status).toBe("待核实");
    expect(row.statusReason).toBe("上游未提供状态");
  });

  it("库明细行同样吃数字码（同一 helper，不另起口径）", () => {
    const rows = readLibraryRows({ rows: [{ id: "l1", name: "a.txt", status: 3 }] });
    expect(rows?.[0]?.status).toBe("解析失败");
  });
});
