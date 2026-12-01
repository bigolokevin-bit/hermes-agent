import { useMemo, useState, type ReactNode } from "react";
import { useLocation } from "react-router";
import { PageHeaderContext } from "./page-header-context";
import { SessionExpiredBanner } from "@/shell/SessionExpiredBanner";
import { isConsoleOffshellPage, isConsoleShellPath, resolvePageTitle } from "@/lib/resolve-page-title";
import { cn } from "@/lib/utils";
import { useI18n } from "@/i18n";

export function PageHeaderProvider({
  children,
  pluginTabs,
}: {
  children: ReactNode;
  pluginTabs: { path: string; label: string }[];
}) {
  const { pathname } = useLocation();
  const { t } = useI18n();
  const [titleOverride, setTitleOverride] = useState<string | null>(null);
  const [afterTitle, setAfterTitle] = useState<ReactNode>(null);
  const [end, setEnd] = useState<ReactNode>(null);

  // Reset before the new route commits: parent layout effects run after child
  // effects, so clearing there would erase the new page's header actions.
  const [previousPathname, setPreviousPathname] = useState(pathname);
  if (pathname !== previousPathname) {
    setPreviousPathname(pathname);
    setTitleOverride(null);
    setAfterTitle(null);
    setEnd(null);
  }

  const defaultTitle = useMemo(
    () => resolvePageTitle(pathname, t, pluginTabs),
    [pathname, t, pluginTabs],
  );
  const displayTitle = titleOverride ?? defaultTitle;

  const isChatRoute = pathname === "/chat" || pathname === "/chat/";
  /** Env jump-nav is wide — stack below title on small screens so KEYS stays readable. */
  const isEnvRoute =
    pathname === "/env" || pathname.startsWith("/env/");
  /** Design lane ③ + 2026-12-01 双 h1 修复。判据是「顶栏有没有出这一页的标题」：
   * 路由表命中的行（tab/detail-zone/view/compat-tab，以及补上的 compat-module）
   * 由 TopBar 用表内 label 出标题；账上的外壳页（/runs、/tasks/<id>、/collab、
   * 占位页、/chat）由 TopBar 的 off-shell 兜底分支出标题。两种情形页头都不得
   * 再渲染第二枚 h1。上游原生页（files/logs/…）与插件 tab 页的标题权仍在
   * 上游页头，照旧渲染；页面自己 setTitle 的仍以页面为准。 */
  const hideTitle = useMemo(
    () =>
      (isConsoleShellPath(pathname) || isConsoleOffshellPage(pathname)) &&
      titleOverride === null,
    [pathname, titleOverride],
  );

  const value = useMemo(
    () => ({
      setAfterTitle,
      setEnd,
      setTitle: setTitleOverride,
    }),
    [],
  );

  // 2026-11-24（用户实机投诉「多余的这一格」）：console 外壳页的标题与面包屑已由
  // shell/console.tsx 出，这里 hideTitle=true；若页面又没有 setAfterTitle/setEnd，
  // 整条 header 就是一个空的 53px 描边带 —— 直接不渲染，避免空框占位。
  const headerEmpty = hideTitle && afterTitle === null && end === null;

  return (
    <PageHeaderContext.Provider value={value}>
      <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col overflow-hidden">
        {headerEmpty ? null : (
        <header
          className={cn(
            "z-1 w-full shrink-0",
            "box-border border-b border-current/20",
            "bg-background-base",
            // Mobile stacks title + toolbar — fixed h-14 clips content; desktop stays one row.
            "min-h-0 overflow-x-hidden overflow-y-visible py-3 sm:h-14 sm:min-h-[3.5rem] sm:overflow-hidden sm:py-0",
          )}
          role="banner"
        >
          <div
            className={cn(
              "flex w-full min-w-0 flex-1 gap-3 px-3 sm:h-full sm:gap-3 sm:px-6",
              isChatRoute
                ? "flex-row items-center"
                : "flex-col justify-center sm:flex-row sm:items-center",
            )}
          >
            <div
              className={cn(
                "flex min-w-0 flex-1 gap-2 sm:gap-3",
                afterTitle && isEnvRoute
                  ? "flex-col items-start sm:flex-row sm:items-center"
                  : afterTitle
                    ? "flex-row flex-wrap items-center"
                    : "flex-row items-center",
              )}
            >
              {hideTitle ? null : (
                <h1
                  className={cn(
                    "font-expanded min-w-0 text-sm font-bold tracking-[0.08em] text-midground",
                    afterTitle && isEnvRoute
                      ? "max-w-full sm:min-w-0 sm:shrink sm:truncate"
                      : afterTitle
                        ? "shrink truncate"
                        : "truncate",
                  )}
                >
                  {displayTitle}
                </h1>
              )}
              {afterTitle ? (
                <div
                  className={cn(
                    "min-w-0 scrollbar-none",
                    isEnvRoute
                      ? "w-full overflow-x-auto sm:flex-1 sm:overflow-x-auto"
                      : "shrink-0 overflow-visible",
                  )}
                >
                  {afterTitle}
                </div>
              ) : null}
            </div>

            {end ? (
              <div
                className={cn(
                  "flex min-w-0 sm:max-w-md sm:flex-1",
                  isChatRoute
                    ? "w-auto shrink-0 justify-end"
                    : "w-full justify-start sm:justify-end",
                )}
              >
                {end}
              </div>
            ) : null}
          </div>
        </header>
        )}

        {/* Design lane ①: the one session-expiry notice for every page under this
            header. It hangs here (not in App.tsx, whose route registry this lane
            must not touch) so it sits above the content column on every surface. */}
        <SessionExpiredBanner />

        <main
          className={cn(
            "min-h-0 w-full min-w-0 flex-1 flex flex-col",
            // Bottom inset for scrolled pages lives on the route outlet wrapper in
            // `App.tsx` (`w-full min-w-0`) so it pads scrollable content, not flex chrome.
            isChatRoute
              ? "overflow-hidden"
              : "overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable]",
          )}
        >
          {children}
        </main>
      </div>
    </PageHeaderContext.Provider>
  );
}
