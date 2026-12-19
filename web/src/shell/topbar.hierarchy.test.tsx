// @vitest-environment jsdom
// 覆盖规格 Scenario: 进入某员工的配置分区
// 覆盖规格 Scenario: 从分区点「数字员工」
// 覆盖规格 Scenario: 窄屏下的返回
// 覆盖规格 Scenario: 停留在模块列表页
// 覆盖规格 Scenario: 模块页只有一个返回钮
/**
 * 壳层层级专项（2026-12-01，总控逐条裁定）——面包屑两段可点 + 标题取页面本名 +
 * 返回钮放宽到模块页 + 表外页不再冒充标题。
 *
 * 钉住的四条裁定与它们的**可证伪**读法：
 *   1. 模块页/别名页/视图页：面包屑两段，第一段渲染成真 `<a href="/…">`（不是 `#`），
 *      去向我从路由元数据推导（同分组第一个可见 tab），代码里没有路径白名单；
 *   2. 顶栏 h1 与第二段都是这一页自己的名字：/metrics 必须是「运行分析」，
 *      不许再写「运营总览」（页内读数与顶栏自相矛盾是这次的原始缺陷）；
 *   3. 返回钮：模块页也给，去向 = 面包屑推导出的父层级；详情页仍回父列表；根页不给；
 *   4. `consoleSurface()` 返回 null 的表外页只说「此页无所属层级」，
 *      不再输出「数字员工控制台」这种假标题。
 * 断言一律走 must/mustText（取不到节点即抛，否定断言不空过）。
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { must, mustText } from "@/test/must";
import {
  CONSOLE_MODULES,
  CONSOLE_TABS,
  DEMO_ROUTE,
  ROUTE_TABLE,
  findRoute,
  hrefFor,
} from "./routes";
import {
  ConsoleTopBar,
  SHELL_TOPBAR_SLOT_ID,
  consoleSurface,
} from "./TopBar";

vi.mock("@/i18n/context", () => ({
  useI18n: () => ({
    locale: "zh",
    setLocale: () => {},
    t: { app: { nav: {}, webUi: "控制台" }, common: { expand: "展开", collapse: "折叠" } },
  }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let slot: HTMLDivElement;
let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  slot = document.createElement("div");
  slot.id = SHELL_TOPBAR_SLOT_ID;
  document.body.appendChild(slot);
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  slot.remove();
  host.remove();
});

/** 顶栏与地址探针同挂一个 router：返回钮落点要能直接读出来。 */
function renderTopBar(location: string): void {
  act(() => {
    root.render(
      <MemoryRouter initialEntries={[location]}>
        <Probe />
        <ConsoleTopBar collapsed={false} onToggleCollapse={() => {}} />
      </MemoryRouter>,
    );
  });
}

function Probe() {
  const { pathname, search } = useLocation();
  return <span data-testid="url-probe">{`${pathname}${search}`}</span>;
}

/** 面包屑逐段读数：文本 + 真链接的 href（非链接段为 null）。 */
function crumbs(): { text: string; href: string | null }[] {
  const nav = must(
    document.querySelector('[data-testid="shell-topbar-crumb"]'),
    "[data-testid='shell-topbar-crumb']",
  );
  return [...nav.querySelectorAll(":scope > span")].map((wrap) => {
    // 段内最后一个元素子节点才是标签本身（前面可能有 aria-hidden 的「›」分隔符）。
    const label = must(wrap.lastElementChild, "面包屑段标签节点");
    const href = label.tagName === "A" ? label.getAttribute("href") : null;
    return {
      text: must(label.textContent, "面包屑段文本").replace(/\s+/g, " ").trim(),
      href: href === "" ? null : href,
    };
  });
}

const topbarTitle = () => mustText("shell-topbar-title");
const hasBack = () => document.querySelector('[data-testid="shell-topbar-back"]') !== null;
/** 返回钮节点（取不到即抛，不空过）；点击结果由 url-probe 读。 */
function backButton(): HTMLButtonElement {
  return must(
    document.querySelector<HTMLButtonElement>(
      '[data-testid="shell-topbar-back"]',
    ),
    "[data-testid='shell-topbar-back']",
  );
}

