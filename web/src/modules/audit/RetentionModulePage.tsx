/**
 * 数据保留与清理 — /system?tab=retention 的读 + 受门控写面 (ret4-*).
 *
 * S10 wired: the page reads the audit-domain retention policy and the archive
 * catalogue, and offers two gated writes (PUT policy, POST archive) that pass
 * the console write gate (CSRF / Idempotency-Key / X-Console-Write /
 * Content-Type). It tells the truth about every answer:
 *   loading  skeleton, no numbers
 *   ready    the policy answered → defaults or a saved policy, `configured:false`
 *            is marked 未配置 and never painted as a policy anyone saved
 *   unwired  404 `console.unknown_route` → the route does not exist here; the
 *            area is listed 未接入 with its reason; runs/sessions/uploads have
 *            no route at all and stay 未接入 forever, never invented
 *   denied   403/404 → ONE body for both, no area data in front of it
 *   error    a nameable failure: human sentence + copyable request id + retry
 *
 * Writes are honest by construction: 405 latches 「本环境写口未开放」 and
 * disables the forms; 409 (legal hold) says the archive was refused; the
 * server's own message rides through verbatim; success re-reads both routes —
 * the page never claims a save it did not see acknowledged.
 *
 * 「立即清理」 remains a declared-but-disabled action: this BFF carries no
 * clean-up route, so the button cannot run and never reports a fake success.
 */
import "./audit-375-a11y.css";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { Archive, CalendarClock, Database, HardDrive, Inbox, RefreshCw, ShieldAlert, TriangleAlert } from "lucide-react";

import { Button } from "@nous-research/ui/ui/components/button";
import { Card, CardContent } from "@nous-research/ui/ui/components/card";

import { fetchJSON } from "@/lib/api";
import { themedBody } from "@/lib/utils";
import type { WriteOutcome } from "@/lib/gatedWrite";

import {
  ARCHIVES_PATH,
  FIELD_REASON,
  GAP,
  POLICY_PATH,
  UNCONFIGURED_NOTE,
  UNWIRED_AREAS,
  archiveFormError,
  beijingMinute,
  createArchive,
  failureSentence,
  policyFormError,
  probeOf,
  readArchives,
  readPolicy,
  savePolicy,
  writeFailureSentence,
  type ArchiveRow,
  type RetentionPolicy,
} from "./retention";
import { LoadingPanel, RequestIdLine, TechnicalDisclosure } from "./states";

export type Phase = "loading" | "ready" | "unwired" | "denied" | "error";

interface Failure {
  status: number;
  requestId: string | null;
  technical: string | null;
  code: string | null;
}

interface PolicyRead {
  phase: Phase;
  policy: RetentionPolicy | null;
  failure: Failure | null;
  probe: string;
}

type ArchiveStatus = "loading" | "ready" | "unwired" | "denied" | "error";

interface ArchivesRead {
  status: ArchiveStatus;
  rows: ArchiveRow[];
  failure: Failure | null;
  probe: string;
}

const PENDING_POLICY: PolicyRead = { phase: "loading", policy: null, failure: null, probe: `${POLICY_PATH} -> …` };
const PENDING_ARCHIVES: ArchivesRead = { status: "loading", rows: [], failure: null, probe: `${ARCHIVES_PATH} -> …` };

/** R41: the preview reproduces the state surface, never a sample policy. */
const FORCED_STATES = new Set(["loading", "ready", "error", "unwired", "denied"] as const);
type ForcedState = "loading" | "ready" | "error" | "unwired" | "denied";

function readForced(value: string | null): ForcedState | null {
  const next = (value ?? "").trim().toLowerCase();
  return (FORCED_STATES as Set<string>).has(next) ? (next as ForcedState) : null;
}

