// 4.3 页高对照读数：现役（7 卡摘要轨）工作台在 1440×900 / 375×812、轨开合两态的页高与轨高。
// 只量不判：读数归证据，不在脚本里写阈值。
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const require = createRequire(resolve(REPO, "web/package.json"));
const { chromium } = require("playwright");

const BASE = process.env.WB_BASE || "http://127.0.0.1:9122";
const EMP = process.env.WB_EMP || "emp_86A81CE8FF6F42E187BCF2B540";
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");

const heightOf = (page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    const aside = document.querySelector('[data-testid="ed5-workbench-rail"]');
    const slot = document.querySelector("#ed5-workbench-rail-slot");
    const chat = document.querySelector('[data-testid="ed5-workbench-chat"]');
    const box = (el) =>
      el
        ? {
            clientH: el.clientHeight,
            scrollH: el.scrollHeight,
            rectH: Math.round(el.getBoundingClientRect().height),
            overflowY: getComputedStyle(el).overflowY,
          }
        : null;
    return {
      innerHeight: window.innerHeight,
      docScrollH: root.scrollHeight,
      bodyScrollH: document.body.scrollHeight,
      rootScrollH: root.scrollHeight,
      railOpen: slot?.getAttribute("data-rail-open") ?? null,
      slotDisplay: slot ? getComputedStyle(slot).display : null,
      aside: box(aside),
      slot: box(slot),
      chat: box(chat),
      cardCount: aside?.getAttribute("data-card-count") ?? null,
    };
  });

const waitReady = async (page) => {
  // 现役与收敛前两代共有的锚：对话宿主 + 档案轨（2.2 之后才有 ed5-workbench-stats，不作前置）
  await page.waitForSelector('[data-testid="ed5-workbench-chat"]', { timeout: 20000, state: "attached" });
  await page.waitForSelector('[data-testid="ed5-workbench-rail"]', { timeout: 20000, state: "attached" });
  await page.waitForTimeout(2500);
};

const run = async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const ctx = await browser.newContext({
    storageState: JSON.parse(readFileSync(STATE, "utf8")),
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();
  const url = `${BASE}/employees/${EMP}`;
  const out = { base: BASE, generatedAt: new Date().toISOString(), reads: {} };

  for (const [key, viewport] of [
    ["1440x900", { width: 1440, height: 900 }],
    ["375x812", { width: 375, height: 812 }],
  ]) {
    await page.setViewportSize(viewport);
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await waitReady(page);
    const initial = await heightOf(page);

    // 切一次开合状态，再量另一态
    const toggle = page.locator('[data-testid="ed5-workbench-rail-toggle"]');
    const hasToggle = await toggle.count();
    let flipped = null;
    if (hasToggle) {
      await toggle.first().click();
      await page.waitForTimeout(1200);
      flipped = await heightOf(page);
    }
    out.reads[key] = { initial, flipped };
  }

  await browser.close();
  return out;
};

const out = await run();
console.log(JSON.stringify(out, null, 2));