/** 分组落地页：同分组第一个可见 tab 的地址（与实现同源，但按元数据算，不写路径串）。 */
function groupHomeOf(module: string): string {
  const group = must(
    CONSOLE_MODULES.find((m) => m.module === module),
    `模块 ${module} 的分组元数据`,
  ).group;
  const first = must(
    CONSOLE_TABS.find(
      (tab) =>
        tab.visible &&
        CONSOLE_MODULES.some((m) => m.module === tab.module && m.group === group),
    ),
    `分组 ${group} 的第一个可见 tab`,
  );
  return hrefFor(first);
}

describe("层级 · 模块页/别名页面包屑（/metrics 实测缺陷的回归钉）", () => {
  it("/metrics：只有分组一段（本页名归 h1），该段是可点的站内 href", () => {
    renderTopBar("/metrics");
    const segs = crumbs();
    expect(segs.map((s) => s.text)).toEqual(["运营"]);
    // 全应用内可点的真链接：必须是站内路径，不是 "#"、不是空。
    expect(segs[0].href, "第一段没有 href —— 面包屑又退回点不动的死文本").toBe("/overview");
    expect(segs[0].href).not.toBe("#");
    expect(segs[0].href?.startsWith("/"), "第一段 href 不是站内路径").toBe(true);
  });

  it("/metrics 顶栏标题取页面本名「运行分析」，不再拿分组名/模块名顶", () => {
    renderTopBar("/metrics");
    expect(topbarTitle()).toBe("运行分析");
    expect(topbarTitle()).not.toBe("运营总览");
    expect(topbarTitle()).not.toBe("运营");
  });

  it("/work?tab=runs：只有分组一段且它的 href 指向该分组第一个可见路由", () => {
    renderTopBar("/work?tab=runs");
    const segs = crumbs();
    expect(segs.map((s) => s.text)).toEqual(["运营"]);
    expect(segs[0].href).toBe(groupHomeOf("work"));
    // 指向的确实是一个可进入导航的路由（元数据反查，不比对硬编码字符串）。
    const hit = must(findRoute(must(segs[0].href, "第一段 href")), "第一段 href 的路由行");
    expect(hit.entry.visible).toBe(true);
    // 模块页现在也有返回钮，去向 = 第一段。
    expect(hasBack()).toBe(true);
    act(() => {
      backButton().click();
    });
    expect(mustText("url-probe")).toBe(must(segs[0].href, "第一段 href"));
  });

  it("PC-4b 项6：/work?tab=runs 顶栏标题出「运行记录」（壳层 tab 覆盖，routes.ts label 不动）", () => {
    renderTopBar("/work?tab=runs");
    expect(topbarTitle()).toBe("运行记录");
    // 账行 label 保持原值「运行」（routeContract 可见 label 唯一/同名同路由契约），
    // 覆盖只发生在顶栏标题这一层。
    const hit = must(findRoute("/work?tab=runs"), "runs 账行");
    expect(hit.entry.label).toBe("运行");
  });

  it("PC-4b 项6：/work（任务 tab）标题不受覆盖表影响", () => {
    renderTopBar("/work");
    expect(topbarTitle()).not.toBe("运行记录");
  });

  it("模块列表页 /employees：只有分组一段（运营），首段回分组首页，标题是本页名", () => {
    // 覆盖规格 Scenario: 停留在模块列表页
    renderTopBar("/employees");
    const segs = crumbs();
    expect(segs.map((s) => s.text)).toEqual(["运营"]);
    expect(segs[0].href).toBe("/overview");
    expect(topbarTitle()).toBe("数字员工");
  });
  it("模块列表页只有一个返回钮，去向为面包屑首段（模块页只有一个返回钮）", () => {
    // 覆盖规格 Scenario: 模块页只有一个返回钮
    renderTopBar("/employees");
    const backs = document.querySelectorAll('[data-testid="shell-topbar-back"]');
    expect(backs.length).toBe(1);
    const btn = must(backs[0] as HTMLElement | undefined, "返回控件");
    expect(btn.getAttribute("aria-label")).toContain("返回");
    act(() => {
      backButton().click();
    });
    expect(mustText("url-probe")).toBe("/overview");
  });
  it("旧行为反例：全表非详情路由都给出可点的祖先段，且面包屑不自指本页名", () => {
    // 判据来自 ROUTE_TABLE 自身（46 条非详情行）+ 演示行，不列路径白名单。
    const rows = [...ROUTE_TABLE.filter((e) => e.kind !== "detail-zone"), DEMO_ROUTE];
    const forms = rows.map((e) => {
      const [path = "", qs = ""] = hrefFor(e).split("?");
      return { location: hrefFor(e), path, search: qs === "" ? "" : `?${qs}`, home: groupHomeOf(e.module) };
    });
    expect(forms.length).toBeGreaterThanOrEqual(40);
    const offenders: string[] = [];
    const groupAsTitle: string[] = [];
    for (const form of forms) {
      const surface = consoleSurface(form.path, form.search);
      if (surface === null) {
        offenders.push(`${form.location} 整壳丢失（consoleSurface 返回 null）`);
        continue;
      }
      if (surface.trail.length === 0) {
        offenders.push(`${form.location} 面包屑没有任何祖先段`);
        continue;
      }
      // 2026-12-18 规则：本页名归 h1 独占，面包屑里再念一遍就是自指（Oracle B1/C9）。
      if (surface.trail.some((crumb) => crumb.label === surface.title)) {
        offenders.push(`${form.location} 面包屑自指本页名「${surface.title}」`);
      }
      const first = must(surface.trail[0], "面包屑第一段");
      // 分组落地页自己不链自己，其余页第一段必须给得出 href。
      if (form.location !== form.home && first.to === undefined) {
        offenders.push(`${form.location} 第一段无 href`);
      }
      if (first.to === "#") offenders.push(`${form.location} 第一段 href 是 '#'`);
      // 标题（= 唯一 h1）永不许是分组名。
      if (CONSOLE_MODULES.some((m) => m.group === surface.title)) {
        groupAsTitle.push(`${form.location} 标题是分组名「${surface.title}」`);
      }
    }
    expect(offenders, offenders.join(" / ")).toEqual([]);
    expect(groupAsTitle, groupAsTitle.join(" / ")).toEqual([]);
  });

  it("别名页 /audit：只有分组一段，标题取页面本名「审计事件」而不是模块名「系统设置」", () => {
    renderTopBar("/audit");
    const segs = crumbs();
    // wave-4A：系统页收进「管理设置」组，分组段随组名走；标题仍是页面本名。
    expect(segs.map((s) => s.text)).toEqual(["管理设置"]);
    // 分组段落到该组第一个模块的首页（/identity）；/system 仍是模块自身入口。
    expect(segs[0].href).toBe("/identity");
    expect(topbarTitle()).toBe("审计事件");
  });

  it("演示页 /demo/overview：只有分组一段，标题取行自己的名字「总览（示例租户）」", () => {
    renderTopBar("/demo/overview");
    const segs = crumbs();
    expect(segs.map((s) => s.text)).toEqual(["运营"]);
    expect(segs[0].href).toBe("/overview");
    expect(topbarTitle()).toBe("总览（示例租户）");
  });
});

