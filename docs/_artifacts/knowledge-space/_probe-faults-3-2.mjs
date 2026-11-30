// knowledge-space 3.2 故障态取证：断网 / 5xx 各模拟一次，并与真零（回包 0 行）逐句对比。
// 前置：docs/_artifacts/parity-own/storageState.json（node web/scripts/login-refresh.mjs 刷新）
// 三态来源：断网 = route.abort("internetdisconnected")；5xx = route.fulfill(502)；真零 = route.fulfill(200, {items:[]})
// 判据：四块在所有情形下都还在屏上；断网/5xx 落「故障」+原因+重试；真零落「真空集」且不出现故障/缺读口语；
//       三态互不冒充用状态标签/状态机判（原因句里允许出现「不是真空集」这类否定说明，不做词表扫描）。
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
const REPO = resolve(HERE, "../../..");
const state = JSON.parse(readFileSync(resolve(REPO, "docs/_artifacts/parity-own/storageState.json"), "utf8"));
const BASE = process.env.WB_BASE || "http://127.0.0.1:9122";
const OUT = resolve(HERE);

const PORTS = [
  "**/agent-api/api/knowledge/spaces*",
  "**/agent-api/api/documents*",
  "**/agent-api/api/knowledge/documents*",
];
const MODES = ["offline", "5xx", "empty"];
const BLOCKS = ["spaces", "docs", "grants", "memory"];
const EMPTY_BODY = { items: [], asOf: "2026-12-01T00:00:00.000Z" };
const FAIL_BODY = { code: "probe.forced_5xx", message: "上游暂不可用（探针注入 502）" };

const browser = await chromium.launch({ channel: "chrome" });
const reads = {};
const fails = [];

