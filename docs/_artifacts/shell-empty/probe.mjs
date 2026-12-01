#!/usr/bin/env node
// 空态归位取证：两个迁移点 × 搬前/搬后 × 1440/375 共 8 张视口截图 + 宽度相等断言 + 文案命中。
// 页面宿主：web/__empty-harness.html（临时取证入口，同一份 index.css/tenant.css）；
// before-* 渲染 git show 04b6176dda 的原文，after-* 渲染 components/console/EmptyBlock。
// 用法: node docs/_artifacts/shell-empty/probe.mjs
import { mkdirSync, writeFileSync } from 'node:fs';

const REPO = '/Users/kevin_studio/Projects/forks/hermes-agent';
const { chromium } = await import(`${REPO}/web/node_modules/playwright/index.mjs`);
const BASE = process.env.BASE || 'http://127.0.0.1:5199';
const OUT = `${REPO}/docs/_artifacts/shell-empty`;
mkdirSync(OUT, { recursive: true });

const EMP_TEXT = '暂无数字员工';
const EMP_HINT = '这台机器还没有接入任何数字员工。请联系管理员在后台开通后再刷新本页。';
const TEN_TEXT = '这个账号当前还没有可展示的用量';
const TEN_HINT = '员工统计与运行统计都没有给出可用的当前用量；额度上限仍未接入，不用 0 代替缺失的额度。';

const TARGETS = [
  {
    name: 'employees',
    before: 'before-employees',
    after: 'after-employees',
    selector: '[data-testid="empty-employees"]',
    lines: [EMP_TEXT, EMP_HINT],
    source: 'web/src/pages/EmployeesPage.tsx 空态（现由 components/console/EmptyBlock 渲染）',
  },
  {
    name: 'tenant',
    before: 'before-tenant',
    after: 'after-tenant',
    selector: '[data-testid="ten4-empty"]',
    lines: [TEN_TEXT, TEN_HINT],
    source: 'web/src/modules/tenant/TenantQuotaPage.tsx 空态（?state=empty 与真空态共用一处块）',
  },
];
const VIEWS = [
  { w: 1440, h: 900 },
  { w: 375, h: 812 },
];

const browser = await chromium.launch({ channel: 'chrome' });
const rows = [];
for (const view of VIEWS) {
  for (const target of TARGETS) {
    for (const phase of ['before', 'after']) {
      const variant = target[phase];
      const ctx = await browser.newContext({ viewport: { width: view.w, height: view.h }, deviceScaleFactor: 1 });
      const page = await ctx.newPage();
      const pageErrors = [];
      page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 160)));
      await page.goto(`${BASE}/__empty-harness.html?variant=${variant}`, {
        waitUntil: 'domcontentloaded',
        timeout: 45000,
      });
      await page.waitForFunction((line) => (document.body.innerText || '').includes(line), target.lines[0], {
        timeout: 20000,
      });
      // 显式 settle：字体/占位条布局到位后正文长度连续两次采样一致。
      let prev = -1;
      let stable = 0;
      for (let i = 0; i < 25 && stable < 2; i += 1) {
        await page.waitForTimeout(300);
        const len = await page.evaluate(() => (document.body.innerText || '').length);
        if (len === prev) stable += 1;
        else stable = 0;
        prev = len;
      }
      const read = await page.evaluate(
        ({ selector, lines }) => {
          const doc = document.documentElement;
          const bySelector = document.querySelector(selector);
          const anchor = lines
            .map((line) =>
              [...document.querySelectorAll('p,h2,span')].find((el) => el.textContent?.trim() === line),
            )
            .find(Boolean);
          // 结构：Card > CardContent > 文案；搬前后深度一致。
          const card = bySelector ?? anchor?.parentElement?.parentElement ?? null;
          const rect = card?.getBoundingClientRect();
          return {
            scrollWidth: doc.scrollWidth,
            innerWidth: window.innerWidth,
            card: card
              ? {
                  tag: card.tagName.toLowerCase(),
                  className: String(card.className).slice(0, 160),
                  box: rect
                    ? {
                        x: Math.round(rect.x),
                        y: Math.round(rect.y),
                        width: Math.round(rect.width),
                        height: Math.round(rect.height),
                      }
                    : null,
                }
              : null,
            textHits: lines.map((line) => ({ line, hit: (document.body.innerText || '').includes(line) })),
            bodyText: (document.body.innerText || '').slice(0, 1200),
          };
        },
        { selector: target.selector, lines: target.lines },
      );
      const file = `${OUT}/${phase}-${target.name}-${view.w}.png`;
      await page.screenshot({ path: file, timeout: 30000 });
      rows.push({
        phase,
        target: target.name,
        source: target.source,
        variant,
        file: file.replace(`${REPO}/`, ''),
        viewport: `${view.w}x${view.h}`,
        selector: target.selector,
        boundingBox: read.card?.box ?? null,
        cardTag: read.card?.tag ?? null,
        cardClass: read.card?.className ?? null,
        widths: {
          scrollWidth: read.scrollWidth,
          innerWidth: read.innerWidth,
          equal: read.scrollWidth === read.innerWidth,
        },
        textHits: read.textHits,
        pageErrors: pageErrors.slice(0, 3),
      });
      console.log(
        `${phase} ${target.name} ${view.w}: widths=${read.scrollWidth}/${read.innerWidth} ` +
          `equal=${read.scrollWidth === read.innerWidth} card=${read.card?.tag}.${read.card?.className?.split(' ')[0]} ` +
          `hits=${read.textHits.filter((t) => t.hit).length}/${read.textHits.length}`
      );
      await ctx.close();
    }
  }
}
await browser.close();
const out = `${OUT}/readout.json`;
writeFileSync(out, JSON.stringify(rows, null, 1));
console.log('readout →', out);