describe("层级 · 详情页与根页", () => {
  const detail = "/employees/emp_217A91BA995044DFBB3E2E940B";

  it("详情页仍有返回钮，点它落到父列表 /employees", () => {
    renderTopBar(detail);
    expect(hasBack(), "详情页丢了返回钮").toBe(true);
    const segs = crumbs();
    expect(segs.map((s) => s.text)).toEqual(["运营", "数字员工"]);
    expect(segs[1].href).toBe("/employees");
    act(() => {
      backButton().click();
    });
    expect(mustText("url-probe")).toBe("/employees");
  });

  it("分区页返回钮回该员工工作台，面包屑三段不变", () => {
    renderTopBar(`${detail}/config`);
    expect(crumbs().map((s) => s.text)).toEqual(["运营", "数字员工", "员工详情"]);
    expect(topbarTitle()).toBe("配置");
    act(() => {
      backButton().click();
    });
    expect(mustText("url-probe")).toBe(detail);
  });

  it("从分区点「数字员工」：第二段是真链接，点它到员工列表", async () => {
    renderTopBar(`${detail}/config`);
    const segs = crumbs();
    expect(segs.map((s) => s.text)).toEqual(["运营", "数字员工", "员工详情"]);
    expect(segs[1].href).toBe("/employees");
    const link = must(
      document.querySelectorAll<HTMLAnchorElement>('[data-testid="shell-topbar-crumb"] a')[1],
      "面包屑第二段链接",
    );
    await act(async () => {
      link.click();
    });
    expect(mustText("url-probe")).toBe("/employees");
  });

  it("窄屏 375：详情页返回控件仍渲染且可点（没有按宽度门控）", () => {
    // jsdom 不做布局，CSS 可见性无法计算；这里钉的是「控件不随视口宽度被条件渲染」，
    // 375 下仍要存在、仍要能导航。
    const prev = window.innerWidth;
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 375 });
    try {
      renderTopBar(detail);
      expect(hasBack()).toBe(true);
      act(() => {
        backButton().click();
      });
      expect(mustText("url-probe")).toBe("/employees");
    } finally {
      Object.defineProperty(window, "innerWidth", { configurable: true, value: prev });
    }
  });

  it("根页 / 不给返回钮，也不输出「数字员工控制台」假标题", () => {
    renderTopBar("/");
    expect(hasBack()).toBe(false);
    expect(document.body.textContent).not.toContain("数字员工控制台");
    expect(mustText("shell-topbar-crumb")).toBe("此页无所属层级");
  });

  it("表外的上游页（/files）只说没有层级，标题仍走解析器", () => {
    renderTopBar("/files");
    expect(hasBack()).toBe(false);
    expect(mustText("shell-topbar-crumb")).toBe("此页无所属层级");
    expect(topbarTitle()).not.toBe("此页无所属层级");
  });
});

