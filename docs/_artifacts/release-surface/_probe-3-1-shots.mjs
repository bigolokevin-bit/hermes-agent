// release-surface 3.1：对外上线面 1440×900 / 375×812 两档截图 + 机器判据。
// 用法：node docs/_artifacts/release-surface/_probe-3-1-shots.mjs
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const AUTH = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");
const BASE = process.env.WB_BASE ?? "http://127.0.0.1:9122";
const EMP = process.env.WB_EMP ?? "emp_86A81CE8FF6F42E187BCF2B540";
const URL_PATH = `/approvals?tab=pending&view=release&employeeId=${encodeURIComponent(EMP)}&action=lifecycle`;

const VIEWPORTS = [
  { name: "1440x900", width: 1440, height: 900, touch: false },
  { name: "375x812", width: 375, height: 812, touch: true },
];

const fails = [];
const push = (ok, msg) => { if (!ok) fails.push(msg); };

const read = () => {
  const q = (s) => document.querySelector(s);
  const attr = (s, a) => q(s)?.getAttribute(a) ?? null;
  const txt = (s) => (q(s)?.textContent ?? "").replace(/\s+/g, " ").trim();
  const rectOf = (s) => {
    const el = q(s);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      w: Math.round(r.width),
      h: Math.round(r.height),
      lh: Math.round(parseFloat(cs.lineHeight) || 0),
      fs: Math.round(parseFloat(cs.fontSize) || 0),
      visible: !!(el.offsetParent || r.width > 0),
      text: (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 160),
    };
  };
  return {
    title: txt('[data-testid="apr5-release-title"]'),
    titleRect: rectOf('[data-testid="apr5-release-title"]'),
    hasSurface: !!q('[data-testid="apr5-release-surface"]'),
    actions: ["lifecycle", "access", "live-config", "decision"].filter(
      (k) => !!q(`[data-testid="apr5-release-action-${k}"]`),
    ),
    unobservable: {
      target: rectOf('[data-testid="apr5-release-unobservable-target"]'),
      baseline: rectOf('[data-testid="apr5-release-unobservable-baseline"]'),
    },
    rollbackBlocks: {
      launch: !!q('[data-testid="apr5-release-rollback-launch"]'),
      launchText: txt('[data-testid="apr5-release-rollback-launch"]').slice(0, 120),
      config: !!q('[data-testid="apr5-release-rollback-config"]'),
      launchButtons: document.querySelectorAll('[data-testid="apr5-release-rollback-launch"] button').length,
    },
    logScroll: (() => {
      const box = q('[data-testid="apr5-release-log-scroll"]');
      if (!box) return null;
      const cs = getComputedStyle(box);
      const th = q('[data-testid="apr5-release-log-table"] thead th:nth-child(3)');
      const tbl = q('[data-testid="apr5-release-log-table"]');
      return {
        clientW: box.clientWidth,
        scrollW: box.scrollWidth,
        overflowX: cs.overflowX,
        tableW: tbl ? Math.round(tbl.getBoundingClientRect().width) : null,
        th3: th ? (th.textContent ?? "").replace(/\s+/g, " ").trim() : null,
        th3Right: th ? Math.round(th.getBoundingClientRect().right) : null,
      };
    })(),
    doc: {
      scrollW: document.documentElement.scrollWidth,
      clientW: document.documentElement.clientWidth,
      bodyScrollW: document.body.scrollWidth,
      innerW: window.innerWidth,
    },
  };
};

const browser = await chromium.launch({ channel: "chrome" });
const out = { url: URL_PATH, emp: EMP, viewports: {} };

