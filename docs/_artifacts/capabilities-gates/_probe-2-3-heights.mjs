// 2.3 页高对照：同一份读数脚本分别打现役产物与「2.3 之前」的旧包。
// 用法：node _probe-2-3-heights.mjs <base> <label>
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
const HERE = fileURLToPath(new URL(".", import.meta.url));
const REPO = resolve(HERE, "../../..");
const { chromium } = await import("../../../web/node_modules/playwright/index.mjs");
const BASE = process.argv[2] ?? "http://127.0.0.1:9122";
const LABEL = process.argv[3] ?? "current";
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");

const out = { label: LABEL, base: BASE, viewports: {} };
const browser = await chromium.launch({ channel: "chrome" });
for (const [name, vp] of [["1440x900", { width: 1440, height: 900 }], ["375x812", { width: 375, height: 812 }]]) {
  const ctx = await browser.newContext({
    storageState: STATE, viewport: vp, deviceScaleFactor: 1,
    hasTouch: vp.width < 500, isMobile: vp.width < 500,
  });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/system?tab=defaults`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="set5-page"]', { state: "attached", timeout: 30000 });
  await page.waitForTimeout(2500);
  out.viewports[name] = await page.evaluate(() => {
    const doc = document.documentElement;
    const content = document.querySelector('[data-testid="set5-content"]');
    // 页面真正的滚动容器：从 content 往上找第一个 overflow-y 可滚的元素。
    let scroller = content?.parentElement ?? null;
    let scrollerH = null;
    while (scroller) {
      const cs = getComputedStyle(scroller);
      if (/auto|scroll/.test(cs.overflowY) && scroller.scrollHeight > scroller.clientHeight + 1) { scrollerH = { client: scroller.clientHeight, scroll: scroller.scrollHeight }; break; }
      scroller = scroller.parentElement;
    }
    const cards = [...document.querySelectorAll('[data-testid^="set5-card-"]')].map((el) => ({
      id: el.getAttribute("data-testid"),
      h: Math.round(el.getBoundingClientRect().height),
      rows: el.querySelectorAll(".set5-field").length,
      gaps: el.querySelectorAll(".set5-gap").length,
    }));
    return {
      docScrollH: doc.scrollHeight,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      docScrollW: doc.scrollWidth,
      contentScrollH: content ? content.scrollHeight : null,
      scroller: scrollerH,
      fieldRows: document.querySelectorAll(".set5-field").length,
      gapBlocks: document.querySelectorAll(".set5-gap").length,
      cards,
    };
  });
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify(out, null, 2));
