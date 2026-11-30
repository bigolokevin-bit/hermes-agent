// console-release-surface 2.4 取证：对外上线回滚（无写口，声明不可回滚且无按钮）
// + 配置回滚（真写：把 knowledgeScopes 写回 v4 历史值，写后读回生效配置，审计留痕；随后恢复）。
// 前置：docs/_artifacts/parity-own/storageState.json（node web/scripts/login-refresh.mjs 刷新）
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const HERE = new URL(".", import.meta.url).pathname;
const REPO = resolve(HERE, "../../..");
const state = JSON.parse(readFileSync(resolve(REPO, "docs/_artifacts/parity-own/storageState.json"), "utf8"));
const BASE = process.env.WB_BASE || "http://127.0.0.1:9122";
const EMP = "emp_86A81CE8FF6F42E187BCF2B540";
const URL_ENTRY = `${BASE}/approvals?tab=pending&view=release&employeeId=${EMP}`;

const browser = await chromium.launch({ channel: "chrome" });
const fails = [];
const patchCalls = [];

async function openPage(ctx) {
  const page = await ctx.newPage();
  page.on("request", (req) => {
    if (req.method() === "PATCH" && req.url().includes("/agent-api/api/employee?id=")) {
      let body = null;
      try {
        body = JSON.parse(req.postData() ?? "null");
      } catch {
        body = null;
      }
      patchCalls.push({ url: req.url(), body, headers: { ifMatch: req.headers()["if-match"] ?? null } });
    }
  });
  await page.goto(URL_ENTRY, { waitUntil: "domcontentloaded" });
  await page.waitForSelector('[data-testid="apr5-release-rollback"]', { state: "attached", timeout: 30000 });
  await page.waitForTimeout(2000);
  return page;
}

const read = (page) =>
  page.evaluate(() => {
    const q = (id) => document.querySelector(`[data-testid="${id}"]`);
    const t = (id) => (q(id)?.textContent || "").trim();
    const launch = q("apr5-release-rollback-launch");
    const rows = [...document.querySelectorAll('[data-testid^="apr5-release-rb-apply-"]')].map((el) => ({
      id: el.getAttribute("data-testid"),
      disabled: el.disabled,
      text: (el.textContent || "").trim(),
    }));
    return {
      launchState: t("apr5-release-rollback-launch-state"),
      launchReason: t("apr5-release-rollback-launch-reason"),
      launchButtons: launch ? launch.querySelectorAll("button").length : -1,
      configNote: t("apr5-release-rollback-config-note"),
      current: t("apr5-release-rb-current"),
      rows,
      result: t("apr5-release-rb-result"),
      fail: t("apr5-release-rb-fail"),
      overflow: { scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth },
    };
  });

const effective = (page) =>
  page.evaluate(async (emp) => {
    const res = await fetch(`/agent-api/api/effective-config?id=${encodeURIComponent(emp)}`);
    const body = await res.json();
    return { status: res.status, live: body?.liveConfig ?? null, overrides: body?.overrides ?? [] };
  }, EMP);

const auditLive = (page) =>
  page.evaluate(async (emp) => {
    const to = new Date();
    const from = new Date(to.getTime() - 7 * 86400000);
    const url = `/agent-api/api/audit?action=employee.live_config_changed&resourceId=${encodeURIComponent(emp)}&from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}&limit=5`;
    const res = await fetch(url);
    const body = await res.json();
    return { status: res.status, count: Array.isArray(body?.events) ? body.events.length : null, ids: (body?.events ?? []).map((e) => e.eventId) };
  }, EMP);

