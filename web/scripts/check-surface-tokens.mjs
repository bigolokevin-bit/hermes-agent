#!/usr/bin/env node
// 表面令牌棘轮门：CSS 里的圆角与层级必须落在令牌档位上，不许写魔法数。
//
// 由来（批九盘点，2026-12-18）：全站 137 处 border-radius 字面量散成 15 个值——
// 1/2/3px 的发线、5px、6px、7px、10px 与 999px 并存，同一个卡片网格里相邻两张卡
// 的圆角能差 2px；z-index 另有 5 处 40/50/60 魔法数，而 tokens.css 里早就有一套
// --z-ls-* 阶梯（sticky 1 / popover 40 / raised 50 / dropdown 60 / overlay 70 /
// dialog 80）没被用上。视觉后果是「圆角不齐、浮层谁压谁靠运气」。
//
// 口径：
//   · 只扫 web/src/**/*.css。
//   · border-radius 每个分量只允许：var(--radius-1|2|3) 三档、两项有据例外
//     var(--radius-hairline)（≤12px 发线）与 var(--radius-pill)（全圆胶囊）、
//     0、50%（正圆）、继承关键字、以及 var(--console-card-radius)（等价于 --radius-2）。
//     `0 0 var(--radius-2) var(--radius-2)` 这类四值简写逐分量判，合法。
//     禁 px/rem/em 字面量与 calc()。
//   · z-index 只允许 0/1/2（同一上下文内的局部叠放）、var(--z-ls-*) 阶梯、
//     auto / inherit / unset / initial。≥3 的字面量一律算魔法数。
//   · 自定义属性定义行（--radius: / --r-sm: …）是值源与 E2 例外，豁免：
//     本门只判真实消费的声明。
//
// 读数目标恒为 0。红了不是把门调松，是把值改回令牌。
// `--self-test` 用两个临时目录造「合规/违规」样本，证明本门既会绿也会红。
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
const ROOT = new URL("..", import.meta.url).pathname;
const SRC = join(ROOT, "src");
const RADIUS_VARS = new Set([
  "radius-1",
  "radius-2",
  "radius-3",
  "radius-hairline",
  "radius-pill",
  "console-card-radius",
]);
const RADIUS_LITERAL_OK = new Set(["0", "50%", "inherit", "unset", "initial"]);
const Z_LITERAL_OK = new Set(["0", "1", "2", "auto", "inherit", "unset", "initial"]);
const Z_TOKEN = /^var\(--z-ls-[a-z-]+\)$/;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (name.endsWith(".css")) out.push(full);
  }
  return out;
}

/** 按括号外的空白切分量：`0 0 var(--a, var(--b)) var(--c)` → 四个分量。 */
function components(value) {
  const out = [];
  let depth = 0;
  let buf = "";
  for (const ch of value) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth -= 1;
    if (/\s/.test(ch) && depth === 0) {
      if (buf) out.push(buf);
      buf = "";
      continue;
    }
    buf += ch;
  }
  if (buf) out.push(buf);
  return out;
}

/** var(--name) 或 var(--name, fallback) → name；否则 null。 */
function varName(part) {
  const m = part.match(/^var\((--[a-z0-9-]+)(?:,[^)]*)?\)$/);
  return m ? m[1].slice(2) : null;
}

function radiusOk(value) {
  return components(value).every((part) => {
    if (RADIUS_LITERAL_OK.has(part)) return true;
    const name = varName(part);
    return name !== null && RADIUS_VARS.has(name);
  });
}

function zOk(value) {
  const part = value.trim();
  if (Z_LITERAL_OK.has(part)) return true;
  if (Z_TOKEN.test(part)) return true;
  const name = varName(part);
  return name !== null && name.startsWith("z-ls-");
}

/** 取出真实消费的声明值（`--name: value` 这类自定义属性定义不参与判定）。 */
function decls(line, prop) {
  const out = [];
  const re = new RegExp(`(^|[;{\\s])${prop}:([^;}]+)`, "g");
  for (const m of line.matchAll(re)) out.push(m[2].trim());
  return out;
}

/** 扫一个目录，返回违规明细。自检与主路径共用同一份代码。 */
function scan(dir, label = dir) {
  const rows = [];
  for (const file of walk(dir)) {
    const rel = relative(ROOT, file) || join(label, relative(dir, file));
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, i) => {
        for (const v of decls(line, "border-radius")) if (!radiusOk(v)) rows.push(`${rel}:${i + 1} border-radius: ${v}`);
        for (const v of decls(line, "z-index")) if (!zOk(v)) rows.push(`${rel}:${i + 1} z-index: ${v}`);
      });
  }
  return { total: rows.length, rows };
}

function main() {
  const res = scan(SRC);
  if (res.total === 0) {
    console.log("表面令牌门：0 处魔法数（圆角 0 / 层级 0）");
    return 0;
  }
  console.error(`表面令牌门：${res.total} 处离档`);
  for (const row of res.rows) console.error(`  ${row}`);
  return 1;
}

function selfTest() {
  const clean = mkdtempSync(join(tmpdir(), "surface-clean-"));
  const dirty = mkdtempSync(join(tmpdir(), "surface-dirty-"));
  try {
    writeFileSync(
      join(clean, "clean.css"),
      [
        ":root { --radius-9: 7px; }", // 自定义属性定义，豁免
        ".a { border-radius: var(--radius-2); }",
        ".b { border-radius: var(--radius-pill); }",
        ".c { border-radius: 50%; }",
        ".d { border-radius: var(--console-card-radius); }",
        ".e { border-radius: 0 0 var(--radius-2) var(--radius-2); }",
        ".f { z-index: var(--z-ls-overlay); }",
        ".g { z-index: 1; }",
      ].join("\n"),
    );
    writeFileSync(
      join(dirty, "dirty.css"),
      [
        ".a { border-radius: 6px; }",
        ".b { border-radius: calc(var(--radius) - 2px); }",
        ".c { z-index: 42; }",
      ].join("\n"),
    );
    const okScan = scan(clean);
    const badScan = scan(dirty);
    if (okScan.total !== 0) {
      console.error(`自检失败：合规样本被误报 ${okScan.total} 处 → ${okScan.rows.join(" | ")}`);
      return 1;
    }
    if (badScan.total !== 3) {
      console.error(`自检失败：违规样本应报 3 处，实报 ${badScan.total} 处 → ${badScan.rows.join(" | ")}`);
      return 1;
    }
    console.log("自检通过：合规样本 0 明细，违规样本 3 处（6px / calc / z-index:42）");
    return 0;
  } finally {
    rmSync(clean, { recursive: true, force: true });
    rmSync(dirty, { recursive: true, force: true });
  }
}

const rc = process.argv.includes("--self-test") ? selfTest() : main();
process.exit(rc);