/** One labelled field; a missing value is `—` with the reason in `title`. */
function Field({
  label,
  value,
  reason,
  testId,
}: {
  label: string;
  value: string | null;
  reason?: string;
  testId: string;
}): ReactNode {
  return (
    <div className="flex min-w-0 flex-col gap-0.5" data-testid={testId}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd
        className={`m-0 min-w-0 break-words text-sm ${value === null ? "text-muted-foreground" : themedBody}`}
        data-missing={value === null ? "true" : undefined}
        title={value === null ? (reason ?? FIELD_REASON) : undefined}
      >
        {value ?? "—"}
      </dd>
    </div>
  );
}

function PolicyCard({ policy }: { policy: RetentionPolicy }): ReactNode {
  const updated = beijingMinute(policy.updatedAt);
  const unconfigured = policy.configured === false;
  return (
    <Card className="border-border bg-card" data-testid="ret4-policy" data-configured={policy.configured === true ? "true" : "false"}>
      <CardContent className="flex min-w-0 flex-col gap-3 px-4 py-4">
        <header className="flex min-w-0 flex-wrap items-center gap-2">
          <Database className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <h2 className={`m-0 min-w-0 break-words text-sm font-semibold ${themedBody}`}>审计保留策略</h2>
          {unconfigured ? (
            <span
              className="shrink-0 rounded-sm border border-border px-1.5 py-0.5 text-xs text-muted-foreground"
              data-testid="ret4-policy-unconfigured"
              title={`${GAP}：服务未保存过策略，显示的是默认值`}
            >
              未配置
            </span>
          ) : null}
        </header>
        {unconfigured ? (
          <p className="m-0 max-w-prose break-words text-xs text-muted-foreground" data-testid="ret4-policy-defaults-note">
            {UNCONFIGURED_NOTE}
          </p>
        ) : null}
        <dl className="m-0 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <Field
            label="热存天数"
            value={policy.hotDays === null ? null : `${policy.hotDays} 天`}
            testId="ret4-policy-hot"
          />
          <Field
            label="归档天数"
            value={policy.archiveDays === null ? null : `${policy.archiveDays} 天`}
            testId="ret4-policy-archive"
          />
          <Field
            label="法务保留"
            value={policy.legalHold === null ? null : policy.legalHold ? "开启" : "关闭"}
            testId="ret4-policy-legal"
          />
          <Field label="最近更新（北京时间）" value={updated} testId="ret4-policy-updated" />
          <Field label="更新人" value={policy.updatedBy} testId="ret4-policy-updated-by" />
        </dl>
      </CardContent>
    </Card>
  );
}

function ArchiveRowItem({ row }: { row: ArchiveRow }): ReactNode {
  const created = beijingMinute(row.createdAt);
  return (
    <li className="flex min-w-0 flex-col gap-1 border-b border-border/60 py-2 last:border-b-0" data-testid="ret4-archive-row">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Archive className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className={`min-w-0 break-words text-sm font-medium ${themedBody}`} data-testid="ret4-archive-id">
          {row.archiveId ?? "—"}
        </span>
        {row.rowCount !== null ? (
          <span className="shrink-0 rounded-sm border border-border px-1.5 py-0.5 text-xs text-muted-foreground" data-testid="ret4-archive-rows">
            {row.rowCount} 行
          </span>
        ) : null}
      </div>
      <dl className="m-0 grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <Field
          label="归档区间"
          value={row.periodStart === null && row.periodEnd === null ? null : `${row.periodStart ?? "—"} ~ ${row.periodEnd ?? "—"}`}
          testId="ret4-archive-period"
        />
        <Field label="生成时间（北京时间）" value={created} testId="ret4-archive-created" />
        <Field label="生成人" value={row.createdBy} testId="ret4-archive-by" />
        <Field label="存放位置" value={row.storageRef} testId="ret4-archive-ref" />
      </dl>
      {row.fileSha256 ? (
        <p className="m-0 max-w-prose break-all text-xs text-muted-foreground" data-testid="ret4-archive-sha">
          校验值 {row.fileSha256}
        </p>
      ) : null}
    </li>
  );
}

