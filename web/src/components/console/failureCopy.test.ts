// @vitest-environment node
import { describe, expect, it } from "vitest";
import { failureCopy } from "@/components/console/failureCopy";

describe("failureCopy（批一：not_wired / bad_shape / timeout）", () => {
  it("not_wired：点名读口 + 不报声明，不给请求编号、不给重试", () => {
    const copy = failureCopy("not_wired", { port: "连接器读口" });
    expect(copy.headline).toBe("缺读口：连接器读口没有接入，这一项不报。");
    expect(copy.needRequestId).toBe(false);
    expect(copy.retryable).toBe(false);
  });

  it("bad_shape：点名回包里缺的段与字段，要请求编号但重试无效", () => {
    const copy = failureCopy("bad_shape", { segment: "providers", field: "provider 密钥元数据" });
    expect(copy.headline).toBe("回包里没有providers这一段，provider 密钥元数据读不到。");
    expect(copy.needRequestId).toBe(true);
    expect(copy.retryable).toBe(false);
  });

  it("timeout：唯一可重试的键", () => {
    const copy = failureCopy("timeout");
    expect(copy.headline).toBe("控制台暂时没有回应，请稍后重试。");
    expect(copy.needRequestId).toBe(true);
    expect(copy.retryable).toBe(true);
  });

  it("未迁移的键显式拒绝，不静默返回半句话术", () => {
    expect(() => failureCopy("read_failed")).toThrow("还没迁移");
    expect(() => failureCopy("forbidden")).toThrow("还没迁移");
    expect(() => failureCopy("detail_gone")).toThrow("还没迁移");
    expect(() => failureCopy("label")).toThrow("还没迁移");
  });
});
