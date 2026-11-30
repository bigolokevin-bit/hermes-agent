import packageJson from "../../../package.json";
import {
  formatBeijingMinute,
  readBuildIdentity,
  type BuildEnv,
} from "../../lib/build-identity";

export type { BuildEnv };
export { formatBeijingMinute };

export type BuildRow = { label: string; value: string | null; reason: string | null; title?: string };
export type DependencyRow = { name: string; version: string | null; reason: string | null };

export function readBuildRows(env: BuildEnv): BuildRow[] {
  const reason = "构建时没有写入这项信息；请让发布流程补齐构建标识";
  // 同一份注入值的单一来源：lib/build-identity 也供页脚与「关于」使用。
  const build = readBuildIdentity(env);
  const commitRaw = build.commit;
  const commitFull = (env.VITE_BUILD_COMMIT ?? "").trim() || null;
  return [
    { label: "构建号", value: build.identity, reason: build.identity ? null : reason, title: build.identity ?? undefined },
    { label: "运行代码", value: build.ref, reason: build.ref ? null : reason, title: build.ref ?? undefined },
    { label: "提交号", value: commitRaw, reason: commitRaw ? null : reason, title: commitFull ?? undefined },
    { label: "构建时间", value: build.builtAt, reason: build.builtAt ? null : reason, title: build.builtAt ?? undefined },
  ];
}

const DEPENDENCIES = ["react", "vite", "typescript", "@nous-research/ui", "vitest"] as const;
const packageRecord = packageJson as {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

export function readDependencyRows(): DependencyRow[] {
  return DEPENDENCIES.map((name) => {
    const version = packageRecord.dependencies?.[name] ?? packageRecord.devDependencies?.[name] ?? null;
    return {
      name,
      version,
      reason: version ? null : "构建配置未开放包清单读取",
    };
  });
}
