#!/usr/bin/env node
/**
 * 孤儿模块闸 —— 死面在屏前就被拦下。
 *
 * 背景（2026-12-04）：本夜多笔提交改的 `modules/channels/**`、`modules/people/EmployeeDetailPanel.tsx`
 * 屏幕零效果——这些目录没有任何路由/页面引用，是**死代码**。更麻烦的是
 * `import.meta.glob` 对 modules 下的 `*ModulePage.tsx` 全部打 chunk，
 * 于是「产物里有这个文件」也不再等于「用户在屏幕上能看到」。
 *
 * 判据（静态，纯文本扫描，不走 TypeScript）：
 *   表面 = `web/src/modules/<m>/` 下至少有一个非测试、非 manifest.ts 的 .ts/.tsx。
 *   （只有 manifest.ts 的目录是 IA 元数据，如 system/work，不参与判定。）
 *   在屏 = 模块目录之外的非测试、非 manifest 文件里，出现以下任一指向**组件面（.tsx）**
 *   的引用：
 *     a) import 说明符：`from "…modules/<m>/…"` / `import("…modules/<m>/…")` / `require(…)`，
 *        且目标解析后是 .tsx（含省略扩展名但存在同名 .tsx）
 *     b) **不带通配符**的字符串字面量包含 `modules/<m>/` 且以 `.tsx` 结尾
 *        （如 shell/bridge.ts 里的路由候选键）
 *   模块目录里连一个 .tsx 都没有时（纯数据模块），退化为：任何 a/b 引用都算在屏。
 *   不算在屏：`import.meta.glob` 的通配串（含 `*`）、注释里的提及、测试文件里的引用、
 *   **只 import 了模块里的 .ts 支撑件**（常量表/工具函数）。
 *
 * 2026-12-04 修（原判据的洞）：只要模块里任意一个文件被外部引用就算在屏，于是死页面被
 * 支撑件洗白——`modules/skills/SkillsPage.tsx` 靠 `capabilities/counts.tsx` 引一个
 * `SKILLS_GAP` 常量过闸，`modules/models/ModelsModulePage.tsx` 靠 `fetchJson.ts` 过闸
 * （真机实测：改模型页读口门禁全绿、屏幕零变化）。页面在屏的必要条件是**组件被引用**，
 * 不是「这个目录里有东西被引用」。
 *
 * 棘轮：
 *   `web/scripts/orphan-modules.baseline.json` 冻结已知孤儿（每条带 reason + evidence）。
 *   - 出现基线外的新孤儿 → exit 1（新代码落进死面）
 *   - 基线里的模块已接线/已删除 → exit 1（基线必须跟着删，防陈旧豁免变永久白名单）
 *
 * 用法：
 *   node web/scripts/check-orphan-modules.mjs            # 判定，写 artifact
 *   node web/scripts/check-orphan-modules.mjs --self-test # 牙齿自检（注入孤儿/陈旧基线）
 * Artifact：docs/_artifacts/plan-20261203/orphan-modules.json
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const WEB = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = resolve(WEB, "..");
const SRC = join(WEB, "src");
const BASELINE_FILE = join(WEB, "scripts", "orphan-modules.baseline.json");
const ARTIFACT = join(REPO, "docs", "_artifacts", "plan-20261203", "orphan-modules.json");

const isTest = (p) => /\.test\.(ts|tsx)$/.test(p);
const isManifest = (p) => /(^|\/)manifest\.ts$/.test(p);

function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "node_modules" || e.name === "__tests__") continue;
      walk(p, out);
    } else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
  }
  return out;
}

/** 去掉注释，降低「注释里写了模块路径就算在屏」的假活。 */
const stripComments = (s) =>
  s.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:"'])\/\/[^\n]*/g, "$1");

