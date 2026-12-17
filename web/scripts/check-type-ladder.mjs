#!/usr/bin/env node
// 字阶棘轮门：CSS 里任何字号/字重都必须落在 docs/design/UI-RUBRIC.md 的令牌档位上。
//
// 由来：批八盘点时全站还有 49 处离阶字号（11.5px×8、12.5px×4、26px×5、22px×2、
// 18px×2、15px×2，以及 access.css 里 0.66~0.78rem 这类 10.5~12.5px 的微 rem），
// 另有 metrics.css 的 7 处 font-weight:650（Rubric 只许 400/500/600）。
// 后果不是审美问题：页面标题 20px 之下，内容区 h1 却写 22px/650 与 24px，
// 层级是倒的；11.5/12.5px 这种半台阶在 1x 屏上是糊的。
//
// 口径：
//   · 只扫 web/src/**/*.css。字阶的唯一来源是 styles/tokens.css，它本身写的是
//     令牌定义（font-size: 11px 之类），整文件豁免。
//   · @font-face 块里的 font-weight/font-size 描述的是字体文件本身（JetBrains Mono
//     Bold 就是 700），不是排版选择，按块豁免。
//   · font-weight/font-size 的 inherit / initial / unset 是继承，不是选档，豁免。
//   · 允许的 px 档：11/12/13/14/16/20/24（--font-size-0..6）。
//   · 允许的 rem 档：0.6875/0.75/0.8125/0.875/1/1.25/1.5（同七档的 rem 形）。
//   · 一律推荐 var(--font-size-N)；本门只判「是否在档」，不强制写法。
//
// 读数目标恒为 0。红了不是把门调松，是把字阶改回档位。
// `--self-test` 用临时目录造一对「合规/违规」样本，证明本门既会绿也会红。
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const SRC = join(ROOT, "src");
const SKIP = [join(SRC, "styles", "tokens.css")];

const PX_LADDER = new Set(["11", "12", "13", "14", "16", "20", "24"]);
const REM_LADDER = new Set(["0.6875", "0.75", "0.8125", "0.875", "1", "1.25", "1.5"]);
const WEIGHT_LADDER = new Set(["400", "500", "600"]);
const PASSTHROUGH = new Set(["inherit", "unset", "initial"]);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (name.endsWith(".css")) out.push(full);
  }
  return out;
}

/** 扫一个目录，返回 { total, rows }。与 main 逻辑完全同一份代码。 */
function scan(dir, skip = []) {
  const rows = [];
  let total = 0;
  for (const file of walk(dir)) {
    if (skip.includes(file)) continue;
    const lines = readFileSync(file, "utf8").split("\n");
    let faceDepth = 0; // >0 表示正处在 @font-face 块里
    lines.forEach((line, i) => {
      if (/@font-face/.test(line)) faceDepth = Math.max(faceDepth, 1);
      if (faceDepth > 0) {
        const net = (line.match(/\{/g) || []).length - (line.match(/\}/g) || []).length;
        faceDepth += net;
        if (faceDepth <= 0) faceDepth = 0;
        return;
      }
      const hits = [];
      const size = line.match(/font-size:\s*([^;]+);/);
      if (size) {
        const v = size[1].trim();
        if (!v.startsWith("var(") && !PASSTHROUGH.has(v)) {
          const px = v.match(/^(\d+\.?\d*)px$/);
          const rem = v.match(/^(\d+\.?\d*)rem$/);
          if (px && !PX_LADDER.has(px[1])) hits.push(`font-size ${v}`);
          else if (rem && !REM_LADDER.has(rem[1])) hits.push(`font-size ${v}`);
        }
      }
      const weight = line.match(/font-weight:\s*([^;]+);/);
      if (weight) {
        const v = weight[1].trim();
        if (!v.startsWith("var(") && !PASSTHROUGH.has(v) && !WEIGHT_LADDER.has(v)) {
          hits.push(`font-weight ${v}`);
        }
      }
      if (hits.length === 0) return;
      total += hits.length;
      rows.push(`${relative(dir, file)}:${i + 1}  ${hits.join(" / ")}`);
    });
  }
  return { total, rows };
}

if (process.argv.includes("--self-test")) {
  // 牙齿自检：合规样本必须绿，违规样本必须红，@font-face 与 inherit 必须豁免。
  const dir = mkdtempSync(join(tmpdir(), "type-ladder-"));
  try {
    writeFileSync(
      join(dir, "clean.css"),
      [
        ".a { font-size: var(--font-size-2); font-weight: 600; }",
        ".b { font-size: 13px; }",
        ".c { font-size: 0.8125rem; }",
        ".d { font-weight: inherit; }",
        "@font-face { font-family: Mono; font-weight: 700; src: url(x.woff2); }",
      ].join("\n")
    );
    const clean = scan(dir);
    if (clean.total !== 0) {
      console.error(`自检失败：合规样本被误报 ${clean.total} 处 → ${clean.rows.join(" | ")}`);
      process.exit(1);
    }
    writeFileSync(
      join(dir, "dirty.css"),
      [".a { font-size: 11.5px; }", ".b { font-size: 1.05rem; }", ".c { font-weight: 650; }"].join("\n")
    );
    const dirty = scan(dir);
    if (dirty.total !== 3) {
      console.error(`自检失败：违规样本应报 3 处，实报 ${dirty.total} 处 → ${dirty.rows.join(" | ")}`);
      process.exit(1);
    }
    console.log(`字阶门自检通过：合规 0 处、违规 3 处（含 11.5px / 1.05rem / 650），@font-face 与 inherit 已豁免`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  process.exit(0);
}

const { total, rows } = scan(SRC, SKIP);

if (total === 0) {
  console.log("字阶门：0 处离阶（font-size/font-weight 全在档位）");
  process.exit(0);
}

console.error(`字阶门：${total} 处离阶\n`);
for (const row of rows) console.error(`  ${row}`);
console.error(
  "\n改回档位即可：字号用 var(--font-size-0..6)（11/12/13/14/16/20/24），" +
    "字重用 400/500/600。\n" +
    "口径见 docs/design/UI-RUBRIC.md §字阶与 docs/design/UI-A-FREEZE.md。"
);
process.exit(1);
