// console-approvals-trail 5.3：1440×900 与 375×812 两档截图，覆盖三个面
// ①历史决策表（编号列） ②审计深链页（真事件 / 查无） ③审批详情的关系链块
//
// 判据（总控 5.3 五条）：
// - 每张图都要有存在性证明：目标 testid 命中 + 关键文本非空；
// - document/body 宽 == 视口宽；表格宽于容器时必须容器内滚动（记录 clientW/scrollW 与拉满后 scrollLeft）；
// - 375 下审计深链「查无」页的三件（结论 / 编号 / 返回审批台）必须横向落在视口内，不需要横滚；
// - 每张图在 readout 里带 file / viewport / target / exists / textNonEmpty / docWidth / bodyWidth。
//
// 真登录态 + chrome；用真数据（本租户有 16 条历史决策、审计窗内 7 条可链、审批单详情可开）。
import { chromium } from "../../../web/node_modules/playwright/index.mjs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { writeFileSync } from "node:fs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../..");
const BASE = process.env.WB_BASE ?? "http://127.0.0.1:9122";
const STATE = resolve(REPO, "docs/_artifacts/parity-own/storageState.json");
const LIVE_EVENT = "ev_954362D9A8FF4DB8AA5430F9E2";
const MISSING_EVENT = "ev_DEADBEEF52A1B2C3";

const VIEWPORTS = [
  { key: "1440x900", width: 1440, height: 900, touch: false },
  { key: "375x812", width: 375, height: 812, touch: true },
];

const SURFACES = [
  {
    name: "history",
    url: "/approvals?tab=history",
    target: "apr5-history-count",
    must: ['[data-testid="apr5-history-count"]', '[data-testid^="apr5-auditref-"]'],
    label: "历史决策表（编号列）",
  },
  {
    name: "audit-live",
    url: `/audit?detail=${LIVE_EVENT}`,
    target: "aud02-detail",
    must: ['[data-testid="aud02-detail"]'],
    label: "审计深链页（真事件）",
  },
  {
    name: "audit-missing",
    url: `/audit?detail=${MISSING_EVENT}`,
    target: "aud10-no-event",
    must: [
      '[data-testid="aud10-no-event"]',
      '[data-testid="aud10-event-id"]',
      '[data-testid="aud10-back-to-approvals"]',
    ],
    label: "审计深链页（查无此事件）",
  },
  {
    name: "pending-trail",
    url: "/approvals?tab=pending", // 运行时补 id=<approvalId>
    target: "apr5-trailmap",
    must: ['[data-testid="apr5-trailmap"]'],
    label: "审批详情的关系链块",
  },
];

const fails = [];
const images = [];

function push(cond, msg) {
  if (!cond) fails.push(msg);
}

const browser = await chromium.launch({ channel: "chrome" });

// 拿一条真审批单编号：历史页在浏览器会话里读一次读口。
const probeCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: STATE });
const probePage = await probeCtx.newPage();
await probePage.goto(BASE + "/approvals?tab=history", { waitUntil: "domcontentloaded" });
await probePage.waitForTimeout(2000);
const approvalIds = await probePage.evaluate(async () => {
  const res = await fetch("/agent-api/api/approvals?status=all&limit=5", { credentials: "include" });
  const body = await res.json().catch(() => null);
  return (body?.items ?? []).map((row) => row.approvalId ?? row.id ?? null).filter(Boolean);
});
await probeCtx.close();
push(approvalIds.length > 0, "读不到任何审批单编号，关系链一腿无法定位");
const APPROVAL_ID = approvalIds[0] ?? null;

