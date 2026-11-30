// console-approvals-trail 3.2 实机取证：`/audit?detail=<ev_id>` 按编号定位唯一事件。
//   腿 1 live  ：真登录态，直接用审批台给出的真编号（命中展开）
//   腿 2 查无 ：把 detail 读口拦成 404，编号形制为 ev_…，且不在本页窗口内
//   腿 3 筛选 ：带 window / type 进入，断言筛选参数原样保留、目标不被过滤掉
// 判据只认 testid 与地址，不扫正文词表（页面自带否定句会误伤）。
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "../../../web/node_modules/playwright/index.mjs";

const HERE = resolve(new URL(".", import.meta.url).pathname);
const REPO = resolve(HERE, "../../..");
const BASE = process.env.WB_BASE ?? "http://127.0.0.1:9122";
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");
const LIVE_ID = "ev_954362D9A8FF4DB8AA5430F9E2";
const MISSING_ID = "ev_000000000000000000000000";

const fails = [];
const push = (cond, label) => {
  if (!cond) fails.push(label);
};

const browser = await chromium.launch({ channel: "chrome" });
const ctxOptions = {
  storageState: JSON.parse(readFileSync(STATE, "utf8")),
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
};
const out = {};

async function probe(url, shot, { force404 = false } = {}) {
  const ctx = await browser.newContext(ctxOptions);
  const page = await ctx.newPage();
  if (force404) {
    await page.route("**/agent-api/api/audit-detail**", (route) =>
      route.fulfill({
        status: 404,
        contentType: "application/json",
        body: JSON.stringify({ code: "audit.not_found", message: "该事件不存在或已过期" }),
      }),
    );
  }
  await page.goto(`${BASE}${url}`, { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForSelector('[data-testid="agent-v2-page-audit"]', { state: "attached", timeout: 40000 });
  await page.waitForTimeout(2500);
  const read = await page.evaluate(() => {
    const grab = (id) => document.querySelector(`[data-testid="${id}"]`);
    const txt = (id) => (grab(id)?.textContent ?? "").trim();
    const back = grab("aud10-back-to-approvals");
    const block = grab("aud10-no-event");
    return {
      url: `${location.pathname}${location.search}`,
      hasDetail: grab("aud02-detail") !== null,
      hasNoEvent: block !== null,
      noEventText: txt("aud10-no-event"),
      eventId: txt("aud10-event-id"),
      checked: txt("aud10-checked"),
      backHref: back?.getAttribute("href") ?? null,
      buttonsInBlock: block ? block.querySelectorAll("button").length : -1,
      hasDenied: grab("aud02-detail-denied") !== null,
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    };
  });
  await page.screenshot({ path: resolve(HERE, shot) });
  await ctx.close();
  return read;
}

// 腿 1：真编号
out.live = await probe(`/audit?detail=${LIVE_ID}`, "3-2-audit-live.png");
push(out.live.hasDetail || out.live.hasNoEvent, "live 腿：详情与查无块都没出现");
push(!out.live.hasNoEvent, `live 腿：真编号被判查无（${out.live.noEventText.slice(0, 40)}）`);
push(!/\b40[34]\b/.test(out.live.noEventText), "live 腿：查无块混进了状态码");
push(out.live.scrollW <= out.live.innerW + 1, "live 腿横向溢出");

// 腿 2：查无
out.missing = await probe(`/audit?detail=${MISSING_ID}`, "3-2-audit-missing.png", { force404: true });
push(out.missing.hasNoEvent, "查无腿：aud10-no-event 未出现");
push(out.missing.noEventText.includes("审计侧无此事件"), "查无腿：缺结论句");
push(out.missing.eventId === MISSING_ID, `查无腿：编号未原样回显（${out.missing.eventId}）`);
push(out.missing.checked.includes("已核对：窗口内 + 编号直查"), "查无腿：缺「已核对」句");
push(out.missing.backHref === "/approvals?tab=history", `查无腿：返回审批台链接不对（${out.missing.backHref}）`);
push(out.missing.buttonsInBlock === 0, "查无腿：块内出现了按钮（不给重试键）");
push(out.missing.hasDetail === false, "查无腿：查无时不应再展开详情");
push(out.missing.scrollW <= out.missing.innerW + 1, "查无腿横向溢出");

// 腿 3：带筛选进入，参数保留且目标不被过滤掉
out.filtered = await probe(`/audit?window=30d&type=task.created&detail=${LIVE_ID}`, "3-2-audit-filtered.png");
push(out.filtered.url.includes("window=30d"), `筛选腿：window 参数丢了（${out.filtered.url}）`);
push(out.filtered.url.includes("type=task.created"), `筛选腿：type 参数丢了（${out.filtered.url}）`);
push(out.filtered.url.includes(`detail=${LIVE_ID}`), "筛选腿：detail 被过滤掉或改写");
push(!out.filtered.hasNoEvent, "筛选腿：带筛选时把目标当成查无");
push(out.filtered.scrollW <= out.filtered.innerW + 1, "筛选腿横向溢出");

out.ok = fails.length === 0;
out.fails = fails;
console.log(JSON.stringify(out, null, 2));
await browser.close();
if (!out.ok) process.exitCode = 1;
