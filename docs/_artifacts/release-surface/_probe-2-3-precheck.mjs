// release-surface 2.3：上线前检查（可取证项 + 提示项）+ 服务端闸端到端取证。
// 前置：docs/_artifacts/parity-own/storageState.json（node web/scripts/login-refresh.mjs 刷新）
// 口径：拦截必须在服务端——这里真发一次 POST /agent-api/api/employee-transitions，
// 期望 409 employee.transition_guard_failed，且随后读回 lifecycleState 未变、审计无 lifecycle 事件。
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
const REPO = resolve(HERE, "../../..");
const state = JSON.parse(readFileSync(resolve(REPO, "docs/_artifacts/parity-own/storageState.json"), "utf8"));
const BASE = process.env.WB_BASE || "http://127.0.0.1:9122";
const DRAFT = "emp_217A91BA995044DFBB3E2E940B"; // 草稿：有版本、无工位
const ACTIVE = "emp_86A81CE8FF6F42E187BCF2B540"; // 在岗：有版本、有 active 工位

const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({ storageState: state, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const fails = [];

async function openPrecheck(employeeId) {
  await page.goto(`${BASE}/approvals?tab=pending&view=release&employeeId=${employeeId}`, {
    waitUntil: "domcontentloaded",
  });
  await page.waitForSelector('[data-testid="apr5-release-precheck-list"]', { timeout: 30000, state: "attached" });
  await page.waitForTimeout(1200);
  return page.evaluate(() => {
    const pick = (id) => document.querySelector(`[data-testid="${id}"]`);
    const txt = (id) => (pick(id)?.textContent || "").trim();
    const items = [...document.querySelectorAll('[data-testid^="apr5-release-check-"]')]
      .filter((el) => /^apr5-release-check-(lifecycle|version|workstation|identity|approval)$/.test(el.getAttribute("data-testid") || ""))
      .map((el) => ({
        key: (el.getAttribute("data-testid") || "").replace("apr5-release-check-", ""),
        state: el.getAttribute("data-check"),
        blocks: el.getAttribute("data-blocks"),
        stateText: (el.querySelector('[data-testid^="apr5-release-check-state-"]')?.textContent || "").trim(),
        evidence: (el.querySelector('[data-testid^="apr5-release-check-evidence-"]')?.textContent || "").trim(),
      }));
    return {
      gate: txt("apr5-release-precheck-gate"),
      verdict: txt("apr5-release-precheck-verdict"),
      items,
      page: {
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
      },
      hasSurface: !!pick("apr5-release-surface"),
    };
  });
}

// 腿 1：草稿员工的前置检查
const draft = await openPrecheck(DRAFT);
await page.screenshot({ path: resolve(HERE, "release-2-3-precheck-draft.png") });

// 腿 2：在岗员工的前置检查（对照）
const active = await openPrecheck(ACTIVE);

// 腿 3：服务端闸——真发一次会被拒的迁移
const gate = await page.evaluate(async ({ employeeId }) => {
  const readLife = async () =>
    (await (await fetch(`/agent-api/api/employee?id=${encodeURIComponent(employeeId)}`)).json()).lifecycleState;
  const before = await readLife();
  const csrf = (document.cookie.match(/console_csrf=([^;]+)/) || [])[1] || "";
  const res = await fetch("/agent-api/api/employee-transitions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Console-Write": "1",
      "X-Console-CSRF": csrf,
      "Idempotency-Key": `probe-2-3-${Date.now()}`,
    },
    body: JSON.stringify({ employeeId, to: "onboarding", reason: "2.3 服务端闸取证（预期被拒）" }),
  });
  const body = await res.json().catch(() => ({}));
  const after = await readLife();
  const now = new Date();
  const from = new Date(now.getTime() - 7 * 86400000).toISOString();
  const to = now.toISOString();
  const audit = await (
    await fetch(
      `/agent-api/api/audit?action=employee.lifecycle.transitioned&resourceId=${encodeURIComponent(employeeId)}&from=${from}&to=${to}&limit=5`,
    )
  ).json();
  return {
    before,
    after,
    status: res.status,
    code: body?.code ?? null,
    message: body?.message ?? null,
    auditEvents: Array.isArray(audit?.events) ? audit.events.length : null,
  };
}, { employeeId: DRAFT });

// 判据
if (!draft.hasSurface) fails.push("上线面不在");
if (!draft.gate.includes("拦截由服务端迁移闸执行")) fails.push("缺「拦截由服务端执行」说明");
if (draft.items.length !== 5) fails.push(`前置项数 ${draft.items.length}（应 5）`);
const byKey = Object.fromEntries(draft.items.map((i) => [i.key, i]));
if (byKey.version?.state !== "pass") fails.push(`草稿员工有版本项应为 pass（实际 ${byKey.version?.state}）`);
if (byKey.workstation?.state !== "fail") fails.push(`草稿员工无工位项应为 fail（实际 ${byKey.workstation?.state}）`);
if (byKey.identity?.blocks !== "0") fails.push("身份绑定项不应参与拦截（无读口）");
if (!(byKey.identity?.stateText || "").includes("提示")) fails.push("身份绑定项未标「提示」");
if (!(byKey.approval?.stateText || "").includes("提示")) fails.push("审批项未标「提示」");
for (const item of draft.items) {
  if (!item.evidence.includes("取证方式：")) fails.push(`项 ${item.key} 缺取证方式`);
}
if (!draft.verdict.includes("会被服务端拒绝")) fails.push("结论未写「会被服务端拒绝」");
if (active.items.find((i) => i.key === "workstation")?.state !== "pass") fails.push("在岗员工工位项应为 pass");
if (gate.status !== 409) fails.push(`服务端闸状态 ${gate.status}（应 409）`);
if (gate.code !== "employee.transition_guard_failed") fails.push(`拒绝码 ${gate.code}`);
if (gate.before !== gate.after) fails.push(`对客状态变了：${gate.before} -> ${gate.after}`);
if (gate.before !== "draft") fails.push(`前置态不是 draft（${gate.before}）`);
if (gate.auditEvents !== 0) fails.push(`被拒后仍落了 lifecycle 审计 ${gate.auditEvents} 条`);
if (draft.page.scrollW > draft.page.innerW + 1) fails.push(`页面横向溢出 ${draft.page.scrollW}>${draft.page.innerW}`);

const out = { at: new Date().toISOString(), ok: fails.length === 0, fails, draft, active, gate };
writeFileSync(resolve(HERE, "readout-2-3-precheck.json"), JSON.stringify(out, null, 2));
await browser.close();
console.log(JSON.stringify({ ok: out.ok, fails, draft: draft.items.map((i) => [i.key, i.state, i.blocks]), verdict: draft.verdict, gate }, null, 2));
