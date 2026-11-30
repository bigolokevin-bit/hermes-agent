/**
 * 页脚构建标识：与版本页「关于」、三处原「发布管线」占位同源
 * （`lib/build-identity` → 构建期注入）。未注入时显式写「未注入构建标识」，
 * 不显示空白或编造的提交号。
 */
import { currentBuildIdentity, MISSING_BUILD_LABEL } from "@/lib/build-identity";
import { cn } from "@/lib/utils";

export function BuildIdentityFooter({ className }: { className?: string }) {
  const build = currentBuildIdentity();
  return (
    <footer
      className={cn(
        "flex shrink-0 flex-wrap items-center gap-x-2 gap-y-0.5",
        "border-t border-current/10 px-3 py-1.5 sm:px-6",
        "font-mono-ui text-xs leading-tight tabular-nums text-text-tertiary",
        className,
      )}
      data-testid="build-identity-footer"
      data-build-commit={build.commit ?? undefined}
      data-build-time={build.builtAt ?? undefined}
      data-build-injected={build.injected ? "true" : "false"}
      title={build.injected ? `提交号 ${build.commit} · 构建时间 ${build.builtAt}` : MISSING_BUILD_LABEL}
    >
      <span>构建</span>
      <span data-testid="build-identity-footer-label">{build.label}</span>
    </footer>
  );
}
