// console-approvals-trail 2.2：详情下方只读关系链的实机取证。
// 两腿：
//  A. live：打开待处理页，若存在审批单就点开详情，读 apr5-trailmap 的 data-audit / 三节点 / 审计链或「审计侧无此事件」/ 决策块 / 说明；
//     若现网没有任何可点的审批单，如实记 noDetail=true（不造数据、不造假图）。
//  B. synthetic：用 page.route 把详情读口与审计读口替换成固定形状，验证「命中链」「查无」「读失败」三种落态能正确区分。
// 用法：node docs/_artifacts/approvals-trail/_probe-2-2-trailmap.mjs
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");
const BASE = process.env.WB_BASE ?? "http://127.0.0.1:9122";
const SHOT = (n) => resolve(HERE, n);

const fails = [];
const push = (ok, why) => { if (!ok) fails.push(why); };

const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({
  storageState: STATE,
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
});
const page = await ctx.newPage();

async function readTrail() {
  return page.evaluate(() => {
    const t = document.querySelector('[data-testid="apr5-trailmap"]');
    const txt = (id) => document.querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? null;
    const link = document.querySelector('[data-testid="apr5-trailmap-audit-link"]');
    const decisions = [...document.querySelectorAll('[data-testid^="apr5-trailmap-decision-"]')]
      .map((el) => el.getAttribute("data-testid"))
      .filter((id) => /^apr5-trailmap-decision-\d+$/.test(id));
    return {
      present: Boolean(t),
      audit: t?.getAttribute("data-audit") ?? null,
      requester: txt("apr5-trailmap-requester"),
      approval: txt("apr5-trailmap-approval"),
      edgeRequest: txt("apr5-trailmap-edge-request"),
      edgeDecide: txt("apr5-trailmap-edge-decide"),
      linkHref: link?.getAttribute("href") ?? null,
      linkText: link?.textContent?.trim() ?? null,
      missing: txt("apr5-trailmap-audit-missing"),
      loading: txt("apr5-trailmap-audit-loading"),
      fail: txt("apr5-trailmap-audit-fail"),
      decisionsEmpty: txt("apr5-trailmap-decisions-empty"),
      decisionCount: decisions.length,
      note: txt("apr5-trailmap-note"),
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    };
  });
}

const out = { ok: false, fails, live: null, synthetic: null };

// ---- 腿 A：live ----
await page.goto(`${BASE}/approvals?tab=pending`, { waitUntil: "domcontentloaded" });
await page.waitForSelector('[data-testid="apr5-page-pending"]', { state: "attached", timeout: 40000 });
await page.waitForTimeout(2500);
const rows = await page.evaluate(() =>
  [...document.querySelectorAll('[data-testid^="apv-row-"], [data-testid^="apr5-row-"], tbody tr')].length,
);
// 详情入口：行内按钮/链接（选中即 ?id=）
const opener = page.locator('[data-testid^="apv-row-"], [data-testid^="apr5-row-"]').first();
let opened = false;
if ((await opener.count()) > 0) {
  try {
    await opener.click({ timeout: 4000 });
    await page.waitForSelector('[data-testid="apr5-trailmap"]', { state: "attached", timeout: 8000 });
    opened = true;
  } catch { opened = false; }
}
if (opened) {
  await page.waitForTimeout(1200);
  const r = await readTrail();
  await page.screenshot({ path: SHOT("2-2-trailmap-live.png") });
  out.live = { rows, opened, ...r };
  push(r.present, "详情页没有关系链区块");
  push(r.audit === "ok" || r.audit === "error", `data-audit 取值异常：${r.audit}`);
  push(Boolean(r.requester), "缺「提审人」节点文本");
  push(Boolean(r.approval), "缺「审批单」节点文本");
  push(r.edgeRequest === "提审" , `「提审」边文案不符：${r.edgeRequest}`);
  push(r.edgeDecide === "决策", `「决策」边文案不符：${r.edgeDecide}`);
  push(r.scrollW <= r.innerW + 1, `live 腿横向溢出 ${r.scrollW}>${r.innerW}`);
} else {
  out.live = { rows, opened: false, noDetail: true };
}