const IMPORT_RE = /(?:from\s*|import\s*\(\s*|require\(\s*)["']([^"']+)["']/g;
const STRING_RE = /["'`]([^"'`\n]+)["'`]/g;

function specToTarget(spec, fromFile, srcRoot) {
  if (spec.startsWith("@/")) return spec.slice(2);
  if (spec.startsWith(".")) return relative(srcRoot, resolve(dirname(fromFile), spec));
  return null;
}

function specToModule(spec, fromFile, srcRoot) {
  const target = specToTarget(spec, fromFile, srcRoot);
  return target && target.startsWith("modules/") ? target.split("/")[1] : null;
}

/** 目标是不是组件面：显式 .tsx，或省略扩展名但同名 .tsx 存在。 */
function isComponentTarget(target, srcRoot) {
  if (target.endsWith(".tsx")) return true;
  return existsSync(join(srcRoot, `${target}.tsx`));
}

/** 纯函数：对给定 src 根目录跑判定。fixture 自检也用它。 */
export function analyze(srcRoot) {
  const modulesDir = join(srcRoot, "modules");
  if (!existsSync(modulesDir)) throw new Error(`MISSING ${modulesDir}`);
  const files = walk(srcRoot);

  const surfaceSet = new Set();
  for (const dir of readdirSync(modulesDir, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const mFiles = files.filter((f) => relative(srcRoot, f).startsWith(`modules/${dir.name}/`));
    if (mFiles.some((f) => !isTest(f) && !isManifest(f))) surfaceSet.add(dir.name);
  }

  const refs = new Map(); // module -> Set<file>（任何引用，诊断用）
  const weak = new Map(); // module -> Set<file>（字符串字面量引用，诊断用）
  const component = new Set(); // 模块：被外部引用到组件面（.tsx）——这才是「在屏」
  const add = (map, mod, file) => {
    if (!map.has(mod)) map.set(mod, new Set());
    map.get(mod).add(relative(srcRoot, file));
  };

  for (const f of files) {
    const r = relative(srcRoot, f);
    if (isTest(f) || isManifest(f)) continue;
    const code = stripComments(readFileSync(f, "utf8"));
    let m;
    IMPORT_RE.lastIndex = 0;
    while ((m = IMPORT_RE.exec(code)) !== null) {
      const mod = specToModule(m[1], f, srcRoot);
      if (!mod || r.startsWith(`modules/${mod}/`)) continue;
      add(refs, mod, f);
      const target = specToTarget(m[1], f, srcRoot);
      if (target && isComponentTarget(target, srcRoot)) component.add(mod);
    }
    STRING_RE.lastIndex = 0;
    while ((m = STRING_RE.exec(code)) !== null) {
      const s = m[1];
      if (s.includes("*") || !s.includes("modules/")) continue; // 通配=glob 死 chunk，不算在屏
      const mod = s.split("modules/")[1]?.split("/")[0];
      if (!mod || r.startsWith(`modules/${mod}/`)) continue;
      add(weak, mod, f);
      if (s.endsWith(".tsx")) component.add(mod);
    }
  }

  const surfaces = [...surfaceSet].sort();
  // 模块里有组件面时，只有「组件被外部引用」才算在屏；纯 .ts 模块退化为任何引用。
  const hasComponentFile = new Set(
    surfaces.filter((s) =>
      files.some(
        (f) => relative(srcRoot, f).startsWith(`modules/${s}/`) && !isTest(f) && f.endsWith(".tsx"),
      ),
    ),
  );
  const isLive = (s) =>
    hasComponentFile.has(s) ? component.has(s) : refs.has(s) || weak.has(s);
  const orphans = surfaces.filter((s) => !isLive(s));
  return {
    surfaces,
    orphans,
    liveVia: Object.fromEntries(surfaces.map((s) => [s, isLive(s) ? "component" : "none"])),
    componentRefs: [...component].sort(),
    refs: Object.fromEntries([...refs].map(([k, v]) => [k, [...v].sort()])),
    weakRefs: Object.fromEntries([...weak].map(([k, v]) => [k, [...v].sort()])),
  };
}

function loadBaseline(file) {
  if (!existsSync(file)) return { entries: [], issues: ["baseline 文件不存在（首次冻结请建文件）"] };
  let raw;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    return { entries: [], issues: [`baseline 不是合法 JSON: ${e.message}`] };
  }
  if (!Array.isArray(raw)) return { entries: [], issues: ["baseline 必须是数组"] };
  const issues = [];
  raw.forEach((e, i) => {
    if (!e || typeof e.module !== "string") issues.push(`baseline[${i}] 缺 module`);
    else {
      if (typeof e.reason !== "string" || e.reason === "") issues.push(`baseline[${i}] (${e.module}) 缺 reason`);
      if (typeof e.evidence !== "string" || e.evidence === "") issues.push(`baseline[${i}] (${e.module}) 缺 evidence`);
    }
  });
  return { entries: raw.filter((e) => e && typeof e.module === "string"), issues };
}

function evaluate(srcRoot, baselineFile) {
  const result = analyze(srcRoot);
  const { entries, issues } = loadBaseline(baselineFile);
  const frozen = new Map(entries.map((e) => [e.module, e]));
  const newOrphans = result.orphans.filter((m) => !frozen.has(m));
  const stale = entries.filter((e) => !result.orphans.includes(e.module));
  return { ...result, frozen: [...frozen.keys()], newOrphans, stale, baselineIssues: issues };
}

function runSelfTest() {
  const root = join(tmpdir(), `orphan-gate-selftest-${process.pid}`);
  const mk = (p, body) => {
    mkdirSync(dirname(join(root, p)), { recursive: true });
    writeFileSync(join(root, p), body);
  };
  mk("src/entry.tsx", `import { A } from "./modules/a/APage";\nimport { D } from "./modules/d/data";\nimport { E } from "./modules/e/EPage";\nconst g = import.meta.glob("./modules/b/*.tsx");\nexport const X = [A, D, E, g];\n`);
  mk("src/modules/a/APage.tsx", "export const A = 1\n");
  mk("src/modules/b/BPage.tsx", "export const B = 1\n");
  // d：页面是死的（DPage.tsx 无人引用），只有支撑件 data.ts 被 entry 引用 —— 必须仍判孤儿
  mk("src/modules/d/data.ts", "export const D = 1\n");
  mk("src/modules/d/DPage.tsx", "export const DP = 1\n");
  // e：组件被 entry 直接引用 —— 必须判在屏
  mk("src/modules/e/EPage.tsx", "export const E = 1\n");
  mk("src/modules/meta/manifest.ts", "export default {}\n");
  mk("web/scripts/orphan-modules.baseline.json", JSON.stringify([{ module: "b", reason: "fixture", evidence: "fixture" }, { module: "d", reason: "fixture", evidence: "fixture" }, { module: "a", reason: "fixture", evidence: "fixture" }]));
  const fixtureSrc = join(root, "src");
  const fixtureBaseline = join(root, "web/scripts/orphan-modules.baseline.json");

  const checks = [];
  const a1 = evaluate(fixtureSrc, fixtureBaseline);
  checks.push(["glob 通配不算在屏（b 仍是孤儿）", a1.orphans.includes("b")]);
  checks.push(["manifest-only 目录不参与判定（meta 不在表面集）", !a1.surfaces.includes("meta")]);
  checks.push(["已接线但仍在基线=陈旧，必须报红", a1.stale.some((e) => e.module === "a")]);
  checks.push(["只 import 支撑件不算在屏（d 的 DPage 仍是孤儿）", a1.orphans.includes("d")]);
  checks.push(["组件被 import 即接线（e 不在孤儿）", !a1.orphans.includes("e")]);

  mk("web/scripts/orphan-modules.baseline.json", JSON.stringify([{ module: "b", reason: "fixture", evidence: "fixture" }, { module: "d", reason: "fixture", evidence: "fixture" }]));
  const a2 = evaluate(fixtureSrc, fixtureBaseline);
  checks.push(["基线覆盖全部孤儿时清单为空", a2.newOrphans.length === 0 && a2.stale.length === 0]);

  mk("src/modules/c/CPage.tsx", "export const C = 1\n");
  const a3 = evaluate(fixtureSrc, fixtureBaseline);
  checks.push(["注入新孤儿 c 必须被点名", a3.newOrphans.includes("c")]);

  mk("web/scripts/orphan-modules.baseline.json", JSON.stringify([{ module: "b", reason: "fixture", evidence: "fixture" }, { module: "d", reason: "fixture", evidence: "fixture" }, { module: "ghost", reason: "fixture", evidence: "fixture" }]));
  const a4 = evaluate(fixtureSrc, fixtureBaseline);
  checks.push(["基线里已不存在的模块必须算陈旧", a4.stale.some((e) => e.module === "ghost")]);

  const failed = checks.filter(([, ok]) => !ok);
  for (const [name, ok] of checks) console.log(`  ${ok ? "PASS" : "FAIL"}  ${name}`);
  console.log(`[check-orphan-modules --self-test] ${failed.length === 0 ? "PASS" : "FAIL"} (${checks.length} 项)`);
  process.exit(failed.length === 0 ? 0 : 1);
}

const argv = process.argv.slice(2);
if (argv.includes("--self-test")) runSelfTest();

const verdict = evaluate(SRC, BASELINE_FILE);
const summary = {
  generatedAt: new Date().toISOString(),
  rule: "module surface live iff a non-test/non-manifest file outside it references one of its .tsx components (import target resolving to .tsx, or a non-glob string literal ending .tsx); modules with no .tsx fall back to any reference",
  surfaces: verdict.surfaces.length,
  orphans: verdict.orphans,
  frozen: verdict.frozen,
  newOrphans: verdict.newOrphans,
  stale: verdict.stale.map((e) => e.module),
  baselineIssues: verdict.baselineIssues,
};
mkdirSync(dirname(ARTIFACT), { recursive: true });
const tmp = `${ARTIFACT}.tmp.${process.pid}`;
writeFileSync(tmp, `${JSON.stringify(summary, null, 2)}\n`);
renameSync(tmp, ARTIFACT);

let bad = false;
if (verdict.baselineIssues.length > 0) {
  bad = true;
  for (const i of verdict.baselineIssues) console.error(`[check-orphan-modules] baseline: ${i}`);
}
if (verdict.newOrphans.length > 0) {
  bad = true;
  console.error(
    `[check-orphan-modules] 新孤儿 ${verdict.newOrphans.length} 个：改前先证明文件在屏（路由/页面真的 import 了它），否则这些改动对用户为零。\n` +
      `  确认要冻结成已知孤儿，请在 ${relative(process.cwd(), BASELINE_FILE)} 增加条目（必须带 reason + evidence）。`,
  );
  for (const m of verdict.newOrphans) console.error(`  modules/${m}`);
}
if (verdict.stale.length > 0) {
  bad = true;
  console.error(`[check-orphan-modules] 陈旧基线 ${verdict.stale.length} 个（已接线或已删除）：基线只准收缩，请删掉这些条目。`);
  for (const e of verdict.stale) console.error(`  ${e.module}`);
}

console.log(
  `[check-orphan-modules] 表面 ${verdict.surfaces.length} 个，孤儿 ${verdict.orphans.length} 个` +
    `（冻结 ${verdict.frozen.length}）${bad ? " —— 判红" : "，与基线一致"}`,
);
for (const m of verdict.orphans) {
  console.log(`  孤儿  modules/${m}`);
}
process.exit(bad ? 1 : 0);
