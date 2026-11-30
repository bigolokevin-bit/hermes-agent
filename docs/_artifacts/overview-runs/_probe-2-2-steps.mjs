// 2.2 · 运行步数降级形制实机取证：只报已执行 N 步（lastEventSeq），无进度条。
// 纯 JS（探针不许 TS 语法）。两档视口；不写任何数据。
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
const REPO = resolve(HERE, "../../..");
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");
const BASE = process.env.OR_BASE || "http://127.0.0.1:9122";
const OUT = resolve(HERE, "readout-2-2-steps.json");

const VIEWPORTS = [
  { name: "1440x900", width: 1440, height: 900, touch: false },
  { name: "375x812", width: 375, height: 812, touch: true },
];

const browser = await chromium.launch({ channel: "chrome" });
const reads = {};
const fails = [];

for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({
    storageState: STATE,
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
    hasTouch: vp.touch,
    isMobile: vp.touch,
  });
  const page = await ctx.newPage();

  await page.goto(BASE + "/runs", { waitUntil: "domcontentloaded", timeout: 45000 });

  // 在页面会话里取一条真运行，再进它的详情（不写数据）
  const runId = await page.evaluate(async () => {
    const since = new Date(Date.now() - 30 * 86400000).toISOString();
    const res = await fetch("/agent-api/api/runs?since=" + encodeURIComponent(since) + "&limit=5", {
      credentials: "include",
    });
    if (!res.ok) return null;
    const body = await res.json();
    const rows = Array.isArray(body.items) ? body.items : [];
    return rows.length > 0 ? rows[0].runId : null;
  });

  if (!runId) {
    fails.push(vp.name + ": 没有可取的真运行记录，无法取证详情腿");
    await ctx.close();
    continue;
  }

  await page.goto(BASE + "/runs?run=" + encodeURIComponent(runId), {
    waitUntil: "domcontentloaded",
    timeout: 45000,
  });
  await page.waitForSelector('[data-testid="run6-steps-executed"], [data-testid="run6-steps-unknown"]', {
    state: "attached",
    timeout: 45000,
  });

  const read = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const executed = q('[data-testid="run6-steps-executed"]');
    const unknown = q('[data-testid="run6-steps-unknown"]');
    return {
      executed: executed ? executed.textContent.trim() : null,
      source: executed ? executed.getAttribute("data-steps-source") : null,
      unknown: unknown ? unknown.textContent.trim() : null,
      progressbars: document.querySelectorAll('[role="progressbar"]').length,
      percentCopies: (document.body.innerText.match(/已完成\s*\d+\s*%/g) || []).length,
      docWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    };
  });

  const hasExecuted = read.executed !== null && read.executed.includes("已执行 ");
  const hasUnknown = read.unknown !== null && read.unknown.includes("上游未提供执行步数");
  if (!hasExecuted && !hasUnknown) fails.push(vp.name + ": 既无已执行步数也无缺号声明");
  if (hasExecuted && !/不画进度条/.test(read.executed)) fails.push(vp.name + ": 已执行步数未说明不画进度条");
  if (read.progressbars !== 0) fails.push(vp.name + ": 出现 progressbar 角色元素 " + read.progressbars);
  if (read.percentCopies > 0) fails.push(vp.name + ": 出现「已完成 x%」形制 " + read.percentCopies);
  if (read.docWidth > read.innerWidth + 1) fails.push(vp.name + ": 横向溢出 " + read.docWidth + ">" + read.innerWidth);

  reads[vp.name] = { runId, ...read };
  await page.screenshot({ path: resolve(HERE, "or-steps-" + vp.name + ".png"), fullPage: false });
  await ctx.close();
}

await browser.close();
const ok = fails.length === 0;
const out = { ok, fails, reads };
await import("node:fs").then((fs) => fs.writeFileSync(OUT, JSON.stringify(out, null, 2)));
console.log(JSON.stringify({ ok, fails, reads }, null, 2));
process.exit(ok ? 0 : 1);
