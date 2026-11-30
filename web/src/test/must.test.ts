// @vitest-environment jsdom
// 5.5 自检：辅助器不许假真空。
// 没有这条，下一个人把 must() 改回 `?? ""` 也不会有人发现。
import { describe, expect, it } from "vitest";

import { must, mustText } from "./must";

describe("测试辅助器 must / mustText 不许假真空", () => {
  it("must: 不存在的节点必须抛错，且错误里带选择器", () => {
    expect(() => must(document.querySelector("[data-testid='no-such-node-5-5']"), "no-such-node-5-5")).toThrow(
      /缺失的节点：no-such-node-5-5/,
    );
  });

  it("must: 存在的节点原样返回，不抛错", () => {
    const el = document.createElement("span");
    el.setAttribute("data-testid", "present-5-5");
    el.textContent = "  有   内容 ";
    document.body.append(el);
    expect(must(el, "present-5-5")).toBe(el);
    expect(mustText("present-5-5")).toBe("有 内容");
  });

  it("mustText: 不存在的 testid 必须抛错（不是返回空串）", () => {
    expect(() => mustText("absent-5-5")).toThrow(/absent-5-5/);
  });
});

describe("mustText 自检（5.5 补齐）", () => {
  it("不存在的 testid 必须抛错，且错误里带上 testid", () => {
    const host = document.createElement("div");
    host.innerHTML = `<span data-testid="present-x">  hi  there </span>`;
    document.body.append(host);
    expect(mustText("present-x", host)).toBe("hi there");
    expect(() => mustText("absent-x", host)).toThrowError(/absent-x/);
    host.remove();
  });
});
