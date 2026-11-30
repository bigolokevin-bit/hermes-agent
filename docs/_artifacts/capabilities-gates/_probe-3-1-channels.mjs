// console-capabilities-gates 3.1：平台接入状态两档取数（1440×900 / 375×812）。
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
const HERE = fileURLToPath(new URL(".", import.meta.url));
const REPO = resolve(HERE, "../../..");
const { chromium } = await import("../../../web/node_modules/playwright/index.mjs");
const BASE = process.env.WB_BASE ?? "http://127.0.0.1:9122";
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");

const out = { base: BASE, viewports: {}, fails: [] };
const browser = await chromium.launch({ channel: "chrome" });
for (const [name, vp] of [["1440x900", { width: 1440, height: 900 }], ["375x812", { width: 375, height: 812 }]]) {
  const ctx = await browser.newContext({
    storageState: STATE, viewport: vp, deviceScaleFactor: 1,
    hasTouch: vp.width < 500, isMobile: vp.width < 500,
  });
  const page = await ctx.newPage();
  const nonOk = [];
  page.on("response", (r) => {
    if (r.status() >= 400) nonOk.push(`${r.status()} ${new URL(r.url()).pathname}`);
  });
  await page.goto(`${BASE}/capabilities?tab=channels`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="cap-channels"]', { state: "attached", timeout: 30000 });
  // 网关运行摘要偶尔要 4–6 秒才回（sources 里 dashboard 两项会 timeout）；
  // 等「已连接瓷片」出现再读，不拿固定延时赌时序。
  await page.waitForSelector('[data-testid^="cap-channel-state-"]', { state: "attached", timeout: 25000 }).catch(() => {});
  await page.waitForTimeout(1200);

  const read = await page.evaluate(() => {
    const all = (sel) => [...document.querySelectorAll(sel)];
    const connected = all('[data-testid^="cap-channel-state-"]').map((el) => {
      const key = el.getAttribute("data-testid").replace("cap-channel-state-", "");
      const at = document.querySelector(`[data-testid="cap-channel-at-${key}"]`);
      return { key, state: el.textContent.trim(), at: at ? at.textContent.trim() : null };
    });
    const connectable = all('[data-testid^="cap-channel-connectable-"]')
      .filter((el) => !/count|empty|gap/.test(el.getAttribute("data-testid")))
      .map((el) => ({
        id: el.getAttribute("data-testid").replace("cap-channel-connectable-", ""),
        state: el.getAttribute("data-state"),
        text: el.textContent.trim(),
      }));
    const unknown = all('[data-testid^="cap-channel-unknown-"]')
      .filter((el) => !/^cap-channel-unknown$/.test(el.getAttribute("data-testid")))
      .map((el) => ({ id: el.getAttribute("data-testid").replace("cap-channel-unknown-", ""), text: el.textContent.trim() }));
    const doc = document.documentElement;
    // 找出真的画到视口外的元素（排除有意截断与 sr-only）。
    const overflow = [];
    for (const el of document.querySelectorAll("body *")) {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (r.width <= 3 || r.height === 0) continue;
      if (cs.textOverflow === "ellipsis" || cs.position === "absolute" || cs.position === "fixed") continue;
      if (r.right > window.innerWidth + 2) {
        // 有可横滚祖先的不算页面溢出。
        let p = el.parentElement, scrollable = false;
        while (p) {
          const ps = getComputedStyle(p);
          if (/auto|scroll/.test(ps.overflowX) && p.scrollWidth > p.clientWidth + 1) { scrollable = true; break; }
          p = p.parentElement;
        }
        if (!scrollable) overflow.push({ testid: el.getAttribute("data-testid") ?? "", cls: el.className?.toString().slice(0, 40) ?? "", right: Math.round(r.right) });
      }
    }
    return {
      connected,
      connectable,
      unknown,
      connectableCount: document.querySelector('[data-testid="cap-channel-connectable-count"]')?.textContent.trim() ?? null,
      connectableGap: document.querySelector('[data-testid="cap-channel-connectable-gap"]')?.textContent.trim() ?? null,
      docScrollWidth: doc.scrollWidth,
      innerWidth: window.innerWidth,
      bodyScrollWidth: document.body.scrollWidth,
      overflow: overflow.slice(0, 6),
    };
  });
  read.nonOk = [...new Set(nonOk)].slice(0, 8);
  const connectedKeys = new Set(read.connected.map((r) => r.key.toLowerCase()));
  const overlap = read.connectable.filter((r) => connectedKeys.has(r.id)).map((r) => r.id);
  read.overlap = overlap;
  out.viewports[name] = read;
  if (read.docScrollWidth > read.innerWidth + 1) out.fails.push(`${name}: 页面横向溢出 ${read.docScrollWidth}/${read.innerWidth}`);
  if (read.bodyScrollWidth > read.innerWidth + 1) out.fails.push(`${name}: body 横向溢出 ${read.bodyScrollWidth}/${read.innerWidth}`);
  if (overlap.length) out.fails.push(`${name}: 两份清单重叠 ${overlap.join(",")}`);
  if (read.overflow.length) out.fails.push(`${name}: 元素画到视口外 ${JSON.stringify(read.overflow)}`);
  if (read.connected.length === 0) out.fails.push(`${name}: 已连接侧为空（本环境应有 feishu/api_server 两条）`);
  for (const row of read.connected) {
    if (!/\S/.test(row.state)) out.fails.push(`${name}: 已连接 ${row.key} 缺状态原文`);
    if (!row.at || !/\d/.test(row.at)) out.fails.push(`${name}: 已连接 ${row.key} 缺采集时刻`);
  }
  const shot = `${HERE}cg-channels-${name}.png`;
  await page.screenshot({ path: shot, fullPage: false });

  // 窄屏「可接入的渠道」在折叠线以下，主图拍不到：滚到位补一张，并复核列表右缘
  // 与容器是否需要横滚（表格/列表宽于容器时必须容器内滚，不许壳层裁右缘）。
  const card = page.locator('[data-testid="cap-channel-connectable"]').first();
  const exists = (await card.count()) > 0;
  out.viewports[name].connectableShot = { exists, file: null, box: null, scrollers: [] };
  if (exists) {
    await card.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    out.viewports[name].connectableShot.box = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="cap-channel-connectable"]');
      const rect = el.getBoundingClientRect();
      const scrollers = [];
      for (const node of document.querySelectorAll('[data-testid="cap-channel-connectable"] *')) {
        if (node.scrollWidth > node.clientWidth + 1) {
          scrollers.push({ tag: node.tagName, cw: node.clientWidth, sw: node.scrollWidth, ox: getComputedStyle(node).overflowX });
        }
      }
      const last = el.lastElementChild?.getBoundingClientRect() ?? null;
      return {
        left: Math.round(rect.left), right: Math.round(rect.right), width: Math.round(rect.width),
        innerWidth: window.innerWidth,
        lastRight: last ? Math.round(last.right) : null,
        scrollers: scrollers.slice(0, 5),
      };
    });
    const cshot = `${HERE}cg-channels-${name}-connectable.png`;
    await page.screenshot({ path: cshot, fullPage: false });
    out.viewports[name].connectableShot.file = cshot.split("/").pop();
    if (out.viewports[name].connectableShot.box.lastRight > out.viewports[name].connectableShot.box.innerWidth + 1) {
      out.fails.push(`${name}: 可接入列表右缘 ${out.viewports[name].connectableShot.box.lastRight} > 视口 ${out.viewports[name].connectableShot.box.innerWidth}`);
    }
  }
  await ctx.close();
}
await browser.close();
out.ok = out.fails.length === 0;
console.log(JSON.stringify(out, null, 2));
