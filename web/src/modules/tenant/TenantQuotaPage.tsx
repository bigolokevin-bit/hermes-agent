// Module: tenant — 租户与配额（identity tenant 槽）
//
// The tenant profile and per-resource quota limits come from the platform read
// façade (one BFF route); employee and run counts are read separately. A
// missing number is —, never 0, and the platform's own semantics (-1 unlimited,
// 0 disabled) are shown as words. No App/shell/manifest files are touched.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { Copy, RefreshCw } from 'lucide-react';

import { Button } from '@nous-research/ui/ui/components/button';
import { Card, CardContent } from '@nous-research/ui/ui/components/card';

import { EmptyBlock } from '@/components/console/EmptyBlock';
import { copyTextToClipboard } from '@/lib/clipboard';
import { fetchJsonStrict } from '@/modules/models/fetchJson';

import {
  QUOTA_RESOURCES,
  formatBeijing,
  messageFor,
  quotaLimitText,
  quotaRemainingText,
  quotaUsedText,
  readEmployeeUsage,
  readForced,
  readRunUsage,
  readTenantQuota,
  requestIdOf,
  runWindow,
  statusOf,
  shortTenantId,
  tenantStatusText,
  type QuotaState,
  type RowState,
  type UsageRead,
} from './tenant';
import './tenant.css';

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; employee: RowState; runs: RowState; quota: QuotaState }
  | { kind: 'empty'; quota: QuotaState }
  | { kind: 'error'; message: string; requestId: string | null };

function RequestId({ id, testid = 'ten4-request-id' }: { id: string | null; testid?: string }): ReactNode {
  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle');
  if (!id) {
    return (
      <p className="text-xs text-muted-foreground" data-testid={testid}>
        本次请求未记录编号，可复制时间与操作路径反馈。
      </p>
    );
  }
  return (
    <p className="flex min-w-0 flex-wrap items-center gap-1 text-xs text-muted-foreground" data-testid={testid}>
      <span>请求编号：</span>
      <code className="min-w-0 break-all" title={id}>{id}</code>
      <button
        type="button"
        className="inline-flex items-center gap-1 underline underline-offset-2"
        aria-label="复制请求编号"
        onClick={() => {
          void copyTextToClipboard(id).then((ok) => setCopied(ok ? 'done' : 'failed'));
        }}
      >
        <Copy className="size-3" aria-hidden="true" />
        {copied === 'done' ? '已复制' : copied === 'failed' ? '复制失败，请手动选择' : '复制'}
      </button>
    </p>
  );
}

function rowFrom(result: PromiseSettledResult<unknown>, reader: (payload: unknown) => UsageRead): RowState {
  if (result.status === 'rejected') {
    return { kind: 'error', message: messageFor(result.reason), requestId: requestIdOf(result.reason), status: statusOf(result.reason) };
  }
  return { kind: 'ready', usage: reader(result.value) };
}

function usageText(row: RowState): string {
  if (row.kind === 'loading') return '读取中';
  if (row.kind === 'error') return '—';
  return row.usage.value === null ? '—' : String(row.usage.value);
}

function UsageRow({
  id,
  label,
  hint,
  row,
  source,
  unit,
}: {
  id: string;
  label: string;
  hint: string;
  row: RowState;
  source: string;
  unit: string;
}): ReactNode {
  const usage = row.kind === 'ready' ? row.usage : null;
  const shown = usageText(row);
  return (
    <div className="ten4-quota-row" data-testid={`ten4-quota-${id}`}>
      <div className="ten4-quota-head">
        <span className="ten4-quota-name">{label}</span>
        <span className="ten4-limit" title="平台配额按知识空间、工作流、助手等资源计量，不覆盖此指标">
          平台配额未覆盖此指标
        </span>
      </div>
      <p className="ten4-quota-hint">{hint}</p>
      <div className="ten4-quota-value">
        <span className="ten4-quota-label">当前用量</span>
        <strong>
          {shown}
          {shown === '—' ? '' : ` ${unit}`}
        </strong>
      </div>
      <p className="ten4-quota-remaining" data-testid={`ten4-remaining-${id}`} title="该指标没有平台配额，不计算剩余">
        剩余 —（无平台配额）
      </p>
      <p className="ten4-quota-source" data-testid={`ten4-source-${id}`}>
        来源：{source}
        {usage ? ` · 数据截至 ${usage.asOf ?? '时间未知'}` : ''}
      </p>
      {usage?.asOfReason ? (
        <p className="ten4-quota-error" data-testid={`ten4-asof-${id}`}>{usage.asOfReason}</p>
      ) : null}
      {row.kind === 'error' ? (
        <>
          <p className="ten4-quota-error">{row.message}</p>
          <RequestId id={row.requestId} testid={`ten4-request-id-${id}`} />
        </>
      ) : null}
      {usage?.reason ? <p className="ten4-quota-error">{usage.reason}</p> : null}
      <p className="ten4-quota-note">该指标没有平台配额定义，这里不显示 0 额度。</p>
    </div>
  );
}

