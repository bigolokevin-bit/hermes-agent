// console-approvals-trail 1.1 / 1.2 / 1.3 实机取证。
// 口径（2026-12-01 总控裁定）：上游 list_approvals 只认 assignee/status/limit/cursor/scope，
// 没有 requestedBy 与类型过滤 ⇒「我发起的」「配置发布」两个维度禁用、不写 URL 参数，
// title 逐字写明「上游 list_approvals 无 requestedBy/类型过滤参数，接线前不可筛」；
// 说明行常显；历史链接 ?view=mine / ?type=config-publish 仍能识别但只标「未接通」。
// 1.3：队列读口报错时 chips 行保留，并点名失败原因与重试在队列区。
// 判据：两形制落点一致；禁用项点不动、不改 URL；说明常显；报错态入口不消失；无横向溢出。
import { chromium } from "../../../web/node_modules/playwright/index.mjs";

const BASE = process.env.WB_BASE ?? "http://127.0.0.1:9122";
const STATE = "docs/_artifacts/parity-own/storageState.json";
const OTHER = (process.env.SHOT_OUT ?? "").trim();
const OUT_DIR = "docs/_artifacts/approvals-trail";
const SHOT = (name) => `${OUT_DIR}/${OTHER ? `${OTHER}-` : ""}${name}.png`;
const UNAVAILABLE_TITLE = "上游 list_approvals 无 requestedBy/类型过滤参数，接线前不可筛";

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
        ? {
            pressed: el.getAttribute("aria-pressed"),
            disabled: el.getAttribute("aria-disabled"),
            available: el.getAttribute("data-available"),
            selected: el.getAttribute("data-selected"),
            title: el.getAttribute("title"),
            text: (el.textContent ?? "").trim(),
            domDisabled: Boolean(el.disabled),
          }
        : null;
    }
    const note = pick("apr5-trail-note");
    const fail = pick("apr5-trail-fail");
    return {
      url: `${location.pathname}${location.search}`,
      hash: location.hash,
      chips,
      note: note ? (note.textContent ?? "").trim() : null,
      fail: fail ? (fail.textContent ?? "").trim() : null,
      retry: Boolean(pick("apr5-retry")),
      rows: document.querySelectorAll('[data-testid="apr5-page-pending"] tbody tr').length,
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    };
  });
}

async function settle(page) {
  await page.waitForSelector('[data-testid="apr5-trail-chips"]', { state: "attached", timeout: 40000 });
  await page.waitForTimeout(1500);
}

// 腿 1：默认态
let page = await context.newPage();
await page.goto(`${BASE}/approvals?tab=pending`, { waitUntil: "domcontentloaded" });
await settle(page);
const def = await read(page);
push(def.chips.all?.pressed === "true", "默认态「全部待办」应可点且选中");
push(def.chips.all?.domDisabled === false, "默认态「全部待办」不应禁用");
for (const key of ["mine", "config-publish"]) {
  push(def.chips[key]?.domDisabled === true, `${key} 应 disabled`);
  push(def.chips[key]?.disabled === "true", `${key} 应 aria-disabled=true`);
  push(def.chips[key]?.available === "0", `${key} 应 data-available=0`);
  push(def.chips[key]?.title === UNAVAILABLE_TITLE, `${key} 的 title 应逐字写明不可筛原因，实测 ${def.chips[key]?.title}`);
}
push((def.note ?? "").includes("还没接读口"), "说明行应在默认态就常显");
push(def.scrollW <= def.innerW + 1, `默认态横向溢出 ${def.scrollW}/${def.innerW}`);
await page.screenshot({ path: SHOT("1-2-path-default"), fullPage: false });