function ArchivesCard({
  read,
  writesDisabled,
  maxRows,
  onMaxRows,
  formError,
  onArchive,
  writing,
}: {
  read: ArchivesRead;
  writesDisabled: boolean;
  maxRows: string;
  onMaxRows: (value: string) => void;
  formError: string | null;
  onArchive: () => void;
  writing: boolean;
}): ReactNode {
  return (
    <Card className="border-border bg-card" data-testid="ret4-archives">
      <CardContent className="flex min-w-0 flex-col gap-3 px-4 py-4">
        <header className="flex min-w-0 flex-wrap items-center gap-2">
          <Inbox className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <h2 className={`m-0 min-w-0 break-words text-sm font-semibold ${themedBody}`}>归档目录</h2>
          {read.status === "ready" ? (
            <span className="shrink-0 rounded-sm border border-border px-1.5 py-0.5 text-xs text-muted-foreground" data-testid="ret4-archives-count">
              {read.rows.length} 条
            </span>
          ) : null}
        </header>

        {read.status === "loading" ? <LoadingPanel testId="ret4-archives-loading" /> : null}
        {read.status === "unwired" || read.status === "denied" || read.status === "error" ? (
          <div role="alert" className="flex min-w-0 flex-col gap-1" data-testid={`ret4-archives-${read.status}`}>
            <p className="m-0 max-w-prose break-words text-xs text-muted-foreground">
              {read.status === "unwired"
                ? "这个环境没有归档目录的数据源，归档信息按平台未提供记，不拿 0 条顶替。"
                : read.status === "denied"
                ? "归档目录暂时看不到：要么尚未对你开放，要么当前环境还没有提供它。"
                : failureSentence(read.failure?.status ?? -1)}
            </p>
            <RequestIdLine requestId={read.failure?.requestId ?? null} testId="ret4-archives-failure-rid" />
          </div>
        ) : null}
        {read.status === "ready" && read.rows.length === 0 ? (
          <div className="flex min-w-0 flex-col items-start gap-1" data-testid="ret4-archives-empty">
            <p className={`m-0 min-w-0 break-words text-sm ${themedBody}`}>还没有生成过归档。</p>
            <p className="m-0 max-w-prose break-words text-xs text-muted-foreground">
              这只表示归档目录现在是空的，不代表保留天数是 0，也不代表没有数据需要归档。
            </p>
          </div>
        ) : null}
        {read.status === "ready" && read.rows.length > 0 ? (
          <ul className="m-0 flex min-w-0 list-none flex-col gap-0 p-0" data-testid="ret4-archive-list">
            {read.rows.map((row, index) => (
              <ArchiveRowItem key={row.archiveId ?? `row-${index}`} row={row} />
            ))}
          </ul>
        ) : null}

        <form
          className="flex min-w-0 flex-wrap items-end gap-2"
          data-testid="ret4-archive-form"
          onSubmit={(event) => {
            event.preventDefault();
            onArchive();
          }}
        >
          <label className="flex min-w-0 flex-col gap-1 text-xs" htmlFor="ret4-archive-maxrows">
            <span className="text-muted-foreground">行数上限（可选）</span>
            <input
              id="ret4-archive-maxrows"
              data-testid="ret4-archive-maxrows"
              type="text"
              inputMode="numeric"
              className="h-8 min-w-0 rounded-md border border-border bg-transparent px-2 text-sm"
              value={maxRows}
              disabled={writesDisabled || writing}
              onChange={(event) => onMaxRows(event.target.value)}
            />
          </label>
          <Button
            size="sm"
            outlined
            type="submit"
            disabled={writesDisabled || writing}
            aria-disabled={writesDisabled || writing}
            aria-busy={writing}
            data-testid="ret4-archive-save"
          >
            {writing ? "提交中…" : "生成归档"}
          </Button>
          {formError ? (
            <p className="m-0 min-w-0 break-words text-xs text-destructive" data-testid="ret4-archive-form-error">
              {formError}
            </p>
          ) : null}
        </form>
      </CardContent>
    </Card>
  );
}

