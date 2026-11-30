// console-approvals-trail 5.1：真读口腿（页面 + 真 API，不用 mock）。
// 锁三条用户可见行为：①未接通 chip 不可点且页面自己说「本页显示全部待办」；
// ②?view=mine 不回落全量队列（一行都不许有）；③历史页审计编号：命中给 ev_ 链接、未命中写「审计侧无此事件」。
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const BASE = process.env.WB_BASE ?? "http://127.0.0.1:9122";
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");

const fails = [];
const push = (ok, msg) => {
  if (!ok) fails.push(msg);
};

const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ storageState: STATE, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();

const reads = {};

// ① 待办页：未接通 chip 的可见状态
await page.goto(`${BASE}/approvals?tab=pending`, { waitUntil: "domcontentloaded" });
await page.waitForSelector('[data-testid="apr5-trail-chips"]', { state: "attached", timeout: 40000 });
await page.waitForTimeout(1500);
reads.chips = await page.evaluate(() => {
  const g = (id) => document.querySelector(`[data-testid="${id}"]`);
  const shape = (id) => {
    const el = g(id);
    if (!el) return null;
    return {
      text: (el.textContent ?? "").trim(),
      disabled: el.disabled === true,
      ariaDisabled: el.getAttribute("aria-disabled"),
    };
  };
  const note = g("apr5-trail-note");
  const board = g("apr5-board") ?? g("apv-state");
  return {
    mine: shape("apr5-trail-mine"),
    config: shape("apr5-trail-config-publish"),
    note: note ? (note.textContent ?? "").trim() : null,
    boardVisible: Boolean(board),
    rows: document.querySelectorAll('[data-testid^="apr5-row-"]').length,
    url: location.pathname + location.search,
  };
});
push(reads.chips.mine?.disabled === true, "①「我发起的」在真页面上仍可点（应为未接通禁用）");
push(reads.chips.mine?.ariaDisabled === "true", "①「我发起的」缺 aria-disabled=true");
push(reads.chips.config?.disabled === true, "①「配置发布」仍可点（应为未接通禁用）");
push((reads.chips.note ?? "").includes("本页显示全部待办"), `① 页面没有自己说清「本页显示全部待办」，实测 ${reads.chips.note}`);
push(reads.chips.boardVisible === true, "① 待办队列不见了（这页应仍有队列）");
await page.screenshot({ path: resolve(HERE, "5-1-chips-pending.png") });

// ② 我发起的：不许悄悄回落成全量队列
await page.goto(`${BASE}/approvals?tab=pending&view=mine`, { waitUntil: "domcontentloaded" });
await page.waitForSelector('[data-testid="apr5-mine-view"]', { state: "attached", timeout: 40000 });
await page.waitForTimeout(1200);
reads.mine = await page.evaluate(() => {
  const g = (id) => document.querySelector(`[data-testid="${id}"]`);
  const t = (id) => (g(id)?.textContent ?? "").trim();
  return {
    view: Boolean(g("apr5-mine-view")),
    title: t("apr5-mine-title"),
    reason: t("apr5-mine-reason"),
    hint: t("apr5-mine-hint"),
    back: g("apr5-mine-back")?.getAttribute("href") ?? null,
    board: Boolean(g("apr5-board") ?? g("apv-state")),
    rows: document.querySelectorAll('[data-testid^="apr5-row-"]').length,
    retry: Boolean(g("apr5-retry")),
    url: location.pathname + location.search,
  };
});
push(reads.mine.view === true, "② 承接视图没出现");
push(reads.mine.board === false, "② 队列块仍与承接视图同屏（回落成全量了）");
push(reads.mine.rows === 0, `② 承接视图里出现了 ${reads.mine.rows} 行队列`);
push(reads.mine.title === "我发起的", `② 标题不是「我发起的」，实测 ${reads.mine.title}`);
push((reads.mine.reason ?? "").includes("本视图暂未开放"), "② 没有写明未开放原因");
push(reads.mine.retry === false, "② 出现了重试键（这里没有读口失败）");
push((reads.mine.url ?? "").includes("view=mine"), "② 地址里的 view=mine 被吞了");
await page.screenshot({ path: resolve(HERE, "5-1-mine-view.png") });

// ③ 历史页：审计编号列的真值
await page.goto(`${BASE}/approvals?tab=history`, { waitUntil: "domcontentloaded" });
await page.waitForSelector('[data-testid^="apr5-auditref-"]', { state: "attached", timeout: 40000 });
await page.waitForTimeout(2000);
reads.auditRefs = await page.evaluate(() => {
  const cells = Array.from(document.querySelectorAll('[data-testid^="apr5-auditref-"]'));
  return cells.map((el) => {
    const link = el.querySelector("a");
    return {
      key: el.getAttribute("data-testid"),
      text: (el.textContent ?? "").trim(),
      href: link?.getAttribute("href") ?? null,
    };
  });
});
const hit = reads.auditRefs.find((c) => c.href !== null);
const misses = reads.auditRefs.filter((c) => c.href === null);
push(reads.auditRefs.length > 0, "③ 历史页没有编号格");
push(Boolean(hit), "③ 没有任何一行能对上审计事件（真数据本应有命中行）");
push((hit?.href ?? "").startsWith("/audit?detail=ev_"), `③ 命中行的链接形制不对：${hit?.href}`);
push((hit?.text ?? "").startsWith("ev_"), `③ 命中行文本不是审计自己的编号：${hit?.text}`);
push(misses.every((c) => c.text === "审计侧无此事件"), `③ 未命中行没有写「审计侧无此事件」，实测 ${JSON.stringify(misses.slice(0, 3).map((c) => c.text))}`);
push(misses.every((c) => !c.text.includes("ev_")), "③ 未命中的格子里出现了编造的 ev_ 编号");
reads.auditSummary = { total: reads.auditRefs.length, hits: reads.auditRefs.filter((c) => c.href).length, misses: misses.length };
await page.screenshot({ path: resolve(HERE, "5-1-audit-refs.png") });

reads.pageWidth = await page.evaluate(() => ({ scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth }));
push(reads.pageWidth.scrollW <= reads.pageWidth.innerW + 1, "页面出现横向溢出");

const readout = { ok: fails.length === 0, fails, reads, at: new Date().toISOString() };
writeFileSync(resolve(HERE, "readout-5-1-behaviour.json"), JSON.stringify(readout, null, 2));
console.log(JSON.stringify(readout, null, 2));
await browser.close();
