import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const { chromium } = await import(`${REPO}/web/node_modules/playwright/index.mjs`);

const BASE = process.env.BASE || "http://127.0.0.1:9122";
const state = JSON.parse(readFileSync(`${REPO}/docs/_artifacts/parity-own/storageState.json`, "utf8"));
const browser = await chromium.launch({ channel: "chrome" });
const out = {};

for (const [w, h, name] of [[1440, 900, "1440"], [375, 812, "375"]]) {
  const ctx = await browser.newContext({ storageState: state, viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/system?tab=version`, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForFunction(
    () => !!document.querySelector('[data-testid="ver5-title"]') && !document.body.textContent.includes("正在读取版本信息"),
    { timeout: 30000 },
  ).catch(() => {});
  await page.waitForTimeout(1500);
  out[name] = await page.evaluate(() => {
    const t = (sel) => document.querySelector(sel)?.textContent?.trim() ?? null;
    const foot = document.querySelector('[data-testid="build-identity-footer"]');
    return {
      footer: t('[data-testid="build-identity-footer-label"]'),
      footerCommit: foot?.getAttribute("data-build-commit") ?? null,
      footerTime: foot?.getAttribute("data-build-time") ?? null,
      running: t('[data-testid="ver5-running"]'),
      about: t('[data-testid="about-build"]'),
      sub: t('[data-testid="ver5-sub"]'),
      bodyHasMissing: document.body.textContent.includes("未注入构建标识"),
    };
  });
  await page.screenshot({ path: `${HERE}/version-buildid-${name}.png`, fullPage: false, timeout: 30000 });
  await ctx.close();
}

// 任务看板：清理后的计数
{
  const ctx = await browser.newContext({ storageState: state, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/work`, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForTimeout(4000);
  out.board = await page.evaluate(() => {
    const txt = document.body.textContent ?? "";
    const m = txt.match(/(\d+)\s*个任务\s*·\s*(\d+)\s*待分配\s*·\s*(\d+)\s*进行中\s*·\s*(\d+)\s*今日完成/);
    return { headline: m ? m[0] : null, hasProbe: txt.includes("TSK03") || txt.includes("探针任务") || txt.includes("验收用任务") };
  });
  await page.screenshot({ path: `${HERE}/work-board-clean-1440.png`, fullPage: false, timeout: 30000 });
  await ctx.close();
}

await browser.close();
console.log(JSON.stringify(out, null, 1));
