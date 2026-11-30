// 4.2 合计排除未接入项：两档 × 两腿（live 真 degraded / route 合成全真值）。
import { resolve } from "node:path";
import { chromium } from "../../../web/node_modules/playwright/index.mjs";

const HERE = import.meta.dirname;
const REPO = resolve(HERE, "../../..");
const BASE = "http://127.0.0.1:9122";
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");

const LEDGER_OK = {
  period_days: 30,
  tokens: { total_input: 1234567, total_output: 45678, total_cache_read: 90000 },
  cost: { source: "cost_ledger", cost_usd: 1284.42, cost_status: "upstream", rows: 418 },
  as_of: "2026-11-19T01:20:00Z",
};
const EXACT = "1,370,245";

const browser = await chromium.launch({ channel: "chrome" });
const fails = [];
const out = {};

async function leg(name, viewport, inject) {
  const ctx = await browser.newContext({ viewport, storageState: STATE, deviceScaleFactor: 1, hasTouch: viewport.width < 500 });
  const page = await ctx.newPage();
  if (inject) {
    await page.route("**/agent-api/api/**usage**", async (route) => {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(LEDGER_OK) });
    });
  }
  await page.goto(`${BASE}/overview?tab=usage`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="usg4-token-total"]', { state: "attached", timeout: 30000 });
  await page.waitForTimeout(1500);
  const read = await page.evaluate((exact) => {
    const at = (id) => document.querySelector(`[data-testid='${id}']`);
    const body = document.body.textContent ?? "";
    return {
      total: at("usg4-token-total")?.textContent ?? "",
      upstream: at("usg4-token-upstream-total")?.textContent ?? null,
      cells: ["input", "output", "cache"].map((k) => at(`usg4-token-${k}`)?.textContent ?? ""),
      hasExact: body.includes(exact),
      hasZeroToken: /0\s*个?\s*token/i.test(body),
      totalNumberForm: /合计\s*[\d,]+/.test(body),
      docW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    };
  }, EXACT);
  await page.screenshot({ path: resolve(HERE, `or-total-${name}.png`) });
  out[name] = read;
  if (inject) {
    if (!read.total.includes(EXACT) || !read.total.includes("本页相加")) fails.push(`${name}: 合成全真值未出现合计 ${EXACT}`);
  } else {
    if (!read.total.includes("不可合计")) fails.push(`${name}: live degraded 未出现「不可合计」`);
    if (read.hasExact) fails.push(`${name}: live 出现了合计数值 ${EXACT}`);
    if (read.hasZeroToken) fails.push(`${name}: live 出现 0 token 形制`);
  }
  if (read.docW > read.innerW + 1) fails.push(`${name}: 横向溢出 ${read.docW}>${read.innerW}`);
  await ctx.close();
}

for (const [vp, viewport] of [["1440x900", { width: 1440, height: 900 }], ["375x812", { width: 375, height: 812 }]]) {
  await leg(`${vp}-live`, viewport, false);
  await leg(`${vp}-ok`, viewport, true);
}

await browser.close();
const json = { ok: fails.length === 0, fails, reads: out };
console.log(JSON.stringify(json, null, 2));