function PolicyForm({
  policy,
  writesDisabled,
  hotDays,
  archiveDays,
  legalHold,
  onHotDays,
  onArchiveDays,
  onLegalHold,
  formError,
  onSave,
  writing,
}: {
  policy: RetentionPolicy | null;
  writesDisabled: boolean;
  hotDays: string;
  archiveDays: string;
  legalHold: boolean;
  onHotDays: (value: string) => void;
  onArchiveDays: (value: string) => void;
  onLegalHold: (value: boolean) => void;
  formError: string | null;
  onSave: () => void;
  writing: boolean;
}): ReactNode {
  void policy;
  return (
    <Card className="border-border bg-card" data-testid="ret4-policy-form-card">
      <CardContent className="flex min-w-0 flex-col gap-3 px-4 py-4">
        <h2 className={`m-0 min-w-0 break-words text-sm font-semibold ${themedBody}`}>修改保留策略</h2>
        <p className="m-0 max-w-prose break-words text-xs text-muted-foreground">
          保存要走控制台写入口（登录、CSRF、幂等键）；热存天数必填 1–3650，归档天数可选且不小于热存天数。
        </p>
        <form
          className="flex min-w-0 flex-wrap items-end gap-3"
          data-testid="ret4-policy-form"
          onSubmit={(event) => {
            event.preventDefault();
            onSave();
          }}
        >
          <label className="flex min-w-0 flex-col gap-1 text-xs" htmlFor="ret4-policy-hot-input">
            <span className="text-muted-foreground">热存天数</span>
            <input
              id="ret4-policy-hot-input"
              data-testid="ret4-policy-hot-input"
              type="text"
              inputMode="numeric"
              className="h-8 min-w-0 rounded-md border border-border bg-transparent px-2 text-sm"
              value={hotDays}
              disabled={writesDisabled || writing}
              onChange={(event) => onHotDays(event.target.value)}
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs" htmlFor="ret4-policy-archive-input">
            <span className="text-muted-foreground">归档天数（可选）</span>
            <input
              id="ret4-policy-archive-input"
              data-testid="ret4-policy-archive-input"
              type="text"
              inputMode="numeric"
              className="h-8 min-w-0 rounded-md border border-border bg-transparent px-2 text-sm"
              value={archiveDays}
              disabled={writesDisabled || writing}
              onChange={(event) => onArchiveDays(event.target.value)}
            />
          </label>
          <label className="flex min-w-0 items-center gap-2 text-xs" htmlFor="ret4-policy-legal-input">
            <input
              id="ret4-policy-legal-input"
              data-testid="ret4-policy-legal-input"
              type="checkbox"
              className="h-4 w-4"
              checked={legalHold}
              disabled={writesDisabled || writing}
              onChange={(event) => onLegalHold(event.target.checked)}
            />
            <span className="text-muted-foreground">法务保留（legal hold）</span>
          </label>
          <Button
            size="sm"
            outlined
            type="submit"
            disabled={writesDisabled || writing}
            aria-disabled={writesDisabled || writing}
            aria-busy={writing}
            data-testid="ret4-policy-save"
          >
            {writing ? "保存中…" : "保存策略"}
          </Button>
          {formError ? (
            <p className="m-0 min-w-0 break-words text-xs text-destructive" data-testid="ret4-policy-form-error">
              {formError}
            </p>
          ) : null}
        </form>
      </CardContent>
    </Card>
  );
}

function WriteStatus({ write }: { write: { target: "policy" | "archive"; outcome: WriteOutcome } }): ReactNode {
  const { outcome } = write;
  const sentence = outcome.ok ? (write.target === "policy" ? "策略修改已保存。" : "归档已生成。") : writeFailureSentence(outcome);
  return (
    <Card
      role="status"
      aria-live="polite"
      className={outcome.ok ? "border-border bg-card" : "border-destructive/40 bg-destructive/5"}
      data-testid="ret4-write-status"
      data-kind={outcome.kind}
    >
      <CardContent className="flex min-w-0 flex-col items-start gap-2 px-4 py-3">
        <p className={`m-0 max-w-prose break-words text-sm ${outcome.ok ? themedBody : "text-destructive"}`}>{sentence}</p>
        {!outcome.ok && outcome.message ? (
          <p className="m-0 max-w-prose break-words text-xs text-muted-foreground" data-testid="ret4-write-message">
            服务原文：{outcome.message}
          </p>
        ) : null}
        <RequestIdLine requestId={outcome.requestId} testId="ret4-write-request-id" />
      </CardContent>
    </Card>
  );
}

