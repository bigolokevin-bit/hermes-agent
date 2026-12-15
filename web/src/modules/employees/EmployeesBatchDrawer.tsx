import { createPortal } from "react-dom";
import { Button } from "@nous-research/ui";

import { ConsoleSelect } from "@/shell/ConsoleSelect";
import {
  BATCH_CONCURRENCY,
  batchHeadline,
  batchLine,
  TRANSITION_WRITE_NOTE,
  type BatchSummary,
} from "./employees-batch";

/** PE-09 + P7c：右侧批量抽屉。批量流转/复制/导出从「更多」面板迁到这里，
 * 形制与令牌沿用 EditEmployeeDrawer；选中数口径仍是页面派生出的 selectedCount。 */

type BatchTargetOption = { value: string; label: string };

type Props = {
  selectedCount: number;
  target: string;
  targetLabel: string | null;
  targetStates: readonly BatchTargetOption[];
  outOfDenominator: boolean;
  denominatorNote: string;
  enabled: boolean;
  running: boolean;
  copyStatus: "idle" | "done" | "failed";
  copyText: string;
  error: string | null;
  summary: BatchSummary | null;
  labelOf: (employeeId: string) => string;
  onTargetChange: (value: string) => void;
  onTransition: () => void;
  onCopy: () => void;
  onExport: () => void;
  onClose: () => void;
};

export function EmployeesBatchDrawer({
  selectedCount,
  target,
  targetLabel,
  targetStates,
  outOfDenominator,
  denominatorNote,
  enabled,
  running,
  copyStatus,
  copyText,
  error,
  summary,
  labelOf,
  onTargetChange,
  onTransition,
  onCopy,
  onExport,
  onClose,
}: Props) {
  return createPortal(
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/50"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="批量操作"
        data-testid="emp-batch-drawer"
        className="emp-batch-drawer flex h-full w-full max-w-none min-w-0 flex-col gap-3 overflow-y-auto overflow-x-hidden border-l border-white/15 bg-[#141414] p-4 sm:max-w-sm"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-mondwest text-base">批量操作</h2>
          <span
            className="emp-batch__prose whitespace-nowrap"
            data-testid="emp-batch-drawer-count"
          >
            已选 {selectedCount} 行
          </span>
        </div>

        <div className="emp-batch" data-testid="emp-batch-bar">
          <div className="emp-batch__body">
            <div className="emp-batch__row">
              <Button
                size="sm"
                outlined
                data-testid="emp-batch-copy"
                disabled={selectedCount === 0}
                onClick={onCopy}
                title={
                  selectedCount === 0
                    ? "没有勾选任何行：先在上面的清单里勾选，再复制。"
                    : `复制勾选的 ${selectedCount} 行（纯前端，按屏上行序，零新请求）；范围不含未勾选与未加载的人。`
                }
              >
                复制所选
              </Button>
              <Button
                size="sm"
                outlined
                data-testid="emp-batch-export"
                disabled={selectedCount === 0}
                onClick={onExport}
                title={
                  selectedCount === 0
                    ? "没有勾选任何行：先在上面的清单里勾选，再导出。"
                    : `导出勾选的 ${selectedCount} 行为 CSV（纯前端 Blob，零新端点）；导出的是所选，不是全量。`
                }
              >
                导出所选 CSV
              </Button>
            </div>

            <div className="emp-batch__row">
              <ConsoleSelect
                value={target}
                onChange={onTargetChange}
                options={[
                  { value: "", label: "选择目标在职态", disabled: true },
                  ...targetStates.map((item) => ({
                    value: item.value,
                    label: item.label,
                  })),
                ]}
                data-testid="emp-batch-target"
                aria-label="批量流转目标在职态"
                title={
                  "目标态取自域冻结六态（employee_models.py），文案报的是目标态本身；" +
                  `选到「草稿 / 入职中 / 已归档」会把该员工移出可上岗率分母。提交钮原因：${TRANSITION_WRITE_NOTE}`
                }
                className="emp-select"
              />
              <Button
                size="sm"
                data-testid="emp-batch-transition"
                disabled={!enabled || selectedCount === 0 || !target || running}
                aria-disabled={!enabled || selectedCount === 0 || !target || running}
                title={
                  enabled
                    ? `按目标态${targetLabel ? `「${targetLabel}」` : "（未选）"}逐单提交，逐条透传失败原因、不自动重试。`
                    : `${TRANSITION_WRITE_NOTE}；` +
                      (selectedCount === 0
                        ? "并且没有勾选任何行。"
                        : `已勾 ${selectedCount} 行，接入后按目标态${targetLabel ? `「${targetLabel}」` : "（未选）"}逐单提交。`)
                }
                onClick={onTransition}
              >
                批量流转
              </Button>
              {target && outOfDenominator ? (
                <span data-testid="emp-batch-denominator-flag" className="emp-batch__prose emp-warn">
                  已选目标态「{targetLabel}」不入分母。
                </span>
              ) : null}
            </div>

            <span className="emp-batch__prose" data-testid="emp-batch-copy-status" aria-live="polite">
              {copyStatus === "done"
                ? `已复制 ${selectedCount} 行`
                : copyStatus === "failed"
                  ? "剪贴板写入被拒绝，可用下方文本框手动复制。"
                  : ""}
            </span>
            {copyStatus === "failed" ? (
              <textarea
                data-testid="emp-batch-copy-fallback"
                readOnly
                rows={4}
                value={copyText}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full min-w-0 rounded-sm border border-[var(--color-border-ls)] bg-transparent p-2 font-mono text-xs"
                aria-label="批量复制兜底文本框"
                title="内容与点击复制的目标逐字相同；手动选择后复制。"
              />
            ) : null}

            <p className="emp-batch__prose" data-testid="emp-batch-write-note">
              {enabled
                ? `${TRANSITION_WRITE_NOTE}。逐单提交：并发上限 ${BATCH_CONCURRENCY}，一单失败不断整批，回执逐字附原因。`
                : `${TRANSITION_WRITE_NOTE}。按钮已禁用，点击不发请求也不报成功。`}
            </p>
            <p className="emp-batch__prose" data-testid="emp-batch-denominator">
              {denominatorNote}
            </p>

            {error ? (
              <p className="emp-batch__prose emp-warn" data-testid="emp-batch-error" role="alert">
                {error}
              </p>
            ) : null}
            {summary ? (
              <div className="min-w-0 space-y-1" data-testid="emp-batch-result">
                <p className="text-xs" data-testid="emp-batch-result-headline">
                  {running ? "提交中…" : batchHeadline(summary)}
                </p>
                <ul
                  className="min-w-0 space-y-0.5 text-xs text-[var(--color-text-faint-ls)]"
                  data-testid="emp-batch-result-lines"
                >
                  {summary.results.map((item) => (
                    <li key={item.employeeId}>{batchLine(item, labelOf)}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </div>

        <div className="mt-auto flex flex-wrap items-center gap-2">
          <Button size="sm" outlined onClick={onClose} data-testid="emp-batch-drawer-close">
            关闭
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
