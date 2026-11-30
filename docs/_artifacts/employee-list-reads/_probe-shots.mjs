// 列表页 4.2 两档截图：1440×900 与 375×812，各两态（未接入 = 拦 matrix/runs 为 502；真值 = 真读口）。
// 前置：docs/_artifacts/parity-own/storageState.json（node web/scripts/login-refresh.mjs 刷新）
// 375 档注意：employees-density.css 的 @media (max-width:720px) 会隐藏 部门/主模型/技能/今日预算/近7天 五列，
// 只留 员工 / 可上岗 / 成功率；故 375 的可读判据只认「成功率」（未接入态写「未接入」，真值态写「无」或百分比）。
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
const REPO = resolve(HERE, "../../..");
const state = JSON.parse(readFileSync(resolve(REPO, "docs/_artifacts/parity-own/storageState.json"), "utf8"));
const BASE = process.env.WB_BASE || "http://127.0.0.1:9122";

const VIEWPORTS = [
  { name: "1440", width: 1440, height: 900, touch: false },
  { name: "375", width: 375, height: 812, touch: true },
];

const browser = await chromium.launch({ channel: "chrome" });
const results = {};

for (const vp of VIEWPORTS) {
  for (const mode of ["na", "truth"]) {
    const ctx = await browser.newContext({
      storageState: state,
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1,
      hasTouch: vp.touch,
      isMobile: vp.touch,
    });
    const page = await ctx.newPage();
    if (mode === "na") {
      await page.route("**/agent-api/api/matrix", (r) =>
        r.fulfill({ status: 502, contentType: "application/json", body: '{"code":"probe.forced"}' }),
      );
      await page.route("**/agent-api/api/runs?**", (r) =>
        r.fulfill({ status: 502, contentType: "application/json", body: '{"code":"probe.forced"}' }),
      );
    }
    await page.goto(`${BASE}/employees`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid^="emp-model-"]', { timeout: 30000, state: "attached" });
    await page.waitForTimeout(2500);
    const readout = await page.evaluate(() => {
      const cell = (id) => {
        const el = document.querySelector(`[data-testid="${id}"]`);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return {
          text: (el.textContent || "").trim(),
          title: el.getAttribute("title") || "",
          visible: !!(el.offsetParent && r.width > 0 && r.height > 0),
          right: Math.round(r.right),
        };
      };
      const id = document.querySelector('[data-testid^="emp-model-"]')?.getAttribute("data-testid")?.replace("emp-model-", "") ?? "";
      const notes = document.querySelector('[data-testid="emp-list-notes"]');
      return {
        id,
        state: {
          model: cell(`emp-model-${id}`),
          skills: cell(`emp-skills-${id}`),
          skillCount: cell(`emp-skill-count-${id}`),
          cost: cell(`emp-cost-${id}`),
          runs: cell(`emp-runs-${id}`),
          rate: cell(`emp-rate-${id}`),
          gate: cell(`emp-gate-${id}`),
        },
        costBudgetState: document.querySelector(`[data-testid="emp-cost-${id}"]`)?.getAttribute("data-budget-state") ?? null,
        loadedCount: notes?.getAttribute("data-loaded-count") ?? null,
        visibleCount: notes?.getAttribute("data-visible-count") ?? null,
        rows: document.querySelectorAll('li[data-testid^="employees-row-"]').length,
        overflow: {
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          bodyScrollHeight: document.body.scrollHeight,
          docScrollHeight: document.documentElement.scrollHeight,
        },
      };
    });
    const file = `list-${vp.name}-${mode}.png`;
    await page.screenshot({ path: resolve(HERE, file) });
    results[`${vp.name}-${mode}`] = { file, ...readout };
    await ctx.close();
  }
}

const fails = [];
for (const [key, r] of Object.entries(results)) {
  const isNa = key.endsWith("-na");
  const isNarrow = key.startsWith("375");
  const s = r.state;
  const cols = isNarrow ? ["rate"] : ["model", "skills", "cost", "runs", "rate"];
  for (const k of cols) {
    const c = s[k];
    if (!c) {
      fails.push(`${key}.${k} 单元格不存在`);
      continue;
    }
    if (!c.visible) fails.push(`${key}.${k} 单元格不可见`);
    if (isNa && c.text !== "未接入") fails.push(`${key}.${k} 期望「未接入」，实为 ${JSON.stringify(c.text)}`);
    if (!isNa && !c.text) fails.push(`${key}.${k} 无内容`);
  }
  if (!isNarrow && !isNa && s.model?.text !== "未接入") {
    fails.push(`${key}.model 期望「未接入」（员工域无 model 口径），实为 ${JSON.stringify(s.model?.text)}`);
  }
  if (r.overflow.scrollWidth > r.overflow.innerWidth + 1) {
    fails.push(`${key} 横向溢出 scrollWidth=${r.overflow.scrollWidth} > innerWidth=${r.overflow.innerWidth}`);
  }
}

const report = { ok: fails.length === 0, fails, results };
writeFileSync(resolve(HERE, "readout-4-2-shots.json"), JSON.stringify(report, null, 2));
const summary = Object.fromEntries(
  Object.entries(results).map(([k, v]) => [
    k,
    {
      file: v.file,
      id: v.id,
      cells: Object.fromEntries(Object.entries(v.state).map(([kk, vv]) => [kk, vv ? `${vv.text}${vv.visible ? "" : " (隐藏)"}` : null])),
      budgetState: v.costBudgetState,
      loaded: v.loadedCount,
      visible: v.visibleCount,
      rows: v.rows,
      overflow: v.overflow,
    },
  ]),
);
console.log(JSON.stringify({ ok: report.ok, fails, summary }, null, 2));
await browser.close();
process.exit(report.ok ? 0 : 1);