for (const mode of MODES) {
  const ctx = await browser.newContext({
    storageState: state,
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();
  for (const pattern of PORTS) {
    await page.route(pattern, (route) => {
      if (mode === "offline") return route.abort("internetdisconnected");
      if (mode === "5xx") return route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify(FAIL_BODY) });
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(EMPTY_BODY) });
    });
  }
  await page.goto(`${BASE}/knowledge`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="knw5-blocks"]', { timeout: 30000, state: "attached" });
  await page.waitForTimeout(2500);
  await page.evaluate(() => document.querySelector('[data-testid="knw5-blocks"]')?.scrollIntoView({ block: "start" }));
  await page.waitForTimeout(300);

  const read = await page.evaluate(() => {
    const pick = (id) => document.querySelector(`[data-testid="${id}"]`);
    const txt = (id) => (pick(id)?.textContent || "").trim();
    const blocks = {};
    for (const key of ["spaces", "docs", "grants", "memory"]) {
      const el = pick(`knw5-block-${key}`);
      blocks[key] = {
        present: !!el,
        state: el?.getAttribute("data-state") ?? null,
        status: txt(`knw5-block-status-${key}`),
        body: txt(`knw5-block-body-${key}`).replace(/\s+/g, " ").slice(0, 240),
        title: pick(`knw5-block-${key}`)?.getAttribute("title") ?? "",
        detail: (pick(`knw5-block-detail-${key}`)?.textContent || "").trim(),
        retry: !!pick(`knw5-block-retry-${key}`),
      };
    }
    const blocksEl = pick("knw5-blocks");
    return {
      blocks,
      count: blocksEl?.getAttribute("data-block-count") ?? null,
      page: {
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
      },
    };
  });

  await page.screenshot({ path: resolve(OUT, `kn-space-1440-${mode}.png`) });
  reads[mode] = read;

  // 重试腿（仅故障态）：点「重试」应真的再发一次请求，且失败仍是故障、不变成 0
  if (mode !== "empty" && read.blocks.spaces.retry) {
    let hits = 0;
    const spy = (route) => {
      hits += 1;
      return route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify(FAIL_BODY) });
    };
    await page.route("**/agent-api/api/knowledge/spaces*", spy);
    await page.getByTestId("knw5-block-retry-spaces").click();
    await page.waitForTimeout(1200);
    const after = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="knw5-block-spaces"]');
      const body = document.querySelector('[data-testid="knw5-block-body-spaces"]');
      return {
        state: el?.getAttribute("data-state") ?? null,
        status: (document.querySelector('[data-testid="knw5-block-status-spaces"]')?.textContent || "").trim(),
        body: (body?.textContent || "").replace(/\s+/g, " ").slice(0, 160),
      };
    });
    reads[mode].retryLeg = { hits, ...after };
    if (hits < 1) fails.push(`${mode}: 点重试没有发出请求`);
    if (after.state !== "error") fails.push(`${mode}: 重试后状态 ${after.state}（故障未解时应仍为 error）`);
    if (after.status !== "故障" || after.state !== "error") fails.push(`${mode}: 重试后翻成「${after.status}」（应仍为故障）`);
  }

  const f = [];
  if (read.count !== "4") f.push(`${mode}: data-block-count=${read.count}`);
  for (const key of BLOCKS) {
    if (!read.blocks[key].present) f.push(`${mode}: 缺块 ${key}`);
    if (!read.blocks[key].status) f.push(`${mode}: 块 ${key} 状态文案为空`);
  }
  if (read.page.scrollW > read.page.innerW + 1) f.push(`${mode}: 页面横向溢出`);
  if (mode === "empty") {
    for (const key of ["spaces", "docs"]) {
      const b = read.blocks[key];
      if (b.state !== "empty") f.push(`empty: 块 ${key} 状态 ${b.state}（应 empty）`);
      if (b.status !== "真空集") f.push(`empty: 块 ${key} 标签「${b.status}」`);
      if (!b.body.includes("真空集")) f.push(`empty: 块 ${key} 正文没有「真空集」`);
      if (/这次读取没有成功|这条读口没有接通/.test(b.body)) f.push(`empty: 块 ${key} 混入故障正句`);
      if (/故障|未接入/.test(b.status)) f.push(`empty: 块 ${key} 状态标签是「${b.status}」`);
      if (b.retry) f.push(`empty: 块 ${key} 出现重试按钮（真零不该给重试）`);
    }
  } else {
    for (const key of ["spaces", "docs"]) {
      const b = read.blocks[key];
      if (b.state !== "error") f.push(`${mode}: 块 ${key} 状态 ${b.state}（应 error）`);
      if (b.status !== "故障") f.push(`${mode}: 块 ${key} 标签「${b.status}」`);
      if (!b.body.includes("这次读取没有成功")) f.push(`${mode}: 块 ${key} 正文缺故障句`);
      if (!b.retry) f.push(`${mode}: 块 ${key} 没有重试按钮`);
      // 原因句里可能有「不是真空集」这种否定说明，故只认真空集的正面句，不做词表扫描。
      if (b.body.includes("读口已接通，本次回包")) f.push(`${mode}: 块 ${key} 混入真空集正面句`);
    }
  }
  for (const key of ["grants", "memory"]) {
    if (read.blocks[key].state !== "unwired") f.push(`${mode}: 无路由块 ${key} 状态漂移为 ${read.blocks[key].state}`);
  }
  for (const item of f) fails.push(item);
  await ctx.close();
}

// 三态文案互不冒充（同块横向对照）
const line = (mode, key) => {
  const b = reads[mode].blocks[key];
  return `${b.status} :: ${b.body} :: ${b.title}`;
};
const distinct = {
  emptyVsOffline: line("empty", "spaces") !== line("offline", "spaces"),
  emptyVs5xx: line("empty", "spaces") !== line("5xx", "spaces"),
  offlineVs5xx: line("offline", "spaces") !== line("5xx", "spaces"),
};
for (const [k, v] of Object.entries(distinct)) if (!v) fails.push(`三态文案未区分：${k}`);

const out = { at: new Date().toISOString(), base: BASE, ok: fails.length === 0, fails, distinct, reads };
writeFileSync(resolve(OUT, "readout-3-2-faults.json"), JSON.stringify(out, null, 2));
await browser.close();
console.log(
  JSON.stringify(
    {
      ok: out.ok,
      fails,
      states: Object.fromEntries(MODES.map((m) => [m, Object.fromEntries(BLOCKS.map((b) => [b, reads[m].blocks[b].state]))])),
      labels: Object.fromEntries(MODES.map((m) => [m, [reads[m].blocks.spaces.status, reads[m].blocks.docs.status]])),
      bodies: Object.fromEntries(MODES.map((m) => [m, reads[m].blocks.spaces.body.slice(0, 120)])),
    },
    null,
    2,
  ),
);
