// knowledge-connectors 1.1 + 4.2 反例腿：
//   1.1：真读口 /api/knowledge/sources 仍 fail-closed 404 ⇒ 连接器卡必须写「未接入 + 点名读口」，不得显示空表当真 0。
//   4.2：合成回包（配置 enabled、无探测时刻）⇒ 连接状态列写「未探测」，页面标签不得是「已连接」；
//        再补一条「配置已启用 + 探测失败」⇒ 「探测失败」+ 探测时刻 + 原因。
// 前置：docs/_artifacts/parity-own/storageState.json（node web/scripts/login-refresh.mjs 刷新）
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
const REPO = resolve(HERE, "../../..");
const state = JSON.parse(readFileSync(resolve(REPO, "docs/_artifacts/parity-own/storageState.json"), "utf8"));
const BASE = process.env.WB_BASE || "http://127.0.0.1:9122";
const TASKS_GLOB = "**/agent-api/api/knowledge/sources?**";

const browser = await chromium.launch({ channel: "chrome" });
const reads = {};
const fails = [];

async function open(mode, rows) {
  const ctx = await browser.newContext({
    storageState: state,
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();
  if (rows) {
    await page.route(TASKS_GLOB, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ items: rows, asOf: new Date().toISOString() }),
      }),
    );
  }
  await page.goto(`${BASE}/knowledge?tab=ingest`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="knw5-ingest-tasks"]', { timeout: 30000, state: "attached" });
  await page.waitForTimeout(2000);
  await page.evaluate(() => {
    document.querySelector('[data-testid="knw5-ingest-tasks"]')?.scrollIntoView({ block: "start" });
  });
  await page.waitForTimeout(300);
  const read = await page.evaluate(() => {
    const q = (id) => document.querySelector(`[data-testid="${id}"]`);
    const pick = (id) => (q(id)?.textContent || "").trim();
    const card = q("knw5-ingest-tasks");
    const heads = [...(card?.querySelectorAll("thead th") ?? [])].map((th) => (th.textContent || "").trim());
    const rows = [...(card?.querySelectorAll('[data-testid="knw5-ingest-tasks-row"]') ?? [])].map((tr) => ({
      target: (tr.querySelector('[data-testid="knw5-ingest-tasks-target"]')?.textContent || "").trim(),
      owner: (tr.querySelector('[data-testid="knw5-ingest-tasks-owner"]')?.textContent || "").trim(),
      connLabel: (tr.querySelector('[data-testid="knw5-ingest-tasks-conn-label"]')?.textContent || "").trim(),
      connState: (tr.querySelector('[data-testid="knw5-ingest-tasks-conn-state"]')?.textContent || "").trim(),
      connNote: (tr.querySelector('[data-testid="knw5-ingest-tasks-conn-note"]')?.textContent || "").trim(),
      connFailure: (tr.querySelector('[data-testid="knw5-ingest-tasks-conn-failure"]')?.textContent || "").trim(),
    }));
    return {
      cardState: card?.getAttribute("data-state") ?? null,
      cardLen: card?.getAttribute("data-len") ?? null,
      heads,
      rows,
      unwiredHead: pick("knw5-ingest-tasks-unwired-head"),
      cardText: (card?.textContent || "").replace(/\s+/g, " ").slice(0, 400),
      page: { scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth },
    };
  });
  await page.screenshot({ path: resolve(HERE, `kn-connectors-${mode}.png`) });
  await ctx.close();
  return read;
}

// 1.1 真口（预期 fail-closed 404）
reads.live = await open("1-1-live", null);
const live = reads.live;
if (live.cardState !== "unwired") fails.push(`1.1 真口不再是未接入态（data-state=${live.cardState}）——若上游已通，本判据需按真值重写`);
if (live.rows.length !== 0) fails.push(`1.1 未接入态却画了 ${live.rows.length} 行（不许拿空表/样例冒充）`);
if (!/未接入/.test(live.cardText)) fails.push("1.1 未接入态正文没有「未接入」");
// 页面可见文案禁工程词（不写路径/状态码），读口只按人话点名：「数据源接入读口未接入」。
if (!/数据源接入/.test(live.cardText)) fails.push("1.1 未接入态没有点名读口（人话应为「数据源接入」）");
if (!/读口未接入|未接入/.test(live.cardText)) fails.push("1.1 未接入态没有写「未接入」字样");
if (live.page.scrollW > live.page.innerW + 1) fails.push(`1.1 页面横向溢出 ${live.page.scrollW}>${live.page.innerW}`);

// 4.2 反例 A：配置已启用、无探测时刻
reads.enabledNoProbe = await open("4-2-enabled-no-probe", [
  { sourceId: "src_on", name: "人事制度库", provider: "sharepoint", enabled: true, status: "active" },
]);
const a = reads.enabledNoProbe.rows[0];
if (a?.connLabel !== "未探测") fails.push(`4.2 反例A 连接标签=${a?.connLabel}（应「未探测」）`);
if (a && /已连接/.test(a.connLabel)) fails.push("4.2 反例A 显示了「已连接」");
if (!/没有探测时刻/.test(a?.connState ?? "")) fails.push(`4.2 反例A 缺「没有探测时刻」（${a?.connState}）`);
if (!/按探测为准记为未探测/.test(a?.connNote ?? "")) fails.push("4.2 反例A 缺冲突标注");
if (a?.target !== "未标注（上游无此字段）") fails.push(`4.2 目标库=${a?.target}`);
if (a?.owner !== "未标注（上游无此字段）") fails.push(`4.2 负责人=${a?.owner}`);

// 4.2 反例 B：配置已启用 + 探测失败
reads.enabledProbeFail = await open("4-2-enabled-probe-failed", [
  {
    sourceId: "src_bad",
    name: "人事制度库",
    enabled: true,
    spaceIds: ["sp_hr"],
    owner: "王芳",
    lastProbeAt: new Date(Date.now() - 3600_000).toISOString(),
    lastProbeResult: "failed",
    probeError: "凭据已过期，源站拒绝连接",
  },
]);
const b = reads.enabledProbeFail.rows[0];
if (b?.connLabel !== "探测失败") fails.push(`4.2 反例B 连接标签=${b?.connLabel}（应「探测失败」）`);
if (!/探测于/.test(b?.connState ?? "")) fails.push(`4.2 反例B 缺探测时刻（${b?.connState}）`);
if (!/凭据已过期/.test(b?.connFailure ?? "")) fails.push("4.2 反例B 缺失败原因");
if (b?.target !== "空间 sp_hr") fails.push(`4.2 反例B 目标库=${b?.target}（应「空间 sp_hr」）`);
if (b?.owner !== "王芳") fails.push(`4.2 反例B 负责人=${b?.owner}`);

const out = { at: new Date().toISOString(), base: BASE, ok: fails.length === 0, fails, reads };
writeFileSync(resolve(HERE, "readout-4-2-counterexample.json"), JSON.stringify(out, null, 2));
await browser.close();
console.log(JSON.stringify({ ok: out.ok, fails, live: { state: live.cardState, rows: live.rows.length }, a, b }, null, 2));
