/* ------------------------------------------------------------------ *
 * Console top bar — UI-DIRECTION-20261123-v2 §3 + UI-FOUNDATION-CONTRACT
 * clause 6 (`single-h1-in-topbar`).
 *
 * One 56px row carrying, in DOM order: the sidebar collapse control, an
 * optional back arrow (every page that has a parent level, module pages included),
 * a 12px clickable breadcrumb, and the page's single <h1>. Nothing else. The
 * right-hand global tools (language / theme / identity) still live in the sidebar
 * footer — those are upstream files outside this lane's write scope, so the right
 * side is deliberately empty rather than holding a look-alike dead control.
 *
 * 2026-11-26 — 面包屑改造（用户实机投诉：「进了员工详情不知道怎么返回，路径也不清晰」）：
 *   · 旧实现把面包屑写死成 `${group} · 控制台`，与真实路径无关，详情页也照旧；
 *   · 现在 `consoleSurface()` 返回 `{trail, title, backTo}`。
 *
 * 2026-12-01 — 层级专项（总控实测：63 条路径 + 13 条深链，带链接的面包屑 0 条、
 * 非详情路径带返回箭头 0 条，且 /metrics 顶栏写「运营总览」而页内写「运行分析」）：
 *     模块页 / 别名页 / 视图页 → 运营 › 运行分析   （两段，第一段可点，返回钮也给）
 *     员工详情工作台           → 运营 › 数字员工   （返回钮回父列表 /employees）
 *     员工详情分区             → 运营 › 数字员工 › 员工详情
 *   分组段的去向不再写死：由 routes.ts `groupHomeHref()` 从「同分组第一个可见 tab」
 *   推导；表外的 off-shell 页只说一句「此页无所属层级」，不再冒充标题。
 *
 * Why a portal: the acceptance gate reads an h1's surface as
 *   inTopbar  = closest("header,[data-testid*='topbar'],[data-testid*='-head']")
 *   inContent = closest("[data-testid*='grid'],main,.duty-grid")
 * and passes only when there is exactly one h1, it sits in the top bar, and no
 * h1 is inside `main`. The routed body renders inside PageHeaderProvider's
 * <main>, and that provider is not this lane's file, so the bar cannot be
 * composed as a child of it. The portal moves the *DOM* into
 * `#shell-topbar-slot` — a direct child of the main column and a sibling of the
 * provider root — while the *React tree* stays where App mounted it, so the bar
 * still reads the router location and the i18n dictionary through normal
 * context. Without the portal the bar would either land inside <main> (clause 6
 * fails by duplicate) or require editing a file this lane does not own.
 *
 * The row height is the frozen skeleton geometry mirrored in shell-layout.ts
 * (TOPBAR_ROW_PX = 56). It is written as a px utility class rather than an
 * inline style attribute, because the direction bans inline sizing and Tailwind's
 * scanner cannot see a TS constant interpolated into a class. No CSS custom
 * property is minted here (the token freeze at 2026-11-23T20:57+08:00 puts any
 * new name behind L0).
 * ------------------------------------------------------------------ */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router";
import { ArrowLeft, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Button } from "@nous-research/ui/ui/components/button";

import { useI18n } from "@/i18n/context";
import { residualTitle, resolvePageTitle } from "@/lib/resolve-page-title";
import {
  CONSOLE_MODULES,
  ZONE_ALIAS,
  ZONE_TITLE,
  ZONES,
  findRoute,
  groupHomeHref,
  type ConsoleModule,
  type ConsoleModuleMeta,
  type DetailZone,
} from "./routes";
import "./console-chrome.css";

/** Mount point rendered by App.tsx in the main column, outside <main>. */
export const SHELL_TOPBAR_SLOT_ID = "shell-topbar-slot";

interface ConsoleTopBarProps {
  /** Sidebar collapse state, owned by App.tsx and persisted via shell-layout. */
  collapsed: boolean;
  onToggleCollapse: () => void;
}

/** One breadcrumb segment. `to` present ⇒ rendered as a link; absent ⇒ plain text. */
type Crumb = { label: string; to?: string };

