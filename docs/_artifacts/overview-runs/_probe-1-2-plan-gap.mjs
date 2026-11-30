// console-overview-runs 1.2 实机取证：看板卡「不提供派人建议」声明在两档视口常显，
// 且页面没有编造的人选建议；宽度不得溢出。
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { resolve } from "node:path";
import { writeFileSync } from "node:fs";

const HERE = new URL(".", import.meta.url).pathname;
const REPO = resolve(HERE, "../../..");
const OUT = resolve(HERE);
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");
const BASE = process.env.WB_BASE ?? "http://127.0.0.1:9122";
const VIEWPORTS = [
  { name: "1440x900", width: 1440, height: 900, touch: false },
  { name: "375x812", width: 375, height: 812, touch: true },
];

const browser = await chromium.launch({ channel: "chrome" });
const readout = {};
for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({
    storageState: STATE,
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
    hasTouch: vp.touch,
    isMobile: vp.touch,
  });
  const page = await ctx.newPage();
  const bad = [];
  page.on("response", (r) => {
    const u = r.url();
    if (r.status() >= 400 && !/shared-metrics|api\/status|dashboard-plugins/.test(u)) bad.push(`${r.status()} ${u}`);
  });
  await page.goto(`${BASE}/work`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="tsk4-plan-gap"]', { state: "attached", timeout: 20000 });
  await page.waitForTimeout(1200);
  const r = await page.evaluate(() => {
    const b = document.querySelector('[data-testid="tsk4-plan-gap"]');
    const t = document.querySelector('[data-testid="tsk4-plan-gap-title"]');
    const d = document.querySelector('[data-testid="tsk4-plan-gap-detail"]');
    const body = document.body.innerText;
    return {
      present: Boolean(b),
      capability: b?.getAttribute("data-capability") ?? null,
      missing: b?.getAttribute("data-missing") ?? null,
      title: (t?.textContent ?? "").trim(),
      detail: (d?.textContent ?? "").trim(),
      height: Math.round(b?.getBoundingClientRect().height ?? 0),
      visible: Boolean(b) && (b?.getBoundingClientRect().height ?? 0) > 0,
      fabricatedSuggestion: body.includes("建议人选：") || body.includes("建议指派"),
      docWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };
  });
  await page.screenshot({ path: resolve(OUT, `or-plan-gap-${vp.name}.png`) });
  readout[vp.name] = { ...r, nonOk: bad };
  await ctx.close();
}
await browser.close();

const fails = [];
for (const [name, r] of Object.entries(readout)) {
  if (!r.present) fails.push(`${name}: 声明块缺失`);
  if (r.capability !== "assignee-schedule") fails.push(`${name}: data-capability=${r.capability}`);
  if (r.missing !== "candidates,budget,schedule") fails.push(`${name}: data-missing=${r.missing}`);
  if (!r.title.startsWith("本视图不提供派人建议")) fails.push(`${name}: 标题不是能力边界句`);
  if (!r.detail.includes("没有候选人、预算与排期时刻")) fails.push(`${name}: 明细没写缺什么`);
  if (r.fabricatedSuggestion) fails.push(`${name}: 出现编造的人选建议`);
  if (r.docWidth > r.innerWidth + 1) fails.push(`${name}: 横向溢出 ${r.docWidth}>${r.innerWidth}`);
  if (!r.visible) fails.push(`${name}: 声明块不可见`);
}
const result = { ok: fails.length === 0, fails, readout };
writeFileSync(resolve(OUT, "readout-1-2-plan-gap.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ ok: result.ok, fails }));
