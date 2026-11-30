// knowledge-space 3.1 两档截图：1440×900 与 375×812，四块常驻块位。
// 前置：docs/_artifacts/parity-own/storageState.json（node web/scripts/login-refresh.mjs 刷新，whoami=200 才写）
// 本环境实况：空间台账与文档列表因 BFF 侧 Bisheng 登录态缺失均 404 => 四块里 spaces/docs 写「缺读口」，
// grants/memory 恒「缺读口」；故判据不看「有数」，只看：四块在场、状态文案非空、无横向溢出、库明细容器可滚。
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
const REPO = resolve(HERE, "../../..");
const state = JSON.parse(readFileSync(resolve(REPO, "docs/_artifacts/parity-own/storageState.json"), "utf8"));
const BASE = process.env.WB_BASE || "http://127.0.0.1:9122";
const OUT = resolve(HERE);

const VIEWPORTS = [
  { name: "1440", width: 1440, height: 900, touch: false },
  { name: "375", width: 375, height: 812, touch: true },
];
const BLOCKS = ["spaces", "docs", "grants", "memory"];

const browser = await chromium.launch({ channel: "chrome" });
const reads = {};
const fails = [];

for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({
    storageState: state,
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
    hasTouch: vp.touch,
    isMobile: vp.touch,
  });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/knowledge`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="knw5-blocks"]', { timeout: 30000, state: "attached" });
  await page.waitForTimeout(2500);
  await page.evaluate(() => {
    document.querySelector('[data-testid="knw5-blocks"]')?.scrollIntoView({ block: "start" });
  });
  await page.waitForTimeout(400);

  const read = await page.evaluate(() => {
    const pick = (id) => document.querySelector(`[data-testid="${id}"]`);
    const txt = (id) => (pick(id)?.textContent || "").trim();
    const blocks = {};
    for (const key of ["spaces", "docs", "grants", "memory"]) {
      const el = pick(`knw5-block-${key}`);
      const r = el?.getBoundingClientRect();
      blocks[key] = {
        present: !!el,
        state: el?.getAttribute("data-state") ?? null,
        status: txt(`knw5-block-status-${key}`),
        body: txt(`knw5-block-body-${key}`).slice(0, 200),
        width: r ? Math.round(r.width) : 0,
        right: r ? Math.round(r.right) : 0,
      };
    }
    const memTable = pick("knw5-memory-table");
    const memory = {
      table: !!memTable,
      auth: memTable?.getAttribute("data-auth") ?? null,
      headers: [...(memTable?.querySelectorAll("thead th") ?? [])].map((th) => (th.textContent || "").trim()),
      bodyRows: memTable?.querySelectorAll("tbody tr").length ?? 0,
      chips: {
        all: !!pick("knw5-memory-space-all"),
        pressedAll: pick("knw5-memory-space-all")?.getAttribute("aria-pressed") ?? null,
        nospaces: !!pick("knw5-memory-nospaces"),
      },
      scope: txt("knw5-memory-scope"),
      count: txt("knw5-memory-count"),
    };
    const grantTable = pick("knw5-grant-table");
    const grants = {
      table: !!grantTable,
      auth: grantTable?.getAttribute("data-auth") ?? null,
      headers: [...(grantTable?.querySelectorAll("thead th") ?? [])].map((th) => (th.textContent || "").trim()),
      nospaces: !!pick("knw5-grant-nospaces"),
    };
    const lib = pick("knw5-lib-groups");
    const libScroll = document.querySelector('[data-testid^="knw5-lib-scroll-"]');
    const library = {
      groups: lib ? Number(lib.getAttribute("data-group-count") ?? "0") : null,
      scroll: libScroll?.getAttribute("data-scroll") ?? null,
      scrollTestId: libScroll?.getAttribute("data-testid") ?? null,
      unreadable: !!pick("knw5-lib-unreadable"),
      clientW: libScroll ? libScroll.clientWidth : null,
      scrollW: libScroll ? libScroll.scrollWidth : null,
      overflowX: libScroll ? getComputedStyle(libScroll).overflowX : null,
      groupHeadVisible: (() => {
        const head = lib?.querySelector('[data-testid^="knw5-lib-group-name-"]');
        if (!head) return null;
        const r = head.getBoundingClientRect();
        return { left: Math.round(r.left), width: Math.round(r.width), text: (head.textContent || "").trim().slice(0, 40) };
      })(),
      groupHeadAfterScroll: null,
    };
    const blocksEl = pick("knw5-blocks");
    return {
      blocks,
      memory,
      grants,
      library,
      blocksBox: blocksEl
        ? {
            count: blocksEl.getAttribute("data-block-count"),
            clientW: blocksEl.clientWidth,
            scrollW: blocksEl.scrollWidth,
            clientH: blocksEl.clientHeight,
            scrollH: blocksEl.scrollHeight,
          }
        : null,
      page: {
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        bodyH: document.body.scrollHeight,
        docH: document.documentElement.scrollHeight,
      },
      railNote: (pick("knw5-page")?.textContent || "").includes("知识与数据") ? "shell-present" : "unknown",
    };
  });

  // 交互腿：库明细表格横向滚到底（容器只包表格，分组标题不应跟着左移）
  const libLeg = await page.evaluate(() => {
    const box = document.querySelector('[data-testid^="knw5-lib-scroll-"]');
    const head = document.querySelector('[data-testid^="knw5-lib-group-name-"]');
    if (!box) return null;
    const headBefore = head ? Math.round(head.getBoundingClientRect().left) : null;
    const before = box.scrollLeft;
    box.scrollLeft = box.scrollWidth;
    const after = box.scrollLeft;
    const headAfter = head ? Math.round(head.getBoundingClientRect().left) : null;
    return { before, after, max: box.scrollWidth - box.clientWidth, headBefore, headAfter };
  });
  if (libLeg) {
    reads[vp.name + "-libScrollLeg"] = libLeg;
    if (!(libLeg.after > libLeg.before)) fails.push(`${vp.name}: 库明细容器滚不动 ${libLeg.before}→${libLeg.after}`);
    if (libLeg.headBefore !== null && libLeg.headAfter !== libLeg.headBefore)
      fails.push(`${vp.name}: 滚动后分组标题位移 ${libLeg.headBefore}→${libLeg.headAfter}（应不随表滚）`);
  }
  await page.waitForTimeout(200);
  // 表内滚到底的表格图 + 整块图（证明分组标题/空库说明不随表滚被裁——observer B 项）
  if (libLeg) {
    await page.locator('[data-testid^="knw5-lib-scroll-"]').first().screenshot({ path: resolve(OUT, `kn-space-${vp.name}-lib-scrolled.png`) });
    const blockH = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="knw5-block-docs"]');
      return el ? el.scrollHeight : 0;
    });
    await page.setViewportSize({ width: vp.width, height: Math.min(2400, Math.max(vp.height, blockH + 480)) });
    await page.waitForTimeout(200);
    await page.locator('[data-testid="knw5-block-docs"]').screenshot({ path: resolve(OUT, `kn-space-${vp.name}-lib-block-scrolled.png`) });
    await page.setViewportSize({ width: vp.width, height: vp.height });
  }
  await page.evaluate(() => {
    const box = document.querySelector('[data-testid^="knw5-lib-scroll-"]');
    if (box) box.scrollLeft = 0;
  });
  await page.waitForTimeout(150);

  await page.screenshot({ path: resolve(OUT, `kn-space-${vp.name}-blocks.png`) });

  const scrolled = libLeg ? { before: libLeg.before, after: libLeg.after, max: libLeg.max } : null;
  read.library.scrollTest = scrolled;

  // 元素整图：先把视口加高，否则 locator.screenshot 只拍 bbox 可见段
  const boxH = read.blocksBox?.scrollH ?? 0;
  await page.setViewportSize({ width: vp.width, height: Math.min(2400, Math.max(vp.height, boxH + 480)) });
  await page.waitForTimeout(300);
  const shot = await page.locator('[data-testid="knw5-blocks"]').screenshot({ path: resolve(OUT, `kn-space-${vp.name}-blocks-full.png`) });
  await page.setViewportSize({ width: vp.width, height: vp.height });

  // 机器判据
  const f = [];
  for (const key of BLOCKS) {
    const b = read.blocks[key];
    if (!b.present) f.push(`${vp.name}: 缺块 knw5-block-${key}`);
    if (!b.state) f.push(`${vp.name}: 块 ${key} 没有 data-state`);
    if (!b.status) f.push(`${vp.name}: 块 ${key} 状态文案为空`);
    if (b.width <= 0) f.push(`${vp.name}: 块 ${key} 宽 0`);
  }
  if (read.blocksBox?.count !== "4") f.push(`${vp.name}: data-block-count 不是 4（${read.blocksBox?.count}）`);
  if (read.page.scrollW > read.page.innerW + 1) f.push(`${vp.name}: 页面横向溢出 ${read.page.scrollW}>${read.page.innerW}`);
  if ((read.blocksBox?.scrollW ?? 0) > (read.blocksBox?.clientW ?? 0) + 1)
    f.push(`${vp.name}: 块区横向溢出 ${read.blocksBox?.scrollW}>${read.blocksBox?.clientW}`);
  if (read.memory.table !== true) f.push(`${vp.name}: 记忆条目表不在`);
  else {
    const want = ["摘要", "归属员工", "来源会话", "写入时刻"];
    for (const h of want) if (!read.memory.headers.includes(h)) f.push(`${vp.name}: 记忆表缺表头「${h}」`);
    if (read.memory.auth !== "unwired") f.push(`${vp.name}: 记忆表 data-auth=${read.memory.auth}`);
    if (read.memory.bodyRows !== 1) f.push(`${vp.name}: 记忆表体行 ${read.memory.bodyRows}（应只有 1 行未接入说明）`);
  }
  if (!read.grants.table && !read.grants.nospaces) f.push(`${vp.name}: 权限边界既无表也无缺读口声明`);
  if (read.library.groups === null && !read.library.unreadable) f.push(`${vp.name}: 库明细既无分组也无「读不出」声明`);
  if (read.library.groups !== null && read.library.scroll !== "x") f.push(`${vp.name}: 库明细容器没有 data-scroll=x`);
  if (read.library.groups !== null) {
    const st = read.library.scrollTest;
    if (!st) f.push(`${vp.name}: 库明细容器不在，无法验横向滚动`);
    else if (st.max > 0 && st.after <= st.before) f.push(`${vp.name}: 库明细容器设 scrollLeft 不生效（${st.before}→${st.after}）`);
  }
  for (const item of f) fails.push(item);
  reads[vp.name] = { ...read, shot: { width: shot ? 1 : 0 }, viewport: { width: vp.width, height: vp.height } };
  await ctx.close();
}

const out = { at: new Date().toISOString(), base: BASE, ok: fails.length === 0, fails, reads };
writeFileSync(resolve(OUT, "readout-3-1-shots.json"), JSON.stringify(out, null, 2));
await browser.close();
const vpNames = VIEWPORTS.map((v) => v.name);
console.log(
  JSON.stringify(
    {
      ok: out.ok,
      fails,
      page: Object.fromEntries(vpNames.map((k) => [k, reads[k].page])),
      states: Object.fromEntries(vpNames.map((k) => [k, Object.fromEntries(BLOCKS.map((b) => [b, reads[k].blocks[b].state]))])),
      libLeg: Object.fromEntries(vpNames.map((k) => [k, reads[k + "-libScrollLeg"] ?? null])),
      libBox: Object.fromEntries(vpNames.map((k) => [k, { clientW: reads[k].library.clientW, scrollW: reads[k].library.scrollW, box: reads[k].library.scrollTestId }])),
    },
    null,
    2,
  ),
);
