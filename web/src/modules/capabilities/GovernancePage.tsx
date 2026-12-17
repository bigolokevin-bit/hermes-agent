/**
 * 能力治理 — /capabilities?tab=governance 的读 + 受门控写面 (capg-*).
 *
 * S9 wired: the page reads the capability catalogue and per-capability grants,
 * and offers gated writes (register / approve / disable / grant / revoke) that
 * pass the console write gate (CSRF / Idempotency-Key / X-Console-Write /
 * Content-Type). It tells the truth about every answer:
 *   loading  skeleton, no numbers
 *   ready    catalogue answered → rows, or an honest empty catalogue
 *   unwired  404 `console.unknown_route` → the route does not exist here
 *   denied   403/404 → ONE body for both, no row data in front of it
 *   error    a nameable failure: human sentence + copyable request id + retry
 *
 * Writes are honest by construction: 405 latches 「本环境写口未开放」 and
 * disables the forms; the server's own message rides through verbatim; success
 * re-reads the routes it touched — the page never claims a save it did not
 * see acknowledged. Permission is enforced server-side (capability.read /
 * capability.write); this page renders the answer, it never guesses it.
 *
 * 「检查」 is a READ (capability-check): it answers whether one employee may
 * use one scope on one capability, without writing anything.
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  Inbox,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  TriangleAlert,
  UserCheck,
  Wrench,
} from "lucide-react";

import { Button } from "@nous-research/ui/ui/components/button";
import { Card, CardContent } from "@nous-research/ui/ui/components/card";

import { fetchJSON } from "@/lib/api";
import { themedBody } from "@/lib/utils";
import type { WriteOutcome } from "@/lib/gatedWrite";

import {
  CAPABILITIES_PATH,
  CAPABILITY_CHECK_PATH,
  CAPABILITY_GRANTS_PATH,
  CAPABILITY_PATH,
  FIELD_REASON,
  GAP,
  approveCapability,
  checkFormError,
  disableCapability,
  grantCapability,
  grantFormError,
  probeOf,
  readCapabilities,
  readCheck,
  readCapability,
  readGrants,
  registerCapability,
  registerFormError,
  revokeGrant,
  type CapabilityCheck,
  type CapabilityRow,
  type GrantRow,
} from "./governanceApi";
import { LoadingPanel, RequestIdLine, TechnicalDisclosure } from "@/modules/audit/states";

type Phase = "loading" | "ready" | "unwired" | "denied" | "error";

interface Failure {
  status: number;
  requestId: string | null;
  technical: string | null;
  code: string | null;
}

interface ListState {
  phase: Phase;
  rows: CapabilityRow[];
  failure: Failure | null;
  probe: string;
}

interface DetailState {
  status: "loading" | "ready" | "unwired" | "denied" | "error";
  row: CapabilityRow | null;
  failure: Failure | null;
  probe: string;
}

interface GrantsState {
  status: "loading" | "ready" | "unwired" | "denied" | "error";
  rows: GrantRow[];
  failure: Failure | null;
  probe: string;
}

type CheckState =
  | { status: "idle" }
  | { status: "busy" }
  | { status: "done"; result: CapabilityCheck | null }
  | { status: "error"; message: string; requestId: string | null };

const PENDING_LIST: ListState = { phase: "loading", rows: [], failure: null, probe: `${CAPABILITIES_PATH} -> …` };
const PENDING_DETAIL: DetailState = { status: "loading", row: null, failure: null, probe: `${CAPABILITIES_PATH}/detail -> …` };
const PENDING_GRANTS: GrantsState = { status: "loading", rows: [], failure: null, probe: `${CAPABILITY_GRANTS_PATH} -> …` };

/** One labelled field; a missing value shows field-specific text with the reason in `title`. */
function Field({
  label,
  value,
  reason,
  testId,
  missingLabel,
}: {
  label: string;
  value: string | null;
  reason?: string;
  testId: string;
  missingLabel?: string;
}): ReactNode {
  return (
    <div className="flex min-w-0 flex-col gap-0.5" data-testid={testId}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd
        className={`m-0 min-w-0 break-words text-sm ${value === null ? "text-muted-foreground" : themedBody}`}
        data-missing={value === null ? "true" : undefined}
        title={value === null ? (reason ?? FIELD_REASON) : undefined}
      >
        {value !== null ? value : missingLabel ?? "—"}
      </dd>
    </div>
  );
}

function Badge({ children, testId }: { children: ReactNode; testId?: string }): ReactNode {
  return (
    <span
      className="shrink-0 rounded-sm border border-border px-1.5 py-0.5 text-xs text-muted-foreground"
      data-testid={testId}
    >
      {children}
    </span>
  );
}

function CapabilityListItem({
  row,
  selected,
  onSelect,
}: {
  row: CapabilityRow;
  selected: boolean;
  onSelect: () => void;
}): ReactNode {
  const selectable = row.id !== null;
  return (
    <li className="flex min-w-0 flex-col gap-1 border-b border-border/60 py-2 last:border-b-0" data-testid="capg-row">
      <button
        type="button"
        onClick={onSelect}
        disabled={!selectable}
        aria-pressed={selected}
        aria-disabled={!selectable}
        title={selectable ? undefined : "这条能力没有 ID，无法定位详情；本页不猜一个。"}
        className={`flex min-w-0 flex-wrap items-center gap-2 rounded-md px-1 py-0.5 text-left ${
          selected ? "bg-muted/60" : "hover:bg-muted/30"
        }`}
        data-testid="capg-row-select"
      >
        <Wrench className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className={`min-w-0 break-words text-sm font-medium ${themedBody}`} data-testid="capg-row-id">
          {row.id ?? "—"}
        </span>
        {row.type ? <Badge testId="capg-row-type">{row.type}</Badge> : null}
        {row.risk ? <Badge testId="capg-row-risk">风险 {row.risk}</Badge> : null}
        {row.status ? <Badge testId="capg-row-status">{row.status}</Badge> : null}
        {row.version ? <Badge>{row.version}</Badge> : null}
      </button>
      <span className="m-0 min-w-0 break-words text-xs text-muted-foreground">
        负责人 {row.owner ?? "负责人未提供"} · 来源 {row.source ?? "来源未提供"} · 签名{" "}
        {row.hasSignature === null ? "签名未提供" : row.hasSignature ? "有" : "无"}
      </span>
    </li>
  );
}

