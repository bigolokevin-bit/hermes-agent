// 探针：预算卡「本月」进度条行的值文本是否在页面上完整可见
// （@observer 在元素整图里看到「$1.26 /」分母被切，需判定是元素截图宽度裁剪还是真实版面裁切）
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const STATE = `${REPO}/docs/_artifacts/parity-own/storageState.json`;
const BASE = "http://127.0.0.1:9122";
const EMP = "emp_86A81CE8FF6F42E187BCF2B540";

const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({
  storageState: JSON.parse(readFileSync(STATE, "utf8")),
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
});
const page = await ctx.newPage();
await page.goto(`${BASE}/employees/${EMP}`, { waitUntil: "domcontentloaded", timeout: 45000 });
await page.waitForSelector('[data-testid="ed5-workbench-budget"]', { timeout: 30000 }).catch(() => {});
await page.waitForFunction(() => {
  const v = document.querySelector('[data-testid="edr-card-budget"] .console-bar__value');
  return !!v && /\$\d/.test(v.textContent || "");
}, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(800);
await page.locator('[data-testid="edr-card-budget"]').scrollIntoViewIfNeeded().catch(() => {});
await page.waitForTimeout(500);
await page.locator('[data-testid="edr-card-budget"]').screenshot({ path: `${HERE}/probe-budget-card.png` }).catch(() => {});

const out = await page.evaluate(() => {
  const card = document.querySelector('[data-testid="edr-card-budget"]');
  const aside = document.querySelector('[data-testid="ed5-workbench-rail"]');
  const meters = [...document.querySelectorAll('[data-testid="edr-card-budget"] .edw-rail-meter')].map((m) => {
    const label = m.querySelector("span")?.textContent?.trim();
    const val = m.querySelector(".console-bar__value");
    const vr = val?.getBoundingClientRect();
    const mr = m.getBoundingClientRect();
    const cs = val ? getComputedStyle(val) : null;
    return {
      label,
      text: val?.textContent?.trim() ?? null,
      valueRight: vr ? Math.round(vr.right) : null,
      valueWidth: vr ? Math.round(vr.width) : null,
      valueClientW: val?.clientWidth ?? null,
      valueScrollW: val?.scrollWidth ?? null,
      meterRight: Math.round(mr.right),
      meterClientW: m.clientWidth,
      meterScrollW: m.scrollWidth,
      whiteSpace: cs?.whiteSpace ?? null,
      overflow: cs?.overflow ?? null,
      clipped: vr ? Math.round(vr.right) > Math.round(mr.right) + 1 : null,
    };
  });
  const ar = aside?.getBoundingClientRect();
  const cr = card?.getBoundingClientRect();
  return {
    innerWidth: window.innerWidth,
    aside: ar ? { left: Math.round(ar.left), right: Math.round(ar.right), width: Math.round(ar.width) } : null,
    card: cr ? { left: Math.round(cr.left), right: Math.round(cr.right), clientW: card.clientWidth, scrollW: card.scrollWidth } : null,
    meters,
  };
});

writeFileSync(`${HERE}/meter-probe-1440.json`, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
await browser.close();