/**
 * Oracle P1-04（2026-12-16，375 实机：返回箭头被 App 固定菜单头盖住上半）的行为腿。
 * jsdom 不做布局，盖住/命中盒尺寸量不出来；这里钉的是「控件形制」里可判的三条：
 * 返回钮必须是真实启用的按钮、带冻结无障碍名、图标作为子节点挂在命中盒内、
 * 且 DOM 序在面包屑之前（窄屏折叠钮 display:none 后它就是栏内首个控件）。
 * 几何读数（命中盒 ≥32、图标 16px、窄屏不被盖）由人工 Playwright 腿与
 * console-chrome 的令牌闸兜，不在这条腿里假装可测。
 */
describe("层级 · 返回钮控件形制（P1-04）", () => {
  it("返回钮是真实启用按钮：tag、无障碍名、未禁用、图标在命中盒内", () => {
    renderTopBar("/employees");
    const btn = backButton();
    expect(btn.tagName).toBe("BUTTON");
    expect(btn.disabled, "返回钮被禁用 = 命中目标失效").toBe(false);
    expect(btn.getAttribute("aria-label")).toBe("返回上一级");
    expect(btn.querySelector("svg"), "图标没有挂在按钮内").not.toBeNull();
  });

  it("返回钮 DOM 序先于面包屑：窄屏下它是栏内首个可见控件", () => {
    renderTopBar("/employees");
    const btn = backButton();
    const crumb = must(
      document.querySelector('[data-testid="shell-topbar-crumb"]'),
      "面包屑节点",
    );
    expect(
      btn.compareDocumentPosition(crumb) & Node.DOCUMENT_POSITION_FOLLOWING,
      "返回钮不在面包屑之前",
    ).toBeTruthy();
  });
});