function DetailCard({
  detail,
  writesDisabled,
  busyAction,
  onApprove,
  onDisable,
}: {
  detail: DetailState;
  writesDisabled: boolean;
  busyAction: string | null;
  onApprove: () => void;
  onDisable: () => void;
}): ReactNode {
  if (detail.status !== "ready" || detail.row === null) {
    return (
      <Card className="border-border bg-card" data-testid="capg-detail">
        <CardContent className="flex min-w-0 flex-col gap-2 px-4 py-4">
          <h2 className={`m-0 min-w-0 break-words text-sm font-semibold ${themedBody}`}>能力详情</h2>
          {detail.status === "loading" ? <LoadingPanel testId="capg-detail-loading" /> : null}
          {detail.status === "error" ? (
            <div role="alert" className="flex min-w-0 flex-col gap-1" data-testid="capg-detail-error">
              <p className="m-0 max-w-prose break-words text-xs text-muted-foreground">
                这条能力的详情这次没有读出来。
              </p>
              <RequestIdLine requestId={detail.failure?.requestId ?? null} testId="capg-detail-failure-rid" />
              <Button size="sm" outlined onClick={loadDetailAndGrants}>重新读取</Button>
            </div>
          ) : null}
          {detail.status === "unwired" || detail.status === "denied" ? (
            <p className="m-0 max-w-prose break-words text-xs text-muted-foreground" data-testid={`capg-detail-${detail.status}`}>
              {detail.status === "unwired"
                ? "这个环境没有能力详情的读口。"
                : "这条能力的详情暂时看不到：要么尚未对你开放，要么当前环境还没有提供它。"}
            </p>
          ) : null}
        </CardContent>
      </Card>
    );
  }
  const row = detail.row;
  return (
    <Card className="border-border bg-card" data-testid="capg-detail" data-capability-id={row.id ?? undefined}>
      <CardContent className="flex min-w-0 flex-col gap-3 px-4 py-4">
        <header className="flex min-w-0 flex-wrap items-center gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <h2 className={`m-0 min-w-0 break-words text-sm font-semibold ${themedBody}`}>能力详情</h2>
          {row.status ? <Badge testId="capg-detail-status">{row.status}</Badge> : null}
        </header>
        <dl className="m-0 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <Field label="能力 ID" value={row.id} testId="capg-detail-id" />
          <Field label="类型" value={row.type} testId="capg-detail-type" />
          <Field label="版本" value={row.version} testId="capg-detail-version" />
          <Field label="负责人" value={row.owner} testId="capg-detail-owner" missingLabel="负责人未提供" />
          <Field label="来源" value={row.source} testId="capg-detail-source" missingLabel="来源未提供" />
          <Field label="风险等级" value={row.risk} testId="capg-detail-risk" />
          <Field
            label="签名"
            value={row.hasSignature === null ? null : row.hasSignature ? "有（签名材料不在本页展示）" : "无"}
            testId="capg-detail-signature"
            missingLabel="签名未提供"
          />
          <Field
            label="授权范围"
            value={row.allowedScopes === null ? null : row.allowedScopes.length === 0 ? "（无）" : row.allowedScopes.join("、")}
            testId="capg-detail-scopes"
          />
          <Field label="创建时间" value={row.createdAt} testId="capg-detail-created" />
          <Field label="更新时间" value={row.updatedAt} testId="capg-detail-updated" />
        </dl>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Button
            size="sm"
            outlined
            onClick={onApprove}
            disabled={writesDisabled || row.id === null || busyAction !== null}
            aria-disabled={writesDisabled || row.id === null || busyAction !== null}
            aria-busy={busyAction === "approve"}
            prefix={<ShieldCheck className="h-3.5 w-3.5" />}
            data-testid="capg-approve"
          >
            {busyAction === "approve" ? "批准中…" : "批准"}
          </Button>
          <Button
            size="sm"
            outlined
            onClick={onDisable}
            disabled={writesDisabled || row.id === null || busyAction !== null}
            aria-disabled={writesDisabled || row.id === null || busyAction !== null}
            aria-busy={busyAction === "disable"}
            prefix={<ShieldAlert className="h-3.5 w-3.5" />}
            data-testid="capg-disable"
          >
            {busyAction === "disable" ? "停用中…" : "停用"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function GrantsCard({
  grants,
  selectedId,
  writesDisabled,
  busyAction,
  grantEmployee,
  grantScopes,
  onGrantEmployee,
  onGrantScopes,
  onGrant,
  revokeEmployee,
  onRevokeEmployee,
  onRevoke,
  checkEmployee,
  checkScope,
  onCheckEmployee,
  onCheckScope,
  onCheck,
  checkState,
  grantError,
  checkError,
  revokeError,
}: {
  grants: GrantsState;
  selectedId: string | null;
  writesDisabled: boolean;
  busyAction: string | null;
  grantEmployee: string;
  grantScopes: string;
  onGrantEmployee: (value: string) => void;
  onGrantScopes: (value: string) => void;
  onGrant: () => void;
  revokeEmployee: string;
  onRevokeEmployee: (value: string) => void;
  onRevoke: () => void;
  checkEmployee: string;
  checkScope: string;
  onCheckEmployee: (value: string) => void;
  onCheckScope: (value: string) => void;
  onCheck: () => void;
  checkState: CheckState;
  grantError: string | null;
  checkError: string | null;
  revokeError: string | null;
}): ReactNode {
  return (
    <Card className="border-border bg-card" data-testid="capg-grants">
      <CardContent className="flex min-w-0 flex-col gap-3 px-4 py-4">
        <header className="flex min-w-0 flex-wrap items-center gap-2">
          <KeyRound className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <h2 className={`m-0 min-w-0 break-words text-sm font-semibold ${themedBody}`}>授权与检查</h2>
          {grants.status === "ready" ? (
            <Badge testId="capg-grants-count">{grants.rows.length} 条授权</Badge>
          ) : null}
        </header>

        {grants.status === "loading" ? <LoadingPanel testId="capg-grants-loading" /> : null}
        {grants.status === "unwired" || grants.status === "denied" || grants.status === "error" ? (
          <div role="alert" className="flex min-w-0 flex-col gap-1" data-testid={`capg-grants-${grants.status}`}>
            <p className="m-0 max-w-prose break-words text-xs text-muted-foreground">
              {grants.status === "unwired"
                ? "这个环境没有授权目录的读口，授权信息按未接入记。"
                : grants.status === "denied"
                ? "授权目录暂时看不到：要么尚未对你开放，要么当前环境还没有提供它。"
                : "授权目录这次没有读出来。"}
            </p>
            <RequestIdLine requestId={grants.failure?.requestId ?? null} testId="capg-grants-failure-rid" />
            {grants.status === "error" ? <Button size="sm" outlined onClick={loadDetailAndGrants}>重新读取</Button> : null}
          </div>
        ) : null}
        {grants.status === "ready" && grants.rows.length === 0 ? (
          <p className="m-0 max-w-prose break-words text-xs text-muted-foreground" data-testid="capg-grants-empty">
            这条能力还没有任何授权记录；这不代表所有人都不能看它，只代表授权目录是空的。
          </p>
        ) : null}
        {grants.status === "ready" && grants.rows.length > 0 ? (
          <ul className="m-0 flex min-w-0 list-none flex-col gap-1 p-0" data-testid="capg-grant-list">
            {grants.rows.map((grant, index) => (
              <li key={`${grant.employeeId ?? "row"}-${index}`} className="flex min-w-0 flex-wrap items-center gap-2 text-xs" data-testid="capg-grant-row">
                <UserCheck className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className={`min-w-0 break-words font-medium ${themedBody}`}>{grant.employeeId ?? "—"}</span>
                <span className="m-0 min-w-0 break-words text-muted-foreground">
                  范围 {grant.allowedScopes === null ? "—" : grant.allowedScopes.length === 0 ? "（无）" : grant.allowedScopes.join("、")}
                  {grant.revokedAt ? ` · 已撤销于 ${grant.revokedAt}` : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : null}

        <form
          className="flex min-w-0 flex-wrap items-end gap-2"
          data-testid="capg-grant-form"
          onSubmit={(event) => {
            event.preventDefault();
            onGrant();
          }}
        >
          <label className="flex min-w-0 flex-col gap-1 text-xs" htmlFor="capg-grant-employee">
            <span className="text-muted-foreground">员工 ID</span>
            <input
              id="capg-grant-employee"
              data-testid="capg-grant-employee"
              type="text"
              className="h-8 min-w-0 rounded-md border border-border bg-transparent px-2 text-sm"
              value={grantEmployee}
              disabled={selectedId === null || writesDisabled || busyAction !== null}
              onChange={(event) => onGrantEmployee(event.target.value)}
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs" htmlFor="capg-grant-scopes">
            <span className="text-muted-foreground">授权范围（逗号分隔，可选）</span>
            <input
              id="capg-grant-scopes"
              data-testid="capg-grant-scopes"
              type="text"
              className="h-8 min-w-0 rounded-md border border-border bg-transparent px-2 text-sm"
              value={grantScopes}
              disabled={selectedId === null || writesDisabled || busyAction !== null}
              onChange={(event) => onGrantScopes(event.target.value)}
            />
          </label>
          <Button
            size="sm"
            outlined
            type="submit"
            disabled={selectedId === null || writesDisabled || busyAction !== null}
            aria-disabled={selectedId === null || writesDisabled || busyAction !== null}
            aria-busy={busyAction === "grant"}
            data-testid="capg-grant-save"
          >
            {busyAction === "grant" ? "授权中…" : "授权"}
          </Button>
          {grantError ? (
            <p className="m-0 min-w-0 break-words text-xs text-destructive" data-testid="capg-grant-form-error">
              {grantError}
            </p>
          ) : null}
        </form>

        <form
          className="flex min-w-0 flex-wrap items-end gap-2"
          data-testid="capg-revoke-form"
          onSubmit={(event) => {
            event.preventDefault();
            onRevoke();
          }}
        >
          <label className="flex min-w-0 flex-col gap-1 text-xs" htmlFor="capg-revoke-employee">
            <span className="text-muted-foreground">员工 ID</span>
            <input
              id="capg-revoke-employee"
              data-testid="capg-revoke-employee"
              type="text"
              className="h-8 min-w-0 rounded-md border border-border bg-transparent px-2 text-sm"
              value={revokeEmployee}
              disabled={selectedId === null || writesDisabled || busyAction !== null}
              onChange={(event) => onRevokeEmployee(event.target.value)}
            />
          </label>
          <Button
            size="sm"
            outlined
            type="submit"
            disabled={selectedId === null || writesDisabled || busyAction !== null}
            aria-disabled={selectedId === null || writesDisabled || busyAction !== null}
            aria-busy={busyAction === "revoke"}
            data-testid="capg-revoke-save"
          >
            {busyAction === "revoke" ? "撤销中…" : "撤销授权"}
          </Button>
          {revokeError ? (
            <p className="m-0 min-w-0 break-words text-xs text-destructive" data-testid="capg-revoke-form-error">
              {revokeError}
            </p>
          ) : null}
        </form>

        <form
          className="flex min-w-0 flex-wrap items-end gap-2"
          data-testid="capg-check-form"
          onSubmit={(event) => {
            event.preventDefault();
            onCheck();
          }}
        >
          <label className="flex min-w-0 flex-col gap-1 text-xs" htmlFor="capg-check-employee">
            <span className="text-muted-foreground">员工 ID</span>
            <input
              id="capg-check-employee"
              data-testid="capg-check-employee"
              type="text"
              className="h-8 min-w-0 rounded-md border border-border bg-transparent px-2 text-sm"
              value={checkEmployee}
              disabled={selectedId === null}
              onChange={(event) => onCheckEmployee(event.target.value)}
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs" htmlFor="capg-check-scope">
            <span className="text-muted-foreground">授权范围</span>
            <input
              id="capg-check-scope"
              data-testid="capg-check-scope"
              type="text"
              className="h-8 min-w-0 rounded-md border border-border bg-transparent px-2 text-sm"
              value={checkScope}
              disabled={selectedId === null}
              onChange={(event) => onCheckScope(event.target.value)}
            />
          </label>
          <Button
            size="sm"
            outlined
            type="submit"
            disabled={selectedId === null || checkState.status === "busy"}
            aria-disabled={selectedId === null || checkState.status === "busy"}
            aria-busy={checkState.status === "busy"}
            prefix={<Search className="h-3.5 w-3.5" />}
            data-testid="capg-check-save"
          >
            {checkState.status === "busy" ? "检查中…" : "检查"}
          </Button>
          {checkError ? (
            <p className="m-0 min-w-0 break-words text-xs text-destructive" data-testid="capg-check-form-error">
              {checkError}
            </p>
          ) : null}
        </form>

        {checkState.status === "done" ? (
          <div role="status" aria-live="polite" className="flex min-w-0 flex-col gap-1" data-testid="capg-check-result">
            <p className={`m-0 min-w-0 break-words text-sm ${checkState.result?.allowed === true ? themedBody : "text-destructive"}`}>
              {checkState.result === null
                ? "检查没有返回可解读的结果。"
                : checkState.result.allowed === true
                ? "允许：这个员工在这个范围上可以用这条能力。"
                : checkState.result.allowed === false
                ? "不允许：这个员工在这个范围上不能用这条能力。"
                : "服务没有给出允许与否的答复。"}
            </p>
            {checkState.result?.reason ? (
              <p className="m-0 max-w-prose break-words text-xs text-muted-foreground" data-testid="capg-check-reason">
                服务原文：{checkState.result.reason}
              </p>
            ) : null}
          </div>
        ) : null}
        {checkState.status === "error" ? (
          <div role="alert" className="flex min-w-0 flex-col gap-1" data-testid="capg-check-error">
            <p className="m-0 max-w-prose break-words text-xs text-destructive">{checkState.message}</p>
            <RequestIdLine requestId={checkState.requestId} testId="capg-check-error-rid" />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function RegisterCard({
  writesDisabled,
  busy,
  fields,
  onField,
  formError,
  onSubmit,
}: {
  writesDisabled: boolean;
  busy: boolean;
  fields: { id: string; type: string; version: string; owner: string; source: string; signature: string; risk: string; scopes: string };
  onField: (key: keyof typeof fields, value: string) => void;
  formError: string | null;
  onSubmit: () => void;
}): ReactNode {
  const inputClass = "h-8 min-w-0 rounded-md border border-border bg-transparent px-2 text-sm";
  return (
    <Card className="border-border bg-card" data-testid="capg-register-card">
      <CardContent className="flex min-w-0 flex-col gap-3 px-4 py-4">
        <header className="flex min-w-0 flex-wrap items-center gap-2">
          <Plus className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <h2 className={`m-0 min-w-0 break-words text-sm font-semibold ${themedBody}`}>注册新能力</h2>
        </header>
        <p className="m-0 max-w-prose break-words text-xs text-muted-foreground">
          保存要走控制台写入口（登录、CSRF、幂等键）；类型为 tool / mcp / skill，风险为 low / medium / high，
          版本、负责人、来源必填；能力 ID 与签名可留空。
        </p>
        <form
          className="flex min-w-0 flex-wrap items-end gap-3"
          data-testid="capg-register-form"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <label className="flex min-w-0 flex-col gap-1 text-xs" htmlFor="capg-register-id">
            <span className="text-muted-foreground">能力 ID（可选）</span>
            <input id="capg-register-id" data-testid="capg-register-id" type="text" className={inputClass} value={fields.id} disabled={writesDisabled || busy} onChange={(event) => onField("id", event.target.value)} />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs" htmlFor="capg-register-type">
            <span className="text-muted-foreground">类型</span>
            <input id="capg-register-type" data-testid="capg-register-type" type="text" className={inputClass} value={fields.type} disabled={writesDisabled || busy} onChange={(event) => onField("type", event.target.value)} />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs" htmlFor="capg-register-risk">
            <span className="text-muted-foreground">风险等级</span>
            <input id="capg-register-risk" data-testid="capg-register-risk" type="text" className={inputClass} value={fields.risk} disabled={writesDisabled || busy} onChange={(event) => onField("risk", event.target.value)} />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs" htmlFor="capg-register-version">
            <span className="text-muted-foreground">版本</span>
            <input id="capg-register-version" data-testid="capg-register-version" type="text" className={inputClass} value={fields.version} disabled={writesDisabled || busy} onChange={(event) => onField("version", event.target.value)} />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs" htmlFor="capg-register-owner">
            <span className="text-muted-foreground">负责人</span>
            <input id="capg-register-owner" data-testid="capg-register-owner" type="text" className={inputClass} value={fields.owner} disabled={writesDisabled || busy} onChange={(event) => onField("owner", event.target.value)} />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs" htmlFor="capg-register-source">
            <span className="text-muted-foreground">来源</span>
            <input id="capg-register-source" data-testid="capg-register-source" type="text" className={inputClass} value={fields.source} disabled={writesDisabled || busy} onChange={(event) => onField("source", event.target.value)} />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs" htmlFor="capg-register-signature">
            <span className="text-muted-foreground">签名（可选）</span>
            <input id="capg-register-signature" data-testid="capg-register-signature" type="text" className={inputClass} value={fields.signature} disabled={writesDisabled || busy} onChange={(event) => onField("signature", event.target.value)} />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-xs" htmlFor="capg-register-scopes">
            <span className="text-muted-foreground">授权范围（逗号分隔，可选）</span>
            <input id="capg-register-scopes" data-testid="capg-register-scopes" type="text" className={inputClass} value={fields.scopes} disabled={writesDisabled || busy} onChange={(event) => onField("scopes", event.target.value)} />
          </label>
          <Button
            size="sm"
            outlined
            type="submit"
            disabled={writesDisabled || busy}
            aria-disabled={writesDisabled || busy}
            aria-busy={busy}
            data-testid="capg-register-save"
          >
            {busy ? "注册中…" : "注册"}
          </Button>
          {formError ? (
            <p className="m-0 min-w-0 break-words text-xs text-destructive" data-testid="capg-register-form-error">
              {formError}
            </p>
          ) : null}
        </form>
      </CardContent>
    </Card>
  );
}

function WriteStatus({ write }: { write: { label: string; outcome: WriteOutcome } }): ReactNode {
  const { outcome } = write;
  const sentence = outcome.ok
    ? `${write.label}已保存。`
    : outcome.kind === "no_session"
    ? "需要登录后才能提交：这次没有保存任何修改。"
    : outcome.kind === "readonly"
    ? "本环境的写口未开放（控制台处于只读模式），这次修改没有保存。"
    : outcome.kind === "forbidden"
    ? "你没有执行这次修改的权限，这次没有保存任何修改；需要时请联系工作区管理员。"
    : outcome.kind === "conflict"
    ? "服务拒绝了这次修改：这次没有保存。"
    : outcome.kind === "network"
    ? "请求没有到达控制台服务（网络或网关不通），这次修改没有保存。"
    : "这次修改没有被服务接受，没有保存。";
  return (
    <Card
      role="status"
      aria-live="polite"
      className={outcome.ok ? "border-border bg-card" : "border-destructive/40 bg-destructive/5"}
      data-testid="capg-write-status"
      data-kind={outcome.kind}
    >
      <CardContent className="flex min-w-0 flex-col items-start gap-2 px-4 py-3">
        <p className={`m-0 max-w-prose break-words text-sm ${outcome.ok ? themedBody : "text-destructive"}`}>{sentence}</p>
        {!outcome.ok && outcome.message ? (
          <p className="m-0 max-w-prose break-words text-xs text-muted-foreground" data-testid="capg-write-message">
            服务原文：{outcome.message}
          </p>
        ) : null}
        <RequestIdLine requestId={outcome.requestId} testId="capg-write-request-id" />
      </CardContent>
    </Card>
  );
}

function DeniedPanel({ requestId }: { requestId: string | null }): ReactNode {
  return (
    <Card role="alert" aria-label="能力治理不可用" className="border-border bg-card" data-testid="capg-denied">
      <CardContent className="flex min-w-0 flex-col items-center gap-2 px-4 py-10 text-center">
        <ShieldAlert className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
        <p className={`m-0 min-w-0 break-words text-sm ${themedBody}`}>暂时看不到能力治理</p>
        <p className="m-0 max-w-prose break-words text-xs text-muted-foreground">
          这块内容要么尚未对你开放，要么当前环境还没有提供它。这里不会显示任何猜测的能力清单、授权关系或风险等级。
          需要管理能力时，请联系工作区管理员。
        </p>
        <RequestIdLine requestId={requestId} testId="capg-denied-request-id" />
      </CardContent>
    </Card>
  );
}

function ErrorPanel({ failure, onRetry }: { failure: Failure | null; onRetry: () => void }): ReactNode {
  return (
    <Card
      role="alert"
      title={failure?.technical ?? undefined}
      className="border-destructive/40 bg-destructive/5"
      data-testid="capg-error"
    >
      <CardContent className="flex min-w-0 flex-col items-start gap-2 px-4 py-6">
        <div className="flex min-w-0 items-center gap-2 text-sm text-destructive">
          <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">能力治理没能读出来</span>
        </div>
        <p className="m-0 max-w-prose break-words text-xs text-muted-foreground">
          {failure?.status === 0
            ? "连不上控制台服务，能力清单没有读到。请确认服务已经启动，然后重试。"
            : failure?.status === 401
            ? "登录状态已经失效，请刷新页面重新登录后再看这一页。"
            : failure?.status === 429
            ? "请求太频繁了，请稍等一会儿再重试。"
            : failure?.status !== undefined && failure.status >= 500
            ? "控制台服务在处理这次读取时出了错，能力清单没有拿到，请稍后重试。"
            : "能力治理这次没有读出来，请稍后重试。"}
        </p>
        <RequestIdLine requestId={failure?.requestId ?? null} testId="capg-error-request-id" />
        {failure?.technical ? (
          <TechnicalDisclosure lines={[failure.technical]} testId="capg-error-details" />
        ) : null}
        <Button size="sm" outlined onClick={onRetry} prefix={<RefreshCw className="h-3.5 w-3.5" />} data-testid="capg-error-retry">
          重试
        </Button>
      </CardContent>
    </Card>
  );
}

export function CapabilityGovernancePage(): ReactNode {
  const [attempt, setAttempt] = useState(0);
  const [listState, setListState] = useState<ListState>(PENDING_LIST);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailState, setDetailState] = useState<DetailState | null>(null);
  const [grantsState, setGrantsState] = useState<GrantsState | null>(null);
  const [checkState, setCheckState] = useState<CheckState>({ status: "idle" });
  const [write, setWrite] = useState<{ label: string; outcome: WriteOutcome } | null>(null);
  const [writesDisabled, setWritesDisabled] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [grantEmployee, setGrantEmployee] = useState("");
  const [grantScopes, setGrantScopes] = useState("");
  const [revokeEmployee, setRevokeEmployee] = useState("");
  const [checkEmployee, setCheckEmployee] = useState("");
  const [checkScope, setCheckScope] = useState("");
  const [grantError, setGrantError] = useState<string | null>(null);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [registerFields, setRegisterFields] = useState({
    id: "",
    type: "",
    version: "",
    owner: "",
    source: "",
    signature: "",
    risk: "",
    scopes: "",
  });
  const [registerBusy, setRegisterBusy] = useState(false);
  const [registerError, setRegisterError] = useState<string | null>(null);

  const reloadList = useCallback(() => {
    setListState(PENDING_LIST);
    setAttempt((value) => value + 1);
  }, []);

  const loadDetailAndGrants = useCallback((capabilityId: string) => {
    setDetailState(PENDING_DETAIL);
    setGrantsState(PENDING_GRANTS);
    setCheckState({ status: "idle" });
    setCheckError(null);
    void Promise.allSettled([
      fetchJSON<unknown>(`${CAPABILITY_PATH}?id=${encodeURIComponent(capabilityId)}`, undefined, { allowUnauthorized: true }),
      fetchJSON<unknown>(`${CAPABILITY_GRANTS_PATH}?capabilityId=${encodeURIComponent(capabilityId)}`, undefined, { allowUnauthorized: true }),
    ]).then(([detailResult, grantsResult]) => {
      if (detailResult.status === "fulfilled") {
        const row = readCapability(detailResult.value);
        setDetailState(row === null ? { status: "error", row: null, failure: { status: -1, requestId: null, technical: "unexpected detail payload shape", code: null }, probe: "detail -> 200 (shape)" } : { status: "ready", row, failure: null, probe: "detail -> 200" });
      } else {
        const outcome = probeOf(detailResult.reason);
        setDetailState({ status: outcome.kind, row: null, failure: { status: outcome.status, requestId: outcome.requestId, technical: outcome.technical, code: outcome.code }, probe: `detail -> ${outcome.status}` });
      }
      if (grantsResult.status === "fulfilled") {
        const rows = readGrants(grantsResult.value);
        setGrantsState(rows === null ? { status: "error", rows: [], failure: { status: -1, requestId: null, technical: "unexpected grants payload shape", code: null }, probe: "grants -> 200 (shape)" } : { status: "ready", rows, failure: null, probe: "grants -> 200" });
      } else {
        const outcome = probeOf(grantsResult.reason);
        setGrantsState({ status: outcome.kind, rows: [], failure: { status: outcome.status, requestId: outcome.requestId, technical: outcome.technical, code: outcome.code }, probe: `grants -> ${outcome.status}` });
      }
    });
  }, []);

  useEffect(() => {
    let alive = true;
    void fetchJSON<unknown>(CAPABILITIES_PATH, undefined, { allowUnauthorized: true })
      .then((payload) => {
        if (!alive) return;
        const rows = readCapabilities(payload);
        if (rows === null) {
          setListState({ phase: "error", rows: [], failure: { status: -1, requestId: null, technical: "unexpected capabilities payload shape", code: null }, probe: `${CAPABILITIES_PATH} -> 200 (shape)` });
        } else {
          setListState({ phase: "ready", rows, failure: null, probe: `${CAPABILITIES_PATH} -> 200` });
        }
      })
      .catch((err: unknown) => {
        if (!alive) return;
        const outcome = probeOf(err);
        setListState({
          phase: outcome.kind,
          rows: [],
          failure: { status: outcome.status, requestId: outcome.requestId, technical: outcome.technical, code: outcome.code },
          probe: `${CAPABILITIES_PATH} -> ${outcome.status}${outcome.code ? ` ${outcome.code}` : ""}`,
        });
      });
    return () => {
      alive = false;
    };
  }, [attempt]);

  useEffect(() => {
    if (selectedId === null) return;
    loadDetailAndGrants(selectedId);
  }, [selectedId, loadDetailAndGrants, attempt]);

  const onRegister = useCallback(() => {
    const error = registerFormError(registerFields);
    if (error) {
      setRegisterError(error);
      return;
    }
    setRegisterError(null);
    const body: {
      id?: string;
      type: string;
      version: string;
      owner: string;
      source: string;
      signature?: string;
      risk: string;
      allowedScopes?: string[];
    } = {
      type: registerFields.type.trim(),
      version: registerFields.version.trim(),
      owner: registerFields.owner.trim(),
      source: registerFields.source.trim(),
      risk: registerFields.risk.trim(),
    };
    if (registerFields.id.trim() !== "") body.id = registerFields.id.trim();
    if (registerFields.signature.trim() !== "") body.signature = registerFields.signature.trim();
    const scopes = registerFields.scopes.trim();
    if (scopes !== "") body.allowedScopes = scopes.split(",").map((item) => item.trim()).filter((item) => item !== "");
    setRegisterBusy(true);
    void registerCapability(body).then((outcome) => {
      setRegisterBusy(false);
      setWrite({ label: "能力注册", outcome });
      if (outcome.kind === "readonly") setWritesDisabled(true);
      if (outcome.ok) {
        setRegisterFields({ id: "", type: "", version: "", owner: "", source: "", signature: "", risk: "", scopes: "" });
        reloadList();
      }
    });
  }, [registerFields, reloadList]);

  const runAction = useCallback(
    (label: string, action: string, run: () => Promise<WriteOutcome>, onOk?: () => void) => {
      if (writesDisabled) return;
      setBusyAction(action);
      void run().then((outcome) => {
        setBusyAction(null);
        setWrite({ label, outcome });
        if (outcome.kind === "readonly") setWritesDisabled(true);
        if (outcome.ok) {
          if (onOk) onOk();
          else reloadList();
        }
      });
    },
    [writesDisabled, reloadList],
  );

  const onApprove = useCallback(() => {
    if (selectedId === null) return;
    const id = selectedId;
    runAction("能力批准", "approve", () => approveCapability(id), () => loadDetailAndGrants(id));
  }, [selectedId, runAction, loadDetailAndGrants]);

  const onDisable = useCallback(() => {
    if (selectedId === null) return;
    const id = selectedId;
    runAction("能力停用", "disable", () => disableCapability(id), () => loadDetailAndGrants(id));
  }, [selectedId, runAction, loadDetailAndGrants]);

  const onGrant = useCallback(() => {
    if (selectedId === null) return;
    const error = grantFormError(grantEmployee);
    if (error) {
      setGrantError(error);
      return;
    }
    setGrantError(null);
    const id = selectedId;
    const scopes = grantScopes.trim();
    runAction(
      "能力授权",
      "grant",
      () =>
        grantCapability({
          capabilityId: id,
          employeeId: grantEmployee.trim(),
          scopes: scopes === "" ? undefined : scopes.split(",").map((item) => item.trim()).filter((item) => item !== ""),
        }),
      () => loadDetailAndGrants(id),
    );
  }, [selectedId, grantEmployee, grantScopes, runAction, loadDetailAndGrants]);

  const onRevoke = useCallback(() => {
    if (selectedId === null) return;
    const error = grantFormError(revokeEmployee);
    if (error) {
      setRevokeError(error);
      return;
    }
    setRevokeError(null);
    const id = selectedId;
    runAction("授权撤销", "revoke", () => revokeGrant({ capabilityId: id, employeeId: revokeEmployee.trim() }), () => loadDetailAndGrants(id));
  }, [selectedId, revokeEmployee, runAction, loadDetailAndGrants]);

  const onCheck = useCallback(() => {
    if (selectedId === null) return;
    const error = checkFormError(checkEmployee, checkScope);
    if (error) {
      setCheckError(error);
      return;
    }
    setCheckError(null);
    setCheckState({ status: "busy" });
    const id = selectedId;
    void fetchJSON<unknown>(
      `${CAPABILITY_CHECK_PATH}?capabilityId=${encodeURIComponent(id)}&employeeId=${encodeURIComponent(checkEmployee.trim())}&scope=${encodeURIComponent(checkScope.trim())}`,
      undefined,
      { allowUnauthorized: true },
    )
      .then((payload) => {
        setCheckState({ status: "done", result: readCheck(payload) });
      })
      .catch((err: unknown) => {
        if (err instanceof Error && "status" in err) {
          const apiErr = err as { status: number; requestId?: string; body?: string };
          setCheckState({
            status: "error",
            message: `检查没有完成：HTTP ${apiErr.status}。`,
            requestId: apiErr.requestId ?? null,
          });
        } else {
          setCheckState({ status: "error", message: "检查没有完成：请求没有到达控制台服务。", requestId: null });
        }
      });
  }, [selectedId, checkEmployee, checkScope]);

  const phase = listState.phase;
  const summary =
    phase === "ready"
      ? `能力目录已接入；共 ${listState.rows.length} 条${selectedId ? `；已选 ${selectedId}` : ""}。`
      : phase === "unwired"
      ? "能力治理未接入：这个环境没有可读的能力清单路由。"
      : null;

  return (
    <div className="flex min-w-0 flex-col gap-4" data-testid="capg-page" data-page="capabilities-governance">
      <header className="flex min-w-0 flex-col gap-1">
        <h2 className={`m-0 min-w-0 break-words text-xl font-semibold ${themedBody}`}>能力治理</h2>
        <p className="m-0 max-w-prose break-words text-xs text-muted-foreground">
          这一页读能力目录与授权记录，并提供注册、批准、停用、授权、撤销与检查；服务没给的项记 `—`，
          写入口未开放时表单会诚实禁用，不会报告假的保存成功。
        </p>
      </header>

      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Button
          size="sm"
          outlined
          onClick={reloadList}
          disabled={phase === "loading"}
          aria-busy={phase === "loading"}
          prefix={<RefreshCw className="h-3.5 w-3.5" />}
          data-testid="capg-refresh"
        >
          重新读取
        </Button>
        {summary ? (
          <p className="m-0 min-w-0 break-words text-xs text-muted-foreground" data-testid="capg-summary">
            {summary}
          </p>
        ) : null}
      </div>

      {phase === "loading" ? <LoadingPanel testId="capg-loading" /> : null}
      {phase === "denied" ? <DeniedPanel requestId={listState.failure?.requestId ?? null} /> : null}
      {phase === "error" ? <ErrorPanel failure={listState.failure} onRetry={reloadList} /> : null}
      {phase === "unwired" ? (
        <Card role="alert" className="border-border bg-card" data-testid="capg-unwired">
          <CardContent className="flex min-w-0 flex-col gap-1 px-4 py-6">
            <p className={`m-0 min-w-0 break-words text-sm ${themedBody}`}>能力治理未接入</p>
            <p className="m-0 max-w-prose break-words text-xs text-muted-foreground">
              这个环境没有可读的能力清单路由（{CAPABILITIES_PATH} 返回未接入）。这里不会显示任何猜测的能力清单或授权关系。
            </p>
            <RequestIdLine requestId={listState.failure?.requestId ?? null} testId="capg-unwired-rid" />
          </CardContent>
        </Card>
      ) : null}

      {phase === "ready" ? (
        <>
          <Card className="border-border bg-card" data-testid="capg-list">
            <CardContent className="flex min-w-0 flex-col gap-2 px-4 py-4">
              <header className="flex min-w-0 flex-wrap items-center gap-2">
                <Inbox className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <h2 className={`m-0 min-w-0 break-words text-sm font-semibold ${themedBody}`}>能力目录</h2>
                <Badge testId="capg-list-count">{listState.rows.length} 条</Badge>
              </header>
              {listState.rows.length === 0 ? (
                <div className="flex min-w-0 flex-col items-start gap-1" data-testid="capg-list-empty">
                  <p className={`m-0 min-w-0 break-words text-sm ${themedBody}`}>能力目录现在是空的。</p>
                  <p className="m-0 max-w-prose break-words text-xs text-muted-foreground">
                    这只表示还没有注册过能力，不代表系统没有能力。
                  </p>
                </div>
              ) : (
                <ul className="m-0 flex min-w-0 list-none flex-col gap-0 p-0" data-testid="capg-list-rows">
                  {listState.rows.map((row, index) => (
                    <CapabilityListItem
                      key={row.id ?? `row-${index}`}
                      row={row}
                      selected={row.id !== null && row.id === selectedId}
                      onSelect={() => {
                        if (row.id === null) return;
                        setSelectedId(row.id === selectedId ? null : row.id);
                      }}
                    />
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {selectedId !== null ? (
            <>
              {detailState ? <DetailCard detail={detailState} writesDisabled={writesDisabled} busyAction={busyAction} onApprove={onApprove} onDisable={onDisable} /> : null}
              {grantsState ? (
                <GrantsCard
                  grants={grantsState}
                  selectedId={selectedId}
                  writesDisabled={writesDisabled}
                  busyAction={busyAction}
                  grantEmployee={grantEmployee}
                  grantScopes={grantScopes}
                  onGrantEmployee={(value) => {
                    setGrantEmployee(value);
                    setGrantError(null);
                  }}
                  onGrantScopes={setGrantScopes}
                  onGrant={onGrant}
                  revokeEmployee={revokeEmployee}
                  onRevokeEmployee={(value) => {
                    setRevokeEmployee(value);
                    setRevokeError(null);
                  }}
                  onRevoke={onRevoke}
                  checkEmployee={checkEmployee}
                  checkScope={checkScope}
                  onCheckEmployee={(value) => {
                    setCheckEmployee(value);
                    setCheckError(null);
                  }}
                  onCheckScope={(value) => {
                    setCheckScope(value);
                    setCheckError(null);
                  }}
                  onCheck={onCheck}
                  checkState={checkState}
                  grantError={grantError}
                  checkError={checkError}
                  revokeError={revokeError}
                />
              ) : null}
            </>
          ) : null}

          <RegisterCard
            writesDisabled={writesDisabled}
            busy={registerBusy}
            fields={registerFields}
            onField={(key, value) => {
              setRegisterFields((prev) => ({ ...prev, [key]: value }));
              setRegisterError(null);
            }}
            formError={registerError}
            onSubmit={onRegister}
          />

          {writesDisabled ? (
            <Card role="alert" className="border-border bg-card" data-testid="capg-write-readonly">
              <CardContent className="flex min-w-0 items-start gap-2 px-4 py-3">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <p className="m-0 max-w-prose break-words text-xs text-muted-foreground">
                  本环境的写口未开放（控制台处于只读模式）：表单已禁用，不会提交，也不会报告成功。
                </p>
              </CardContent>
            </Card>
          ) : null}
        </>
      ) : null}

      {write ? <WriteStatus write={write} /> : null}

      <TechnicalDisclosure
        lines={[
          `清单路径：${listState.probe}`,
          selectedId ? `详情选择：${selectedId}` : "详情选择：未选",
          `缺口：${GAP}`,
        ]}
        testId="capg-tech-details"
      />
    </div>
  );
}

export default CapabilityGovernancePage;