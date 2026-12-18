/**
 * 平台接入卡版式契约（wave-4G P1-4）。
 *
 * 立约缘由：第 2 步的引导句原先落进 `.cap-cred-form` 的 170px 首列，1440 也被
 * 「校验 / 保存」按钮挤成窄柱。这里钉住「说明独占整行」与「窄档单列」，换数值可以，
 * 掉这两条不行。
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("./panes.css", import.meta.url)), "utf8");

describe("provider card layout contract", () => {
  it("第 2 步的说明句跨满整行，不与输入列和按钮同排", () => {
    const at = css.indexOf(".cap-cred-form > .cap-gap-note {");
    expect(at, "panes.css 必须保留 .cap-cred-form > .cap-gap-note 规则").toBeGreaterThan(-1);
    const block = css.slice(css.indexOf("{", at), css.indexOf("}", at));
    expect(block).toContain("grid-column: 1 / -1");
  });

  it("窄档下四列网格回到单列，按钮不再并排挤占阅读列", () => {
    expect(css).toMatch(/@media[^{]*max-width[^)]*\)[^]*?\.cap-cred-form\s*\{[^}]*grid-template-columns: minmax\(0, 1fr\);/);
  });
});
