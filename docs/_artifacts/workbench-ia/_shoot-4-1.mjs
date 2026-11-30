#!/usr/bin/env node
/**
 * _shoot-4-1.mjs — console-employee-workbench-ia 4.1 取图与判据（只读，不改产品代码）
 *
 * 判据（与 tasks.md 4.1 对齐）：
 *  1) 1440×900 与 375×812 两档截图；
 *  2) 头部三块齐全：四门 chips（ed5-workbench-gates）/ 四统计（ed5-workbench-stats）/ 预算三行（ed5-workbench-budget）；
 *  3) 摘要轨不含分区全量内容：data-card-count=7，且 13 张被移除的卡 testid 一个都不在；
 *  4) 375 侧栏开合两态各一张（默认收起 → 唤出 → 可见）。
 * 另记 375 横向溢出读数（scrollWidth / clientWidth）与页高，供 4.3 引用。
 *
 * 前置：node web/scripts/login-refresh.mjs（whoami=200 才写 storageState）。
 * 用法：node docs/_artifacts/workbench-ia/_shoot-4-1.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const { chromium } = await import(`${REPO}/web/node_modules/playwright/index.mjs`);

const BASE = process.env.BASE || "http://127.0.0.1:9122";
const EMP = process.env.EMP || "emp_86A81CE8FF6F42E187BCF2B540";
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");
const REMOVED = [
  "facts", "comms", "skills", "tools", "knowledge", "access", "approval",
  "versions", "changes", "tasks", "runs", "steps", "events",
];

mkdirSync(HERE, { recursive: true });
const out = { base: BASE, emp: EMP, shots: [], reads: {}, consoleErrors: [] };

const browser = await chromium.launch({ channel: "chrome" });

async function open(width, height) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    hasTouch: width < 500,
    storageState: STATE,
  });
  const page = await ctx.newPage();
  page.on("console", (m) => {
    if (m.type() === "error") out.consoleErrors.push(m.text().slice(0, 200));
  });
  await page.goto(`${BASE}/employees/${EMP}`, { waitUntil: "domcontentloaded", timeout: 45000 });
  // 网络空闲在这些脸不可用（活轮询），显式等头部三块与摘要轨都出数
  await page.waitForFunction(
    () =>
      !!document.querySelector('[data-testid="ed5-workbench-gates"]') &&
      !!document.querySelector('[data-testid="ed5-workbench-stats"]') &&
      !!document.querySelector('[data-testid="ed5-workbench-budget"]') &&
      !document.body.textContent.includes("读取中"),
    null,
    { timeout: 45000, polling: 500 },
  ).catch(() => {});
  await page.waitForTimeout(2000);
  return { ctx, page };
}

const probe = (page) =>
  page.evaluate((removed) => {
    const q = (id) => document.querySelector(`[data-testid="${id}"]`);
    const txt = (id) => (q(id)?.textContent || "").replace(/\s+/g, " ").trim();
    const rail = q("ed5-workbench-rail-slot");
    const railEl = document.querySelector('[data-testid="ed5-workbench-rail"]');
    const root = document.scrollingElement || document.documentElement;
    return {
      whoamiTitle: document.title,
      headerTitle: document.querySelector("h2")?.textContent?.trim() ?? null,
      gates: {
        present: !!q("ed5-workbench-gates"),
        chips: [...document.querySelectorAll('[data-testid^="ed5-gate-V"]')].map((el) => ({
          id: el.getAttribute("data-testid"),
          verdict: el.getAttribute("data-verdict"),
          text: (el.textContent || "").replace(/\s+/g, " ").trim(),
        })),
      },
      stats: {
        present: !!q("ed5-workbench-stats"),
        cells: ["runs", "success", "cost", "todo"].map((k) => ({
          k,
          value: txt(`ed5-stat-${k}-value`),
          phase: q(`ed5-stat-${k}-value`)?.getAttribute("data-phase") ?? null,
          meta: txt(`ed5-stat-${k}-meta`),
        })),
      },
      budget: {
        present: !!q("ed5-workbench-budget"),
        today: txt("ed5-budget-today-value"),
        month: txt("ed5-budget-month-value"),
        cap: txt("ed5-budget-cap-value"),
        ratio: txt("ed5-budget-ratio"),
        ratioLevel: q("ed5-budget-ratio")?.getAttribute("data-level") ?? null,
      },
      /** 会话归属句：判「是否真的横向被裁」——右缘越界或自身 scrollWidth 超宽才算。 */
      chatScope: (() => {
        const p = q("chat-profile-scope");
        if (!p) return { present: false };
        const r = p.getBoundingClientRect();
        const lines = p.getClientRects().length;
        return {
          present: true,
          text: (p.textContent || "").replace(/\s+/g, " ").trim(),
          right: Math.round(r.right),
          innerWidth: window.innerWidth,
          clientWidth: p.clientWidth,
          scrollWidth: p.scrollWidth,
          wrapped: p.scrollWidth <= p.clientWidth + 1,
          lines,
        };
      })(),
      rail: {
        slotPresent: !!rail,
        railOpenAttr: rail?.getAttribute("data-rail-open") ?? null,
        slotHidden: rail ? getComputedStyle(rail).display === "none" : null,
        cardCountAttr: railEl?.getAttribute("data-card-count") ?? null,
        railLabel: railEl?.getAttribute("aria-label") ?? null,
        cardIds: [...document.querySelectorAll('[data-testid^="edr-card-"]')].map((el) =>
          el.getAttribute("data-testid").replace("edr-card-", ""),
        ),
        removedPresent: removed.filter((id) => !!q(`edr-card-${id}`)),
        togglePresent: !!q("ed5-workbench-rail-toggle"),
        toggleExpanded: q("ed5-workbench-rail-toggle")?.getAttribute("aria-expanded") ?? null,
        closePresent: !!q("ed5-workbench-rail-close"),
        chatPresent: !!q("ed5-workbench-chat") || !!document.querySelector(".ed5-chat-host, [data-testid^='chat']"),
      },
      meter: (() => {
        const card = document.querySelector('[data-testid="edr-card-budget"]');
        const val = card?.querySelector(".console-bar__value");
        if (!card || !val) return null;
        const vr = val.getBoundingClientRect();
        return {
          text: (val.textContent || "").trim(),
          valueClientW: Math.round(val.clientWidth),
          valueScrollW: Math.round(val.scrollWidth),
          valueRight: Math.round(vr.right),
          cardRight: Math.round(card.getBoundingClientRect().right),
          cardClientW: card.clientWidth,
          cardScrollW: card.scrollWidth,
        };
      })(),
      overflow: {
        scrollWidth: root.scrollWidth,
        clientWidth: root.clientWidth,
        innerWidth: window.innerWidth,
        bodyScrollHeight: document.body.scrollHeight,
      },
    };
  }, REMOVED);

