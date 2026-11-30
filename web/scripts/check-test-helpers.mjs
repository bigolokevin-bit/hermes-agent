#!/usr/bin/env node
/**
 * 5.5 静态守卫：测试辅助器不许假真空。
 *
 * 规则：`web/src/modules/**\/*.test.tsx` 里，凡是在**查找结果**（querySelector /
 * querySelectorAll 的下标 / closest / 行数组下标）之后用 `?.prop ?? ""` 兜底的，
 * 一律报红。原因：节点取不到时表达式变成空串，于是
 * `expect(text(id)).toBe("")`、`.not.toContain(...)` 这类断言恒真——
 * 测试看着全绿，其实什么都没验（2026-12-01 在 runs 模块就空过了一批否定断言）。
 *
 * 正确写法：
 *   - 必须存在 → `must(node, "说明")`（src/test/must.ts），缺失即抛；
 *   - 本来就可能不存在 → 直接断言节点缺席：`expect(q(id)).toBeNull()`。
 *
 * 确需保留空串兜底的（例如取的是**已存在元素**的属性，属性本身可缺），
 * 在同一行末尾写豁免注释：
 *   ... ?? ""; // 5.5-exempt: 这里取的是已存在元素的 title，属性可缺
 *
 * 退出码：发现未豁免的假真空 → 1；否则 0。
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../src/modules", import.meta.url));

/** 与改写脚本同形：允许 a.b / a?.b / a(...) / a[i] 组成的链条。 */
const SEG = String.raw`(?:[?]?\.\w+(?:\([^()]*\))?(?:\[[^\]]*\])?)`;
const NODE = String.raw`[A-Za-z_$][\w$]*` + SEG + "*";
const FALLBACK = new RegExp(
  String.raw`(?<![\w$.])(` + NODE + String.raw`)\?\.(getAttribute\([^()]*\)|outerHTML|innerHTML|textContent(?:\?\.trim\(\))?|className)\s*\?\?\s*""`,
  "g",
);
const LOOKUP = /querySelector|querySelectorAll|\bclosest\(|\[[^\]]*\]/;
const EXEMPT = /5\.5-exempt:/;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (name.endsWith(".test.tsx")) out.push(full);
  }
  return out;
}

const failures = [];
let scanned = 0;

for (const file of walk(ROOT)) {
  scanned += 1;
  const text = readFileSync(file, "utf8");
  text.split("\n").forEach((line, index) => {
    if (!line.includes('?? ""') || EXEMPT.test(line)) return;
    if (!/querySelector|closest\(/.test(line)) return;
    FALLBACK.lastIndex = 0;
    let match;
    while ((match = FALLBACK.exec(line)) !== null) {
      if (!LOOKUP.test(match[1])) continue;
      failures.push({
        file: relative(process.cwd(), file),
        line: index + 1,
        snippet: line.trim().slice(0, 140),
      });
    }
  });
}

if (failures.length > 0) {
  console.error(
    `[check-test-helpers] 发现 ${failures.length} 处假真空写法（查找结果 ?.prop ?? ""）：节点取不到时断言恒真。\n` +
      `改用 must(...) 取节点，或直接断言节点缺席；确需保留空串兜底的，行尾加 // 5.5-exempt: 理由\n`,
  );
  for (const item of failures) {
    console.error(`  ${item.file}:${item.line}\n    ${item.snippet}`);
  }
  process.exit(1);
}

console.log(`[check-test-helpers] OK：扫描 ${scanned} 个测试文件，未发现假真空兜底。`);
