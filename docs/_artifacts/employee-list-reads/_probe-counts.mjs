// 3.2 计数一致 + 四列真值抽样核对（实机，真读口，不注入合成值）。
// 判据：卡底 data-loaded-count == /api/employees 首页去重行数；data-visible-count == 表格行数；
// 每行四列文本 == 用同一批 matrix/runs 回包在探针内重算的值（独立实现，不复用页面函数）。
// 前置：docs/_artifacts/parity-own/storageState.json（node web/scripts/login-refresh.mjs 刷新）
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
const REPO = resolve(HERE, "../../..");
const state = JSON.parse(readFileSync(resolve(REPO, "docs/_artifacts/parity-own/storageState.json"), "utf8"));
const BASE = process.env.WB_BASE || "http://127.0.0.1:9122";
const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ storageState: state, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();

await page.goto(`${BASE}/employees`, { waitUntil: "domcontentloaded" });
await page.waitForSelector('[data-testid="emp-l-list"] li', { timeout: 30000 });
await page.waitForTimeout(2500);

const dom = await page.evaluate(() => {
  const notes = document.querySelector('[data-testid="emp-list-notes"]');
  const note = document.querySelector('[data-testid="emp-list-scope-note"]');
  const summary = document.querySelector('[data-testid="emp-page-summary"]');
  const lis = [...document.querySelectorAll('[data-testid="emp-l-list"] > li')];
  const cell = (id) => {
    const el = document.querySelector(`[data-testid="${id}"]`);
    return el ? (el.textContent || "").trim() : null;
  };
  const rows = lis.map((li) => {
    const id = (li.getAttribute("data-testid") || "").replace("employees-row-", "");
    return {
      id,
      model: cell(`emp-model-${id}`),
      skills: cell(`emp-skills-${id}`),
      skillCountCell: cell(`emp-skill-count-${id}`),
      cost: cell(`emp-cost-${id}`),
      budgetState: document.querySelector(`[data-testid="emp-cost-${id}"]`)?.getAttribute("data-budget-state") ?? null,
      runs: cell(`emp-runs-${id}`),
      rate: cell(`emp-rate-${id}`),
    };
  });
  return {
    notes: notes
      ? {
          loaded: notes.getAttribute("data-loaded-count"),
          visible: notes.getAttribute("data-visible-count"),
          text: (note?.textContent || "").trim(),
        }
      : null,
    summaryTitle: summary?.getAttribute("title") || "",
    rows,
  };
});