for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({
    storageState: AUTH,
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
    hasTouch: vp.touch,
    isMobile: vp.touch,
  });
  const page = await ctx.newPage();
  await page.goto(BASE + URL_PATH, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector('[data-testid="apr5-release-surface"]', { state: "attached", timeout: 40000 });
  await page.waitForTimeout(2500);

  const r = await page.evaluate(read);
  // 判据
  push(r.hasSurface, `${vp.name}: 上线面未渲染`);
  push(r.title.startsWith("对外上线") && r.title.includes("AgentOS"), `${vp.name}: 标题应含「对外上线」与员工名，实测 ${r.title}`);
  push(!!r.titleRect && r.titleRect.visible && r.titleRect.w > 0, `${vp.name}: 标题不可见`);
  push(r.actions.length === 4, `${vp.name}: 四个动作入口应为 4 个，实测 ${r.actions.length}`);
  push(r.rollbackBlocks.launch && r.rollbackBlocks.launchButtons === 0, `${vp.name}: 上线回滚块应存在且零按钮`);
  push(r.rollbackBlocks.config, `${vp.name}: 配置回滚块未渲染`);
  for (const key of ["target", "baseline"]) {
    const b = r.unobservable[key];
    push(!!b && b.visible, `${vp.name}: 不可观察块 ${key} 不可见`);
    if (b) {
      // 挤压判据：宽度过窄且行数异常多（竖排单字）
      const lines = b.lh > 0 ? Math.round(b.h / b.lh) : 0;
      push(b.w >= 120, `${vp.name}: 不可观察块 ${key} 宽度仅 ${b.w}px，疑似挤成竖排`);
      push(lines <= 6, `${vp.name}: 不可观察块 ${key} 占 ${lines} 行（宽 ${b.w}、高 ${b.h}），疑似单字换行`);
    }
  }
  push(r.doc.scrollW <= r.doc.innerW + 1, `${vp.name}: 横向溢出 scrollW ${r.doc.scrollW} > innerW ${r.doc.innerW}`);
  push(r.doc.bodyScrollW <= r.doc.innerW + 1, `${vp.name}: body 横向溢出 ${r.doc.bodyScrollW} > ${r.doc.innerW}`);
  // 上线动作记录表：窄屏不得在页面层溢出；宽于容器时必须是容器内横向滚动（不是被壳裁掉）
  push(!!r.logScroll, `${vp.name}: 未找到上线动作记录滚动容器`);
  if (r.logScroll) {
    push(r.logScroll.overflowX === "auto" || r.logScroll.overflowX === "scroll", `${vp.name}: 记录表容器 overflow-x 应为可滚，实测 ${r.logScroll.overflowX}`);
    push(r.logScroll.th3 === "生效时刻", `${vp.name}: 表头第三列应为「生效时刻」，实测 ${r.logScroll.th3}`);
  }

  // 追加两条滚动取证：不可观察两块 / 回滚块（正文在折叠线以下，视口图拍不到）
  const shotAt = async (sel, suffix) => {
    const el = page.locator(sel);
    if ((await el.count()) === 0) return null;
    await el.first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    const f = resolve(HERE, `release-3-1-${vp.name}-${suffix}.png`);
    await page.screenshot({ path: f, fullPage: false });
    return f.replace(REPO + "/", "");
  };

  const file = resolve(HERE, `release-3-1-${vp.name}.png`);
  await page.screenshot({ path: file, fullPage: false });
  r.picture = file.replace(REPO + "/", "");
  r.shots = {
    unobservable: await shotAt('[data-testid="apr5-release-unobservable"]', "unobservable"),
    rollback: await shotAt('[data-testid="apr5-release-rollback-launch"]', "rollback"),
  };
  push(!!r.shots.unobservable, `${vp.name}: 未拍到不可观察块（选择器未命中）`);
  push(!!r.shots.rollback, `${vp.name}: 未拍到回滚块（选择器未命中）`);

  // 记录表横向滚动腿：先把表滚进视口（表在页流靠下，直接 scrollLeft 会拍到别处），再把容器 scrollLeft 拉满拍图
  const logBox = page.locator('[data-testid="apr5-release-log-scroll"]');
  if ((await logBox.count()) > 0) {
    await logBox.first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
  }
  const logLeg = await page.evaluate(() => {
    const box = document.querySelector('[data-testid="apr5-release-log-scroll"]');
    if (!box) return null;
    const before = box.scrollLeft;
    box.scrollLeft = box.scrollWidth;
    const lastTh = document.querySelector('[data-testid="apr5-release-log-table"] thead th:nth-child(4)');
    const br = box.getBoundingClientRect();
    const tr = lastTh?.getBoundingClientRect();
    return {
      before: Math.round(before),
      after: Math.round(box.scrollLeft),
      max: Math.round(box.scrollWidth - box.clientWidth),
      lastThText: lastTh ? (lastTh.textContent ?? "").trim() : null,
      lastThRightInside: tr ? Math.round(tr.right) <= Math.round(br.right) + 1 : null,
    };
  });
  r.logScrollLeg = logLeg;
  await page.waitForTimeout(400);
  const logShot = resolve(HERE, `release-3-1-${vp.name}-log-scrolled.png`);
  await page.screenshot({ path: logShot, fullPage: false });
  r.logShotHasTable = await page.evaluate(() => {
    const box = document.querySelector('[data-testid="apr5-release-log-scroll"]');
    if (!box) return false;
    const br = box.getBoundingClientRect();
    // 表格容器必须在视口内且占据可见高度，否则这张图没拍到表
    return br.top >= 0 && br.bottom <= window.innerHeight && br.height > 40;
  });
  r.shots.logScrolled = logShot.replace(REPO + "/", "");
  push(!!logLeg, `${vp.name}: 记录表滚动腿取不到容器`);
  if (logLeg) {
    push(logLeg.after > logLeg.before || logLeg.max === 0, `${vp.name}: 记录表无法横向滚动（before ${logLeg.before} → after ${logLeg.after}，max ${logLeg.max}）`);
    push(logLeg.lastThText === "审计编号", `${vp.name}: 最右列表头应为「审计编号」，实测 ${logLeg.lastThText}`);
    push(logLeg.lastThRightInside === true, `${vp.name}: 滚到最右后「审计编号」列仍未完整进入容器视野`);
    push(r.logShotHasTable === true, `${vp.name}: 记录表滚到底的图没有拍到表（容器不在视口内）`);
  }
  push(r.rollbackBlocks.launchText.includes("对外上线回滚"), `${vp.name}: 回滚块未写明「对外上线回滚」，实测 ${r.rollbackBlocks.launchText}`);
  push(r.rollbackBlocks.launchText.includes("当前不可回滚"), `${vp.name}: 回滚块未写明「当前不可回滚」`);
  out.viewports[vp.name] = r;
  await ctx.close();
}

await browser.close();
out.ok = fails.length === 0;
out.fails = fails;
const target = resolve(HERE, "readout-3-1-shots.json");
writeFileSync(target, JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify({ ok: out.ok, fails, widths: Object.fromEntries(Object.entries(out.viewports).map(([k, v]) => [k, v.doc])), titles: Object.fromEntries(Object.entries(out.viewports).map(([k, v]) => [k, v.title])), unobservable: Object.fromEntries(Object.entries(out.viewports).map(([k, v]) => [k, v.unobservable])) }, null, 2));
