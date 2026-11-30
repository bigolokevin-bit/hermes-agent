// 5.4 两档截图：board / runs / usage 各 1440×900 与 375×812 一张视口图。
// 口径（总控 5.4）：
//  · 视口截图，不用 fullPage（这张脸上 fullPage 是 no-op，早前踩过）；
//  · 等待用 domcontentloaded + 显式 settle，不用 networkidle；
//  · 每张都要有「目标块真可见」的机器证据：scrollIntoView 后 boundingBox top>=0、height>0、width>20，
//    且 textContent 命中一句预期文案；
//  · 每页断言 documentElement.scrollWidth === innerWidth（375 不许横向溢出）；
//  · readout 每条给 图路径 / 目标 testid / boundingBox / 宽度相等结论 / 命中文案。
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { resolve } from "node:path";
import { writeFileSync } from "node:fs";

const HERE = new URL(".", import.meta.url).pathname;
const REPO = resolve(HERE, "../../..");
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");
const BASE = process.env.WB_BASE ?? "http://127.0.0.1:9122";
const SETTLE_MS = Number(process.env.SETTLE_MS ?? 2500);

const PAGES = [
  { key: "board", path: "/work", target: "tsk4-plan-gap", expect: "本视图不提供派人建议" },
  { key: "runs", path: "/work?tab=runs&window=all", target: "run6-mix-p95-label", expect: "95 分位耗时" },
  { key: "usage", path: "/overview?tab=usage", target: "usg4-no-forecast", expect: "本卡不做预估" },
];

const VIEWPORTS = [
  { key: "1440x900", width: 1440, height: 900, mobile: false },
  { key: "375x812", width: 375, height: 812, mobile: true },
];

const browser = await chromium.launch({ channel: "chrome" });
const out = { generatedAt: new Date().toISOString(), base: BASE, items: [], fails: [] };

for (const vp of VIEWPORTS) {
  for (const page of PAGES) {
    const ctx = await browser.newContext({
      storageState: STATE,
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1,
      hasTouch: vp.mobile,
      isMobile: vp.mobile,
    });
    const tab = await ctx.newPage();
    const file = `docs/_artifacts/overview-runs/or-5-4-${page.key}-${vp.key}.png`;
    const item = { page: page.key, viewport: vp.key, path: page.path, target: page.target, file };
    try {
      await tab.goto(`${BASE}${page.path}`, { waitUntil: "domcontentloaded", timeout: 30000 });
      await tab.waitForSelector(`[data-testid="${page.target}"]`, { state: "attached", timeout: 25000 });
      await tab.waitForTimeout(SETTLE_MS);
      const sel = `[data-testid="${page.target}"]`;
      await tab.locator(sel).first().scrollIntoViewIfNeeded({ timeout: 10000 });
      await tab.waitForTimeout(300);
      const box = await tab.locator(sel).first().boundingBox();
      item.boundingBox = box ? { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height) } : null;
      item.text = ((await tab.locator(sel).first().textContent()) ?? "").replace(/\s+/g, " ").trim().slice(0, 160);
      item.matched = item.text.includes(page.expect);
      item.expect = page.expect;
      const widths = await tab.evaluate(() => ({
        doc: document.documentElement.scrollWidth,
        body: document.body.scrollWidth,
        inner: window.innerWidth,
      }));
      item.widths = widths;
      item.widthEqual = widths.doc === widths.inner && widths.body === widths.inner;
      await tab.screenshot({ path: resolve(REPO, file), fullPage: false });
      item.shot = true;
      if (!box) out.fails.push(`${page.key}/${vp.key}: 目标块无 boundingBox`);
      else {
        if (box.y < 0) out.fails.push(`${page.key}/${vp.key}: top<0 (${box.y})`);
        if (box.height <= 0) out.fails.push(`${page.key}/${vp.key}: height<=0`);
        if (box.width <= 20) out.fails.push(`${page.key}/${vp.key}: width<=20 (${box.width})`);
      }
      if (!item.matched) out.fails.push(`${page.key}/${vp.key}: 文案未命中 (${item.text})`);
      if (!item.widthEqual) out.fails.push(`${page.key}/${vp.key}: 横向溢出 doc=${widths.doc} inner=${widths.inner}`);
    } catch (err) {
      item.error = String(err).slice(0, 300);
      out.fails.push(`${page.key}/${vp.key}: ${item.error}`);
      try { await tab.screenshot({ path: resolve(REPO, file), fullPage: false }); } catch {}
    }
    out.items.push(item);
    await ctx.close();
  }
}

await browser.close();
out.ok = out.fails.length === 0;
writeFileSync(resolve(REPO, "docs/_artifacts/overview-runs/readout-5-4-shots.json"), JSON.stringify(out, null, 2));
console.log(JSON.stringify({ ok: out.ok, fails: out.fails, items: out.items.map(i => ({ p: i.page + "/" + i.viewport, box: i.boundingBox, w: i.widthEqual, matched: i.matched })) }, null, 2));
process.exit(out.ok ? 0 : 1);