// 腿 1：真写 + 读回
const ctx1 = await browser.newContext({ storageState: state, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page1 = await openPage(ctx1);
const before = await read(page1);
const beforeEffective = await effective(page1);
const auditBefore = await auditLive(page1);
await page1.screenshot({ path: resolve(HERE, "release-2-4-before.png") });

const target = before.rows.find((row) => !row.disabled && String(row.id).startsWith("apr5-release-rb-apply-knowledgeScopes-"));
if (!target) fails.push("没有可点的「回退到此值」（knowledgeScopes）");
else {
  await page1.click(`[data-testid="${target.id}"]`);
  await page1.waitForTimeout(2500);
}
const after = await read(page1);
const afterEffective = await effective(page1);
const auditAfter = await auditLive(page1);
await page1.screenshot({ path: resolve(HERE, "release-2-4-after.png") });

// 腿 2：恢复（写回当前版本值，仍留审计；不假装是「撤销」）
const restoreValue = beforeEffective.live?.knowledgeScopes ? null : null;
const restore = await page1.evaluate(async (emp) => {
  const csrf = document.cookie.split(";").map((c) => c.trim()).find((c) => c.startsWith("console_csrf="));
  const token = csrf ? csrf.split("=")[1] : "";
  const empRes = await fetch(`/agent-api/api/employee?id=${encodeURIComponent(emp)}`);
  const empBody = await empRes.json();
  const res = await fetch(`/agent-api/api/employee?id=${encodeURIComponent(emp)}`, {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      "X-Console-Write": "1",
      "X-Console-CSRF": token,
      "Idempotency-Key": `probe-2-4-restore-${Date.now()}`,
      "If-Match": String(empBody.revision),
    },
    body: JSON.stringify({ knowledgeScopes: ["product_assistant", "nist-ai-rmf-100-1"] }),
  });
  return { status: res.status, body: await res.text() };
}, EMP);
const restored = await effective(page1);

// 腿 3：写失败 → 不显示「已回退」
const ctx2 = await browser.newContext({ storageState: state, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page2 = await ctx2.newPage();
await page2.route("**/agent-api/api/employee?id=*", (route) =>
  route.request().method() === "PATCH"
    ? route.fulfill({ status: 409, contentType: "application/json", body: '{"code":"request.precondition_failed","message":"版本前置条件不满足"}' })
    : route.continue(),
);
await page2.goto(URL_ENTRY, { waitUntil: "domcontentloaded" });
await page2.waitForSelector('[data-testid="apr5-release-rollback"]', { state: "attached", timeout: 30000 });
await page2.waitForTimeout(2000);
const failTarget = await read(page2);
const anyRow = failTarget.rows.find((row) => !row.disabled);
if (!anyRow) fails.push("失败腿没有可点行");
else {
  await page2.click(`[data-testid="${anyRow.id}"]`);
  await page2.waitForTimeout(1500);
}
const failState = await read(page2);
await page2.screenshot({ path: resolve(HERE, "release-2-4-write-failed.png") });

// 判据
if (!before.launchState.includes("当前不可回滚")) fails.push("上线回滚未写「当前不可回滚」");
if (!before.launchReason.includes("没有对外上线的回滚写口")) fails.push("上线回滚未点名缺写口");
if (before.launchButtons !== 0) fails.push(`上线回滚块里出现了按钮（${before.launchButtons}）`);
if (!before.configNote.includes("不是对外上线回滚")) fails.push("配置回滚未区别于上线回滚");
if (auditBefore.count === null) fails.push("审计读口失败");
if (!beforeEffective.live?.knowledgeScopes) {
  // 仅在初始无 live 覆盖时校验「写后有覆盖」
  if (!afterEffective.live?.knowledgeScopes) fails.push("写后生效配置没有出现 live 覆盖（写口未生效）");
}
if (!String(afterEffective.live?.knowledgeScopes ?? "").includes("product_assistant")) fails.push("写后生效值不是回退目标");
if (!(auditAfter.count > auditBefore.count)) fails.push(`写后审计未增加（${auditBefore.count} → ${auditAfter.count}）`);
if (!after.result.includes("写前") || !after.result.includes("写后")) fails.push("结果行缺写前/写后");
if (!after.result.includes("配置回滚")) fails.push("结果行未声明这是配置回滚");
if (!failState.fail.includes("当前生效值未变")) fails.push("失败腿未写「当前生效值未变」");
if (failState.result !== "") fails.push("失败腿出现了结果行（冒充已回退）");
for (const view of [before, after]) {
  if (view.overflow.scrollW > view.overflow.innerW + 1) fails.push(`页面横向溢出 ${view.overflow.scrollW}>${view.overflow.innerW}`);
}

const out = {
  at: new Date().toISOString(),
  ok: fails.length === 0,
  fails,
  launch: { state: before.launchState, reason: before.launchReason, buttons: before.launchButtons },
  config: { note: before.configNote, currentBefore: before.current, rowsBefore: before.rows },
  applied: {
    clicked: target?.id ?? null,
    patchCalls,
    liveBefore: beforeEffective.live,
    liveAfter: afterEffective.live,
    overridesAfter: afterEffective.overrides,
    auditBefore,
    auditAfter,
    result: after.result,
  },
  restore: { patch: restore, liveAfterRestore: restored.live },
  failLeg: { fail: failState.fail, result: failState.result },
};
writeFileSync(resolve(HERE, "readout-2-4-rollback.json"), JSON.stringify(out, null, 2));
await browser.close();
console.log(JSON.stringify({ ok: out.ok, fails, launch: out.launch, applied: out.applied.liveAfter, audit: [auditBefore.count, auditAfter.count], result: out.applied.result, restore: out.restore.liveAfterRestore, fail: out.failLeg.fail }, null, 2));
