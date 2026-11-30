// knowledge-connectors 1.3 三态分层取证：缺读口（真 404）/ 故障（5xx）/ 真零（200 空集合）。
// 判据只认状态机（surface 的 data-state / data-len）与各自块，不做正文词表扫描（文案里有「不写 0 个源」这类否定句）。
// 前置：docs/_artifacts/parity-own/storageState.json
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
const REPO = resolve(HERE, "../../..");
const state = JSON.parse(readFileSync(resolve(REPO, "docs/_artifacts/parity-own/storageState.json"), "utf8"));
const BASE = process.env.WB_BASE || "http://127.0.0.1:9122";

const MODES = [
  { id: "unwired", label: "缺读口（真读口 404）" },
  { id: "error", label: "故障（读口 5xx）" },
  { id: "empty", label: "真零（读口成功但为空）" },
];
const CARD = "knw5-ingest-tasks";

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
  if (mode.id !== "unwired") {
    await page.route("**/agent-api/api/knowledge/sources**", (route) => {
      if (mode.id === "error") {
        return route.fulfill({
          status: 502,
          contentType: "application/json",
          body: '{"code":"probe.forced_5xx","message":"数据源服务暂时没有响应，请稍后重试。"}',
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ items: [], asOf: "2026-12-01T02:00:00.000Z" }),
      });
    });
    await page.route("**/agent-api/api/knowledge/ingest-status**", (route) => {
      if (mode.id === "error") {
        return route.fulfill({
          status: 502,
          contentType: "application/json",
          body: '{"code":"probe.forced_5xx","message":"入库状态服务暂时没有响应，请稍后重试。"}',
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ items: [], asOf: "2026-12-01T02:00:00.000Z" }),
      });
    });
  }
  await page.goto(`${BASE}/knowledge?tab=ingest`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(`[data-testid="${CARD}"]`, { timeout: 30000, state: "attached" });
  await page.waitForTimeout(2500);
  await page.evaluate(() => {
    document.querySelector('[data-testid="knw5-ingest-tasks"]')?.scrollIntoView({ block: "center" });
  });
  await page.waitForTimeout(300);

  const read = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="knw5-ingest-tasks"]');
    const pick = (id) => document.querySelector(`[data-testid="${id}"]`);
    const txt = (id) => (pick(id)?.textContent ?? "").replace(/\s+/g, " ").trim();
    return {
      card: {
        state: card?.getAttribute("data-state") ?? null,
        len: card?.getAttribute("data-len") ?? null,
      },
      blocks: {
        unwired: txt("knw5-ingest-tasks-unwired").slice(0, 120),
        error: txt("knw5-ingest-tasks-error").slice(0, 120),
        empty: txt("knw5-ingest-tasks-empty").slice(0, 120),
      },
      present: {
        retry: !!pick("knw5-ingest-tasks-retry"),
        unwired: !!pick("knw5-ingest-tasks-unwired"),
        error: !!pick("knw5-ingest-tasks-error"),
        empty: !!pick("knw5-ingest-tasks-empty"),
      },
      ingest: { state: pick("knw5-ingest-status")?.getAttribute("data-state") ?? null },
      page: { scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth },
    };
  });
  await page.screenshot({ path: resolve(HERE, `kn-connectors-1-3-${mode.id}.png`) });

  const f = [];
  const want = mode.id;
  if (want === "unwired") {
    if (read.card.state !== "unwired") f.push(`${want}: data-state=${read.card.state}`);
    if (!read.present.unwired) f.push(`${want}: 缺读口块不在`);
    if (read.present.empty) f.push(`${want}: 缺读口却出现空态块`);
  }
  if (want === "error") {
    if (read.card.state !== "error") f.push(`${want}: data-state=${read.card.state}`);
    if (!read.present.error) f.push(`${want}: 故障块不在`);
    if (!read.blocks.error.includes("响应")) f.push(`${want}: 故障块没带原因`);
    if (!read.present.retry) f.push(`${want}: 故障态没有重试`);
    if (read.present.unwired) f.push(`${want}: 故障态却出现缺读口块`);
  }
  if (want === "empty") {
    if (read.card.state !== "ready") f.push(`${want}: data-state=${read.card.state}`);
    if (read.card.len !== "0") f.push(`${want}: data-len=${read.card.len}`);
    if (!read.present.empty) f.push(`${want}: 真零块不在`);
    if (!read.blocks.empty.includes("不等于一个源都没有")) f.push(`${want}: 真零缺「不等于一个源都没有」说明`);
    if (read.present.unwired || read.present.error) f.push(`${want}: 真零态混进缺读口/故障块`);
  }
  if (read.page.scrollW > read.page.innerW + 1) f.push(`${want}: 页面横向溢出 ${read.page.scrollW}>${read.page.innerW}`);
  for (const item of f) fails.push(item);
  reads[mode.id] = { label: mode.label, ...read };
  await ctx.close();
}

const same =
  reads.unwired.card.state !== reads.error.card.state &&
  reads.error.card.state !== reads.empty.card.state &&
  reads.unwired.card.state !== reads.empty.card.state;
if (!same) fails.push("三态没有互不冒充：至少两态落到同一个 data-state");

const out = { at: new Date().toISOString(), base: BASE, ok: fails.length === 0, fails, distinctStates: same, reads };
writeFileSync(resolve(HERE, "readout-1-3-three-states.json"), JSON.stringify(out, null, 2));
await browser.close();
console.log(JSON.stringify({ ok: out.ok, fails, states: Object.fromEntries(Object.entries(reads).map(([k, v]) => [k, { state: v.card.state, len: v.card.len, blocks: v.present }])) }, null, 2));
