import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { resolve } from "node:path";

const HERE = resolve(new URL(".", import.meta.url).pathname);
const REPO = resolve(HERE, "../../..");
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");
const BASE = "http://127.0.0.1:9122";

const out = { ok: false, fails: [], legs: {} };
const push = (cond, msg) => { if (!cond) out.fails.push(msg); };

async function read(page) {
  return page.evaluate(() => {
    const t = (id) => document.querySelector(`[data-testid='${id}']`)?.textContent?.trim() ?? "";
    return {
      p95: t("run6-mix-p95"),
      p95Note: t("run6-mix-p95-note"),
      hasP95Note: Boolean(document.querySelector("[data-testid='run6-mix-p95-note']")),
      reasonGap: t("run6-mix-reason-gap"),
      samples: t("run6-mix-samples"),
      docW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    };
  });
}

const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const vp of [{ name: "1440x900", width: 1440, height: 900, touch: false }, { name: "375x812", width: 375, height: 812, touch: true }]) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1, hasTouch: vp.touch, isMobile: vp.touch, storageState: STATE });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/runs?window=all`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("[data-testid='run6-mix-p95']", { state: "attached", timeout: 30000 });
    await page.waitForTimeout(1500);
    const live = await read(page);
    // 现网样本 85（充足）：不应出现「仅供参考」
    out.legs[`live-${vp.name}`] = live;
    push(live.reasonGap.includes("上游未提供分类字段"), `${vp.name} live 失败主因声明缺失`);
    push(live.reasonGap.includes("不归因"), `${vp.name} live 失败主因未写不归因`);
    if (live.samples === "85" || Number(live.samples) >= 30) {
      push(!live.hasP95Note, `${vp.name} live 样本充足却出现仅供参考`);
    }
    push(live.docW <= live.innerW + 1, `${vp.name} live 横向溢出 ${live.docW}/${live.innerW}`);
    await page.screenshot({ path: resolve(HERE, `or-33-live-${vp.name}.png`) });
    await ctx.close();
  }

  // 合成样本不足腿（1440）：样本 12、p95 37
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, storageState: STATE });
  const page = await ctx.newPage();
  await page.route("**/agent-api/api/run-stats**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        totals: { runs: 12, succeeded: 11, failed: 1, cancelled: 0, interrupted: 0, running: 0, pending: 0, sampleCount: 12, costUsd: 0.03, p95: 37, successRate: 0.9167 },
        buckets: [],
      }),
    }),
  );
  await page.goto(`${BASE}/runs?window=all`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("[data-testid='run6-mix-p95']", { state: "attached", timeout: 30000 });
  await page.waitForTimeout(1500);
  const syn = await read(page);
  out.legs["synthetic-low-1440x900"] = syn;
  push(syn.p95.includes("37 ms"), `合成腿 p95 数值丢失：${syn.p95}`);
  push(syn.p95Note.includes("样本 12 条，不足 30 条，P95 仅供参考"), `合成腿样本不足标注缺失：${syn.p95Note}`);
  push(syn.reasonGap.includes("上游未提供分类字段"), "合成腿失败主因声明缺失");
  await page.screenshot({ path: resolve(HERE, "or-33-synthetic-low-1440x900.png") });
  await ctx.close();
} finally {
  await browser.close();
}
out.ok = out.fails.length === 0;
console.log(JSON.stringify(out, null, 2));
const fs = await import("node:fs/promises");
await fs.writeFile(resolve(HERE, "readout-3-3-samples.json"), JSON.stringify(out, null, 2) + "\n");