/** 顶栏为一页给出的层级：可点面包屑 + 唯一 h1 的标题 + 返回钮目标。 */
export interface ConsoleSurface {
  trail: Crumb[];
  title: string;
  /** 返回钮的去向（站内地址）；null = 这一页没有可去的上一层（根页 / 分组落地页）。 */
  backTo: string | null;
}

/* Console routes own their title vocabulary. The shell's route table names every
 * module with a Chinese label, and that label is what the single <h1> must show.
 * The upstream resolver used to be the only source here rendered an English word
 * on the dev face: for /overview it misses the nav registry and falls through to
 * a pathname-derived string, so the shell table wins first and the resolver is
 * only consulted off-shell.
 *
 * 层级形制（2026-12-01 壳层层级专项，总控实测后逐条裁定的方案，不是重新调研）：
 *   · 模块页 / 别名页 / 视图页 —— 两段「分组 › 这一页」，第一段**可点**，去向我从
 *     路由元数据推导（同分组第一个可见 tab，见 routes.ts `groupHomeHref`），推导
 *     不出才退回 /overview；没有路径白名单，`pathname === '/metrics'` 这类硬编码
 *     在这条链路上不存在；
 *   · 标题取这一页自己的名字（App 直挂页取 resolve-page-title 的 residual 账），
 *     永不拿分组名顶——「顶栏写运营总览、页内写运行分析」的自相矛盾就是这条修掉的；
 *   · 返回钮 —— 所有非根页都给（含模块页），去向 = 面包屑推导出的父层级地址；
 *     详情页仍回它的父列表 / 父工作台；根页与分组落地页自己不给（无处可回）；
 *   · 详情页的层级是真实路径，不是猜的：`findRoute` 已经解出 `zone` 与
 *     `params.employeeId`，这里只把它们拼成「分组 › 数字员工 › 员工详情」。 */

/** 这一页自己的名字：App 直挂页与演示页取自己的账（与页内读数同值），其余取模块名。
 * 分组名（「运营」「治理」…）永远不当页面名。 */
function pageOwnName(
  entry: { label: string; demo?: boolean },
  meta: ConsoleModuleMeta,
  pathname: string,
): string {
  const own = residualTitle(pathname);
  if (own !== null) return own;
  return entry.demo === true ? entry.label : meta.label;
}

/** PC-4b 项6：壳层 tab 标题覆盖表（`path:tabId` → 本页真名）。routes.ts 的
 * label 保持账上原值——「运行记录」已被 /operations 的账行占用（routeContract：
 * 可见 label 唯一/同名同路由），:179 的 label「运行」不能改；顶栏 h1 按
 * (path, tab) 出真名：/work?tab=runs → 「运行记录」（与其 dataSource 措辞同源）。
 * 本表只影响顶栏标题，不动面包屑/返回钮/导航计数，也不改路由表。 */
const TAB_PAGE_TITLES: Readonly<Record<string, string>> = {
  "/work:runs": "运行记录",
};

/** 分组段的可点目标（推导自路由表）。目标等于当前地址时不给链接：不链自己。 */
function groupCrumb(module: ConsoleModule, meta: ConsoleModuleMeta, current: string): Crumb {
  const home = groupHomeHref(module);
  return { label: meta.group, to: home === current ? undefined : home };
}

/** 收尾：返回钮去向 = 层级里最深的一段可点祖先。
 * 模块页 → 第一段（分组落地页）；裸详情 → 数字员工列表；分区 → 该员工工作台。 */
function withBack(trail: Crumb[], title: string, current: string): ConsoleSurface {
  let backTo: string | null = null;
  for (let index = trail.length - 1; index >= 0; index -= 1) {
    const to = trail[index]?.to;
    if (to !== undefined && to !== "" && to !== current) {
      backTo = to;
      break;
    }
  }
  return { trail, title, backTo };
}