// ---- 腿 B：synthetic（三种落态）----
async function synth(kind) {
  const p = await ctx.newPage();
  await p.route("**/agent-api/api/approval**", async (route) => {
    const url = route.request().url();
    if (/\/api\/approval\?/.test(url) || /[?&]id=/.test(url)) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          approvalId: "ap_PROBE",
          tenantId: "t_seakoi_pilot",
          type: "config_publish",
          status: "pending",
          requestedBy: "human:1001",
          action: "message_send",
          resource: { type: "employee", id: "emp_86A81CE8FF6F42E187BCF2B540" },
          riskLevel: "low",
          reasonText: "合成取证用",
          approvers: ["human:1002"],
          requiredApprovals: 1,
          decisions: [{ actor: "human:1002", verdict: "approve", at: "2026-11-30T10:00:00.000Z" }],
          createdAt: "2026-11-30T09:55:00.000Z",
        }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [{
          approvalId: "ap_PROBE",
          tenantId: "t_seakoi_pilot",
          type: "config_publish",
          status: "pending",
          requestedBy: "human:1001",
          action: "message_send",
          riskLevel: "low",
          createdAt: "2026-11-30T09:55:00.000Z",
        }],
        nextCursor: null,
      }),
    });
  });
  if (kind === "error") {
    await p.route("**/agent-api/api/audit**", (route) => route.fulfill({ status: 503, body: "upstream down" }));
  } else if (kind === "hit") {
    await p.route("**/agent-api/api/audit**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          events: [{ eventId: "ev_PROBE_HIT", approvalId: "ap_PROBE", action: "approval.decided", resource: { type: "approval", id: "ap_PROBE" } }],
        }),
      }),
    );
  } else {
    await p.route("**/agent-api/api/audit**", (route) =>
      route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ events: [] }) }),
    );
  }

  await p.goto(`${BASE}/approvals?tab=pending&id=ap_PROBE`, { waitUntil: "domcontentloaded" });
  await p.waitForSelector('[data-testid="apr5-trailmap"]', { state: "attached", timeout: 40000 });
  await p.waitForTimeout(1200);
  const r = await p.evaluate(() => {
    const t = document.querySelector('[data-testid="apr5-trailmap"]');
    const txt = (id) => document.querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? null;
    const link = document.querySelector('[data-testid="apr5-trailmap-audit-link"]');
    return {
      audit: t?.getAttribute("data-audit") ?? null,
      linkHref: link?.getAttribute("href") ?? null,
      missing: txt("apr5-trailmap-audit-missing"),
      fail: txt("apr5-trailmap-audit-fail"),
      decisionsEmpty: txt("apr5-trailmap-decisions-empty"),
      requester: txt("apr5-trailmap-requester"),
      note: txt("apr5-trailmap-note"),
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    };
  });
  await p.screenshot({ path: SHOT(`2-2-trailmap-${kind}.png`) });
  await p.close();
  return r;
}

const hit = await synth("hit");
out.synthetic = { hit };
push(hit.audit === "ok", `hit 腿 data-audit=${hit.audit}`);
push(hit.linkHref === "/audit?detail=ev_PROBE_HIT", `hit 腿审计链不符：${hit.linkHref}`);
push(!hit.missing, "hit 腿不应出现「审计侧无此事件」");

const miss = await synth("miss");
out.synthetic.miss = miss;
push(miss.audit === "ok", `miss 腿 data-audit=${miss.audit}`);
push(miss.missing === "审计侧无此事件", `miss 腿缺「审计侧无此事件」：${miss.missing}`);
push(!miss.linkHref, "miss 腿不应有审计链");

const err = await synth("error");
out.synthetic.error = err;
push(err.audit === "error", `error 腿 data-audit=${err.audit}`);
push(Boolean(err.fail) && err.fail.includes("关系链读取失败"), `error 腿缺失败原因：${err.fail}`);
push(!err.missing && !err.linkHref, "error 腿不应出现链或「无此事件」");

push(hit.note?.includes("上游无此关系字段"), `说明行未写「上游无此关系字段」：${hit.note}`);

out.ok = fails.length === 0;
writeFileSync(resolve(HERE, "readout-2-2-trailmap.json"), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
await browser.close();
process.exit(out.ok ? 0 : 1);