// ---------- 1440×900 ----------
{
  const { ctx, page } = await open(1440, 900);
  out.reads["1440"] = await probe(page);
  await page.screenshot({ path: `${HERE}/workbench-1440x900.png`, timeout: 20000 });
  out.shots.push("workbench-1440x900.png");
  // 摘要轨 7 卡名逐张入镜（1440 视口里其余 6 卡在折叠线以下，单独取轨元素图）
  await page.locator('[data-testid="ed5-workbench-rail-slot"]').scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForTimeout(300);
  out.reads["1440"].rail.cardLabels = await page.evaluate(() =>
    ["id", "budget", "cap", "recentRuns", "route", "talk", "soul"].map((id) => {
      const el = document.querySelector(`[data-testid="edr-card-${id}"]`);
      return { id, text: (el?.textContent || "").replace(/\s+/g, " ").trim().slice(0, 40) };
    }),
  );
  // 轨整图：aside 的盒高被对话列 h-[calc(100dvh-15rem)] 决定，内容溢出盒外（overflow:visible）
  // ⇒ 元素截图只能拍到盒高，7 卡后三张会落在画面外。正解：先按内容高度加高视口，再打元素整图。
  const railBox = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="ed5-workbench-rail"]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      boxH: Math.round(r.height),
      contentH: Math.round(el.scrollHeight),
      cardCount: el.querySelectorAll('[data-testid^="edr-card-"]').length,
      recentRunRows: el.querySelectorAll('[data-testid="edr-body-recentRuns"] li').length,
    };
  });
  if (railBox) {
    await page.setViewportSize({ width: 1440, height: Math.min(3200, railBox.contentH + 480) });
    await page.waitForTimeout(600);
    await page.locator('[data-testid="ed5-workbench-rail"]').scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForTimeout(400);
  }
  const railAfter = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="ed5-workbench-rail"]');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      boxH: Math.round(r.height),
      contentH: Math.round(el.scrollHeight),
      viewportH: window.innerHeight,
      filledCards: [...el.querySelectorAll('[data-testid^="edr-card-"]')].map((c) => ({
        id: c.getAttribute("data-testid").replace("edr-card-", ""),
        rectH: Math.round(c.getBoundingClientRect().height),
        textLen: (c.textContent || "").replace(/\s+/g, " ").trim().length,
      })),
    };
  });
  out.reads["1440"].rail.shot = { before: railBox, after: railAfter };
  const railEl = page.locator('[data-testid="ed5-workbench-rail"]');
  await railEl.screenshot({ path: `${HERE}/workbench-1440-rail-7cards.png`, timeout: 20000 }).catch(() => {});
  out.shots.push("workbench-1440-rail-7cards.png");
  const shotFails = [];
  if (railAfter) {
    if (railAfter.contentH > railAfter.boxH + 1)
      shotFails.push(`content overflows box ${railAfter.contentH}>${railAfter.boxH}`);
    const ids = railAfter.filledCards.map((c) => c.id);
    for (const need of ["id", "budget", "cap", "recentRuns", "route", "talk", "soul"]) {
      if (!ids.includes(need)) shotFails.push(`card ${need} not in element`);
    }
    for (const c of railAfter.filledCards) {
      if (c.rectH < 20 || c.textLen < 12) shotFails.push(`card ${c.id} blank (h=${c.rectH}, textLen=${c.textLen})`);
    }
    if (railBox && railBox.cardCount !== 7) shotFails.push(`cardCount=${railBox.cardCount}`);
    if (railBox && railBox.recentRunRows < 1) shotFails.push(`recentRuns body rows=${railBox.recentRunRows}`);
  } else {
    shotFails.push("rail element missing");
  }
  out.reads["1440"].rail.shotFails = shotFails;
  await ctx.close();
}

