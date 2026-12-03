#!/usr/bin/env node
// 归档前的机械闸：每个 `#### Scenario:` 标题必须在测试或取证产物里被引用过。
//
// 由来：多次出现「delta 里留着未实现的 Scenario，归档后并入主 specs 成为没人守的承诺」。
// 靠人逐页看规格不可靠，所以把这条做成可执行检查：
//   §1 扫 `openspec/changes/<active>/specs/**/spec.md`（不含 archive/）里的每个 Scenario 标题
//   §2 在 `web/src/**/*.test.tsx` 与 `docs/_artifacts/**` 里找同名引用（文件名、用例名、注释均可）
//   §3 找不到的一律打印 `Scenario 无证据` 并以非零退出
//
// 用法：
//   node scripts/check-scenario-evidence.mjs                # 扫全部未归档 change
//   node scripts/check-scenario-evidence.mjs <change> [...]  # 只扫指定 change（归档自检用这个）
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, resolve, relative } from "node:path";

const REPO = resolve(new URL("..", import.meta.url).pathname);
const CHANGES = join(REPO, "openspec/changes");

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (name === "archive" || name === "node_modules" || name.startsWith(".")) continue;
    const full = join(dir, name);
    let st;
    try { st = statSync(full); } catch { continue; }
    if (st.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

function scenariosOf(file) {
  const text = readFileSync(file, "utf8");
  const names = [];
  for (const line of text.split("\n")) {
    const m = /^####\s+Scenario:\s*(.+?)\s*$/.exec(line);
    if (m) names.push(m[1]);
  }
  return names;
}

const only = process.argv.slice(2).filter((a) => !a.startsWith("-"));
const changeDirs = existsSync(CHANGES)
  ? readdirSync(CHANGES)
      .filter((n) => n !== "archive" && !n.startsWith("."))
      .map((n) => join(CHANGES, n))
      .filter((d) => statSync(d).isDirectory())
      .filter((d) => only.length === 0 || only.includes(d.split("/").pop()))
  : [];

if (only.length > 0 && changeDirs.length !== only.length) {
  const found = new Set(changeDirs.map((d) => d.split("/").pop()));
  for (const name of only) if (!found.has(name)) console.error(`找不到 change：${name}`);
  process.exit(2);
}

const evidenceFiles = [
  // 纯逻辑用例常写成 .test.ts（无 JSX）；只扫 .tsx 会让这类证据对闸门隐形，
  // 于是「有测试但闸打无证据」。两种都算。
  ...walk(join(REPO, "web/src")).filter((f) => f.endsWith(".test.tsx") || f.endsWith(".test.ts")),
  ...walk(join(REPO, "docs/_artifacts")),
];
const evidenceText = new Map(evidenceFiles.map((f) => [f, readFileSync(f, "utf8")]));

let checked = 0;
const missing = [];
for (const dir of changeDirs) {
  const specs = walk(join(dir, "specs")).filter((f) => f.endsWith("spec.md"));
  for (const spec of specs) {
    for (const name of scenariosOf(spec)) {
      checked += 1;
      const needle = `Scenario: ${name}`;
      const hit = [...evidenceText.entries()].some(([, text]) => text.includes(needle) || text.includes(name));
      if (!hit) missing.push({ change: dir.split("/").pop(), spec: relative(REPO, spec), name });
    }
  }
}

if (missing.length > 0) {
  for (const m of missing) console.error(`Scenario 无证据 | ${m.change} | ${m.spec} | ${m.name}`);
  console.error(`\n共 ${checked} 条 Scenario，${missing.length} 条无证据。`);
  process.exit(1);
}
console.log(`OK：${changeDirs.length} 个 change、${checked} 条 Scenario 均有证据引用。`);
