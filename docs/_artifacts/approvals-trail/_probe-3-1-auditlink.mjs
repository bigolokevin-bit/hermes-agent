// console-approvals-trail 3.1：历史决策「审计编号」列接审计索引的实机取证。
// 腿：
//  A. live：打开历史页，如实记录「本租户有没有决策行」与审计编号列落态（无行就记 noRows=true，不造数据）。
//  B. synthetic：page.route 合成审批列表（两条，一条命中一条不命中）+ 已决审计（一条），验证
//     命中链到 /audit?detail=<ev_id>、未命中写「审计侧无此事件」、索引只请求一次。
//  C. synthetic-empty：审计回空 events → 单元格退成「—」+ 列表下方窗口说明出现一次。
//  D. synthetic-error：审计 503 → 决策行照常、编号列统一写失败原因。
// 用法：node docs/_artifacts/approvals-trail/_probe-3-1-auditlink.mjs
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { resolve, dirname } from "node:path";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");
const BASE = process.env.WB_BASE ?? "http://127.0.0.1:9122";
const SHOT = (n) => resolve(HERE, n);
const HISTORY = "/approvals?tab=history";

const fails = [];
const push = (ok, why) => {
  if (!ok) fails.push(why);
};

const AP_A = {
  approvalId: "ap_probeA",
  title: "审计联调甲",
  status: "approved",
  riskLevel: "low",
  requestId: "req-probe-a",
  approvers: [{ userId: "human:7", name: "郑涛" }],
  createdAt: "2026-11-19T01:00:00Z",
  decidedAt: "2026-11-19T02:00:00Z",
};
const AP_B = {
  approvalId: "ap_probeB",
  title: "审计联调乙",
  status: "approved",
  riskLevel: "low",
  requestId: "req-probe-b",
  approvers: [{ userId: "human:8", name: "李蕾" }],
  createdAt: "2026-11-20T01:00:00Z",
  decidedAt: "2026-11-20T02:00:00Z",
};
const AUDIT_ONE = {
  events: [{ eventId: "ev_PROBE_3_1", action: "approval.decided", approvalId: "ap_probeA" }],
};

const browser = await chromium.launch({ channel: "chrome" });

