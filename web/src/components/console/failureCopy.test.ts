// @vitest-environment node
import { describe, expect, it } from "vitest";
import { failureCopy } from "@/components/console/failureCopy";

describe("failureCopy（批一：not_wired / bad_shape / timeout；批二：forbidden / detail_gone）", () => {
  it("not_wired：点名读口 + 不报声明，不给请求编号、不给重试", () => {
    const copy = failureCopy("not_wired", { port: "连接器读口" });
    expect(copy.headline).toBe("平台未提供：连接器读口这一项暂时不显示。");
    expect(copy.needRequestId).toBe(false);
    expect(copy.retryable).toBe(false);
  });

  it("bad_shape：点名平台返回里缺的段与字段，要请求编号但重试无效", () => {
    const copy = failureCopy("bad_shape", { segment: "providers", field: "provider 密钥元数据" });
    expect(copy.headline).toBe("平台返回里没有providers这一段，provider 密钥元数据读不到。");
    expect(copy.needRequestId).toBe(true);
    expect(copy.retryable).toBe(false);
  });

  it("timeout：唯一可重试的键", () => {
    const copy = failureCopy("timeout");
    expect(copy.headline).toBe("控制台暂时没有回应，请稍后重试。");
    expect(copy.needRequestId).toBe(true);
    expect(copy.retryable).toBe(true);
  });

  it("forbidden：403/404 合并句，逐字照抄盘点表，不换主语时一字不差", () => {
    const copy = failureCopy("forbidden");
    expect(copy.headline).toBe("这项数据当前读不到：可能还没有接入，也可能当前账号没有查看权限。");
    // 反枚举：句子里不许出现状态码、路由或权限细节。
    expect(copy.headline).not.toMatch(/403|404|HTTP|\/agent-api/);
    expect(copy.needRequestId).toBe(true);
    expect(copy.retryable).toBe(false);
  });

  it("forbidden：主语可替换，句尾那句反枚举声明不变", () => {
    const copy = failureCopy("forbidden", { subject: "成员台账" });
    expect(copy.headline).toBe("成员台账当前读不到：可能还没有接入，也可能当前账号没有查看权限。");
  });

  it("detail_gone：给下一步（刷新列表），重试详情无效", () => {
    const copy = failureCopy("detail_gone");
    expect(copy.headline).toBe("这条记录没有给出可打开的单据标识，详情读不到。请刷新列表后再试。");
    expect(copy.headline).toContain("请刷新列表后再试。");
    expect(copy.needRequestId).toBe(false);
    expect(copy.retryable).toBe(false);
  });

  it("read_failed：整页/整卡读不到，要请求编号且重试可能有用", () => {
    const copy = failureCopy("read_failed");
    expect(copy.headline).toBe("这次没能读取这项数据，请稍后重试。");
    // 工程语言不上屏：句子不许带状态码/路由。
    expect(copy.headline).not.toMatch(/HTTP|\/agent-api|\d{3}/);
    expect(copy.needRequestId).toBe(true);
    expect(copy.retryable).toBe(true);
  });

  it("label：芯片/单元格专用短标，不给编号也不给重试", () => {
    const copy = failureCopy("label");
    expect(copy.headline).toBe("读取失败");
    expect(copy.needRequestId).toBe(false);
    expect(copy.retryable).toBe(false);
  });

  it("七个状态键都实现了，没有键再抛错", () => {
    const keys = [
      "not_wired",
      "bad_shape",
      "timeout",
      "read_failed",
      "forbidden",
      "detail_gone",
      "label",
    ] as const;
    for (const key of keys) expect(() => failureCopy(key)).not.toThrow();
  });
});