function TenantProfile({ quota }: { quota: QuotaState }): ReactNode {
  const ready = quota.kind === 'ready' ? quota : null;
  const tenant = ready?.tenant ?? null;
  const problem =
    quota.kind === 'error' ? quota.message : ready ? ready.tenantProblem : null;
  return (
    <Card className="ten4-card" data-testid="ten4-profile">
      <CardContent className="ten4-card-body">
        <div className="ten4-card-head">
          <h2>租户基本信息</h2>
          <span className="ten4-gap-pill" title={problem ?? '来自平台租户资料读口'}>
            {quota.kind === 'loading' ? '读取中' : tenant ? '平台实时' : '待核实'}
          </span>
        </div>
        <p className="ten4-quota-source" data-testid="ten4-profile-source">
          {problem
            ? problem
            : tenant
              ? `来源：租户资料 · 数据截至 ${ready?.asOf ?? '时间未知'}`
              : '来源：租户资料 · 读取中'}
        </p>
        <dl className="ten4-kv">
          <div>
            <dt>租户名称</dt>
            <dd>
              {tenant?.name ?? '—'}
              {tenant?.name ? null : <span className="ten4-why">平台没有返回租户名称，不显示占位名称</span>}
            </dd>
          </div>
          <div>
            <dt>租户编号短码</dt>
            <dd title="只显示 8 位短码">
              {shortTenantId(tenant?.id ?? null)}
              {tenant?.id ? null : <span className="ten4-why">平台没有返回租户编号，不显示占位编号</span>}
            </dd>
          </div>
          <div>
            <dt>状态</dt>
            <dd>
              {tenantStatusText(tenant?.status ?? null)}
              {tenant?.status ? null : <span className="ten4-why">平台没有返回租户状态</span>}
            </dd>
          </div>
        </dl>
        {ready?.asOfReason ? (
          <p className="ten4-quota-error" data-testid="ten4-profile-asof">{ready.asOfReason}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function PlatformQuota({ quota }: { quota: QuotaState }): ReactNode {
  if (quota.kind === 'loading') {
    return <p className="ten4-quota-source" data-testid="ten4-platform-quota">平台配额读取中</p>;
  }
  if (quota.kind === 'error') {
    return (
      <div data-testid="ten4-platform-quota">
        <p className="ten4-quota-source">平台配额暂不可读</p>
        <p className="ten4-quota-error">{quota.message}</p>
        <RequestId id={quota.requestId} testid="ten4-platform-request-id" />
      </div>
    );
  }
  if (!quota.quotas.length) {
    return (
      <p className="ten4-quota-source" data-testid="ten4-platform-quota">
        {quota.quotaProblem ?? '平台没有返回配额行'}
      </p>
    );
  }
  const known = quota.quotas.filter((row) => QUOTA_RESOURCES[row.resourceType]);
  const unknown = quota.quotas.length - known.length;
  return (
    <div className="ten4-platform" data-testid="ten4-platform-quota">
      <h3>平台资源配额</h3>
      <p className="ten4-quota-source">来自平台配额读口 · 数据截至 {quota.asOf ?? '时间未知'}</p>
      {known.map((row) => {
        const meta = QUOTA_RESOURCES[row.resourceType];
        return (
          <div className="ten4-platform-row" data-testid={`ten4-platform-${row.resourceType}`} key={row.resourceType}>
            <div className="ten4-platform-head">
              <span className="ten4-quota-name">{meta.label}</span>
              <span className="ten4-limit">
                上限 {quotaLimitText(row.effective)}
                {row.effective !== null && row.effective > 0 ? ` ${meta.unit}` : ''}
              </span>
            </div>
            <p className="ten4-platform-used">
              本人已用 {quotaUsedText(row.userUsed)}
              {row.userUsed !== null ? ` ${meta.unit}` : ''}
              {' · '}租户已用 {quotaUsedText(row.tenantUsed)}
              {row.tenantUsed !== null ? ` ${meta.unit}` : ''}
            </p>
            <p className="ten4-quota-remaining" data-testid={`ten4-platform-left-${row.resourceType}`}>
              剩余 {quotaRemainingText(row)}
            </p>
          </div>
        );
      })}
      {unknown > 0 ? (
        <p className="ten4-quota-note">另有 {unknown} 项资源类型未识别，未在此展示。</p>
      ) : null}
      {quota.quotaProblem ? <p className="ten4-quota-error">{quota.quotaProblem}</p> : null}
    </div>
  );
}

function QuotaCard({ employee, runs, quota }: { employee: RowState; runs: RowState; quota: QuotaState }): ReactNode {
  const window = runWindow();
  const range = `${formatBeijing(window.from)} — ${formatBeijing(window.to)}`;
  return (
    <Card className="ten4-card" data-testid="ten4-quotas">
      <CardContent className="ten4-card-body">
        <div className="ten4-card-head">
          <h2>配额与当前用量</h2>
          <span className="ten4-readonly">只读</span>
        </div>
        <PlatformQuota quota={quota} />
        <UsageRow
          id="employees"
          label="员工数"
          hint="按员工生命周期统计的全部员工"
          row={employee}
          source="员工统计"
          unit="人"
        />
        <UsageRow
          id="runs"
          label="运行数（近 7 天）"
          hint={`统计窗口：${range}`}
          row={runs}
          source="运行统计"
          unit="次"
        />
        <UsageRow
          id="concurrency"
          label="并发"
          hint="并发执行上限与当前占用"
          row={{ kind: 'ready', usage: { value: null, reason: '并发上限与当前占用接口未接入，不显示 0。', asOf: null, asOfReason: '并发用量没有可读的采集时间。', requestId: null } }}
          source="并发用量 · 未接入"
          unit="个"
        />
        <UsageRow
          id="budget"
          label="月度预算"
          hint="真实扣费账本；不用单价乘次数推算"
          row={{ kind: 'ready', usage: { value: null, reason: '月度预算账本未接入，不显示金额或推算值。', asOf: null, asOfReason: '预算账本没有可读的采集时间。', requestId: null } }}
          source="预算账本 · 未接入"
          unit="美元"
        />
        <div className="ten4-quota-row" data-testid="ten4-quota-storage">
          <div className="ten4-quota-head">
            <span className="ten4-quota-name">模型 token 用量</span>
            <span className="ten4-limit" title="平台配额按知识空间、工作流、助手等资源计量，不覆盖 token">
              平台配额未覆盖此指标
            </span>
          </div>
          <p className="ten4-quota-hint">租户级模型 token 消耗</p>
          <div className="ten4-quota-value">
            <span className="ten4-quota-label">当前用量</span>
            <strong>—</strong>
          </div>
          <p className="ten4-quota-source" data-testid="ten4-source-storage">
            来源：平台租户用量 · 平台未提供租户级读数 · 数据截至 时间未知
          </p>
          <p className="ten4-quota-note">
            控制台的 token 统计不区分租户，不拿来冒充本租户用量，也不显示 0；存储占用见上方「知识空间存储」。
          </p>
        </div>
        <p className="ten4-exhausted" data-testid="ten4-exhausted">
          平台配额按资源逐项计量：「不限」不会被用量拒绝，「禁用」当前不可用，剩余只按同一资源自身的读数计算，不跨资源合计。
        </p>
      </CardContent>
    </Card>
  );
}

function quotaFrom(result: PromiseSettledResult<unknown>): QuotaState {
  if (result.status === 'fulfilled') return readTenantQuota(result.value);
  return {
    kind: 'error',
    message: messageFor(result.reason),
    requestId: requestIdOf(result.reason),
    status: statusOf(result.reason),
  };
}

export function TenantQuotaPage() {
  const [params, setParams] = useSearchParams();
  const forced = readForced(params);
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(async (signal: { live: boolean }) => {
    setState({ kind: 'loading' });
    const window = runWindow();
    const [employee, runs, quotaResult] = await Promise.allSettled([
      fetchJsonStrict('/agent-api/api/employee-stats'),
      fetchJsonStrict(
        `/agent-api/api/run-stats?from=${encodeURIComponent(window.from)}&to=${encodeURIComponent(window.to)}&bucket=day`,
      ),
      fetchJsonStrict('/agent-api/api/tenant-quota'),
    ]);
    if (!signal.live) return;
    const employeeRow = rowFrom(employee, readEmployeeUsage);
    const runsRow = rowFrom(runs, readRunUsage);
    const quota = quotaFrom(quotaResult);
    if (employeeRow.kind === 'error' && runsRow.kind === 'error' && quota.kind === 'error') {
      const unavailable = [employeeRow.status, runsRow.status, quota.status].every(
        (status) => status === 403 || status === 404,
      );
      setState({
        kind: 'error',
        message: unavailable
          ? '这块数据还没有接入，或当前账号无权查看；这里不显示猜测的配额。'
          : employeeRow.message,
        requestId: employeeRow.requestId ?? runsRow.requestId,
      });
      return;
    }
    if (
      employeeRow.kind === 'ready' &&
      runsRow.kind === 'ready' &&
      employeeRow.usage.value === null &&
      runsRow.usage.value === null
    ) {
      setState({ kind: 'empty', quota });
      return;
    }
    setState({ kind: 'ready', employee: employeeRow, runs: runsRow, quota });
  }, []);

  useEffect(() => {
    if (forced) return;
    const signal = { live: true };
    void load(signal);
    return () => {
      signal.live = false;
    };
  }, [attempt, forced, load]);

  const refresh = useCallback(() => {
    if (forced) {
      const next = new URLSearchParams(params);
      next.delete('state');
      setParams(next);
    }
    setAttempt((n) => n + 1);
  }, [forced, params, setParams]);

  if (forced === 'loading') {
    return (
      <div className="ten4-page" data-testid="ten4-page">
        <header className="ten4-head">
          <div>
            <h1>租户与配额</h1>
            <p>租户资料、额度上限与当前用量</p>
          </div>
        </header>
        <p className="ten4-preview" data-testid="ten4-preview-note">预览状态 · 仅用于检查加载样式，未读取接口。</p>
        <div className="ten4-skeleton" data-testid="ten4-loading">
          <div /><div /><div />
        </div>
      </div>
    );
  }

  if (forced === 'error') {
    return (
      <div className="ten4-page" data-testid="ten4-page">
        <header className="ten4-head">
          <div>
            <h1>租户与配额</h1>
            <p>租户资料、额度上限与当前用量</p>
          </div>
        </header>
        <p className="ten4-preview" data-testid="ten4-preview-note">预览状态 · 仅用于检查错误样式，未读取接口。</p>
        <Card className="ten4-card ten4-error" data-testid="ten4-error">
          <CardContent className="ten4-card-body">
            <h2>这次没能读取租户用量</h2>
            <p>控制台暂时没有回应，请稍后重试。</p>
            <RequestId id={null} />
            <Button onClick={refresh}>重试</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (forced === 'empty') {
    return (
      <div className="ten4-page" data-testid="ten4-page">
        <header className="ten4-head">
          <div>
            <h1>租户与配额</h1>
            <p>租户资料、额度上限与当前用量</p>
          </div>
        </header>
        <p className="ten4-preview" data-testid="ten4-preview-note">预览状态 · 仅用于检查空态样式，未读取接口。</p>
        <TenantProfile quota={{ kind: 'loading' }} />
        <EmptyBlock text="这个账号当前还没有可展示的用量" hint="员工统计与运行统计都没有给出可用的当前用量；缺失的额度不用 0 代替。" testId="ten4-empty" />
      </div>
    );
  }

  return (
    <div className="ten4-page" data-testid="ten4-page">
      <header className="ten4-head">
        <div>
          <h1>租户与配额</h1>
          <p>租户资料、额度上限与当前用量</p>
        </div>
        <div className="ten4-head-actions">
          <span className="ten4-readonly">只读</span>
          <Button
            onClick={refresh}
            disabled={state.kind === 'loading'}
            aria-busy={state.kind === 'loading'}
            data-testid="ten4-refresh"
          >
            <RefreshCw className={state.kind === 'loading' ? 'ten4-spin' : undefined} aria-hidden="true" />
            刷新
          </Button>
        </div>
      </header>

      <p className="ten4-gap" data-testid="ten4-gap" title="租户资料与配额上限来自平台实时读口；缺失的数字显示「—」并说明原因">
        租户资料与配额上限取自平台实时读口，控制台统计另行读取。任一数字缺失时显示「—」并说明原因，不补 0；「不限」「禁用」按平台语义原样呈现。
      </p>

      {state.kind === 'loading' ? (
        <div className="ten4-skeleton" data-testid="ten4-loading">
          <div /><div /><div />
        </div>
      ) : null}

      {state.kind === 'error' ? (
        <Card className="ten4-card ten4-error" data-testid="ten4-error">
          <CardContent className="ten4-card-body">
            <h2>这次没能读取租户用量</h2>
            <p>{state.message}</p>
            <RequestId id={state.requestId} />
            <Button onClick={refresh}>重试</Button>
          </CardContent>
        </Card>
      ) : null}

      {state.kind === 'empty' ? (
        <>
          <TenantProfile quota={state.quota} />
          <EmptyBlock text="这个账号当前还没有可展示的用量" hint="员工统计与运行统计都没有给出可用的当前用量；缺失的额度不用 0 代替。" testId="ten4-empty" />
        </>
      ) : null}

      {state.kind === 'ready' ? (
        <>
          <TenantProfile quota={state.quota} />
          <QuotaCard employee={state.employee} runs={state.runs} quota={state.quota} />
        </>
      ) : null}

      <p className="ten4-foot">
        配额与租户资料来自平台实时读口；需要调整额度请
        <a href="/approvals">前往审批中心提交申请</a>。
      </p>
    </div>
  );
}

export default TenantQuotaPage;