async function session() {
  const ctx = await browser.newContext({
    storageState: STATE,
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();
  const auditHits = [];
  page.on("request", (req) => {
    const u = req.url();
    if (u.includes("/api/audit") && u.includes("approval.decided")) auditHits.push(u);
  });
  return { ctx, page, auditHits };
}

async function readCells(page) {
  return page.evaluate(() => {
    const cells = [...document.querySelectorAll('[data-testid^="apr5-auditref-"]')].map((el) => ({
      text: el.textContent?.trim() ?? "",
      href: el.querySelector("a")?.getAttribute("href") ?? null,
      title: el.querySelector("[title]")?.getAttribute("title") ?? null,
    }));
    // 只数行本体：`apr5-row-` 前缀还会命中行内 apr5-row-kind-*/wait-*/details-* 子元素。
    const rows = document.querySelectorAll('[data-testid^="apr5-row-ap"]').length;
    const win = document.querySelector('[data-testid="apr5-audit-window"]');
    return {
      cells,
      rows,
      windowNote: win?.textContent?.trim() ?? null,
      windowNoteCount: document.querySelectorAll('[data-testid="apr5-audit-window"]').length,
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    };
  });
}

const out = { ok: false, fails, live: null, hit: null, empty: null, error: null };

// ---- A. live（如实记录现状）----
{
  const { ctx, page, auditHits } = await session();
  await page.goto(`${BASE}${HISTORY}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  const cells = await readCells(page);
  out.live = {
    noRows: cells.rows === 0,
    rows: cells.rows,
    auditRequests: auditHits.length,
    cells: cells.cells.slice(0, 3),
    windowNote: cells.windowNote,
  };
  await page.screenshot({ path: SHOT("3-1-auditlink-live.png") });
  await ctx.close();
}

// ---- B. synthetic：一命中一不命中 ----
{
  const { ctx, page, auditHits } = await session();
  await page.route("**/agent-api/api/approvals**", (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ items: [AP_A, AP_B], nextCursor: null }),
    }),
  );
  await page.route("**/agent-api/api/audit**", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(AUDIT_ONE) }),
  );
  await page.goto(`${BASE}${HISTORY}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  const cells = await readCells(page);
  const hit = cells.cells.find((c) => c.text === "ev_PROBE_3_1") ?? null;
  const miss = cells.cells.find((c) => c.text === "审计侧无此事件") ?? null;
  out.hit = {
    rows: cells.rows,
    cellCount: cells.cells.length,
    hit,
    miss,
    auditRequests: auditHits.length,
    auditUrl: auditHits[0] ?? null,
    scrollW: cells.scrollW,
    innerW: cells.innerW,
  };
  push(cells.rows === 2, `合成后应有 2 行，实测 ${cells.rows}`);
  push(Boolean(hit), "命中行没有出现 ev_PROBE_3_1");
  push(hit?.href === "/audit?detail=ev_PROBE_3_1", `命中行链接应为 /audit?detail=ev_PROBE_3_1，实测 ${hit?.href}`);
  push(Boolean(miss), "未命中行没有写「审计侧无此事件」");
  push(miss?.href === null, "未命中行不该有链接");
  push(auditHits.length === 1, `审计索引应只请求一次，实测 ${auditHits.length}`);
  push(String(auditHits[0] ?? "").includes("limit=200"), "审计索引 URL 缺 limit=200");
  push(cells.scrollW <= cells.innerW + 1, `页面横向溢出 ${cells.scrollW}/${cells.innerW}`);
  await page.screenshot({ path: SHOT("3-1-auditlink-hit.png") });
  await ctx.close();
}

// ---- C. synthetic-empty：整窗未取到 ----
{
  const { ctx, page } = await session();
  await page.route("**/agent-api/api/approvals**", (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ items: [AP_A, AP_B], nextCursor: null }),
    }),
  );
  await page.route("**/agent-api/api/audit**", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ events: [] }) }),
  );
  await page.goto(`${BASE}${HISTORY}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  const cells = await readCells(page);
  out.empty = {
    rows: cells.rows,
    cells: cells.cells,
    windowNote: cells.windowNote,
    windowNoteCount: cells.windowNoteCount,
  };
  push(cells.rows === 2, `空窗腿应有 2 行，实测 ${cells.rows}`);
  push(cells.cells.every((c) => c.text === "—"), "整窗未取到时单元格应统一为「—」");
  push(Boolean(cells.windowNote), "缺整窗说明");
  push(cells.windowNoteCount === 1, `整窗说明应只出现一次，实测 ${cells.windowNoteCount}`);
  push(/\d{4}-\d{2}-\d{2}/.test(String(cells.windowNote)), "整窗说明缺窗口日期");
  await page.screenshot({ path: SHOT("3-1-auditlink-window.png") });
  await ctx.close();
}

// ---- D. synthetic-error：读失败不整表消失 ----
{
  const { ctx, page } = await session();
  await page.route("**/agent-api/api/approvals**", (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ items: [AP_A, AP_B], nextCursor: null }),
    }),
  );
  await page.route("**/agent-api/api/audit**", (r) =>
    r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({}) }),
  );
  await page.goto(`${BASE}${HISTORY}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(2500);
  const cells = await readCells(page);
  out.error = { rows: cells.rows, cells: cells.cells };
  push(cells.rows === 2, `失败腿决策行仍应在，实测 ${cells.rows} 行`);
  push(cells.cells.length > 0 && cells.cells.every((c) => c.text.includes("审计侧读取失败")), "失败腿编号列应统一写失败原因");
  push(cells.cells.some((c) => c.text.includes("503")), "失败腿未带状态码原因");
  await page.screenshot({ path: SHOT("3-1-auditlink-error.png") });
  await ctx.close();
}

await browser.close();
out.ok = fails.length === 0;
writeFileSync(resolve(HERE, "readout-3-1-auditlink.json"), `${JSON.stringify(out, null, 2)}\n`);
console.log(JSON.stringify({ ok: out.ok, fails, live: out.live, hit: out.hit?.cells ?? null }, null, 2));