// 同一页会话里取上游真回包（cookie 已带；BFF 侧 tenant 由登录身份注入）。
const upstream = await page.evaluate(async () => {
  const j = async (u) => {
    const r = await fetch(u, { headers: { accept: "application/json" } });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const since = new Date(Date.now() - 7 * 864e5).toISOString();
  return {
    employees: await j("/agent-api/api/employees?limit=100&expand=version,knowledge"),
    matrix: await j("/agent-api/api/matrix"),
    runs: await j(`/agent-api/api/runs?since=${encodeURIComponent(since)}&limit=100`),
  };
});

// 独立重算（不复用页面实现）：与 3.1 的显示口径一致。
const money = (v) => `$${(Math.abs(v) < 1 ? v.toFixed(4) : v.toFixed(2))}`;
const beijingDayStart = (nowMs) => {
  const shifted = new Date(nowMs + 8 * 3600e3);
  return Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - 8 * 3600e3;
};
const nowMs = Date.now();
const dayStart = beijingDayStart(nowMs);
const matrixRows = new Map((upstream.matrix.body?.items ?? []).map((r) => [r.employeeId, r]));
const runAgg = new Map();
for (const run of upstream.runs.body?.items ?? []) {
  const id = run.employeeId;
  if (!id) continue;
  const agg = runAgg.get(id) ?? { runs: 0, completed: 0, failed: 0, costToday: 0, costSeen: false };
  agg.runs += 1;
  if (run.status === "completed") agg.completed += 1;
  if (run.status === "failed") agg.failed += 1;
  const started = Date.parse(run.startedAt ?? run.createdAt ?? "");
  if (Number.isFinite(started) && started >= dayStart && typeof run.costUsd === "number") {
    agg.costToday += run.costUsd;
    agg.costSeen = true;
  }
  runAgg.set(id, agg);
}
const expected = dom.rows.map((row) => {
  const mp = matrixRows.get(row.id) ?? null;
  const agg = runAgg.get(row.id) ?? null;
  const refs = mp?.skillRefs ?? [];
  const count = typeof mp?.skillCount === "number" ? mp.skillCount : refs.length;
  const skills = refs.length > 0 ? "refs" : count > 0 ? `${count} 项` : "无";
  const cost = agg && agg.costSeen ? money(agg.costToday) : "无";
  const runs = agg ? String(agg.runs) : "无";
  const denom = agg ? agg.completed + agg.failed : 0;
  const rate = denom > 0 ? `${((agg.completed / denom) * 100).toFixed(1).replace(/\.0$/, "")}%` : "无";
  return { id: row.id, skills, cost, runs, rate, budgetState: mp ? (mp.budget ? "set" : "unknown") : "unknown" };
});

const fails = [];
const loaded = Number(dom.notes?.loaded ?? NaN);
const visible = Number(dom.notes?.visible ?? NaN);
const empItems = upstream.employees.body?.items ?? [];
const dedupIds = new Set(empItems.map((r) => r.employeeId));
if (!Number.isFinite(loaded)) fails.push("缺 emp-list-notes data-loaded-count");
if (loaded !== dedupIds.size) fails.push(`loaded ${loaded} != /api/employees 行数 ${dedupIds.size}`);
if (visible !== dom.rows.length) fails.push(`visible ${visible} != 表格行数 ${dom.rows.length}`);
if (!dom.summaryTitle.includes(`按当前可见 ${visible} 人逐行派生`)) fails.push(`页头口径句未写可见 ${visible} 人`);
for (const [i, row] of dom.rows.entries()) {
  const exp = expected[i];
  if (row.model !== "未接入") fails.push(`${row.id} 主模型「${row.model}」非「未接入」`);
  if (row.skills !== exp.skills && row.skillCountCell !== exp.skills) fails.push(`${row.id} 技能「${row.skills}」/「${row.skillCountCell}」!= ${exp.skills}`);
  if (row.cost !== exp.cost) fails.push(`${row.id} 今日预算「${row.cost}」!= ${exp.cost}`);
  if (row.runs !== exp.runs) fails.push(`${row.id} 近7天「${row.runs}」!= ${exp.runs}`);
  if (row.rate !== exp.rate) fails.push(`${row.id} 成功率「${row.rate}」!= ${exp.rate}`);
  if (row.budgetState !== exp.budgetState) fails.push(`${row.id} 预算档「${row.budgetState}」!= ${exp.budgetState}`);
}

// 部门桶本地筛一次：可见数必须跟着变，已加载数不变。
await page.goto(`${BASE}/employees?dept=${encodeURIComponent("内容中心")}`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(2500);
const filtered = await page.evaluate(() => {
  const notes = document.querySelector('[data-testid="emp-list-notes"]');
  const note = document.querySelector('[data-testid="emp-list-scope-note"]');
  const summary = document.querySelector('[data-testid="emp-page-summary"]');
  return {
    loaded: notes?.getAttribute("data-loaded-count") ?? null,
    visible: notes?.getAttribute("data-visible-count") ?? null,
    noteText: (note?.textContent || "").trim(),
    rows: document.querySelectorAll('[data-testid="emp-l-list"] > li').length,
    summaryTitle: summary?.getAttribute("title") || "",
  };
});
if (Number(filtered.loaded) !== loaded) fails.push(`筛后 loaded ${filtered.loaded} != ${loaded}`);
if (Number(filtered.visible) !== filtered.rows) fails.push(`筛后 visible ${filtered.visible} != 行 ${filtered.rows}`);
if (Number(filtered.visible) > Number(filtered.loaded)) fails.push("筛后 visible > loaded");

const out = { ok: fails.length === 0, fails, dom: { notes: dom.notes, summaryTitle: dom.summaryTitle, rowCount: dom.rows.length }, rows: dom.rows, expected, filtered, upstreamStatus: { employees: upstream.employees.status, matrix: upstream.matrix.status, runs: upstream.runs.status }, upstreamCounts: { employees: empItems.length, matrix: upstream.matrix.body?.items?.length ?? null, runs: upstream.runs.body?.items?.length ?? null } };
await page.screenshot({ path: resolve(HERE, "list-1440-counts.png") });
writeFileSync(resolve(HERE, "readout-counts.json"), JSON.stringify(out, null, 2));
console.log(JSON.stringify({ ok: out.ok, fails: out.fails, notes: out.dom.notes, rows: out.rows.length, filtered, upstreamStatus: out.upstreamStatus, upstreamCounts: out.upstreamCounts }, null, 2));
await browser.close();
process.exit(out.ok ? 0 : 1);
