/**
 * 工具卡片态契约（wave-4G P2-9）。
 *
 * 立约缘由：≤720px 的表格右列被硬切，只靠「左右滑动」一句提示不够；卡片分支
 * 由 ToolPane 的 matchMedia 切换，这里钉住卡片族样式与「名称/作用/元信息」三层存在。
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(fileURLToPath(new URL("./panes.css", import.meta.url)), "utf8");

describe("tools card contract", () => {
  it("卡片族三条规则都在：容器纵向、名称可断行、作用一行", () => {
    expect(css).toMatch(/\.cap-tools-cards\s*\{[^}]*flex-direction: column;/);
    expect(css).toMatch(/\.cap-tool-card__name\s*\{[^}]*overflow-wrap: anywhere;/);
    expect(css).toMatch(/\.cap-tool-card__purpose\s*\{[^}]*font-size: var\(--font-size-ls-1\);/);
  });
});
