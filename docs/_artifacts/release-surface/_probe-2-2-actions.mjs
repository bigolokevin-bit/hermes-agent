// release-surface 2.2：上线动作记录（审计派生）实机取证，1440×900。
// 腿 1 live：真审计读口（带 ?view=release&employeeId=...），断言 4 个动作码各发一次 audit 请求、
//   行/空态二者必居其一且自洽（有行⇒每行有操作者/时刻/审计跳转；无行⇒空态须带窗口与过滤条件）。
// 腿 2 empty：route 合成 {events:[]}，钉住空态文案与条件行。
// 前置：docs/_artifacts/parity-own/storageState.json（login-refresh.mjs 刷新）
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
const REPO = resolve(HERE, "../../..");
const state = JSON.parse(readFileSync(resolve(REPO, "docs/_artifacts/parity-own/storageState.json"), "utf8"));
const BASE = process.env.WB_BASE || "http://127.0.0.1:9122";
const EMP = process.env.WB_EMP || "emp_86A81CE8FF6F42E187BCF2B540";
const ACTIONS = [
  "employee.lifecycle.transitioned",
  "employee.access_mode_changed",
  "employee.live_config_changed",
  "approval.decided",
];
const KNOWN_SHELL_404 = [
  "/api/shared-metrics/consent",
  "/api/status",
  "/dashboard-plugins/hermes-achievements/dist/",
  "/dashboard-plugins/kanban/dist/",
];

const browser = await chromium.launch({ channel: "chrome" });
const out = { at: new Date().toISOString(), base: BASE, employeeId: EMP, legs: {}, fails: [] };

