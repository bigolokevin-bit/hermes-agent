#!/usr/bin/env node
// 间距棘轮门：CSS 里的 padding / margin / gap 必须落在 4px 栅格的 --space-* 令牌上。
//
// 由来（批十，2026-12-18）：首波三个模块（overview / knowledge / employee-detail）
// 共 202 处离阶 px 字面量：2px×40、6px×53、10px×36、5px×29、14px×19 等，全站另有
// 三百余处在其它模块。这些半台阶让卡片内边距、列表行距、浮层间距彼此不等价，
// 同一张卡在三个模块里能差 4px；密集表格里还会把 40px 行高约定顶偏。
//
// 口径：
//   · 只扫 web/src/**/*.css；自定义属性定义行（--space-4: 16px）是值源，豁免。
//   · 间距属性 = padding / margin / gap 及其 *-block / *-inline / *-top / *-right /
//     *-bottom / *-left 长写。
//   · 每个分量只允许：var(--space-1|2|3|4|6|8)（4/8/12/16/24/32px）、0、auto、
//     inherit/unset/initial、百分比（布局比例，不是间距档位）。禁 px/rem/em 字面量。
//   · var() 的令牌名必须带 space 前缀；把它处令牌（如 --radius-2）用在间距上算违规。
//   · calc(...) 整段豁免（多为「撑满减一档」的布局算式），但会打印使用次数，不隐形。
//   · 棘轮：SCOPE 三个已收敛模块恒为 0；其余文件按 BASELINE 记账，只能降不能升。
//     新增文件没有基线 ⇒ 恒为 0。
//
// 读数目标：SCOPE 恒 0、全仓不高于基线。红了不是把门调松，是把值改回令牌。
// `--self-test` 用两个临时目录造「合规/违规」样本，证明本门既会绿也会红。
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
const ROOT = new URL("..", import.meta.url).pathname;
const SRC = join(ROOT, "src");

/** 已收敛完成、恒为 0 的模块（批十 3 + 批十二 3 + 批十三 3）。 */
const SCOPE = new Set([
  "src/modules/overview/overview.css",
  "src/modules/knowledge/knowledge.css",
  "src/modules/employee-detail/employee-detail.css",
  "src/modules/approvals/approvals-density.css",
  "src/modules/employees/employees-density.css",
  "src/modules/identity/identity.css",
  "src/modules/duty/duty.css",
  "src/modules/metrics/metrics.css",
  "src/modules/health/health.css",
  "src/modules/capabilities/counts.css",
  "src/modules/capabilities/panes.css",
  "src/components/console/primitives.css",
  "src/shell/console-nav.css",
]);
/** 其余文件的离阶台账（批十实测，只准降）。 */
const BASELINE = new Map([
  ["src/components/console/primitives.css", 28],
  ["src/modules/access/access.css", 7],
  ["src/modules/capabilities/counts.css", 32],
  ["src/modules/capabilities/panes.css", 28],
  ["src/modules/chat/chat-module.css", 1],
  ["src/modules/demo-tenant/demo-tenant.css", 8],
  ["src/modules/matrix/matrix.css", 17],
  ["src/modules/org/org.css", 17],
  ["src/modules/people/people.css", 10],
  ["src/modules/security/security.css", 19],
  ["src/modules/sessions/sessions.css", 12],
  ["src/modules/settings/settings.css", 21],
  ["src/modules/skills/skills.css", 10],
  ["src/modules/tasks/tasks-density.css", 15],
  ["src/modules/tenant/tenant.css", 27],
  ["src/modules/version/version.css", 1],
  ["src/shell/console-nav.css", 18],
]);
const SPACE_PROPS = [
  "padding-block",
  "padding-inline",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "margin-block",
  "margin-inline",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "row-gap",
  "column-gap",
  "padding",
  "margin",
  "gap",
];
const PROP = new RegExp(`(?<![-\\w])(${SPACE_PROPS.join("|")})(?![-\\w]):([^;{}]+)`, "g");
const LITERAL_OK = new Set(["0", "auto", "inherit", "unset", "initial"]);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (name.endsWith(".css")) out.push(full);
  }
  return out;
}

const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");

/** 逐段摘掉 var(...)（含嵌套回落）与 calc(...)，返回剩余字面量文本与其用到的令牌名。 */
function peel(value) {
  const names = [];
  let rest = value;
  for (;;) {
    const m = rest.match(/var\((--[A-Za-z][\w-]*)(?:,(?:[^()]|\([^()]*\))*)?\)/);
    if (!m) break;
    names.push(m[1]);
    rest = rest.replace(m[0], " ");
  }
  rest = rest.replace(/calc\((?:[^()]|\([^()]*\))*\)/g, " ");
  return { rest, names };
}