function DeniedPanel({ requestId }: { requestId: string | null }): ReactNode {
  return (
    <Card
      role="alert"
      aria-label="数据保留与清理不可用"
      className="border-border bg-card"
      data-testid="ret4-denied"
    >
      <CardContent className="flex min-w-0 flex-col items-center gap-2 px-4 py-10 text-center">
        <ShieldAlert className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
        <p className={`m-0 min-w-0 break-words text-sm ${themedBody}`}>暂时看不到数据保留与清理</p>
        <p className="m-0 max-w-prose break-words text-xs text-muted-foreground">
          这块内容要么尚未对你开放，要么当前环境还没有提供它。这里不会显示任何猜测的保留天数、清理时间或占用。
          需要查看或调整保留策略时，请联系工作区管理员。
        </p>
        <RequestIdLine requestId={requestId} testId="ret4-denied-request-id" />
      </CardContent>
    </Card>
  );
}

function ErrorPanel({
  failure,
  onRetry,
}: {
  failure: Failure | null;
  onRetry: () => void;
}): ReactNode {
  return (
    <Card
      role="alert"
      title={failure?.technical ?? undefined}
      className="border-destructive/40 bg-destructive/5"
      data-testid="ret4-error"
    >
      <CardContent className="flex min-w-0 flex-col items-start gap-2 px-4 py-6">
        <div className="flex min-w-0 items-center gap-2 text-sm text-destructive">
          <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">数据保留与清理没能读出来</span>
        </div>
        <p className="m-0 max-w-prose break-words text-xs text-muted-foreground">
          {failureSentence(failure?.status ?? -1)}
        </p>
        <RequestIdLine requestId={failure?.requestId ?? null} testId="ret4-error-request-id" />
        {failure?.technical ? (
          <TechnicalDisclosure lines={[failure.technical]} testId="ret4-error-details" />
        ) : null}
        <Button size="sm" outlined onClick={onRetry} prefix={<RefreshCw className="h-3.5 w-3.5" />} data-testid="ret4-error-retry">
          重试
        </Button>
      </CardContent>
    </Card>
  );
}

