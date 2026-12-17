/**
 * 首排三卡实测（v3 = 卡体瘦身 + hover/focus 浮层）：
 * 1440×1000 / 375×812 两张常态图 + 1440 hover 图 + 375 tap 打开图；
 * 另测：Esc 关闭、点卡外关闭、375 再点一次收起、浮层是否溢出视口。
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
  return true;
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
    const rects = ids.map((id) => {
      const el = document.querySelector(`[data-testid="${id}"]`);
      const r = el.getBoundingClientRect();
        const body = el.querySelector('.ov5-seg-bd');
      return {
        id,
        x: Math.round(r.x),
        y: Math.round(r.y),
        w: Math.round(r.width),
        h: Math.round(r.height),
        text: (body?.innerText ?? '').replace(/\n+/g, ' | '),
      };
    });
    const pop = (id) => {
      const el = document.querySelector(`[data-testid="${id}"] .ov5-seg-pop`);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        open: el.getAttribute('data-open') === '1',
        flip: el.getAttribute('data-flip'),
        left: Math.round(r.left),
        right: Math.round(r.right),
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
        w: Math.round(r.width),
        h: Math.round(r.height),
        text: el.innerText.replace(/\n+/g, ' | '),
      };
    };
    return {
      rects,
      pops: ids.map((id) => ({ id, ...(pop(id) ?? {}), viewport: { w: innerWidth, h: innerHeight } })),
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
  await page.screenshot({ path: path.join(OUT, 'kpi3-1440.png') });

  // hover 首卡 → 浮层打开 + 截图
  await page.hover('[data-testid="ov6-kpi-employees"]');
  await page.waitForTimeout(450);
  out.hoverEmp = await measure(page);
  await page.screenshot({ path: path.join(OUT, 'kpi3-1440-hover-employees.png') });

  // Esc 关闭
  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  out.afterEsc = (await measure(page)).pops[0];

  // 再 hover 右边界卡（末卡）：浮层左展开，不溢出视口
  await page.mouse.move(5, 5);
  await page.waitForTimeout(200);
  await page.hover('[data-testid="ov6-kpi-cost"]');
  await page.waitForTimeout(450);
  out.hoverCost = await measure(page);
  await page.screenshot({ path: path.join(OUT, 'kpi3-1440-hover-cost.png') });

  // 点卡外关闭
  await page.mouse.click(700, 940);
  await page.waitForTimeout(300);
  out.afterOutside = (await measure(page)).pops[2];

  // 键盘 focus 是否开
  await page.keyboard.press('Tab');
  await page.evaluate(() => document.querySelector('[data-testid="ov6-kpi-runs"]').focus());
  await page.waitForTimeout(400);
  out.focusRuns = await measure(page);
  await page.screenshot({ path: path.join(OUT, 'kpi3-1440-focus-runs.png') });
  await ctx.close();
}

/* ---------- 375 ---------- */
{
  const { ctx, page } = await open(375, 812);
  out.m375 = await measure(page);
  await page.screenshot({ path: path.join(OUT, 'kpi3-375.png') });

  // 点末卡（贴视口底部）→ 浮层应向上翻，且不出视口
  await page.tap('[data-testid="ov6-kpi-cost"]');
  await page.waitForTimeout(450);
  out.tapCost = await measure(page);
  await page.screenshot({ path: path.join(OUT, 'kpi3-375-tap-cost.png') });

  // 再点一次收起
  await page.tap('[data-testid="ov6-kpi-cost"]');
  await page.waitForTimeout(300);
  out.tapCostAgain = (await measure(page)).pops[2];

  // 点首卡 → 向下开
  await page.tap('[data-testid="ov6-kpi-employees"]');
  await page.waitForTimeout(450);
  out.tapEmp = await measure(page);
  await page.screenshot({ path: path.join(OUT, 'kpi3-375-tap-employees.png') });

  // 375 点卡外关闭：浮层盖住了带底那行，改派一次 pointerdown 到 body（与真实点卡外同一事件路径）
  await page.evaluate(() => {
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(300);
  out.tapOutside = (await measure(page)).pops[0];
  await ctx.close();
}

await browser.close();

const fmt = (m) =>
  m ? `open=${m.open} flip=${m.flip ?? '0'} box=[${m.left},${m.top},${m.right},${m.bottom}] ${m.w}x${m.h} inView=${m.left >= 0 && m.right <= m.viewport.w && m.top >= 0 && m.bottom <= m.viewport.h}` : 'null';

for (const [tag, m] of [
  ['1440', out.m1440],
  ['375', out.m375],
]) {
  console.log(`\n=== ${tag}  viewport=${m.viewport.w}x${m.viewport.h} scrollW=${m.scrollW} h1=${m.h1} tablist=${m.tablist}`);
  for (const r of m.rects) {
    console.log(`${r.id}: x=${r.x} y=${r.y} w=${r.w} h=${r.h}`);
    console.log(`  body: ${r.text}`);
  }
  console.log('heights:', m.rects.map((r) => r.h).join(' / '), 'equal=', new Set(m.rects.map((r) => r.h)).size === 1);
}
console.log('\n--- hover 首卡 ---', fmt(out.hoverEmp.pops[0]));
console.log('  rows:', out.hoverEmp.pops[0].text);
console.log('--- Esc 后 ---', fmt(out.afterEsc));
console.log('--- hover 末卡 ---', fmt(out.hoverCost.pops[2]));
console.log('--- 点卡外后 ---', fmt(out.afterOutside));
console.log('--- focus 中卡 ---', fmt(out.focusRuns.pops[1]));
console.log('  rows:', out.focusRuns.pops[1].text);
console.log('--- 375 scrollW ---', out.m375.scrollW);
console.log('--- 375 tap 末卡 ---', fmt(out.tapCost.pops[2]));
console.log('  rows:', out.tapCost.pops[2].text);
console.log('--- 375 再 tap 收起 ---', fmt(out.tapCostAgain));
console.log('--- 375 tap 首卡 ---', fmt(out.tapEmp.pops[0]));
console.log('--- 375 点卡外关闭 ---', fmt(out.tapOutside));
console.log('\nshots:', fs.readdirSync(OUT).filter((f) => f.startsWith('kpi3-') && f.endsWith('.png')).join(' '));