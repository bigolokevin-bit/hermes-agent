// 列表页「未接入」态实机取证：拦截矩阵/运行两条读口返回 502，读四列文本。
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
// FORCE=0 时不拦截：同一探针兼采「健康态」对照。
if (process.env.FORCE !== "0") {
  await page.route("**/agent-api/api/matrix", (r) => r.fulfill({ status: 502, contentType: "application/json", body: '{"code":"probe.forced"}' }));
  await page.route("**/agent-api/api/runs?**", (r) => r.fulfill({ status: 502, contentType: "application/json", body: '{"code":"probe.forced"}' }));
}
const TAG = process.env.TAG || "na";
await page.goto(`${BASE}/employees`, { waitUntil: "domcontentloaded" });
await page.waitForSelector('[data-testid^="emp-model-"]', { timeout: 30000 });
await page.waitForTimeout(2500);
const out = await page.evaluate(() => {
  const t = (id) => { const el = document.querySelector(`[data-testid="${id}"]`); return el ? { text: (el.textContent || "").trim(), title: el.getAttribute("title") || "" } : null; };
  const id = document.querySelector('[data-testid^="emp-model-"]')?.getAttribute("data-testid")?.replace("emp-model-", "") ?? "";
  return { id, model: t(`emp-model-${id}`), skills: t(`emp-skills-${id}`), cost: t(`emp-cost-${id}`), runs: t(`emp-runs-${id}`), rate: t(`emp-rate-${id}`) };
});
await page.screenshot({ path: resolve(HERE, `list-1440-${TAG}.png`) });
writeFileSync(resolve(HERE, `readout-${TAG}.json`), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
await browser.close();
