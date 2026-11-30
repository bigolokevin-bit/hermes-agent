// 4.1 用量三项：degraded / 缺项 / 有值三种情形，两档视口。
// 只读：不改任何数据；synthetic 腿用 page.route 合成回包，不写库。
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { resolve } from "node:path";
import { writeFileSync } from "node:fs";

const HERE = new URL(".", import.meta.url).pathname;
const REPO = resolve(HERE, "../../..");
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");
const BASE = "http://127.0.0.1:9122";
const OUT = resolve(HERE, "readout-4-1-tokens.json");

const OK_BODY = {
  period_days: 30,
  tokens: { total_input: 1234567, total_output: 45678, total_cache_read: 90000 },
  cost: { source: "cost_ledger", cost_usd: 1284.42, cost_status: "upstream", rows: 418 },
  as_of: "2026-11-19T01:20:00Z",
  sources: { dashboard_usage: { state: "ok" } },
};

const VIEWPORTS = [
  { name: "1440x900", width: 1440, height: 900, touch: false },
  { name: "375x812", width: 375, height: 812, touch: true },
];

const fails = [];
const reads = {};

async function leg(browser, vp, mode) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
    hasTouch: vp.touch,
    isMobile: vp.touch,
    storageState: STATE,
  });
  const page = await context.newPage();
  if (mode === "ok") {
    await page.route("**/agent-api/api/hermes-usage?days=**", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(OK_BODY) }),
    );
  }
  await page.goto(`${BASE}/overview?tab=usage`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="usg4-token-input"]', { state: "attached", timeout: 30000 });
  await page.waitForTimeout(3000);
  const read = await page.evaluate(() => {
    const t = (id) => document.querySelector(`[data-testid='${id}']`)?.textContent?.trim() ?? null;
    const msg = (id) => document.querySelector(`[data-testid='${id}']`)?.textContent?.trim() ?? null;
    return {
      input: t("usg4-token-input"),
      output: t("usg4-token-output"),
      cache: t("usg4-token-cache"),
      degraded: msg("usg4-token-degraded"),
      missing: msg("usg4-token-missing"),
      cost: t("usg4-cost-total"),
      forecast: msg("usg4-no-forecast"),
      body: document.body.textContent ?? "",
      docWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };
  });
  const tag = `${vp.name}-${mode}`;
  await page.screenshot({ path: resolve(HERE, `or-tokens-${tag}.png`) });
  reads[tag] = {
    input: read.input,
    output: read.output,
    cache: read.cache,
    degraded: read.degraded,
    missing: read.missing,
    cost: read.cost,
    forecast: read.forecast,
    zeroTokenShaped: /0\s*个?\s*token/i.test(read.body),
    docWidth: read.docWidth,
    innerWidth: read.innerWidth,
  };
  if (read.docWidth > read.innerWidth + 1) fails.push(`${tag}: doc width ${read.docWidth} > ${read.innerWidth}`);
  if (read.zeroTokenShaped) fails.push(`${tag}: 出现 0 token 形制`);
  if (!read.forecast || !read.forecast.includes("不做预估")) fails.push(`${tag}: 缺「不做预估」句`);
  if (mode === "live") {
    for (const key of ["input", "output", "cache"]) {
      if (!(read[key] ?? "").includes("未接入")) fails.push(`${tag}: ${key} 未写未接入（live 应为 degraded）`);
      if ((read[key] ?? "").includes("0")) fails.push(`${tag}: ${key} 出现 0`);
    }
    if (!(read.degraded ?? "").includes("不是没跑过")) fails.push(`${tag}: 缺 degraded 说明`);
    if (!(read.cost ?? "").includes("$")) fails.push(`${tag}: 成本未照常显示（应与 tokens 未接入并存）`);
  }
  if (mode === "ok") {
    if (!(read.input ?? "").includes("1,234,567")) fails.push(`${tag}: input=${read.input}`);
    if (!(read.output ?? "").includes("45,678")) fails.push(`${tag}: output=${read.output}`);
    if (!(read.cache ?? "").includes("90,000")) fails.push(`${tag}: cache=${read.cache}`);
    if ((read.input ?? "").includes("未接入")) fails.push(`${tag}: 有值仍写未接入`);
    if (read.degraded) fails.push(`${tag}: 有值仍出 degraded 说明`);
  }
  await context.close();
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const vp of VIEWPORTS) {
    await leg(browser, vp, "live");
    await leg(browser, vp, "ok");
  }
} finally {
  await browser.close();
}

const payload = { ok: fails.length === 0, fails, reads };
writeFileSync(OUT, JSON.stringify(payload, null, 2));
console.log(JSON.stringify({ ok: payload.ok, fails, reads }, null, 2));
