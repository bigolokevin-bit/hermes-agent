// console-overview-runs 3.2：空窗口 vs 读取失败，文案必须一眼区分，卡不得消失。
// 三腿：live 空窗口（window=7d，现网最新 run 停在 11-22）/ synthetic 500 / 375 档空窗口。
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { resolve } from "node:path";
import { writeFileSync } from "node:fs";

const HERE = new URL(".", import.meta.url).pathname;
const REPO = resolve(HERE, "../../..");
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");
const BASE = process.env.OR_BASE ?? "http://127.0.0.1:9122";
const fails = [];
const reads = {};

function textOf(page, sel) {
  return page.evaluate((s) => document.querySelector(s)?.textContent?.trim() ?? "", sel);
}
function cardText(page) {
  return page.evaluate(() => {
    const node = document.querySelector('[data-testid^="run6-mix-"]');
    return (node?.closest("section")?.textContent ?? "").trim();
  });
}

const browser = await chromium.launch({ channel: "chrome" });
for (const [vp, viewport] of [
  ["1440x900", { width: 1440, height: 900 }],
  ["375x812", { width: 375, height: 812 }],
]) {
  // 腿 A：空窗口（真实 200 + runs 0）
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, storageState: STATE, hasTouch: vp !== "1440x900", isMobile: vp !== "1440x900" });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/runs?window=7d`, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForSelector('[data-testid="run6-mix-empty"], [data-testid="run6-mix-fail"]', { state: "attached", timeout: 45000 });
  await page.waitForTimeout(600);
  const r = {
    empty: await textOf(page, '[data-testid="run6-mix-empty"]'),
    failAbsent: (await page.$('[data-testid="run6-mix-fail"]')) === null,
    succeeded: await textOf(page, '[data-testid="run6-mix-count-succeeded"]'),
    samples: await textOf(page, '[data-testid="run6-mix-samples"]'),
    p95: await textOf(page, '[data-testid="run6-mix-p95"]'),
    splitEmpty: (await page.$('[data-testid="run5-split-empty"]')) !== null,
    card: await cardText(page),
    docW: await page.evaluate(() => document.documentElement.scrollWidth),
    innerW: viewport.width,
  };
  r.fails = [];
  if (!r.empty.includes("窗口内没有运行记录")) r.fails.push("空窗口文案缺失");
  if (!r.failAbsent) r.fails.push("空窗口出现了失败块");
  if (r.card.includes("运行统计读取失败")) r.fails.push("空窗口卡内出现「读取失败」");
  if (!r.splitEmpty) r.fails.push("空窗口没保留构成卡（run5-split-empty 缺失）");
  if (r.succeeded !== "0") r.fails.push(`空窗口成功计数不是真 0：${r.succeeded}`);
  if (r.samples !== "0") r.fails.push(`空窗口样本数不是 0：${r.samples}`);
  if (r.p95 !== "—") r.fails.push(`空窗口 p95 不是「—」：${r.p95}`);
  if (r.docW > r.innerW + 1) r.fails.push(`横向溢出 ${r.docW}>${r.innerW}`);
  await page.screenshot({ path: resolve(HERE, `or-32-empty-${vp}.png`) });
  reads[vp] = r;
  fails.push(...r.fails.map((f) => `${vp} 空窗口：${f}`));
  await ctx.close();

  // 腿 B：读取失败（route 把 run-stats 拦成 500）
  const ctx2 = await browser.newContext({ viewport, deviceScaleFactor: 1, storageState: STATE, hasTouch: vp !== "1440x900", isMobile: vp !== "1440x900" });
  const page2 = await ctx2.newPage();
  await page2.route("**/agent-api/api/run-stats**", (route) => route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ code: "probe.forced_500" }) }));
  await page2.goto(`${BASE}/runs?window=7d`, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page2.waitForSelector('[data-testid="run6-mix-fail"]', { state: "attached", timeout: 45000 });
  await page2.waitForTimeout(400);
  const f = {
    fail: await textOf(page2, '[data-testid="run6-mix-fail"]'),
    retry: (await page2.$('[data-testid="run6-mix-retry"]')) !== null,
    emptyAbsent: (await page2.$('[data-testid="run6-mix-empty"]')) === null,
    card: await cardText(page2),
    hasTitle: (await page2.evaluate(() => document.body.textContent ?? "")).includes("运行构成"),
    docW: await page2.evaluate(() => document.documentElement.scrollWidth),
  };
  f.fails = [];
  if (!f.fail.includes("运行统计读取失败")) f.fails.push("失败文案缺失");
  if (!f.retry) f.fails.push("失败态没有重试按钮");
  if (!f.emptyAbsent) f.fails.push("失败态同时出现了空窗口块");
  if (f.card.includes("窗口内没有运行记录")) f.fails.push("失败卡内出现「窗口内没有运行记录」");
  if (!f.hasTitle) f.fails.push("失败态整卡消失（页面无「运行构成」）");
  if (f.docW > viewport.width + 1) f.fails.push(`横向溢出 ${f.docW}>${viewport.width}`);
  await page2.screenshot({ path: resolve(HERE, `or-32-fail-${vp}.png`) });
  reads[`${vp}-fail`] = f;
  fails.push(...f.fails.map((x) => `${vp} 失败态：${x}`));
  await ctx2.close();
}
await browser.close();
const out = { at: new Date().toISOString(), ok: fails.length === 0, fails, reads };
writeFileSync(resolve(HERE, "readout-3-2-empty-vs-fail.json"), JSON.stringify(out, null, 2));
console.log(JSON.stringify({ ok: out.ok, fails: out.fails, reads: Object.fromEntries(Object.entries(reads).map(([k, v]) => [k, { ...v, fails: undefined, card: undefined }])) }, null, 2));