for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
    hasTouch: vp.touch,
    isMobile: vp.touch,
    storageState: STATE,
  });
  const page = await ctx.newPage();

  for (const surf of SURFACES) {
    const url = surf.name === "pending-trail" ? `${surf.url}&id=${encodeURIComponent(APPROVAL_ID ?? "")}` : surf.url;
    await page.goto(BASE + url, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(`[data-testid="${surf.target}"]`, { state: "attached", timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(2500);
    // 目标块滚进视口后再量（375 档常被折叠线以下）
    await page
      .locator(`[data-testid="${surf.target}"]`)
      .first()
      .scrollIntoViewIfNeeded()
      .catch(() => {});
    await page.waitForTimeout(400);

    const read = await page.evaluate(
      ({ target, must, vpWidth }) => {
        const rect = (el) => {
          const r = el.getBoundingClientRect();
          return { left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), height: Math.round(r.height) };
        };
        const node = document.querySelector(`[data-testid="${target}"]`);
        const text = (node?.textContent ?? "").replace(/\s+/g, " ").trim();
        const musts = must.map((sel) => {
          const el = document.querySelector(sel);
          return {
            sel,
            count: document.querySelectorAll(sel).length,
            textLen: (el?.textContent ?? "").replace(/\s+/g, " ").trim().length,
            rect: el ? rect(el) : null,
            horizontallyInside: el ? rect(el).left >= -1 && rect(el).right <= vpWidth + 1 : false,
          };
        });
        // 只把「内容真的被切掉」的算问题：
        // - 亚像素（差 ≤2px）不算；
        // - 宽度 ≤3px 的是视觉隐藏播报位（sr-only），overflow:hidden 是有意为之；
        // - 自身不可滚但祖先里有可横滚容器 ⇒ 滚得动，不算裁切。
        const scrollableAncestor = (el) => {
          let n = el.parentElement;
          while (n) {
            const cs = getComputedStyle(n);
            if (n.scrollWidth > n.clientWidth + 2 && ["auto", "scroll"].includes(cs.overflowX)) return n;
            n = n.parentElement;
          }
          return null;
        };
        // 两类真问题：
        // (a) 有内容被画到视口右缘之外（且没有可横滚的祖先）⇒ 被壳层 overflow-x:hidden 裁掉；
        // (b) 表格比容器宽却滚不动 ⇒ 列被压或被裁。
        // 有意截断（text-overflow: ellipsis / testid 或 class 带 trunc / sr-only）不算问题。
        const intentional = (el) => {
          const cs = getComputedStyle(el);
          const cls = typeof el.className === "string" ? el.className : "";
          const testid = el.getAttribute("data-testid") ?? "";
          return (
            el.clientWidth <= 3 ||
            cs.textOverflow === "ellipsis" ||
            cs.position === "absolute" ||
            /trunc|sr-only|visually-hidden/.test(cls) ||
            /trunc/.test(testid)
          );
        };
        const overflowing = [...document.querySelectorAll("*")]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            if (r.width <= 3 || r.height <= 0) return false;
            if (r.right <= window.innerWidth + 1) return false;
            return !scrollableAncestor(el);
          })
          .filter((el) => !intentional(el))
          .slice(0, 6)
          .map((el) => {
            const r = el.getBoundingClientRect();
            return {
              kind: "painted-outside",
              tag: el.tagName.toLowerCase(),
              testid: el.getAttribute("data-testid") ?? "",
              right: Math.round(r.right),
              clientW: el.clientWidth,
              scrollW: el.scrollWidth,
              overflowX: getComputedStyle(el).overflowX,
            };
          });
        const wideTables = [...document.querySelectorAll("table")]
          .filter((el) => el.scrollWidth - el.clientWidth > 2)
          .filter((el) => !scrollableAncestor(el))
          .map((el) => ({
            kind: "table-not-scrollable",
            tag: "table",
            testid: el.getAttribute("data-testid") ?? "",
            clientW: el.clientWidth,
            scrollW: el.scrollWidth,
            overflowX: getComputedStyle(el).overflowX,
          }));
        const scrollers = [...overflowing, ...wideTables];
        return {
          targetCount: document.querySelectorAll(`[data-testid="${target}"]`).length,
          targetText: text.slice(0, 160),
          targetTextLen: text.length,
          docWidth: document.documentElement.scrollWidth,
          docClientW: document.documentElement.clientWidth,
          bodyWidth: document.body.scrollWidth,
          innerWidth: window.innerWidth,
          musts,
          // 每张表的容器/表格宽度：375 档若无超宽表，要能证明「没有表需要横滚」而不是没量
          tables: [...document.querySelectorAll("table")].map((t) => {
            const box = t.parentElement;
            return {
              testid: t.getAttribute("data-testid") ?? "",
              tableW: t.scrollWidth,
              boxW: box ? box.clientWidth : null,
              boxOverflowX: box ? getComputedStyle(box).overflowX : null,
            };
          }),
          scrollers,
        };
      },
      { target: surf.target, must: surf.must, vpWidth: vp.width },
    );

    // 容器内滚动腿：把最宽的那个可滚容器拉到底，证明不是靠裁切过关
    const scrollLeg = await page.evaluate(() => {
      const cands = [...document.querySelectorAll("*")].filter(
        (el) => el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && ["auto", "scroll"].includes(getComputedStyle(el).overflowX),
      );
      if (cands.length === 0) return null;
      const el = cands.reduce((a, b) => (a.scrollWidth - a.clientWidth >= b.scrollWidth - b.clientWidth ? a : b));
      const before = el.scrollLeft;
      el.scrollLeft = el.scrollWidth;
      return {
        testid: el.getAttribute("data-testid") ?? el.tagName.toLowerCase(),
        clientW: el.clientWidth,
        scrollW: el.scrollWidth,
        before,
        after: el.scrollLeft,
        max: el.scrollWidth - el.clientWidth,
      };
    });
    if (scrollLeg) {
      await page.waitForTimeout(300);
      push(scrollLeg.after > scrollLeg.before || scrollLeg.max === 0, `${vp.key}/${surf.name}: 可滚容器拉不动（${JSON.stringify(scrollLeg)}）`);
    }

    // 5.3 补判据（视觉复核抓到的两处）：
    // 1) 关系链小标签不许被挤成竖排单字（高度只能是一行、white-space=nowrap）；
    // 2) 375 档历史表的「编号」列必须还在屏上（不能为了窄屏把审计反查列藏掉）。
    const extras = await page.evaluate(() => {
      const chips = [...document.querySelectorAll(".apr5-trailmap__kind")].map((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return { text: (el.textContent ?? "").trim(), w: Math.round(r.width), h: Math.round(r.height), ws: cs.whiteSpace };
      });
      const refCell = document.querySelector('[data-testid="apr5-list"] [class*="apr5-lrow__ref"]');
      const refRect = refCell ? refCell.getBoundingClientRect() : null;
      const refVisible = refCell
        ? getComputedStyle(refCell).display !== "none" && refCell.getClientRects().length > 0 && refRect.width > 20
        : false;
      return {
        chips,
        refVisible,
        refRight: refRect ? Math.round(refRect.right) : null,
        refWidth: refRect ? Math.round(refRect.width) : null,
        innerWidth: window.innerWidth,
      };
    });

    const file = `5-3-${surf.name}-${vp.key}.png`;
    await page.screenshot({ path: resolve(HERE, file), fullPage: false });

    // 判据
    push(read.targetCount > 0, `${vp.key}/${surf.name}: 目标 ${surf.target} 未出现`);
    push(read.targetTextLen > 0, `${vp.key}/${surf.name}: 目标块文本为空（拍到了但空白）`);
    for (const m of read.musts) {
      push(m.count > 0, `${vp.key}/${surf.name}: 必备元素缺失 ${m.sel}`);
      push(m.textLen > 0, `${vp.key}/${surf.name}: 必备元素无文本 ${m.sel}`);
    }
    push(
      read.docWidth <= read.innerWidth + 1,
      `${vp.key}/${surf.name}: 文档横向溢出 doc=${read.docWidth} 视口=${read.innerWidth}`,
    );
    push(
      read.bodyWidth <= read.innerWidth + 1,
      `${vp.key}/${surf.name}: body 横向溢出 body=${read.bodyWidth} 视口=${read.innerWidth}`,
    );
    // 内容超出容器的元素必须自己带横向滚动，不许被壳层裁掉
    for (const s of read.scrollers) {
      push(false, `${vp.key}/${surf.name}: ${s.kind}（${s.tag} ${s.testid} right=${s.right ?? "-"} ${s.clientW}/${s.scrollW} overflowX=${s.overflowX}）`);
    }
    // 关系链小标签不许竖排单字
    if (surf.name === "pending-trail") {
      push(extras.chips.length === 3, `${vp.key}/pending-trail: 关系链应有 3 个类型标签，实测 ${extras.chips.length}`);
      for (const c of extras.chips) {
        push(c.ws === "nowrap", `${vp.key}/pending-trail: 标签「${c.text}」white-space=${c.ws}，会被挤压换行`);
        push(c.h <= 24, `${vp.key}/pending-trail: 标签「${c.text}」高 ${c.h}px（>24），疑似竖排单字`);
      }
    }
    // 历史表编号列必须可见（这一列就是审计反查入口）
    if (surf.name === "history") {
      push(extras.refVisible, `${vp.key}/history: 「编号」列被藏掉了（visible=${extras.refVisible} w=${extras.refWidth}）`);
      push(
        extras.refRight === null || extras.refRight <= extras.innerWidth + 1,
        `${vp.key}/history: 「编号」列超出视口右缘 right=${extras.refRight} 视口=${extras.innerWidth}`,
      );
    }

    // 375 查无页三件必须横向在视口内
    if (surf.name === "audit-missing") {
      for (const m of read.musts) {
        push(m.horizontallyInside, `${vp.key}/audit-missing: ${m.sel} 横向超出视口（${JSON.stringify(m.rect)}）`);
      }
    }

    images.push({
      file,
      viewport: vp.key,
      target: surf.target,
      surface: surf.name,
      label: surf.label,
      url,
      exists: read.targetCount > 0,
      textNonEmpty: read.targetTextLen > 0,
      docWidth: read.docWidth,
      bodyWidth: read.bodyWidth,
      innerWidth: read.innerWidth,
      tables: read.tables,
      scrollContainers: read.scrollers,
      scrollLeg,
      extras,
      musts: read.musts.map((m) => ({ sel: m.sel, count: m.count, textLen: m.textLen, horizontallyInside: m.horizontallyInside })),
      targetText: read.targetText,
    });
  }

  await ctx.close();
}

await browser.close();

const out = {
  ok: fails.length === 0,
  fails,
  at: new Date().toISOString(),
  base: BASE,
  approvalId: APPROVAL_ID,
  images,
};
writeFileSync(resolve(HERE, "readout-5-3-shots.json"), JSON.stringify(out, null, 2));
console.log(JSON.stringify({ ok: out.ok, fails, images: images.map((i) => ({ file: i.file, doc: `${i.docWidth}/${i.innerWidth}`, leg: i.scrollLeg ? `${i.scrollLeg.before}→${i.scrollLeg.after}` : null })) }, null, 2));
