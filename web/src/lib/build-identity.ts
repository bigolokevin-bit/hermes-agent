/**
 * 构建标识：唯一来源。
 *
 * 值由 `vite.config.ts` 在构建期注入（短提交号 + 构建时间 + 运行代码引用），
 * 页脚、版本页「关于」与三处原「发布管线」占位都读这一份，不允许各写一份。
 * 未注入（如本地 `vite dev` 或注入失败）时整组为 null，调用方统一显示
 * 「未注入构建标识」——空白或编造的提交号都不允许。
 */

export const MISSING_BUILD_LABEL = "未注入构建标识";

export type BuildEnv = {
  VITE_BUILD_IDENTITY?: string;
  VITE_BUILD_REF?: string;
  VITE_BUILD_COMMIT?: string;
  VITE_BUILD_TIME?: string;
};

export interface BuildIdentity {
  /** 构建号（当前实现与提交号同值，保留独立字段供发布管线扩展）。 */
  identity: string | null;
  /** 运行代码引用（分支名或 detached 说明）。 */
  ref: string | null;
  /** 8 位短提交号，可直接与 `git rev-parse --short HEAD` 的前 8 位对照。 */
  commit: string | null;
  /** 构建时间，北京时间「YYYY-MM-DD HH:mm」。 */
  builtAt: string | null;
  /** 提交号与构建时间都在才算注入成功——二者缺一不可。 */
  injected: boolean;
  /** 一行读数：`<短提交号> · <构建时间>` 或 `未注入构建标识`。 */
  label: string;
}

function nonEmpty(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function formatBeijingMinute(value: string | null): string | null {
  if (!value) return null;
  const numeric = /^\d+$/.test(value) ? Number(value) : Number.NaN;
  const date = Number.isFinite(numeric) ? new Date(numeric) : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(date).replace(",", "");
}

export function readBuildIdentity(env: BuildEnv): BuildIdentity {
  const identity = nonEmpty(env.VITE_BUILD_IDENTITY);
  const ref = nonEmpty(env.VITE_BUILD_REF);
  const commitRaw = nonEmpty(env.VITE_BUILD_COMMIT);
  const commit = commitRaw ? commitRaw.slice(0, 8) : null;
  const builtAt = formatBeijingMinute(nonEmpty(env.VITE_BUILD_TIME));
  const injected = commit !== null && builtAt !== null;
  return {
    identity,
    ref,
    commit,
    builtAt,
    injected,
    label: injected ? `${commit} · ${builtAt}` : MISSING_BUILD_LABEL,
  };
}

/** 页面调用点统一从 `import.meta.env` 取同一份注入值。 */
export function currentBuildIdentity(): BuildIdentity {
  return readBuildIdentity(import.meta.env as unknown as BuildEnv);
}