// ---------- 375×812：收起态 ----------
{
  const { ctx, page } = await open(375, 812);
  out.reads["375-closed"] = await probe(page);
  await page.screenshot({ path: `${HERE}/workbench-375x812-rail-closed.png`, timeout: 20000 });
  out.shots.push("workbench-375x812-rail-closed.png");

  // 会话归属句整句入镜（滚到对话底部）：证明它是换行而不是右缘裁切
  await page.evaluate(() => {
    const p = document.querySelector('[data-testid="chat-profile-scope"]');
    p?.scrollIntoView({ block: "center" });
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${HERE}/workbench-375x812-chat-scope.png`, timeout: 20000 });
  out.shots.push("workbench-375x812-chat-scope.png");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);

  // ---------- 375×812：唤出态 ----------
  await page.click('[data-testid="ed5-workbench-rail-toggle"]');
  await page.waitForTimeout(800);
  const aside = page.locator('[data-testid="ed5-workbench-rail-slot"]');
  // 抽屉开态必须把「关闭侧栏」带进视口，否则开合控件不可证
  await aside.scrollIntoViewIfNeeded().catch(() => {});
  await page.evaluate(() => {
    const slot = document.querySelector('[data-testid="ed5-workbench-rail-slot"]');
    slot?.scrollIntoView({ block: "start" });
  });
  await page.waitForTimeout(600);
  out.reads["375-open"] = await probe(page);
  out.reads["375-open"].rail.closeInViewport = await page.evaluate(() => {
    const b = document.querySelector('[data-testid="ed5-workbench-rail-close"]');
    if (!b) return false;
    const r = b.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth && r.width > 0;
  });
  await page.screenshot({ path: `${HERE}/workbench-375x812-rail-open.png`, timeout: 20000 });
  out.shots.push("workbench-375x812-rail-open.png");
  await ctx.close();
}

await browser.close();
writeFileSync(`${HERE}/readout-4-1.json`, JSON.stringify(out, null, 2));

// 判读
const r = out.reads;
const fails = [];
const gatesOk = (x) => x.gates.present && x.gates.chips.length === 4;
const statsOk = (x) => x.stats.present && x.stats.cells.every((c) => c.value && c.value !== "");
const budgetOk = (x) => x.budget.present && x.budget.today && x.budget.month && x.budget.cap;
const railTrim = (x) => x.rail.cardCountAttr === "7" && x.rail.removedPresent.length === 0;
for (const k of ["1440", "375-closed", "375-open"]) {
  const x = r[k];
  if (!gatesOk(x)) fails.push(`${k}: gates`);
  if (!statsOk(x)) fails.push(`${k}: stats`);
  if (!budgetOk(x)) fails.push(`${k}: budget`);
  if (!railTrim(x)) fails.push(`${k}: rail-trim`);
  if (x.overflow.scrollWidth > x.overflow.innerWidth + 1) fails.push(`${k}: overflow ${x.overflow.scrollWidth}>${x.overflow.innerWidth}`);
  if (x.meter) {
    if (x.meter.cardScrollW > x.meter.cardClientW + 1)
      fails.push(`${k}: 预算卡横向溢出 ${x.meter.cardScrollW}>${x.meter.cardClientW}`);
    if (x.meter.valueScrollW > x.meter.valueClientW + 1)
      fails.push(`${k}: 预算值列盒窄 ${x.meter.valueClientW}<${x.meter.valueScrollW}（值会被画到卡外）`);
    if (x.meter.valueRight > x.meter.cardRight + 1)
      fails.push(`${k}: 预算值越过卡片右缘 ${x.meter.valueRight}>${x.meter.cardRight}`);
  }
}
if (r["375-closed"].rail.railOpenAttr !== "0" || r["375-closed"].rail.slotHidden !== true) fails.push("375-closed: rail 未默认收起");
if (r["375-open"].rail.railOpenAttr !== "1" || r["375-open"].rail.slotHidden !== false) fails.push("375-open: 唤出无效");
if (r["375-open"].rail.closeInViewport !== true) fails.push("375-open: 关闭侧栏不在视口内");
if (r["1440"].rail.railOpenAttr !== "1") fails.push("1440: 桌面未默认展开");
for (const k of ["1440", "375-closed", "375-open"]) {
  const cs = r[k].chatScope;
  if (!cs || !cs.present) { fails.push(`${k}: 缺 chat-profile-scope`); continue; }
  if (!cs.wrapped) fails.push(`${k}: 归属句横向溢出 ${cs.scrollWidth}>${cs.clientWidth}`);
  if (cs.right > cs.innerWidth + 1) fails.push(`${k}: 归属句右缘 ${cs.right}>${cs.innerWidth}`);
}
const labels = r["1440"].rail.cardLabels || [];
if (labels.length !== 7 || labels.some((x) => !x.text)) fails.push("1440: 7 卡名未全部可读");
for (const f of r["1440"].rail.shotFails ?? ["缺轨整图度量"]) fails.push(`1440 rail-shot: ${f}`);

console.log(JSON.stringify({ ok: fails.length === 0, fails, shots: out.shots, consoleErrors: out.consoleErrors.slice(0, 5) }, null, 2));
if (fails.length) process.exit(1);