async function open(leg, forceEmpty) {
  const ctx = await browser.newContext({
    storageState: state,
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  });
  const page = await ctx.newPage();
  const auditRequests = [];
  const badResponses = [];
  if (forceEmpty) {
    await page.route("**/agent-api/api/audit?**", (route) => {
      auditRequests.push(route.request().url());
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ events: [], nextCursor: null }) });
    });
  }
  page.on("response", (res) => {
    const url = res.url();
    const status = res.status();
    if (status < 400) return;
    if (KNOWN_SHELL_404.some((p) => url.includes(p))) return;
    badResponses.push({ url, status });
  });
  if (!forceEmpty) {
    page.on("request", (req) => {
      if (req.url().includes("/agent-api/api/audit?")) auditRequests.push(req.url());
    });
  }
  await page.goto(`${BASE}/approvals?view=release&employeeId=${EMP}`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="apr5-release-surface"]', { timeout: 30000, state: "attached" });
  // 等动作记录区落定：loading 消失（有行或空态或失败）
  await page.waitForFunction(
    () => !document.querySelector('[data-testid="apr5-release-log-loading"]'),
    null,
    { timeout: 30000 },
  ).catch(() => {});
  await page.waitForTimeout(800);

  const read = await page.evaluate(() => {
    const q = (id) => document.querySelector(`[data-testid="${id}"]`);
    const txt = (id) => (q(id)?.textContent || "").trim();
    const rows = [...document.querySelectorAll('[data-testid^="apr5-release-log-row-"]')];
    return {
      surface: !!q("apr5-release-surface"),
      pendingCard: !!document.querySelector('[data-testid="apr5-page-pending"]'),
      title: txt("apr5-release-title"),
      picker: {
        present: !!q("apr5-release-picker"),
        picked: [...document.querySelectorAll('[data-testid^="apr5-release-pick-"]')]
          .filter((b) => b.getAttribute("aria-pressed") === "true")
          .map((b) => b.getAttribute("data-testid")),
        needsScope: !!q("apr5-release-needs-scope"),
      },
      scope: txt("apr5-release-log-scope"),
      loading: !!q("apr5-release-log-loading"),
      fail: q("apr5-release-log-fail")
        ? { kind: q("apr5-release-log-fail").getAttribute("data-fail-kind"), text: txt("apr5-release-log-fail").slice(0, 200) }
        : null,
      empty: q("apr5-release-log-empty") ? txt("apr5-release-log-empty") : null,
      emptyCond: q("apr5-release-log-empty-cond") ? txt("apr5-release-log-empty-cond") : null,
      table: !!q("apr5-release-log-table"),
      headers: [...document.querySelectorAll('[data-testid="apr5-release-log-table"] thead th')].map((th) => (th.textContent || "").trim()),
      rows: rows.map((r, i) => ({
        action: (r.querySelector("td")?.textContent || "").trim().slice(0, 60),
        actor: txt(`apr5-release-log-actor-${i}`),
        at: txt(`apr5-release-log-at-${i}`),
        link: q(`apr5-release-log-link-${i}`)?.getAttribute("href") || "",
        linkText: txt(`apr5-release-log-link-${i}`),
      })),
      unobservable: {
        target: txt("apr5-release-unobservable-target"),
        baseline: txt("apr5-release-unobservable-baseline"),
      },
      gapsHistory: txt("apr5-release-gap-history"),
      actionsBlock: [...document.querySelectorAll('[data-testid^="apr5-release-action-"]')].length,
      width: { scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth },
    };
  });

  await page.setViewportSize({ width: 1440, height: Math.min(2600, (read.rows.length + 8) * 120) });
  await page.screenshot({ path: resolve(HERE, `release-2-2-${leg}.png`) });

  const f = [];
  if (!read.surface) f.push(`${leg}: 上线面不在`);
  if (read.pendingCard) f.push(`${leg}: 待处理卡仍在（深链未区分）`);
  if (read.picker.needsScope) f.push(`${leg}: 员工未选中（needs-scope）`);
  if (read.loading) f.push(`${leg}: 仍在 loading`);
  if (read.fail) f.push(`${leg}: 动作加载失败 ${read.fail.kind} ${read.fail.text}`);
  if (read.unobservable.target === "" || !read.unobservable.target.includes("不可观察"))
    f.push(`${leg}: 生效目标列没写不可观察`);
  if (read.unobservable.baseline === "" || !read.unobservable.baseline.includes("不可观察"))
    f.push(`${leg}: 回滚基线列没写不可观察`);
  if (read.width.scrollW > read.width.innerW + 1) f.push(`${leg}: 页面横向溢出 ${read.width.scrollW}>${read.width.innerW}`);

  const wantHeaders = ["动作", "操作者", "生效时刻", "审计编号"];
  if (read.rows.length > 0) {
    if (!read.table) f.push(`${leg}: 有行但没有表格`);
    for (const h of wantHeaders) if (!read.headers.includes(h)) f.push(`${leg}: 表头缺「${h}」`);
    read.rows.forEach((r, i) => {
      if (!r.actor) f.push(`${leg}: 行 ${i} 操作者空`);
      if (!r.at) f.push(`${leg}: 行 ${i} 生效时刻空`);
      if (!r.link.includes("/audit?detail=")) f.push(`${leg}: 行 ${i} 审计跳转缺 detail`);
      if (r.action.includes("员工 ") === false) f.push(`${leg}: 行 ${i} 动作列没带员工引用（可接受但登记）`);
    });
  } else if (forceEmpty) {
    if (!read.empty) f.push(`${leg}: 空集但没有空态文案`);
    if (!read.empty || !read.empty.includes("所选窗口内没有上线动作")) f.push(`${leg}: 空态文案不是约定句`);
    if (!read.emptyCond) f.push(`${leg}: 空态缺条件行`);
  } else if (!read.empty) {
    f.push(`${leg}: 既无行也无空态（留白了）`);
  }

  // 请求侧：四个动作码各一次、resourceId 裸 id
  if (!forceEmpty) {
    const missing = ACTIONS.filter((code) => !auditRequests.some((u) => u.includes(`action=${code}`)));
    for (const m of missing) f.push(`${leg}: 没有发 action=${m} 的审计请求`);
    const prefixed = auditRequests.filter((u) => /resourceId=employee%3A|resourceId=employee:/.test(u));
    if (prefixed.length) f.push(`${leg}: resourceId 带了 employee: 前缀 ${prefixed[0]}`);
  }
  const nonApi = badResponses.filter((b) => !b.url.includes("/agent-api/"));
  for (const b of nonApi) f.push(`${leg}: 非 2xx ${b.status} ${b.url}`);

  out.legs[leg] = { read, auditRequests, badResponses };
  out.fails.push(...f);
  await ctx.close();
}

await open("live", false);
await open("empty", true);
await browser.close();
out.ok = out.fails.length === 0;
writeFileSync(resolve(HERE, "readout-2-2.json"), JSON.stringify(out, null, 2));
console.log(JSON.stringify({
  ok: out.ok,
  fails: out.fails,
  livedRows: out.legs.live.read.rows.length,
  liveEmpty: !!out.legs.live.read.empty,
  emptyCond: out.legs.empty.read.emptyCond,
  auditReqCount: out.legs.live.auditRequests.length,
}, null, 2));