function UnwiredAreas({ includeAudit }: { includeAudit: boolean }): ReactNode {
  const areas = includeAudit
    ? [{ key: "audit", label: "审计事件", reason: "这个环境没有可读的保留策略源（该路由平台未提供），这一块按平台未提供记，不填默认值。" }, ...UNWIRED_AREAS]
    : UNWIRED_AREAS;
  return (
    <Card className="border-border bg-card" data-testid="ret4-unwired-areas">
      <CardContent className="flex min-w-0 flex-col gap-2 px-4 py-4">
        <h2 className={`m-0 min-w-0 break-words text-sm font-semibold ${themedBody}`}>平台未提供的区块</h2>
        <ul className="m-0 flex min-w-0 list-none flex-col gap-2 p-0">
          {areas.map((area) => (
            <li key={area.key} className="flex min-w-0 flex-col gap-0.5" data-testid={`ret4-unwired-${area.key}`}>
              <span className="flex min-w-0 items-center gap-2 text-sm">
                <span className={`min-w-0 break-words font-medium ${themedBody}`}>{area.label}</span>
                <span
                  className="shrink-0 rounded-sm border border-border px-1.5 py-0.5 text-xs text-muted-foreground"
                  title={`${GAP}：${area.reason}`}
                >
                  平台未提供
                </span>
              </span>
              <span className="m-0 max-w-prose break-words text-xs text-muted-foreground">{area.reason}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function PlannedCleanup(): ReactNode {
  return (
    <Card className="border-border bg-card" data-testid="ret4-planned">
      <CardContent className="flex min-w-0 flex-col gap-2 px-4 py-4">
        <h2 className={`m-0 min-w-0 break-words text-sm font-semibold ${themedBody}`}>需要写入但还没有的动作</h2>
        <p className="m-0 max-w-prose break-words text-xs text-muted-foreground">
          「立即清理」没有对应的服务路由：这个按钮只占位、不可点，也不会报告成功。
        </p>
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            disabled
            aria-disabled="true"
            data-planned="true"
            title="清理执行面还没有接通：这个按钮不会真的清理任何数据，接线后才会启用。"
            data-testid="ret4-planned-cleanup"
            className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2.5 py-1.5 text-xs text-muted-foreground"
          >
            <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
            立即清理
          </button>
          <span className="rounded-sm border border-border px-1.5 py-0.5 text-xs text-muted-foreground">规划中</span>
        </span>
      </CardContent>
    </Card>
  );
}

export function RetentionModulePage(): ReactNode {
  const [sp, setSp] = useSearchParams();
  const forced = readForced(sp.get("state"));
  const forcedRid = (sp.get("rid") ?? "").trim() || null;
  const [attempt, setAttempt] = useState(0);
  const [policyRead, setPolicyRead] = useState<PolicyRead>(PENDING_POLICY);
  const [archivesRead, setArchivesRead] = useState<ArchivesRead>(PENDING_ARCHIVES);
  const [write, setWrite] = useState<{ target: "policy" | "archive"; outcome: WriteOutcome } | null>(null);
  const [writesDisabled, setWritesDisabled] = useState(false);
  const [hotDays, setHotDays] = useState("");
  const [archiveDays, setArchiveDays] = useState("");
  const [legalHold, setLegalHold] = useState(false);
  const [touched, setTouched] = useState(false);
  const [policyFormErr, setPolicyFormErr] = useState<string | null>(null);
  const [archiveFormErr, setArchiveFormErr] = useState<string | null>(null);
  const [maxRows, setMaxRows] = useState("");
  const [writing, setWriting] = useState<"policy" | "archive" | null>(null);

  const reload = useCallback(() => {
    setAttempt((value) => value + 1);
  }, []);

  const retry = useCallback(() => {
    if (forced) {
      const next = new URLSearchParams(sp);
      next.delete("state");
      setSp(next, { replace: true });
    }
    reload();
  }, [forced, reload, setSp, sp]);

  /* Seed the policy form from the answer until the person touches it. */
  useEffect(() => {
    if (touched) return;
    const policy = policyRead.policy;
    setHotDays(policy?.hotDays === null || policy?.hotDays === undefined ? "" : String(policy.hotDays));
    setArchiveDays(policy?.archiveDays === null || policy?.archiveDays === undefined ? "" : String(policy.archiveDays));
    setLegalHold(policy?.legalHold === true);
  }, [policyRead, touched]);

  useEffect(() => {
    let alive = true;
    if (forced === "loading") {
      setPolicyRead(PENDING_POLICY);
      setArchivesRead(PENDING_ARCHIVES);
      return () => { alive = false; };
    }
    if (forced === "ready") {
      setPolicyRead({
        phase: "ready",
        policy: { hotDays: null, archiveDays: null, legalHold: null, configured: null, updatedAt: null, updatedBy: null },
        failure: null,
        probe: "preview",
      });
      setArchivesRead({ status: "ready", rows: [], failure: null, probe: "preview" });
      return () => { alive = false; };
    }
    if (forced === "unwired") {
      setPolicyRead({ phase: "unwired", policy: null, failure: null, probe: "preview" });
      setArchivesRead({ status: "unwired", rows: [], failure: null, probe: "preview" });
      return () => { alive = false; };
    }
    if (forced === "denied") {
      setPolicyRead({
        phase: "denied",
        policy: null,
        failure: { status: 403, requestId: forcedRid ?? "preview-request", technical: null, code: null },
        probe: "preview",
      });
      setArchivesRead({ status: "denied", rows: [], failure: null, probe: "preview" });
      return () => { alive = false; };
    }
    if (forced === "error") {
      setPolicyRead({
        phase: "error",
        policy: null,
        failure: { status: -1, requestId: forcedRid ?? "preview-request", technical: null, code: null },
        probe: "preview",
      });
      setArchivesRead({ status: "error", rows: [], failure: null, probe: "preview" });
      return () => { alive = false; };
    }

    setPolicyRead(PENDING_POLICY);
    setArchivesRead(PENDING_ARCHIVES);
    void Promise.allSettled([
      fetchJSON<unknown>(POLICY_PATH, undefined, { allowUnauthorized: true }),
      fetchJSON<unknown>(ARCHIVES_PATH, undefined, { allowUnauthorized: true }),
    ]).then(([policyResult, archivesResult]) => {
      if (!alive) return;
      if (policyResult.status === "fulfilled") {
        const policy = readPolicy(policyResult.value);
        if (policy === null) {
          setPolicyRead({
            phase: "error",
            policy: null,
            failure: { status: -1, requestId: null, technical: "unexpected policy payload shape", code: null },
            probe: `${POLICY_PATH} -> 200 (shape)`,
          });
        } else {
          setPolicyRead({ phase: "ready", policy, failure: null, probe: `${POLICY_PATH} -> 200` });
        }
      } else {
        const outcome = probeOf(policyResult.reason);
        setPolicyRead({
          phase: outcome.kind,
          policy: null,
          failure: { status: outcome.status, requestId: outcome.requestId, technical: outcome.technical, code: outcome.code },
          probe: `${POLICY_PATH} -> ${outcome.status}${outcome.code ? ` ${outcome.code}` : ""}`,
        });
      }
      if (archivesResult.status === "fulfilled") {
        const rows = readArchives(archivesResult.value);
        if (rows === null) {
          setArchivesRead({
            status: "error",
            rows: [],
            failure: { status: -1, requestId: null, technical: "unexpected archives payload shape", code: null },
            probe: `${ARCHIVES_PATH} -> 200 (shape)`,
          });
        } else {
          setArchivesRead({ status: "ready", rows, failure: null, probe: `${ARCHIVES_PATH} -> 200` });
        }
      } else {
        const outcome = probeOf(archivesResult.reason);
        setArchivesRead({
          status: outcome.kind,
          rows: [],
          failure: { status: outcome.status, requestId: outcome.requestId, technical: outcome.technical, code: outcome.code },
          probe: `${ARCHIVES_PATH} -> ${outcome.status}${outcome.code ? ` ${outcome.code}` : ""}`,
        });
      }
    });
    return () => { alive = false; };
  }, [attempt, forced, forcedRid]);

  const onSavePolicy = useCallback(() => {
    const error = policyFormError(hotDays, archiveDays);
    if (error) {
      setPolicyFormErr(error);
      return;
    }
    setPolicyFormErr(null);
    const body: { hotDays: number; archiveDays?: number; legalHold?: boolean } = { hotDays: Number(hotDays.trim()) };
    if (archiveDays.trim() !== "") body.archiveDays = Number(archiveDays.trim());
    body.legalHold = legalHold;
    setWriting("policy");
    void savePolicy(body).then((outcome) => {
      setWriting(null);
      setWrite({ target: "policy", outcome });
      if (outcome.kind === "readonly") setWritesDisabled(true);
      if (outcome.ok) {
        setTouched(false);
        reload();
      }
    });
  }, [archiveDays, hotDays, legalHold, reload]);

  const onArchiveCreate = useCallback(() => {
    const error = archiveFormError(maxRows);
    if (error) {
      setArchiveFormErr(error);
      return;
    }
    setArchiveFormErr(null);
    setWriting("archive");
    void createArchive(maxRows.trim() === "" ? undefined : Number(maxRows.trim())).then((outcome) => {
      setWriting(null);
      setWrite({ target: "archive", outcome });
      if (outcome.kind === "readonly") setWritesDisabled(true);
      if (outcome.ok) reload();
    });
  }, [maxRows, reload]);

  const phase = policyRead.phase;
  const summary =
    phase === "ready"
      ? policyRead.policy?.configured === false
        ? "审计保留策略已接入（服务默认值，尚未配置）；归档目录见下。"
        : `审计保留策略已接入；归档 ${archivesRead.status === "ready" ? archivesRead.rows.length : "—"} 条。`
      : phase === "unwired"
      ? "审计保留策略平台未提供：这个环境没有可读的保留策略源；运行记录、会话日志、上传物本来就没有保留数据源。"
      : null;

  return (
    <div
      className="flex min-w-0 flex-col gap-4"
      data-testid="ret4-page"
      data-page="retention"
    >
      <header className="flex min-w-0 flex-col gap-1">
        <h1 className={`m-0 min-w-0 break-words text-xl font-semibold ${themedBody}`}>数据保留与清理</h1>
        <p className="m-0 max-w-prose break-words text-xs text-muted-foreground">
          这一页读审计域的保留策略与归档目录：服务没给的项记 `—`，没接通的区记平台未提供，缺值不拿零顶替；
          写入口未开放时表单会诚实禁用，不会报告假的保存成功。
        </p>
      </header>

      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Button
          size="sm"
          outlined
          onClick={retry}
          disabled={phase === "loading"}
          aria-busy={phase === "loading"}
          prefix={<RefreshCw className="h-3.5 w-3.5" />}
          data-testid="ret4-refresh"
        >
          重新读取
        </Button>
        {summary ? (
          <p className="m-0 min-w-0 break-words text-xs text-muted-foreground" data-testid="ret4-summary">
            {summary}
          </p>
        ) : null}
      </div>

      {phase === "loading" ? <LoadingPanel testId="ret4-loading" /> : null}
      {phase === "denied" ? <DeniedPanel requestId={policyRead.failure?.requestId ?? null} /> : null}
      {phase === "error" ? <ErrorPanel failure={policyRead.failure} onRetry={retry} /> : null}
      {phase === "unwired" ? <UnwiredAreas includeAudit /> : null}

      {phase === "ready" && policyRead.policy ? (
        <>
          <PolicyCard policy={policyRead.policy} />
          <PolicyForm
            policy={policyRead.policy}
            writesDisabled={writesDisabled}
            hotDays={hotDays}
            archiveDays={archiveDays}
            legalHold={legalHold}
            onHotDays={(value) => { setTouched(true); setHotDays(value); }}
            onArchiveDays={(value) => { setTouched(true); setArchiveDays(value); }}
            onLegalHold={(value) => { setTouched(true); setLegalHold(value); }}
            formError={policyFormErr}
            onSave={onSavePolicy}
            writing={writing === "policy"}
          />
          <ArchivesCard
            read={archivesRead}
            writesDisabled={writesDisabled}
            maxRows={maxRows}
            onMaxRows={(value) => { setMaxRows(value); setArchiveFormErr(null); }}
            formError={archiveFormErr}
            onArchive={onArchiveCreate}
            writing={writing === "archive"}
          />
          {writesDisabled ? (
            <Card role="alert" className="border-border bg-card" data-testid="ret4-write-readonly">
              <CardContent className="flex min-w-0 items-start gap-2 px-4 py-3">
                <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <p className="m-0 max-w-prose break-words text-xs text-muted-foreground">
                  本环境的写操作未开放（控制台处于只读模式）：表单已禁用，不会提交，也不会报告成功。
                </p>
              </CardContent>
            </Card>
          ) : null}
          <UnwiredAreas includeAudit={false} />
          <PlannedCleanup />
        </>
      ) : null}

      {write ? <WriteStatus write={write} /> : null}

      <TechnicalDisclosure
        lines={[
          `策略路径：${policyRead.probe}`,
          `归档路径：${archivesRead.probe}`,
          `缺口：${GAP}`,
          `平台未提供区块：${UNWIRED_AREAS.map((area) => area.label).join("、")}`,
        ]}
        testId="ret4-tech-details"
      />
    </div>
  );
}

export default RetentionModulePage;