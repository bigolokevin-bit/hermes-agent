#!/usr/bin/env node
/**
 * _probe-375-clip.mjs — 4.1 复核用：查 375 档「本对话运行在员工独立档…只属于这位员工。」
 * 那一行为什么在右缘被裁。只读，不改产品代码。
 *
 * 做法：375×812 打开工作台（侧栏收起态），
 *  1) 打印 chat-profile-scope 的 rect 与其祖先链各层的 clientWidth/scrollWidth/overflow-x；
 *  2) 扫 chat 宿主内所有 scrollWidth > clientWidth+1 的元素，按宽度差倒序取前 15；
 *  3) 打印该 <p> 的 computed white-space / overflow-wrap / word-break。
 */
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const { chromium } = await import(`${REPO}/web/node_modules/playwright/index.mjs`);

const BASE = process.env.BASE || "http://127.0.0.1:9122";
const EMP = process.env.EMP || "emp_86A81CE8FF6F42E187BCF2B540";
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");

const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({
  viewport: { width: 375, height: 812 },
  deviceScaleFactor: 1,
  hasTouch: true,
  storageState: STATE,
});
const page = await ctx.newPage();
await page.goto(`${BASE}/employees/${EMP}`, { waitUntil: "domcontentloaded", timeout: 45000 });
await page.waitForFunction(
  () => !!document.querySelector('[data-testid="ed5-workbench-chat"]') && !document.body.textContent.includes("读取中"),
  null,
  { timeout: 45000, polling: 500 },
).catch(() => {});
await page.waitForTimeout(2500);

const out = await page.evaluate(() => {
  const scope = document.querySelector('[data-testid="chat-profile-scope"]');
  const chain = [];
  let el = scope;
  while (el && chain.length < 12) {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    chain.push({
      tag: el.tagName.toLowerCase(),
      testid: el.getAttribute("data-testid") || null,
      cls: (el.className && typeof el.className === "string" ? el.className : "").slice(0, 90),
      rect: { left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width) },
      clientW: el.clientWidth,
      scrollW: el.scrollWidth,
      overflowX: cs.overflowX,
      whiteSpace: cs.whiteSpace,
      overflowWrap: cs.overflowWrap,
      wordBreak: cs.wordBreak,
    });
    el = el.parentElement;
  }
  const host = document.querySelector('[data-testid="ed5-workbench-chat"]');
  const wide = [];
  if (host) {
    for (const node of host.querySelectorAll("*")) {
      if (node.scrollWidth > node.clientWidth + 1) {
        wide.push({
          tag: node.tagName.toLowerCase(),
          cls: (typeof node.className === "string" ? node.className : "").slice(0, 80),
          clientW: node.clientWidth,
          scrollW: node.scrollWidth,
          overflowX: getComputedStyle(node).overflowX,
          text: (node.textContent || "").trim().slice(0, 60),
        });
      }
    }
  }
  wide.sort((a, b) => b.scrollW - b.clientW - (a.scrollW - a.clientW));
  return {
    scopeText: scope ? (scope.textContent || "").trim() : null,
    chain,
    overflowing: wide.slice(0, 15),
    docScrollW: document.documentElement.scrollWidth,
    docClientW: document.documentElement.clientWidth,
  };
});

console.log(JSON.stringify(out, null, 2));
await browser.close();