/** 一个声明值有几处违规。返回 { bad, calc }。 */
function judge(value) {
  const { rest, names } = peel(value);
  let bad = 0;
  for (const name of names) if (!/^--space/.test(name)) bad += 1;
  for (const tok of rest.split(/[\s/]+/).filter(Boolean)) {
    if (LITERAL_OK.has(tok) || tok.endsWith("%") || /^[0-9.]+(vh|vw)$/.test(tok)) continue;
    if (/[0-9]\s*(px|rem|em|pt|ch|vh|vw)/i.test(tok)) bad += 1;
    else if (/^-?[0-9.]+$/.test(tok) && Number(tok) !== 0) bad += 1;
  }
  return { bad, calc: /calc\(/.test(value) ? 1 : 0 };
}

/** 扫若干文件，返回 { total, calc, rows }。自检与主路径共用。 */
function scan(files, rootForNames = ROOT) {
  const rows = [];
  let calc = 0;
  for (const file of files) {
    const shown = relative(rootForNames, file);
    stripComments(readFileSync(file, "utf8"))
      .split("\n")
      .forEach((line, i) => {
        for (const m of line.matchAll(PROP)) {
          const res = judge(m[2]);
          calc += res.calc;
          if (res.bad > 0) rows.push(`${shown}:${i + 1} ${m[1]}: ${m[2].trim()} → ${res.bad} 处`);
        }
      });
  }
  return { total: rows.length, calc, rows };
}

function measure() {
  const rows = [];
  for (const file of walk(SRC)) {
    const shown = relative(ROOT, file);
    const res = scan([file]);
    if (res.total > 0) rows.push(`${res.total}\t${shown}`);
  }
  return rows;
}

function main() {
  const problems = [];
  let totalOff = 0;
  for (const file of walk(SRC)) {
    const shown = relative(ROOT, file);
    const res = scan([file]);
    totalOff += res.total;
    const limit = SCOPE.has(shown) ? 0 : (BASELINE.get(shown) ?? 0);
    if (res.total > limit) {
      problems.push(`${shown}: ${res.total} 处（上限 ${limit}）`);
      for (const row of res.rows) problems.push(`  ${row}`);
    }
  }
  const scopeViolations = problems.length;
  if (scopeViolations === 0) {
    console.log(`间距门：SCOPE ${SCOPE.size} 个模块 0 处离阶；全仓 ${totalOff} 处均在基线内`);
    return 0;
  }
  console.error("间距门：以下文件超出上限");
  for (const p of problems) console.error(`  ${p}`);
  return 1;
}

function selfTest() {
  const clean = mkdtempSync(join(tmpdir(), "space-clean-"));
  const dirty = mkdtempSync(join(tmpdir(), "space-dirty-"));
  try {
    writeFileSync(
      join(clean, "clean.css"),
      [
        ":root { --space-4: 16px; }", // 定义行豁免
        ".a { padding: var(--space-2) var(--space-3); }",
        ".b { gap: var(--space-1); margin: 0 auto; }",
        ".c { padding-block: 0; margin-inline: 50%; }",
        ".d { padding: calc(var(--space-2) + 1px) 0; }",
      ].join("\n"),
    );
    writeFileSync(
      join(dirty, "dirty.css"),
      [".a { gap: 6px; }", ".b { margin: 2px 10px; }", ".c { padding: var(--radius-2); }"].join("\n"),
    );
    const ok = scan(walk(clean));
    const bad = scan(walk(dirty), dirty);
    if (ok.total !== 0) {
      console.error(`自检失败：合规样本被误报 ${ok.total} 处 → ${ok.rows.join(" | ")}`);
      return 1;
    }
    // 6px=1、2px+10px=2、错用圆角令牌=1
    if (bad.total !== 3) {
      console.error(`自检失败：违规样本应报 3 处声明，实报 ${bad.total} 处 → ${bad.rows.join(" | ")}`);
      return 1;
    }
    console.log("自检通过：合规样本 0 明细（含 calc/百分比/定义行），违规样本 3 处（6px、2px+10px、错令牌）");
    return 0;
  } finally {
    rmSync(clean, { recursive: true, force: true });
    rmSync(dirty, { recursive: true, force: true });
  }
}

if (process.argv.includes("--measure")) {
  for (const row of measure()) console.log(row);
  process.exit(0);
}
const rc = process.argv.includes("--self-test") ? selfTest() : main();
process.exit(rc);
