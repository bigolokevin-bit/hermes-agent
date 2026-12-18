/**
 * 状态标签（wave-4B，Oracle §3）：能力状态与业务数据状态分开。
 *
 * - CapabilityChip：这块能力「验证到哪一步」——真实 / 部分 / 未接 / 示例，
 *   外加「尚未确认」兜底。它描述证据强度，不描述这次业务执行成没成。
 * - DataStateLine：这次读数为什么没有数——已确认没有（窗口内）/ 筛空 / 无权 /
 *   读失败 / 未接。调用方只在对应分支渲染，永不把失败写成 0。
 */
import type { ReactNode } from "react";

export type CapabilityStatus = "real" | "partial" | "not_wired" | "sample" | "unconfirmed";

const CAP_LABEL: Record<CapabilityStatus, string> = {
  real: "真实",
  partial: "部分",
  not_wired: "未接",
  sample: "示例",
  unconfirmed: "尚未确认",
};

export function CapabilityChip({
  status,
  detail,
  testid = "cap-chip",
}: {
  status: CapabilityStatus;
  detail?: string;
  testid?: string;
}): ReactNode {
  const label = CAP_LABEL[status];
  const text = detail ? `${label} · ${detail}` : label;
  return (
    <span
      className="inline-flex items-center rounded border border-[var(--color-border-subtle-ls)] px-2 py-0.5 text-xs text-[var(--color-text-muted-ls)]"
      data-testid={testid}
      data-status={status}
      title={text}
    >
      {text}
    </span>
  );
}

export type DataStateKind = "empty_true" | "filtered_empty" | "forbidden" | "read_failed" | "not_wired";

const DATA_PREFIX: Record<DataStateKind, string> = {
  empty_true: "已确认没有",
  filtered_empty: "筛空",
  forbidden: "无权",
  read_failed: "读失败",
  not_wired: "未接",
};

/**
 * 一行业务数据状态说明。`detail` 必须写清窗口/来源/断点；不传就只给标签。
 * 读失败与未接分支调用方要另外给重试或诊断号，这里只负责不把它写成 0。
 */
export function DataStateLine({
  kind,
  detail,
  testid = "data-state",
}: {
  kind: DataStateKind;
  detail?: string;
  testid?: string;
}): ReactNode {
  return (
    <p className="text-xs text-[var(--color-text-muted-ls)]" data-testid={testid} data-state={kind}>
      {DATA_PREFIX[kind]}
      {detail ? `：${detail}` : ""}
    </p>
  );
}

/**
 * 一次读数的状态标签（wave-4F）：把「这块数据现在处在哪一态」收成一句话，
 * 各页只把自己的读口状态映射到 ReadPhase，不另造说法。
 * - ready → 能力标签「真实」（读数拿到了，来源写在 detail）
 * - loading → 不渲染（还没结果，不冒充）
 * - empty → 「已确认没有」+ 窗口/来源
 * - error → 「读失败」+ 断点（重试/诊断号由调用方另给）
 * - denied → 「无权」
 * - missing → 能力标签「未接」
 */
export type ReadPhase = "loading" | "ready" | "empty" | "error" | "denied" | "missing";

export function ReadStateChip({
  label,
  phase,
  detail,
  testid = "read-state",
}: {
  label: string;
  phase: ReadPhase;
  detail?: string;
  testid?: string;
}): ReactNode {
  if (phase === "loading") return null;
  if (phase === "ready") return <CapabilityChip status="real" detail={label} testid={testid} />;
  if (phase === "missing") return <CapabilityChip status="not_wired" detail={label} testid={testid} />;
  const kind: DataStateKind = phase === "empty" ? "empty_true" : phase === "denied" ? "forbidden" : "read_failed";
  return <DataStateLine kind={kind} detail={detail ?? label} testid={testid} />;
}

/** 一组读口的状态横排：每项一枚 ReadStateChip，读不到时不画占位条。 */
export function SourceStates({
  items,
  testid = "source-states",
}: {
  items: { key: string; label: string; phase: ReadPhase; detail?: string }[];
  testid?: string;
}): ReactNode {
  if (items.every((item) => item.phase === "loading")) return null;
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid={testid}>
      {items.map((item) => (
        <ReadStateChip
          key={item.key}
          label={item.label}
          phase={item.phase}
          detail={item.detail}
          testid={`${testid}-${item.key}`}
        />
      ))}
    </div>
  );
}
