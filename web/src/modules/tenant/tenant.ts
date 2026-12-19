// Module: tenant — 租户与配额（identity tenant 槽）
//
// 租户资料与配额上限来自平台实时读口（经 BFF 汇总为一条只读路由），当前网点
// 统计（员工/运行）另读。配额语义由平台定义：-1=不限、0=禁止、正数=上限，
// 一律原样呈现——既不折成 0，也不跨资源求和。
// A missing number is never replaced by 0.

import { daysAgoWindow } from '../duty/format';
import { SESSION_REQUIRED_GUIDANCE } from '@/lib/api-error';
import { failureCopy } from '@/components/console/failureCopy';

export interface UsageRead {
  /** null means the endpoint answered but the shape did not carry a usable total. */
  value: number | null;
  /** Why the value is null, in human language. */
  reason: string | null;
  /** Source timestamp from the payload only; the browser clock is never substituted. */
  asOf: string | null;
  /** Why the source timestamp is unknown, in human language. */
  asOfReason: string | null;
  requestId: string | null;
}

export type RowState =
  | { kind: 'loading' }
  | { kind: 'ready'; usage: UsageRead }
  | { kind: 'error'; message: string; requestId: string | null; status: number };

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function stamp(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function sourceTime(body: Record<string, unknown> | null): {
  asOf: string | null;
  asOfReason: string | null;
} {
  const raw = stamp(body?.asOf) ?? stamp(body?.as_of) ?? stamp(body?.generatedAt) ?? stamp(body?.generated_at);
  if (!raw) {
    return { asOf: null, asOfReason: '平台响应没有带采集时间，不能用浏览器时间代替；数据截至时间未知。' };
  }
  const shown = formatBeijing(raw);
  if (shown === '—') {
    return { asOf: null, asOfReason: '平台采集时间无法解析；数据截至时间未知。' };
  }
  return { asOf: shown, asOfReason: null };
}

export function formatBeijing(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}

/** 8-character short code; IDs never reach the page in full. */
export function shortTenantId(value: string | null): string {
  if (!value) return '—';
  const compact = value.replace(/[^0-9a-zA-Z]/g, '');
  if (!compact) return '—';
  return compact.length <= 8 ? compact.toUpperCase() : compact.slice(-8).toUpperCase();
}

export function readEmployeeUsage(payload: unknown): UsageRead {
  const body = record(payload);
  const time = sourceTime(body);
  const total = count(body?.total);
  if (total !== null) {
    return { value: total, reason: null, ...time, requestId: null };
  }
  const by = record(body?.byLifecycle) ?? record(body?.by_lifecycle);
  if (by) {
    const active = count(by.active);
    const paused = count(by.paused);
    const offboarding = count(by.offboarding);
    if (active !== null && paused !== null && offboarding !== null) {
      return { value: active + paused + offboarding, reason: null, ...time, requestId: null };
    }
  }
  return {
    value: null,
    reason: '员工统计已返回，但没有给出可用的员工总数；这里不补 0。',
    ...time,
    requestId: null,
  };
}

export function readRunUsage(payload: unknown): UsageRead {
  const body = record(payload);
  const time = sourceTime(body);
  const totals = record(body?.totals);
  const total = count(totals?.runs);
  if (total !== null) {
    return { value: total, reason: null, ...time, requestId: null };
  }
  return {
    value: null,
    reason: '运行统计已返回，但没有给出可用的运行总数；这里不补 0。',
    ...time,
    requestId: null,
  };
}

export function runWindow(): { from: string; to: string } {
  return daysAgoWindow(7);
}

export function requestIdOf(error: unknown): string | null {
  const candidate = error as { requestId?: unknown };
  return typeof candidate?.requestId === 'string' && candidate.requestId ? candidate.requestId : null;
}

export function statusOf(error: unknown): number {
  const candidate = error as { status?: unknown };
  return typeof candidate?.status === 'number' ? candidate.status : 0;
}

/** Human sentence, never an HTTP code or upstream body. */
export function messageFor(error: unknown): string {
  const status = statusOf(error);
  if (status === 401) return SESSION_REQUIRED_GUIDANCE;
  if (status === 403) return '当前账号没有查看租户用量的权限。';
  if (status === 404) return '这项数据还没有接入；请联系管理员开通后重试。';
  if (status === 0) return '控制台暂时没有回应，请稍后重试。';
  if (status >= 500) return '数据服务暂时没有响应，请稍后重试。';
  return failureCopy('read_failed').headline;
}

export interface ForcedState {
  kind: 'loading' | 'empty' | 'error';
}

// ---- 平台租户资料与配额 --------------------------------------------------
//
// 平台读口（BFF 一次汇总）：租户资料 + 每种资源的额度与用量。字段缺失一律
// null，页面显示「—」并说明原因；-1 由 quotaLimitText 显示成「不限」。

export interface TenantProfileRead {
  id: string | null;
  name: string | null;
  code: string | null;
  status: string | null;
  lastAccessAt: string | null;
}

export interface QuotaRow {
  resourceType: string;
  roleQuota: number | null;
  tenantQuota: number | null;
  tenantUsed: number | null;
  userUsed: number | null;
  effective: number | null;
}

export type QuotaState =
  | { kind: 'loading' }
  | {
      kind: 'ready';
      tenant: TenantProfileRead | null;
      tenantProblem: string | null;
      quotas: QuotaRow[];
      quotaProblem: string | null;
      asOf: string | null;
      asOfReason: string | null;
      requestId: string | null;
    }
  | { kind: 'error'; message: string; requestId: string | null; status: number };

export const QUOTA_RESOURCES: Record<string, { label: string; unit: string }> = {
  knowledge_space: { label: '知识空间', unit: '个' },
  knowledge_space_file: { label: '知识空间存储', unit: 'GB' },
  knowledge_space_subscribe: { label: '订阅的知识空间', unit: '个' },
  channel: { label: '频道', unit: '个' },
  channel_subscribe: { label: '订阅的频道', unit: '个' },
  info_source_subscribe: { label: '订阅的信息源', unit: '个' },
  workflow: { label: '工作流', unit: '个' },
  assistant: { label: '助手', unit: '个' },
  tool: { label: '工具', unit: '个' },
  dashboard: { label: '仪表盘', unit: '个' },
  storage_gb: { label: '租户存储', unit: 'GB' },
  user_count: { label: '租户用户数', unit: '人' },
  model_tokens_monthly: { label: '月度模型 token', unit: 'token' },
};

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function quotaRow(value: unknown): QuotaRow | null {
  const body = record(value);
  const kind = typeof body?.resourceType === 'string' ? body.resourceType.trim() : '';
  if (!kind) return null;
  return {
    resourceType: kind,
    roleQuota: finite(body?.roleQuota),
    tenantQuota: finite(body?.tenantQuota),
    tenantUsed: finite(body?.tenantUsed),
    userUsed: finite(body?.userUsed),
    effective: finite(body?.effective),
  };
}

function tenantProfile(value: unknown): TenantProfileRead | null {
  const body = record(value);
  if (!body) return null;
  const id = typeof body.id === 'number' || typeof body.id === 'string' ? String(body.id) : null;
  return {
    id,
    name: stamp(body.name),
    code: stamp(body.code),
    status: stamp(body.status),
    lastAccessAt: stamp(body.lastAccessAt),
  };
}

/** Why a half of the platform read is missing, in human language. */
export function platformProblem(kind: string | null): string | null {
  if (!kind) return null;
  if (kind === 'unauthorized') return '平台登录态已失效，暂时读不到这部分数据；刷新知识库登录后重试。';
  if (kind === 'empty') return '平台数据源有回应，但没有返回可展示的数据。';
  return '平台服务暂时没有回应，这部分数据先空着。';
}

export function readTenantQuota(payload: unknown): Extract<QuotaState, { kind: 'ready' }> {
  const body = record(payload);
  const time = sourceTime(body);
  const raw = body?.quotas;
  const quotas = Array.isArray(raw)
    ? raw.map(quotaRow).filter((row): row is QuotaRow => row !== null)
    : [];
  const tenant = tenantProfile(body?.tenant);
  return {
    kind: 'ready',
    tenant,
    tenantProblem: tenant
      ? null
      : platformProblem(typeof body?.tenantError === 'string' ? body.tenantError : 'empty'),
    quotas,
    quotaProblem: quotas.length
      ? null
      : platformProblem(typeof body?.quotaError === 'string' ? body.quotaError : 'empty'),
    asOf: time.asOf,
    asOfReason: time.asOfReason,
    requestId: null,
  };
}

/** 上限文案：-1=不限、0=禁止、正数=上限；null 是「未给出」，不是 0。 */
export function quotaLimitText(value: number | null): string {
  if (value === null) return '—';
  if (value === -1) return '不限';
  if (value === 0) return '禁用';
  return String(value);
}

/** 用量文案：整数原样；小数最多两位，正但小于 0.01 显示「<0.01」，不折成 0。 */
export function quotaUsedText(value: number | null): string {
  if (value === null) return '—';
  if (Number.isInteger(value)) return String(value);
  if (value > 0 && value < 0.01) return '<0.01';
  if (value < 0 && value > -0.01) return '>-0.01';
  return String(Math.round(value * 100) / 100);
}

/** 剩余量只由同一资源的「生效上限 − 本人已用」得出；不限与未知都不算。 */
export function quotaRemainingText(row: QuotaRow): string {
  if (row.effective === null) return '—';
  if (row.effective === -1) return '不限';
  if (row.effective === 0) return '禁用';
  if (row.userUsed === null) return '—';
  const left = row.effective - row.userUsed;
  return left < 0 ? `已超出 ${quotaUsedText(Math.abs(left))}` : quotaUsedText(left);
}

export function tenantStatusText(value: string | null): string {
  if (!value) return '—';
  const known: Record<string, string> = {
    active: '使用中',
    inactive: '已停用',
    suspended: '已暂停',
    disabled: '已停用',
  };
  return known[value] ?? '状态未知';
}

export function readForced(params: URLSearchParams): ForcedState['kind'] | null {
  const raw = params.get('state');
  return raw === 'loading' || raw === 'empty' || raw === 'error' ? raw : null;
}