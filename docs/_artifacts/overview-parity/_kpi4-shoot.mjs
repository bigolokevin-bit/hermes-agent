/**
 * kpi4 实测：卡 2/卡 3 卡底近 7 天迷你日序列（每格高度数组 + 右侧读数）+ 三卡高度。
 * 另测：hover 第三卡浮层（截图）、鼠标从卡移到浮层时浮层不关（6px 连接带）、
 * 聚焦态描边是否可见（:focus-visible 生效）。
 */
import fs from 'node:fs';
import path from 'node:path';

const OUT = '/Users/kevin_studio/Projects/forks/hermes-agent/docs/_artifacts/overview-parity';
const BASE = 'http://127.0.0.1:9122';
const STATE = '/Users/kevin_studio/Projects/forks/hermes-agent/docs/_artifacts/parity-own/storageState.json';
const IDS = ['ov6-kpi-employees', 'ov6-kpi-runs', 'ov6-kpi-cost'];

const { chromium } = await import(
  '/Users/kevin_studio/Projects/forks/hermes-agent/web/node_modules/playwright/index.mjs'
);

const browser = await chromium.launch({ channel: 'chrome' });
fs.mkdirSync(OUT, { recursive: true });

const READY = () => {
  const strip = document.querySelector('[data-testid="ov6-kpi-strip"]');
  if (!strip || strip.hasAttribute('data-busy')) return false;
  const cards = ['ov6-kpi-employees', 'ov6-kpi-runs', 'ov6-kpi-cost'].map((id) =>
    document.querySelector(`[data-testid="${id}"]`),
  );
  if (cards.some((c) => !c)) return false;
  const values = cards.map((c) => (c.querySelector('.ov5-kpi-value')?.textContent || '').trim());
  if (values.some((v) => v === '')) return false;
  if (!/^\d+ \/ \d+$/.test(values[0])) return false;
  if (!/^\$\d/.test(values[2])) return false;
  // 迷你条也要出数（近 7 天读数不是「—」或骨架）
  const notes = ['ov6-kpi-runs-week', 'ov6-kpi-cost-week'].map(
    (id) => (document.querySelector(`[data-testid="${id}"]`)?.textContent || '').trim(),
  );
  return notes.every((t) => t && !t.endsWith('—'));
};

async function open(width, height) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    storageState: STATE,
    deviceScaleFactor: 1,
    hasTouch: width < 500,
  });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/overview`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForFunction(READY, null, { timeout: 40000, polling: 500 });
  await page.waitForTimeout(2000);
  return { ctx, page };
}

const measure = (page) =>
  page.evaluate((ids) => {
    const mini = (id) => {
      const el = document.querySelector(`[data-testid="${id}"]`);
      if (!el) return null;
      const cols = [...el.querySelectorAll('.ov5-mini-col')];
      return {
        cols: cols.length,
        heights: cols.map((c) => Math.round(c.querySelector('i')?.getBoundingClientRect().height ?? 0)),
        railHeights: cols.map((c) => Math.round(c.getBoundingClientRect().height)),
        todayAttr: cols[cols.length - 1]?.getAttribute('data-today'),
        aria: el.getAttribute('aria-label'),
      };
    };
    return {
      rects: ids.map((id) => {
        const el = document.querySelector(`[data-testid="${id}"]`);
        const r = el.getBoundingClientRect();
        return { id, y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
      }),
      notes: {
        runs: document.querySelector('[data-testid="ov6-kpi-runs-week"]')?.textContent ?? null,
        cost: document.querySelector('[data-testid="ov6-kpi-cost-week"]')?.textContent ?? null,
      },
      runsMini: mini('ov6-kpi-runs-mini'),
      costMini: mini('ov6-kpi-cost-mini'),
      minis: [...document.querySelectorAll('.ov5-mini')].length,
      viewport: { w: innerWidth, h: innerHeight },
      scrollW: document.documentElement.scrollWidth,
      h1: document.querySelectorAll('h1').length,
      tablist: document.querySelectorAll('[role="tablist"]').length,
    };
  }, IDS);

const out = {};

/* ---------- 1440 ---------- */
{
  const { ctx, page } = await open(1440, 1000);
  out.m1440 = await measure(page);
  await page.screenshot({ path: path.join(OUT, 'kpi4-1440.png') });

  // hover 第三卡 → 浮层截图
  await page.hover('[data-testid="ov6-kpi-cost"]');
  await page.waitForTimeout(450);
  const popOpen = async () =>
    page.evaluate(() => {
      const pop = document.querySelector('[data-testid="ov6-kpi-cost"] .ov5-seg-pop');
      const r = pop.getBoundingClientRect();
      return {
        open: pop.getAttribute('data-open') === '1',
        flip: pop.getAttribute('data-flip'),
        box: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)],
        z: getComputedStyle(document.querySelector('[data-testid="ov6-kpi-cost"]')).zIndex,
      };
    });
  out.hoverCost = await popOpen();
  await page.screenshot({ path: path.join(OUT, 'kpi4-1440-hover-cost.png') });

  // 鼠标从卡移到浮层（跨 6px 连接带）：浮层应保持打开
  const popBox = out.hoverCost.box;
  await page.mouse.move(Math.round((popBox[0] + popBox[2]) / 2), popBox[1] + 30, { steps: 12 });
  await page.waitForTimeout(300);
  out.afterMoveIntoPop = await popOpen();

  // 键盘聚焦描边
  await page.evaluate(() => document.querySelector('[data-testid="ov6-kpi-employees"]').blur());
  await page.evaluate(() => document.querySelector('[data-testid="ov6-kpi-employees"]').focus());
  await page.waitForTimeout(200);
  out.focusRing = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="ov6-kpi-employees"]');
    const cs = getComputedStyle(el);
    return { outlineWidth: cs.outlineWidth, outlineStyle: cs.outlineStyle, outlineColor: cs.outlineColor };
  });
  await ctx.close();
}

/* ---------- 375 ---------- */
{
  const { ctx, page } = await open(375, 812);
  out.m375 = await measure(page);
  await page.screenshot({ path: path.join(OUT, 'kpi4-375.png') });
  await ctx.close();
}

await browser.close();

for (const [tag, m] of [
  ['1440', out.m1440],
  ['375', out.m375],
]) {
  console.log(`\n=== ${tag} viewport=${m.viewport.w}x${m.viewport.h} scrollW=${m.scrollW} h1=${m.h1} tablist=${m.tablist} minis=${m.minis}`);
  for (const r of m.rects) console.log(`${r.id}: y=${r.y} w=${r.w} h=${r.h}`);
  console.log('heights:', m.rects.map((r) => r.h).join(' / '), 'equal=', new Set(m.rects.map((r) => r.h)).size === 1);
  console.log('卡2 迷你条:', JSON.stringify({ cols: m.runsMini.cols, heights: m.runsMini.heights, rail: m.runsMini.railHeights, today: m.runsMini.todayAttr }));
  console.log('卡3 迷你条:', JSON.stringify({ cols: m.costMini.cols, heights: m.costMini.heights, rail: m.costMini.railHeights, today: m.costMini.todayAttr }));
  console.log('右侧读数:', JSON.stringify(m.notes));
}
console.log('\nhover 第三卡:', JSON.stringify(out.hoverCost));
console.log('鼠标移入浮层后:', JSON.stringify(out.afterMoveIntoPop));
console.log('聚焦描边:', JSON.stringify(out.focusRing));
console.log('shots:', fs.readdirSync(OUT).filter((f) => f.startsWith('kpi4-')).join(' '));