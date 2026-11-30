// console-capabilities-gates 4.1 —— 提案审核动作的实机取证。
// 两条腿：
//   live      真读口（本租户提案台账为空 ⇒ 只验真零与「没有行就没有假按钮」）
//   synthetic 只注入提案列表一行（不碰写口：不点批准/驳回，只验三个按钮的可点性与说明；
//             点「要求补充」必须零请求）
// 用法：node _probe-4-1-proposals.mjs [base]
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const REPO = resolve(HERE, "../../..");
const { chromium } = await import("../../../web/node_modules/playwright/index.mjs");
const BASE = process.argv[2] ?? "http://127.0.0.1:9122";
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");
const OUT = resolve(HERE, "readout-4-1-proposals.json");

const out = { base: BASE, legs: {}, fails: [] };
const push = (ok, why) => { if (!ok) out.fails.push(why); };

const browser = await chromium.launch({ channel: "chrome" });

async function open(ctx, url) {
  const page = await ctx.newPage();
  const writes = [];
  page.on("request", (req) => {
    if (req.method() !== "GET") writes.push({ method: req.method(), url: req.url() });
  });
  await page.goto(`${BASE}${url}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="cap-skills"]', { state: "attached", timeout: 30000 });
  await page.waitForTimeout(3000);
  return { page, writes };
}

async function read(page) {
  return page.evaluate(() => {
    const q = (sel) => document.querySelector(sel);
    const qa = (sel) => [...document.querySelectorAll(sel)];
    const attr = (el, name) => (el ? el.getAttribute(name) : null);
    return {
      rows: qa('[data-testid="cap-proposal-row"]').length,
      approve: qa('[data-testid^="cap-proposal-approve-"]').map((el) => ({ disabled: el.disabled, aria: attr(el, "aria-disabled") })),
      supplement: qa('[data-testid^="cap-proposal-supplement-"]').map((el) => ({
        disabled: el.disabled, aria: attr(el, "aria-disabled"), available: attr(el, "data-available"), title: attr(el, "title"),
      })),
      reject: qa('[data-testid^="cap-proposal-reject-"]').map((el) => ({ disabled: el.disabled, available: attr(el, "data-available"), title: attr(el, "title") })),
      meta: qa('[data-testid^="cap-proposal-meta-"]').map((el) => el.textContent.trim()),
      paneText: (q('[data-testid="cap-skills"]')?.textContent ?? "").replace(/\s+/g, " "),
      docW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    };
  });
}

/* ---- 腿一：live ---- */
{
  const ctx = await browser.newContext({ storageState: STATE, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const { page, writes } = await open(ctx, "/capabilities?tab=skills");
  const data = await read(page);
  data.writes = writes.filter((w) => /skill-proposals/.test(w.url));
  await page.screenshot({ path: resolve(HERE, "cg-proposals-4-1-live-1440x900.png") });
  out.legs.live = data;
  push(data.docW === data.innerW, `live 页面横向溢出：${data.docW} > ${data.innerW}`);
  push(data.writes.length === 0, `live 未操作却出现写请求：${JSON.stringify(data.writes)}`);
  if (data.rows === 0) {
    push(/提案队列是空的（真零/.test(data.paneText), "live 真零文案缺失");
    push(data.approve.length === 0 && data.supplement.length === 0, "live 没有提案行却渲染了动作按钮");
  }
  push(/「要求补充」上游没有对应端点/.test(data.paneText), "卡底没有写「要求补充」不可用的原因");
  await ctx.close();
}

/* ---- 腿二：synthetic（只注入列表，不碰写口）---- */
{
  const ctx = await browser.newContext({ storageState: STATE, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const writes = [];
  page.on("request", (req) => { if (req.method() !== "GET") writes.push({ method: req.method(), url: req.url() }); });
  await page.route("**/api/skill-proposals**", (route) => {
    if (route.request().method() !== "GET") return route.abort();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [{
          proposalId: "ap_probe_41",
          name: "检索增强（探针合成）",
          status: "pending_review",
          submittedBy: { id: "emp_probe" },
          submittedAt: "2026-12-01T01:30:00Z",
        }],
        nextCursor: null,
      }),
    });
  });
  await page.goto(`${BASE}/capabilities?tab=skills`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="cap-proposal-row"]', { state: "attached", timeout: 30000 });
  await page.waitForTimeout(1200);
  const before = writes.length;
  const supplement = page.locator('[data-testid="cap-proposal-supplement-ap_probe_41"]');
  await supplement.click({ force: true });
  await page.waitForTimeout(600);
  const data = await read(page);
  data.writes = writes.filter((w) => /skill-proposals/.test(w.url));
  data.writesAfterSupplement = data.writes.length - before;
  await page.screenshot({ path: resolve(HERE, "cg-proposals-4-1-synthetic-1440x900.png") });
  out.legs.synthetic = data;
  push(data.rows === 1, `synthetic 期望 1 行，实际 ${data.rows}`);
  push((data.supplement[0]?.disabled ?? false) === true, "synthetic「要求补充」可点");
  push(data.supplement[0]?.aria === "true" && data.supplement[0]?.available === "0", "synthetic「要求补充」缺 aria-disabled/data-available");
  push((data.supplement[0]?.title ?? "").includes("上游无此端点"), "synthetic「要求补充」title 未点名上游无端点");
  push((data.approve[0]?.disabled ?? true) === false, "synthetic「批准」不可点");
  push((data.reject[0]?.disabled ?? false) === true, "synthetic「驳回」在无理由时可点");
  push(/来源 emp_probe/.test(data.meta[0] ?? ""), "synthetic 审批依据缺来源");
  push(/状态 待审/.test(data.meta[0] ?? ""), "synthetic 审批依据缺状态");
  push(data.writesAfterSupplement === 0, `点「要求补充」发出了写请求：${JSON.stringify(data.writes)}`);
  push(data.docW === data.innerW, `synthetic 页面横向溢出：${data.docW} > ${data.innerW}`);
  await ctx.close();
}

await browser.close();
out.ok = out.fails.length === 0;
const { writeFile } = await import("node:fs/promises");
await writeFile(OUT, JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
