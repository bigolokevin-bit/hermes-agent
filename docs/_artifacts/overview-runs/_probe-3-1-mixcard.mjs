// console-overview-runs 3.1：运行构成卡五条口径的实机判据（只读）。
// 两档视口 × 一个页面（?window=all，才有真运行行，构成卡才渲染）。
import { resolve } from "node:path";
import { writeFileSync } from "node:fs";
import { chromium } from "../../../web/node_modules/playwright/index.mjs";

const HERE = import.meta.dirname;
const REPO = resolve(HERE, "../../..");
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");
const BASE = process.env.WB_BASE ?? "http://127.0.0.1:9122";
const OUT = resolve(HERE, "readout-3-1-mixcard.json");
const VIEWPORTS = [
  { name: "1440x900", width: 1440, height: 900, touch: false },
  { name: "375x812", width: 375, height: 812, touch: true },
];

const kind = (v) => (typeof v === "number" ? String(v) : "—");

const browser = await chromium.launch({ channel: "chrome", headless: true });
const reads = {};
const fails = [];
for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
    hasTouch: vp.touch,
    isMobile: vp.touch,
    storageState: STATE,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("response", (res) => {
    const url = res.url();
    if (res.status() >= 400 && !/shared-metrics|dashboard-plugins|\/api\/status/.test(url)) errors.push({ url, status: res.status() });
  });
  await page.goto(`${BASE}/runs?window=all`, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForSelector("[data-testid='run6-mix-p95-label']", { state: "attached", timeout: 30000 });
  await page.waitForTimeout(1200);
  const read = await page.evaluate(() => {
    const t = (id) => document.querySelector(`[data-testid='${id}']`)?.textContent?.trim() ?? null;
    const body = document.body.textContent ?? "";
    return {
      p95Label: t("run6-mix-p95-label"),
      p95: t("run6-mix-p95"),
      noAvg: t("run6-mix-no-avg"),
      samples: t("run6-mix-samples"),
      rate: t("run6-mix-rate"),
      counts: {
        succeeded: t("run6-mix-count-succeeded"),
        failed: t("run6-mix-count-failed"),
        running: t("run6-mix-count-running"),
        pending: t("run6-mix-count-pending"),
        cancelled: t("run6-mix-count-cancelled"),
        interrupted: t("run6-mix-count-interrupted"),
      },
      empty: t("run6-mix-empty"),
      approvalsNote: t("run6-mix-approvals-note"),
      rangeNote: t("run6-mix-range-note"),
      hasAvgNumber: /平均耗时\s*[:：]\s*\d/.test(body),
      hasZeroPercent: /(^|[^0-9.])0%/.test(body),
      docWidth: document.documentElement.scrollWidth,
      bodyWidth: document.body.scrollWidth,
      innerWidth: window.innerWidth,
    };
  });
  await page.screenshot({ path: resolve(HERE, `or-mix-${vp.name}.png`) });
  reads[vp.name] = read;
  const f = [];
  if (read.p95Label !== "95 分位耗时（不是平均耗时）") f.push(`${vp.name} p95 标签不是「95 分位耗时（不是平均耗时）」`);
  if (!read.noAvg || !read.noAvg.includes("上游不提供平均耗时字段")) f.push(`${vp.name} 缺「上游不提供平均耗时字段」常显行`);
  if (read.hasAvgNumber) f.push(`${vp.name} 出现平均耗时数字`);
  if (!read.approvalsNote || read.approvalsNote !== "待审批属审批域，本页不取。") f.push(`${vp.name} 缺跨域声明句`);
  if (read.hasZeroPercent && read.samples !== "0") f.push(`${vp.name} 出现 0%（样本非 0 时不该有）`);
  if (read.docWidth > read.innerWidth + 1 || read.bodyWidth > read.innerWidth + 1) f.push(`${vp.name} 横向溢出`);
  if (errors.length > 0) f.push(`${vp.name} 非 2xx：${JSON.stringify(errors)}`);
  fails.push(...f);
  await ctx.close();
}
await browser.close();
const out = { at: new Date().toISOString(), base: BASE, viewports: VIEWPORTS.map((v) => v.name), reads, fails, ok: fails.length === 0 };
writeFileSync(OUT, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
