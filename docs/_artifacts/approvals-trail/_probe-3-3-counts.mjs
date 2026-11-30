// console-approvals-trail 3.3：历史表计数只说「已加载 N 条，非全量」，续读按 approvalId 去重。
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "../../../web/node_modules/playwright/index.mjs";

const HERE = new URL(".", import.meta.url).pathname;
const STATE = resolve(HERE, "../parity-own/storageState.json");
const BASE = "http://127.0.0.1:9122";
const fails = [];

const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: STATE, deviceScaleFactor: 1 });
const page = await ctx.newPage();
await page.goto(`${BASE}/approvals?tab=history`, { waitUntil: "domcontentloaded" });
await page.waitForSelector('[data-testid="apr5-history-count"]', { state: "attached", timeout: 40000 });
await page.waitForTimeout(1500);

const read = async () => page.evaluate(() => {
  const node = document.querySelector('[data-testid="apr5-history-count"]');
  const rows = [...document.querySelectorAll('[data-testid^="apr5-row-ap"]')].map((r) => r.getAttribute("data-testid"));
  return {
    text: (node?.textContent ?? "").trim(),
    title: node?.getAttribute("title") ?? "",
    rowCount: rows.length,
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
    hasTotal: /共\s*\d+\s*条|全部已列/.test(document.body.textContent ?? ""),
    more: !!document.querySelector('[data-testid="apv-page-more"]'),
  };
});

const first = await read();
if (!/^已加载 \d+ 条，非全量/.test(first.text)) fails.push(`首屏计数句式不对：${first.text}`);
if (first.hasTotal) fails.push("页面出现「共 N 条 / 全部已列」这类全量说法");
if (!first.title.includes("计数随筛选窗口变化")) fails.push("title 缺「计数随筛选窗口变化」");
if (first.scrollW > first.innerW + 1) fails.push(`横向溢出 ${first.scrollW}>${first.innerW}`);
await page.screenshot({ path: resolve(HERE, "3-3-counts-history.png") });

let second = null;
const moreBtn = page.locator('[data-testid="apv-page-more"]').first();
const moreEnabled = (await moreBtn.count()) > 0 ? await moreBtn.isEnabled() : false;
if (!moreEnabled && (await moreBtn.count()) > 0) {
  // 聚合（全部）视图按 8 状态扇出、无跨状态游标 ⇒ 加载更多恒禁用；这不等于全量，按钮自身 title 已写明。
  second = { skipped: "load-more-disabled", why: (await moreBtn.getAttribute("title")) ?? "" };
}
if (moreEnabled) {
  await moreBtn.click();
  await page.waitForTimeout(1200);
  second = await read();
  const n1 = Number(first.text.match(/已加载 (\d+)/)?.[1] ?? -1);
  const n2 = Number(second.text.match(/已加载 (\d+)/)?.[1] ?? -1);
  if (!(n2 >= n1)) fails.push(`续读后计数未增加：${n1} → ${n2}`);
  const ids = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="apr5-row-ap"]')].map((r) => r.getAttribute("data-testid")));
  if (new Set(ids).size !== ids.length) fails.push("续读后出现重复单据行（去重失效）");
  await page.screenshot({ path: resolve(HERE, "3-3-counts-more.png") });
}

// 单一状态视图才有续页游标：在这里真点一次「加载更多」，核对计数与去重。
await page.goto(`${BASE}/approvals?tab=history&status=approved`, { waitUntil: "domcontentloaded" });
await page.waitForSelector('[data-testid="apr5-history-count"]', { state: "attached", timeout: 40000 });
await page.waitForTimeout(1200);
const single = await read();
let paged = null;
const btn2 = page.locator('[data-testid="apv-page-more"]').first();
if ((await btn2.count()) > 0 && (await btn2.isEnabled())) {
  await btn2.click();
  await page.waitForTimeout(1500);
  const after = await read();
  const ids = await page.evaluate(() => [...document.querySelectorAll('[data-testid^="apr5-row-ap"]')].map((r) => r.getAttribute("data-testid")));
  paged = { before: single.text, after: after.text, rows: ids.length, unique: new Set(ids).size };
  if (paged.unique !== paged.rows) fails.push("单一状态续读后出现重复单据行");
  if (!/^已加载 \d+ 条，非全量/.test(after.text)) fails.push(`续读后句式不对：${after.text}`);
  await page.screenshot({ path: resolve(HERE, "3-3-counts-single-more.png") });
} else {
  paged = { skipped: "single-status has no next cursor at this data volume", count: single.text };
}

const out = { ok: fails.length === 0, fails, first, second, single, paged };
writeFileSync(resolve(HERE, "readout-3-3-counts.json"), JSON.stringify(out, null, 2));
await browser.close();
console.log(JSON.stringify(out, null, 2));