export function consoleSurface(
  pathname: string,
  search: string,
): ConsoleSurface | null {
  // 面包屑与返回钮比的是「浏览器地址」形制（path + 原样查询串），与 Link 的 to 同源。
  const current = `${pathname.replace(/\/+$/, "") || "/"}${search}`;
  const hit = findRoute(pathname + search);
  // 非法/未知的 `?zone=` 会让 findRoute 整体查不到（它不是路由表里的值），若直接
  // 返回 null，顶栏就掉到 off-shell 的标题解析器，详情页会突然显示「概览」这类
  // 无主标题。员工详情只要路径形制成立，就按工作台层级兜住（行为用例钉住）。
  if (hit === null) {
    const loose = /^\/employees\/([^/?#]+)/.exec(pathname);
    const employeesMeta = CONSOLE_MODULES.find((m) => m.module === "employees");
    if (loose === null || employeesMeta === undefined) return null;
    return withBack(
      [
        groupCrumb("employees", employeesMeta, current),
        { label: employeesMeta.label, to: "/employees" },
      ],
      "员工详情",
      current,
    );
  }
  const meta = CONSOLE_MODULES.find((m) => m.module === hit.entry.module);
  if (meta === undefined) return null;

  // 模块列表页 / 模块 tab 页 / 别名页 / 视图页：面包屑只放分组一段（可点）。
  // 本页名归 h1 独占——末段与 h1 同字即「自指面包屑」，2026-12-18 裁定全站去重，
  // 不只 /overview：每个模块落地页都会把页面名念两遍（Oracle B1/C9）。
  if (hit.entry.kind !== "detail-zone") {
    // PC-4b 项6：tab 级标题覆盖优先于模块名（见 TAB_PAGE_TITLES）。
    const tabName = TAB_PAGE_TITLES[`${hit.entry.path}:${hit.entry.tabId}`];
    const name = tabName ?? pageOwnName(hit.entry, meta, pathname);
    return withBack([groupCrumb(hit.entry.module, meta, current)], name, current);
  }

  const employeeId = hit.params.employeeId ?? "";
  // 分区可能写在路径段（/employees/:id/config），也可能写在查询串（?zone=config）。
  // 查询串形制是分区条自己生成的链接，而 `findRoute` 的路径匹配会先命中工作台那行，
  // 于是 entry.zone 恒为 workbench —— 这里必须自己读一次 query，否则点「配置」
  // 顶栏仍显示「员工详情」（2026-11-26 全局审查发现，29 条路由里唯一一处不一致）。
  const queryZone = new URLSearchParams(search).get("zone") ?? "";
  const aliased = ZONE_ALIAS[queryZone] ?? queryZone;
  const zone = (ZONES as readonly string[]).includes(aliased)
    ? (aliased as DetailZone)
    : ((hit.entry.zone ?? "workbench") as DetailZone);
  const employeesCrumb: Crumb = { label: meta.label, to: "/employees" };

  // 裸详情（工作台）：末段就是父列表（可点），返回钮也回它。
  if (zone === "workbench" || employeeId === "") {
    return withBack(
      [groupCrumb(hit.entry.module, meta, current), employeesCrumb],
      employeeId === "" ? meta.label : "员工详情",
      current,
    );
  }

  return withBack(
    [
      groupCrumb(hit.entry.module, meta, current),
      employeesCrumb,
      { label: "员工详情", to: `/employees/${encodeURIComponent(employeeId)}` },
    ],
    ZONE_TITLE[zone] ?? "员工详情",
    current,
  );
}

export function ConsoleTopBar({ collapsed, onToggleCollapse }: ConsoleTopBarProps) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { t } = useI18n();
  const [slot, setSlot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setSlot(document.getElementById(SHELL_TOPBAR_SLOT_ID));
  }, []);

  if (slot === null) return null;

  const surface = consoleSurface(pathname, search);
  // Off-shell routes fall back to the shared resolver, which owns builtin nav
  // labels and residual zh titles. Plugin tabs are not passed down here: an
  // empty list means a plugin route shows the resolver's pathname-derived title
  // rather than a guessed one, and the upstream header still shows its own title
  // on those routes.
  const title = surface !== null ? surface.title : resolvePageTitle(pathname, t, []);
  // 返回钮（2026-12-01 放宽）：只要这一页有可去的上一层就给——含模块页，不再只给
  // 详情页。去向 = 面包屑推导出的父层级地址（backTo），不是 history.back：点它
  // 的结果可断言，也不受用户从哪儿进来影响。根页 / 分组落地页（backTo 为 null）不给。
  const backTo = surface?.backTo ?? null;

  // 返回钮与图标按钮的几何（Oracle P1-04，2026-12-16 实机 375 档）：
  //   · DS Button 的 size="icon" 自带 `p-2 aspect-square [&>svg]:size-3.5`，
  //     盒落在 28px（< 32px 命中下限），且 variant 的 `[&>svg]:size-3.5`
  //     （0,1,1）压过 svg 自带的 h-4 w-4（0,1,0）⇒ 图标被缩到 13px。
  //     故命中盒与图标尺寸都在消费侧用 px 工具类钉死：移动 40 / 桌面 32，
  //     图标 16px 居中（important 后缀压过 variant，shrink-0 block 防压扁）。
  //   · 窄屏顶栏下移 mt-[24px]：App.tsx 的 lg:hidden 固定菜单头实测高
  //     （~77.5px @15px 根字号）超出它自己的 h-14 让位 spacer（52.5px），
  //     不透明底+ z-40 会盖住本栏头 ~25px，返回箭头正落在被盖带里。
  //     24px 恰为超出量（固定 Menu glyph 尺寸驱动，跨根字号恒稳）；
  //     桌面该固定头 display:none，lg:mt-0 收回，冻结的 56px 行高不动。
  //   · 2026-12-16（375 touch/a11y 专项）：折叠钮桌面档 32→36（≥36 命中地板；
  //     该钮 lg:hidden，窄屏档由抽屉关闭钮承担，后者在 console-nav.css 抬到
  //     40px）。56px 行高与侧栏 208px 密度均不动。
  return createPortal(
    <header
      data-testid="shell-topbar"
      className="console-topbar z-1 mt-[24px] lg:mt-0 flex h-[56px] shrink-0 items-center gap-3 border-b bg-background-base px-6"
    >
      <Button
        ghost
        size="icon"
        onClick={onToggleCollapse}
        data-testid="shell-sidebar-collapse"
        aria-label={collapsed ? t.common.expand : t.common.collapse}
        className="hidden lg:flex lg:h-[36px] lg:w-[36px] text-text-secondary hover:text-midground"
      >
        {collapsed ? (
          <PanelLeftOpen className="h-[16px]! w-[16px]! shrink-0 block" />
        ) : (
          <PanelLeftClose className="h-[16px]! w-[16px]! shrink-0 block" />
        )}
      </Button>

      {backTo !== null ? (
        <Button
          ghost
          size="icon"
          onClick={() => navigate(backTo)}
          data-testid="shell-topbar-back"
          aria-label="返回上一级"
          className="h-[40px] w-[40px] lg:h-[32px] lg:w-[32px] text-text-secondary hover:text-midground"
        >
          <ArrowLeft className="h-[16px]! w-[16px]! shrink-0 block" />
        </Button>
      ) : null}

      <div className="flex min-w-0 flex-col justify-center">
        <nav
          aria-label="面包屑"
          data-testid="shell-topbar-crumb"
          className="console-note flex min-w-0 items-center gap-1 truncate text-[length:var(--font-size-ls-1)] leading-[var(--line-height-ls-2)]"
        >
          {surface === null ? (
            // 这一页不在壳层路由表里（上游原生页、插件页、根页）：如实说「没有层级」，
            // 不再吐「数字员工控制台」那种冒充标题的死文本（2026-12-01 裁定第 4 条）。
            // 标题仍由 resolvePageTitle 出，与这一段无关。
            <span className="truncate" data-testid="shell-topbar-crumb-none">
              此页无所属层级
            </span>
          ) : (
            surface.trail.map((crumb, index) => (
              <span
                key={`${crumb.label}-${index}`}
                className="flex min-w-0 items-center gap-1"
              >
                {index > 0 ? <span aria-hidden="true">›</span> : null}
                {crumb.to !== undefined ? (
                  <Link to={crumb.to} className="truncate hover:text-midground">
                    {crumb.label}
                  </Link>
                ) : (
                  <span className="truncate">{crumb.label}</span>
                )}
              </span>
            ))
          )}
        </nav>
        <h1
          data-testid="shell-topbar-title"
          className="truncate text-[length:var(--font-size-ls-5)] leading-[var(--line-height-ls-1)] font-medium text-midground"
        >
          {title}
        </h1>
      </div>
    </header>,
    slot,
  );
}
