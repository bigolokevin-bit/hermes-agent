#!/usr/bin/env node
// 归档前的机械闸：每个 `#### Scenario:` 标题必须在测试或取证产物里被引用过。
//
// 由来：多次出现「delta 里留着未实现的 Scenario，归档后并入主 specs 成为没人守的承诺」。
// 靠人逐页看规格不可靠，所以把这条做成可执行检查：
//   §1 扫 `openspec/changes/<active>/specs/**/spec.md`（不含 archive/）里的每个 Scenario 标题
//   §2 在 `web/src/**/*.test.ts(x)` 与 `docs/_artifacts/**` 里找同名引用（文件名、用例名、注释均可）
//   §3 找不到的：命中基线（`scripts/scenario-evidence.baseline.json`）的打「冻结」并放行，
//      其余一律打印 `Scenario 无证据` 并以非零退出
//
// 基线只准减：基线里那条缺失一旦补上证据（或 Scenario 改名），闸会报「基线条目已不再缺失」
// 并同样非零退出，逼着删掉那行冻结 —— 否则台账会继续替已经修好的洞背书（与「禁假绿」同源）。
// 冻结条目必须写 `blockedBy`：冻结的正当理由是「被某个待决策/归档动作挡住」，不是「懒得补」。
//
// 用法：
//   node scripts/check-scenario-evidence.mjs                    # 扫全部未归档 change
//   node scripts/check-scenario-evidence.mjs <change> [...]      # 只扫指定 change（归档自检用这个）
//   node scripts/check-scenario-evidence.mjs --baseline <path>   # 换一份基线（闸自检用）
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, resolve, relative } from "node:path";

const REPO = resolve(new URL("..", import.meta.url).pathname);
const CHANGES = join(REPO, "openspec/changes");

const argv = process.argv.slice(2);
let baselinePath = join(REPO, "scripts/scenario-evidence.baseline.json");
const only = [];
for (let i = 0; i < argv.length; i += 1) {
  const arg = argv[i];
  if (arg === "--baseline") {
    const next = argv[i + 1];
    if (!next) {
      console.error("--baseline 需要一个路径");
      process.exit(2);
    }
    baselinePath = resolve(next);
    i += 1;
    continue;
  }
  if (arg.startsWith("--baseline=")) {
    baselinePath = resolve(arg.slice("--baseline=".length));
    continue;
  }
  if (!arg.startsWith("-")) only.push(arg);
}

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

// 纯逻辑用例常写成 .test.ts（无 JSX）；只扫 .tsx 会让这类证据对闸门隐形，
// 于是「有测试但闸打无证据」。两种都算。
const testEvidence = new Map(
  walk(join(REPO, "web/src"))
    .filter((f) => f.endsWith(".test.tsx") || f.endsWith(".test.ts"))
    .map((f) => [f, readFileSync(f, "utf8")]),
);
const artifactFiles = walk(join(REPO, "docs/_artifacts"));

/**
 * 每个 change 的证据语料 = 全部测试档 + 该 change 自己的产出（docs/_artifacts 下
 * 路径含 change 名的目录、或 change 目录内的 evidence-*.md）。
 *
 * 2026-12-03 修正（P5 台账假绿）：原实现扫整个 docs/_artifacts 且只要正文出现
 * Scenario 名就算命中 —— 一份把全部 Scenario 名逐条抄下来的盘点报告（plan 目录下的 gap 文件）
 * 于是让每条都「有证据」，闸打出 0 无证据。证据必须按 change 归属，且必须带
 * `Scenario: <名字>` 标记，不能靠报告里的裸名字蹭过。
 */
function evidenceFor(changeName, dir) {
  const artifactHits = artifactFiles
    .filter((f) => f.includes(`/${changeName}`) || basename(f).startsWith("evidence-") && f.startsWith(dir))
    .map((f) => [f, readFileSync(f, "utf8")]);
  return new Map([...testEvidence, ...artifactHits]);
}
function basename(p) {
  return p.split("/").pop() ?? "";
}

/** 基线条目：{ change, spec, scenario, blockedBy, frozenAt }，匹配键只取 change + scenario。 */
function loadBaseline(path) {
  if (!existsSync(path)) return [];
  let data;
  try {
    data = JSON.parse(readFileSync(path, "utf8"));
  } catch (err) {
    console.error(`基线不是合法 JSON：${path} —— ${err.message}`);
    process.exit(2);
  }
  const items = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : null;
  if (!items) {
    console.error(`基线形状应为数组或 { items: [...] }：${path}`);
    process.exit(2);
  }
  for (const item of items) {
    if (!item?.change || !item?.scenario) {
      console.error(`基线条目缺 change/scenario：${JSON.stringify(item)}`);
      process.exit(2);
    }
    if (!item.blockedBy) {
      console.error(`基线条目必须写 blockedBy（冻结的正当理由）：${item.change} | ${item.scenario}`);
      process.exit(2);
    }
  }
  return items;
}

const keyOf = (change, scenario) => `${change}\u0000${scenario}`;

let checked = 0;
const missing = [];
for (const dir of changeDirs) {
  const changeName = basename(dir);
  const corpus = evidenceFor(changeName, dir);
  const specs = walk(join(dir, "specs")).filter((f) => f.endsWith("spec.md"));
  for (const spec of specs) {
    for (const name of scenariosOf(spec)) {
      checked += 1;
      const needle = `Scenario: ${name}`;
      const hit = [...corpus.values()].some((text) => text.includes(needle));
      if (!hit) missing.push({ change: changeName, spec: relative(REPO, spec), name });
    }
  }
}

const baseline = loadBaseline(baselinePath);
const frozenBy = new Map(baseline.map((item) => [keyOf(item.change, item.scenario), item]));
const used = new Set();
const unfrozen = [];
for (const m of missing) {
  const key = keyOf(m.change, m.name);
  const frozen = frozenBy.get(key);
  if (frozen) {
    used.add(key);
    console.log(`冻结 | ${m.change} | ${m.spec} | ${m.name} | ${frozen.blockedBy}`);
  } else {
    unfrozen.push(m);
  }
}
// 基线只准减：这条缺失已经不存在了（证据补上或 Scenario 改名），冻结该删。
const stale = only.length === 0
  ? baseline.filter((item) => !used.has(keyOf(item.change, item.scenario)))
  : [];

for (const m of unfrozen) console.error(`Scenario 无证据 | ${m.change} | ${m.spec} | ${m.name}`);
for (const item of stale) {
  console.error(`基线条目已不再缺失：${item.change} | ${item.scenario}（证据已具备或已改名，删掉这行冻结）`);
}

console.log(
  `\n共 ${checked} 条 Scenario，${used.size} 条冻结在基线，${unfrozen.length} 条无证据` +
    (only.length === 0 ? `，${stale.length} 条基线已过期` : "（点名模式不判基线过期）") +
    "。",
);

if (unfrozen.length > 0 || stale.length > 0) process.exit(1);