// 腿 2：点禁用项不动 URL
const urlBefore = def.url;
await page.click('[data-testid="apr5-trail-mine"]', { force: true }).catch(() => {});
await page.waitForTimeout(500);
const clicked = await read(page);
push(clicked.url === urlBefore, `点禁用的「我发起的」不应改 URL，实测 ${clicked.url}`);
push(!clicked.url.includes("view=mine"), "点禁用项不应写入 view=mine");
await page.close();

// 腿 3：历史链接 ?view=mine —— 识别但标未接通
page = await context.newPage();
await page.goto(`${BASE}/approvals?tab=pending&view=mine`, { waitUntil: "domcontentloaded" });
await settle(page);
const legacy = await read(page);
push((legacy.chips.mine?.text ?? "").includes("未接通"), `历史链接应标「未接通」，实测 ${legacy.chips.mine?.text}`);
push(legacy.chips.mine?.pressed === "false", "已禁用的维度不应呈现为选中");
push((legacy.note ?? "").includes("本页仍显示全部待办"), "历史链接必须说明本页仍显示全部待办");
push((legacy.note ?? "").includes("不是筛选结果"), "历史链接必须说明不是筛选结果");
push(legacy.scrollW <= legacy.innerW + 1, `历史链接横向溢出 ${legacy.scrollW}/${legacy.innerW}`);
await page.screenshot({ path: SHOT("1-2-history-mine"), fullPage: false });
await page.close();

// 腿 4：hash 形式类型维
page = await context.newPage();
await page.goto(`${BASE}/#/approvals?tab=pending&type=config-publish`, { waitUntil: "domcontentloaded" });
await settle(page);
const hashRead = await read(page);
push(hashRead.url.includes("type=config-publish"), `hash 形式应桥接为 type=config-publish，实测 ${hashRead.url}`);
push(hashRead.hash === "", `hash 形式应被桥接消费，实测 ${hashRead.hash}`);
push((hashRead.chips["config-publish"]?.text ?? "").includes("未接通"), "hash 形式类型维应标「未接通」");
push((hashRead.note ?? "").includes("本页仍显示全部待办"), "hash 形式类型维应说明本页仍显示全部待办");
await page.screenshot({ path: SHOT("1-2-hash-config"), fullPage: false });
await page.close();

// 腿 5：1.3 队列读口 502 —— chips 保留 + 失败说明 + 重试入口
page = await context.newPage();
await page.route("**/agent-api/api/approvals?**", (route) =>
  route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ code: "probe.forced_5xx" }) }),
);
await page.goto(`${BASE}/approvals?tab=pending`, { waitUntil: "domcontentloaded" });
await page.waitForSelector('[data-testid="apr5-trail-chips"]', { state: "attached", timeout: 40000 });
await page.waitForTimeout(1500);
const err = await read(page);
push(err.chips.all !== null, "报错态 chips 行不应消失");
push((err.fail ?? "").includes("队列读口这次没读成功"), `报错态应点名失败原因，实测 ${err.fail}`);
push((err.fail ?? "").includes("刷新列表"), "报错态应指明重试在队列区");
push(err.retry === true, "报错态队列区应有重试入口");
push(err.scrollW <= err.innerW + 1, `报错态横向溢出 ${err.scrollW}/${err.innerW}`);
await page.screenshot({ path: SHOT("1-3-queue-error"), fullPage: false });
await page.close();

await context.close();
await browser.close();

const readout = {
  ok: fails.length === 0,
  fails,
  default: { url: def.url, chips: def.chips, note: def.note, rows: def.rows },
  afterClickDisabled: clicked.url,
  legacyMine: { url: legacy.url, chips: legacy.chips, note: legacy.note },
  hashConfig: { url: hashRead.url, hash: hashRead.hash, text: hashRead.chips["config-publish"]?.text, note: hashRead.note },
  queueError: { fail: err.fail, retry: err.retry, chipsPresent: err.chips.all !== null, scrollW: err.scrollW, innerW: err.innerW },
};
console.log(JSON.stringify(readout, null, 2));
process.exit(readout.ok ? 0 : 1);
