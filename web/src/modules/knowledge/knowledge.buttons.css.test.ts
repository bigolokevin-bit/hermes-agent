/**
 * 知识模块表单按钮的 hover 契约（UI 事故回归：2026-12-14）。
 *
 * 立约缘由：`.kn-form-btn:hover:not(:disabled)` 的权重（0,3,0）高于
 * `.kn-form-btn--primary`（0,1,0），它只改 background、不改 color，于是主按钮
 * 一 hover 就变成「浅底 + 浅字」——用户看到的是一块没字的色块。
 *
 * 所以这里钉两件事：
 *   1. 通用 hover 必须同时给出背景与文字色（不能只换底）；
 *   2. 主按钮的 hover 必须显式保住主色底与 primary-foreground 文字。
 * 断言的是「成对给出」这个形制，换具体令牌可以，只写一半不行。
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("./knowledge.css", import.meta.url)), "utf8");

/** 取 anchor 所属规则块内的声明文本（anchor 之后的第一个 { 到下一个 } 为止）。 */
function declsOf(anchor: string): string {
  const at = css.indexOf(anchor);
  expect(at, `knowledge.css 必须保留 ${anchor}`).toBeGreaterThan(-1);
  const open = css.indexOf("{", at);
  const close = css.indexOf("}", open);
  expect(open, `${anchor} 之后找不到规则块起始`).toBeGreaterThan(at);
  expect(close, `规则块 ${anchor} 未闭合`).toBeGreaterThan(open);
  return css.slice(open + 1, close);
}

describe("knowledge form button hover contract", () => {
  it("通用 hover 同时改写背景与文字色", () => {
    const hover = declsOf(".kn-form-btn:hover:not(:disabled) {");
    expect(hover).toContain("background:");
    expect(hover, "只写 background 会让主按钮 hover 时字落在同色底上").toContain("color:");
  });

  it("主按钮 hover 保住主色底与 primary-foreground 文字", () => {
    const hover = declsOf(".kn-form-btn--primary:hover:not(:disabled) {");
    expect(hover).toContain("background: var(--color-primary)");
    expect(hover).toContain("color: var(--color-primary-foreground)");
  });

  it("危险按钮 hover 保住可读的 destructive 文字", () => {
    const hover = declsOf(".kn-form-btn--danger:hover:not(:disabled) {");
    expect(hover).toContain("color: var(--color-destructive)");
  });
});
