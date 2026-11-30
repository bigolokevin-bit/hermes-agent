// console-approvals-trail 1.1 实机取证：chips 行的两形制 URL 语义。
//   pathname 形式：/approvals?tab=pending&view=mine
//   hash 形式：    #/approvals?tab=pending&view=mine（关系维）与
//                  #/approvals?tab=pending&type=config-publish（类型维）
//                  都由 shell 桥接解析成同一落点
// 判据：两种入口都落到同一查询串、同一 chip 选中；点「全部待办」把 view 清掉；
//       刷新后仍复现；页面无横向溢出。
import { chromium } from "../../../web/node_modules/playwright/index.mjs";

const BASE = process.env.WB_BASE ?? "http://127.0.0.1:9122";
const STATE = "docs/_artifacts/parity-own/storageState.json";
const OTHER = (process.env.SHOT_OUT ?? "").trim();
const OUT_DIR = "docs/_artifacts/approvals-trail";
const SHOT = (name) => `${OUT_DIR}/${OTHER ? `${OTHER}-` : ""}${name}.png`;

const fails = [];
const push = (ok, msg) => {
  if (!ok) fails.push(msg);
};

const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  storageState: STATE,
  deviceScaleFactor: 1,
});

async function read(page) {
  return page.evaluate(() => {
    const pick = (id) => document.querySelector(`[data-testid="${id}"]`);
    const chips = {};
    for (const key of ["all", "mine", "config-publish"]) {
      const el = pick(`apr5-trail-${key}`);
      chips[key] = el
        ? { pressed: el.getAttribute("aria-pressed"), selected: el.getAttribute("data-selected"), text: (el.textContent ?? "").trim() }
        : null;
    }
    const note = pick("apr5-trail-note");
    return {
      url: `${location.pathname}${location.search}`,
      hash: location.hash,
      chips,
      note: note ? (note.textContent ?? "").trim() : null,
      rowCount: document.querySelectorAll('[data-testid="apr5-page-pending"] tbody tr').length,
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    };
  });
}

async function settle(page) {
  await page.waitForSelector('[data-testid="apr5-trail-chips"]', { state: "attached", timeout: 40000 });
  await page.waitForTimeout(1500);
}

// 腿 1：pathname 形式
let page = await context.newPage();
await page.goto(`${BASE}/approvals?tab=pending`, { waitUntil: "domcontentloaded" });
await settle(page);
let before = await read(page);
push(before.chips.all?.pressed === "true", "pathname 默认态「全部待办」应选中");
push(before.note === null, "pathname 默认态不应挂未接线说明");
await page.screenshot({ path: SHOT("1-1-path-all"), fullPage: false });

await page.click('[data-testid="apr5-trail-mine"]');
await page.waitForTimeout(600);
let after = await read(page);
push(after.url.includes("view=mine"), `点「我发起的」后 URL 应带 view=mine，实测 ${after.url}`);
push(after.chips.mine?.pressed === "true", "点后「我发起的」应选中");
push((after.note ?? "").includes("不是筛选结果"), "未接读口维度必须挂「不是筛选结果」说明");
await page.screenshot({ path: SHOT("1-1-path-mine"), fullPage: false });

// 刷新复现
await page.reload({ waitUntil: "domcontentloaded" });
await settle(page);
const reloaded = await read(page);
push(reloaded.url.includes("view=mine"), "刷新后 URL 应保留 view=mine");
push(reloaded.chips.mine?.pressed === "true", "刷新后「我发起的」仍应选中");
push(reloaded.scrollW <= reloaded.innerW + 1, `pathname 刷新态横向溢出 ${reloaded.scrollW}/${reloaded.innerW}`);

// 点回全部
await page.click('[data-testid="apr5-trail-all"]');
await page.waitForTimeout(600);
const back = await read(page);
push(!back.url.includes("view="), `点回「全部待办」应清掉 view，实测 ${back.url}`);
push(back.chips.all?.pressed === "true", "点回后「全部待办」应选中");
await page.close();

// 腿 2：hash 形式（同一语义，由 shell 桥接改写）
page = await context.newPage();
await page.goto(`${BASE}/#/approvals?tab=pending&type=config-publish`, { waitUntil: "domcontentloaded" });
await settle(page);
const hashRead = await read(page);
push(hashRead.chips["config-publish"]?.pressed === "true", `hash 形式应选中「配置发布」，实测 ${JSON.stringify(hashRead.chips)}`);
push(hashRead.url.includes("type=config-publish"), `hash 形式应桥接为同一查询串（type=config-publish），实测 ${hashRead.url}`);
push(hashRead.hash === "", `hash 形式应被桥接消费（hash 应清空），实测 ${hashRead.hash}`);
push(hashRead.scrollW <= hashRead.innerW + 1, `hash 形式横向溢出 ${hashRead.scrollW}/${hashRead.innerW}`);
await page.screenshot({ path: SHOT("1-1-hash-config"), fullPage: false });
await page.close();

await context.close();
await browser.close();

const readout = {
  ok: fails.length === 0,
  fails,
  path: { before: before.url, afterMine: after.url, reloaded: reloaded.url, backToAll: back.url, chips: after.chips, note: after.note },
  hash: { url: hashRead.url, hash: hashRead.hash, chips: hashRead.chips },
};
console.log(JSON.stringify(readout, null, 2));
process.exit(readout.ok ? 0 : 1);
