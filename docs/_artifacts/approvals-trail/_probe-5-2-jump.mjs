// console-approvals-trail 5.2 实机腿：从历史决策行的审计编号真点真跳，以及一个形制合法但不存在的编号。
// 用法：node docs/_artifacts/approvals-trail/_probe-5-2-jump.mjs
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");
const BASE = process.env.WB_BASE ?? "http://127.0.0.1:9122";
const MISSING = "ev_DEADBEEF52A1B2C3";

const { chromium } = await import(resolve(REPO, "web/node_modules/playwright/index.mjs"));

const fails = [];
const push = (ok, msg) => {
  if (!ok) fails.push(msg);
};

const state = JSON.parse(readFileSync(STATE, "utf8"));
const browser = await chromium.launch({ channel: "chrome", headless: true });
const out = { url: "", history: null, jump: null, missing: null };
try {
  const ctx = await browser.newContext({ storageState: state, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();

  // 1) 历史决策页：读第一条带审计编号的链接（真值来自审计索引）
  await page.goto(`${BASE}/approvals?tab=history`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="apr5-history-count"]', { state: "attached", timeout: 40000 });
  await page.waitForTimeout(1500);
  const links = page.locator('a[href^="/audit?detail="]');
  const count = await links.count();
  push(count > 0, "历史页没有出现任何审计编号链接（审计索引没命中或没接线）");
  let targetId = null;
  if (count > 0) {
    const first = links.first();
    const href = (await first.getAttribute("href")) ?? "";
    const label = ((await first.textContent()) ?? "").trim();
    targetId = href.replace("/audit?detail=", "");
    out.history = { count, href, label, sameAsHref: label === targetId };
    push(label === targetId, `编号链接触发的目标与显示编号不一致：显示 ${label} / 去向 ${targetId}`);
    await page.screenshot({ path: resolve(HERE, "5-2-jump-history.png") });

    // 2) 真点：靠行把手之外的链接导航落到审计页
    await first.click();
    await page.waitForSelector('[data-testid="aud02-detail"]', { state: "attached", timeout: 40000 });
    await page.waitForTimeout(800);
    const url = page.url();
    out.jump = { url, detail: await page.locator('[data-testid="aud02-detail"]').count(), noEvent: await page.locator('[data-testid="aud10-no-event"]').count() };
    push(url.includes(`/audit?detail=${encodeURIComponent(targetId)}`), `点击后没落到审计详情：${url}`);
    push(!/id=ap_/.test(url), `点击被行把手抢走（地址里出现 id=ap_）：${url}`);
    push(out.jump.detail === 1, "审计详情卡没出现");
    push(out.jump.noEvent === 0, "命中的编号却被判成「审计侧无此事件」");
    await page.screenshot({ path: resolve(HERE, "5-2-jump-detail.png") });
  }

  // 3) 形制合法但不存在的编号
  await page.goto(`${BASE}/audit?detail=${MISSING}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="aud10-no-event"]', { state: "attached", timeout: 40000 });
  await page.waitForTimeout(600);
  const idText = ((await page.locator('[data-testid="aud10-event-id"]').textContent()) ?? "").trim();
  const backHref = (await page.locator('[data-testid="aud10-back-to-approvals"]').getAttribute("href")) ?? "";
  const rows = await page.locator('[data-testid^="aud01-row-"]').count();
  // 审计页本身就带着自己那一页事件列表；要求是「这条编号不能装成一条审计行」，
  // 不是把整张列表清空（那会把页面变成另一种谎）。
  const rowsForMissing = await page.locator(`[data-testid="aud01-row-${MISSING}"]`).count();
  const detailCount = await page.locator('[data-testid="aud02-detail"]').count();
  out.missing = { url: page.url(), idText, backHref, rows, rowsForMissing, detailCount };
  push(idText === MISSING, `编号没有原样回显：${idText}`);
  push(backHref === "/approvals?tab=history", `返回审批台的去向不对：${backHref}`);
  push(rowsForMissing === 0, `查无时这条编号却出现在审计行里：${rowsForMissing}`);
  push(detailCount === 0, "查无时仍渲染了详情卡");
  await page.screenshot({ path: resolve(HERE, "5-2-jump-missing.png"), fullPage: false });
} finally {
  await browser.close();
}

const readout = { ok: fails.length === 0, fails, ...out };
writeFileSync(resolve(HERE, "readout-5-2-jump.json"), JSON.stringify(readout, null, 2));
console.log(JSON.stringify(readout, null, 2));
