/**
 * OverviewPage 的页内展示基元：图标组、请求编号、来源/卡脚、采集时刻行与纯
 * helper——自 OverviewPage.tsx 原样拆出（P7a），零行为变化。
 */
import { createContext, useContext, useState, type ReactNode } from 'react';
import { Button } from '@nous-research/ui/ui/components/button';

import { duration } from '../duty/format';
import { num } from '../duty/types';
import type { Loadable } from '../duty/types';
import { failureCopy } from '@/components/console/failureCopy';
import { sourceStamp } from './overview';

type StampSource = { source: string; state: Loadable<unknown> };

/**
 * 本页统一采集时刻（已按北京时间格式化）：所有卡片的「数据截至」同源同值。
 * 某来源回包没带 asOf 时沿用它，缺因仍留在该脚的 title 里。
 */
export const PageStampContext = createContext<string | null>(null);

// OM-15：服务探针状态词表——只翻译 hermes-summary 真读数，没有读数就是未接。
export const HEALTH_LABEL: Record<string, string> = { ok: '正常', degraded: '降级', down: '异常' };

/** 运行耗时：亚秒级如实写「<1s」，不把 8ms 洗成 0s，也不编造分钟数。 */
export function shortDuration(start?: string, end?: string): string {
  if (!start) return '—';
  const a = Date.parse(start);
  if (!Number.isFinite(a)) return '—';
  // 未结束的 run 用当前时刻估耗时（只用于「多久了」这一读数），不足 1 秒同样写 <1s，
  // 不写「0s」——0s 读起来像没跑过，和骨架形制也不一致。
  const b = end ? Date.parse(end) : Date.now();
  if (!Number.isFinite(b) || b < a) return '—';
  if (b - a < 1000) return '<1s';
  return duration(start, end);
}

/**
 * 运行短码：`run_` + runId 尾段 6 位小写（骨架 `run_9f21ac` 形制）。
 * 完整 id 不丢——它留在行的 title 里，点进详情照样取得回。稳定：同一 id 恒得同一码。
 */
export function runCode(raw?: string | null): string {
  const v = (raw ?? '').trim();
  if (!v) return '—';
  const bare = v.replace(/^(?:run_|rn_)/i, '') || v;
  return `run_${bare.slice(-6).toLowerCase()}`;
}

/** 等待时长人话：分/h/d 三档，只用上游给的时刻，不读页面时钟猜数据时刻。 */
export function ageText(since?: string): string {
  if (!since) return '—';
  const a = Date.parse(since);
  if (!Number.isFinite(a)) return '—';
  const min = Math.max(0, Math.floor((Date.now() - a) / 60000));
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h ${min % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

/** 逐员工成本账本求和；任一行缺金额就整笔返回 null（不给部分和冒充合计）。 */
export function sumCost(items: Array<{ costUsd?: number | null }> | undefined): number | null {
  if (!Array.isArray(items) || items.length === 0) return null;
  let total = 0;
  for (const row of items) {
    const n = num(row.costUsd);
    if (n === null) return null;
    total += n;
  }
  return total;
}

/* ============================================================================
 * 页内图标基元：内联 <svg><path/></svg>，几何 24×24，描边 1.8，
 * currentColor 随文字色走主题，不写内联 style。
 * ========================================================================== */
const ICON_BASE = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: 'false',
} as const;

type IconProps = { className?: string };

export function IconRefresh({ className }: IconProps) {
  return (
    <svg {...ICON_BASE} className={className}>
      <path d="M20.4 12a8.4 8.4 0 1 1-2.6-6" />
      <path d="M20 4v5.4h-5.4" />
    </svg>
  );
}

export function IconClock({ className }: IconProps) {
  return (
    <svg {...ICON_BASE} className={className}>
      <circle cx="12" cy="12" r="8.4" />
      <path d="M12 7.6V12l3 1.8" />
    </svg>
  );
}

export function IconArrowRight({ className }: IconProps) {
  return (
    <svg {...ICON_BASE} className={className}>
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}

export function IconAlert({ className }: IconProps) {
  return (
    <svg {...ICON_BASE} className={className}>
      <path d="M10.3 3.9 2.5 17.4A1.9 1.9 0 0 0 4.2 20.3h15.6a1.9 1.9 0 0 0 1.7-2.9L13.7 3.9a1.9 1.9 0 0 0-3.4 0Z" />
      <path d="M12 9v4" />
      <path d="M12 16.6h.01" />
    </svg>
  );
}

export function IconTrendUp({ className }: IconProps) {
  return (
    <svg {...ICON_BASE} className={className}>
      <polyline points="3 17 9.5 10.5 14 15 21 8" />
      <polyline points="15.5 8 21 8 21 13.5" />
    </svg>
  );
}

export function IconUsers({ className }: IconProps) {
  return (
    <svg {...ICON_BASE} className={className}>
      <path d="M16.5 20v-1.8a4 4 0 0 0-4-4H6.8a4 4 0 0 0-4 4V20" />
      <circle cx="9.7" cy="7.4" r="3.6" />
      <path d="M21.2 20v-1.8a4 4 0 0 0-3-3.9" />
      <path d="M15.6 4a3.6 3.6 0 0 1 0 6.9" />
    </svg>
  );
}

export function IconGauge({ className }: IconProps) {
  return (
    <svg {...ICON_BASE} className={className}>
      <path d="M3.6 18.5a9 9 0 1 1 16.8 0" />
      <path d="m12 14.4 3.6-4.4" />
      <circle cx="12" cy="15.2" r="1.6" />
    </svg>
  );
}

export function IconShield({ className }: IconProps) {
  return (
    <svg {...ICON_BASE} className={className}>
      <path d="M12 2.9 4.4 6v5.6c0 4.4 3.1 8.1 7.6 9.5 4.5-1.4 7.6-5.1 7.6-9.5V6Z" />
      <path d="M12 8.4v4" />
      <path d="M12 15.4h.01" />
    </svg>
  );
}

export function IconPulse({ className }: IconProps) {
  return (
    <svg {...ICON_BASE} className={className}>
      <path d="M2.8 12h4l2.4-5.6 3.6 11.2 2.4-5.6h6" />
    </svg>
  );
}

export function IconCoins({ className }: IconProps) {
  return (
    <svg {...ICON_BASE} className={className}>
      <ellipse cx="12" cy="6.6" rx="7.4" ry="3.2" />
      <path d="M4.6 6.6v5c0 1.8 3.3 3.2 7.4 3.2s7.4-1.4 7.4-3.2v-5" />
      <path d="M4.6 11.6v5c0 1.8 3.3 3.2 7.4 3.2s7.4-1.4 7.4-3.2v-5" />
    </svg>
  );
}

export function IconCopy({ className }: IconProps) {
  return (
    <svg {...ICON_BASE} className={className}>
      <rect x="8.6" y="8.6" width="11.8" height="11.8" rx="2" />
      <path d="M15.4 8.6V5.6a2 2 0 0 0-2-2H5.6a2 2 0 0 0-2 2v7.8a2 2 0 0 0 2 2h3" />
    </svg>
  );
}

export function IconCheck({ className }: IconProps) {
  return (
    <svg {...ICON_BASE} className={className}>
      <path d="m4.8 12.6 4.6 4.6L19.2 7.4" />
    </svg>
  );
}

export function IconInbox({ className }: IconProps) {
  return (
    <svg {...ICON_BASE} className={className}>
      <polyline points="21 12 15.6 12 13.8 14.8 10.2 14.8 8.4 12 3 12" />
      <path d="M6.3 5.1 3 12v5.6a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V12l-3.3-6.9A1.9 1.9 0 0 0 15.9 3.8H7.9a1.9 1.9 0 0 0-1.6 1.3Z" />
    </svg>
  );
}

export function IconActivity({ className }: IconProps) {
  return (
    <svg {...ICON_BASE} className={className}>
      <rect x="3.4" y="3.4" width="7.2" height="7.2" rx="1.6" />
      <rect x="13.4" y="3.4" width="7.2" height="7.2" rx="1.6" />
      <rect x="3.4" y="13.4" width="7.2" height="7.2" rx="1.6" />
      <rect x="13.4" y="13.4" width="7.2" height="7.2" rx="1.6" />
    </svg>
  );
}

export function IconChart({ className }: IconProps) {
  return (
    <svg {...ICON_BASE} className={className}>
      <path d="M3.6 3.6v16.8h16.8" />
      <rect x="7" y="12.6" width="3.4" height="5.4" rx="1" />
      <rect x="12.4" y="9.2" width="3.4" height="8.8" rx="1" />
      <rect x="17.8" y="5.4" width="3" height="12.6" rx="1" />
    </svg>
  );
}

export function IconServer({ className }: IconProps) {
  return (
    <svg {...ICON_BASE} className={className}>
      <rect x="3.4" y="4.2" width="17.2" height="6" rx="1.8" />
      <rect x="3.4" y="13.8" width="17.2" height="6" rx="1.8" />
      <path d="M7 7.2h.01M7 16.8h.01" />
    </svg>
  );
}

export function IconSearch({ className }: IconProps) {
  return (
    <svg {...ICON_BASE} className={className}>
      <circle cx="10.8" cy="10.8" r="6.6" />
      <path d="m15.6 15.6 4.4 4.4" />
    </svg>
  );
}

export function IconDownload({ className }: IconProps) {
  return (
    <svg {...ICON_BASE} className={className}>
      <path d="M12 3.6v11.2" />
      <path d="m7.4 10.4 4.6 4.6 4.6-4.6" />
      <path d="M4.4 19.6h15.2" />
    </svg>
  );
}

/* ============================================================================
 * 图表基元
 * ========================================================================== */

/** 量宽度只为趋势图定 viewBox；jsdom 没有布局，退回 720 不影响任何断言。 */
export function RequestId({ id }: { id: string | null }) {
  const [copied, setCopied] = useState(false);
  const text = id ?? '未提供';
  const copy = async () => {
    if (!id) return;
    try {
      await navigator.clipboard.writeText(id);
      setCopied(true);
      setTimer();
    } catch {
      setCopied(false);
    }
  };
  const setTimer = () => window.setTimeout(() => setCopied(false), 1800);
  return (
    <span className="ov5-req">
      请求编号 {text}
      {id ? (
        <button type="button" onClick={copy} data-testid="ov6-copy-req">
          {copied ? '已复制' : '复制'}
        </button>
      ) : null}
    </span>
  );
}

export function Source({ children }: { children: ReactNode }) {
  return <span className="ov5-source">{children}</span>;
}

/** 区块卡脚注：一句口径 + 一行弱色采集时刻，并成一块，避免上下各占一行。 */
export function BlockFoot({ children, items, testid }: { children: ReactNode; items: StampSource[]; testid?: string }) {
  return (
    <div className="ov5-block-footrow">
      <p className="ov5-block-foot">{children}</p>
      <Freshness items={items} testid={testid} />
    </div>
  );
}

/** R31: the as-of line renders in EVERY state — the real minute stamp in
 * 北京时间 YYYY-MM-DD HH:mm, or "—" with the honest reason in title.
 * Never an invented time, never absent from the DOM. */
export function AsofLine({ states, waiting = false }: { states: Array<Loadable<unknown> | null>; waiting?: boolean }) {
  // 同页同源同值：来源自身没带 asOf 时沿用本页聚合读口的采集时刻（与卡脚、页脚同一个数）。
  const pageStamp = useContext(PageStampContext);
  if (waiting) {
    return (
      <p className="ov5-fresh" data-testid="ov6-asof" title="取不到采集时间：数据还在读取">
        <IconClock className="ov5-i ov5-i-13" />
        <span>采集时刻 —（北京时间）</span>
      </p>
    );
  }
  const stamps = states.map((st) => sourceStamp(st));
  const shownStamps = stamps.filter((x): x is typeof x & { shown: string } => Boolean(x.shown) && x.shown !== '—');
  if (shownStamps.length > 0) {
    // R41: newest (maximum) stamp wins, matching the mounted duty surface.
    const newest = shownStamps
      .map((x) => x.shown)
      .sort()
      .reduce((a, b) => (a >= b ? a : b));
    const readTime = shownStamps.some((x) => x.shown === newest && x.readTime);
    return (
      <p
        className="ov5-fresh"
        data-testid="ov6-asof"
        title={readTime ? "上游响应未提供采集时间，此处为 BFF 读取时刻；取最新的一个上屏" : "取各来源响应自带的采集时间，最新的一个上屏"}
      >
        <IconClock className="ov5-i ov5-i-13" />
        <span>{`${readTime ? '读取时刻' : '采集时刻'} 北京时间 ${newest}`}</span>
      </p>
    );
  }
  if (pageStamp) {
    return (
      <p className="ov5-fresh" data-testid="ov6-asof" title="各来源响应没带自身采集时间，沿用本页聚合接口的采集时刻">
        <IconClock className="ov5-i ov5-i-13" />
        <span>{`采集时刻 北京时间 ${pageStamp}`}</span>
      </p>
    );
  }
  const reason = stamps.find((x) => x.reason)?.reason ?? '所有来源都没有返回采集时间';
  return (
    <p className="ov5-fresh" data-testid="ov6-asof" title={`取不到采集时间：${reason}`}>
      <IconClock className="ov5-i ov5-i-13" />
      <span>采集时刻 —（北京时间）</span>
    </p>
  );
}

/**
 * 每张卡只留一行弱色脚注：有采集时刻写「数据截至 X · 来源 A」；没有就写
 * 「采集时刻未返回 · 来源 A」并附原因。其余来源只进 title，不在卡底重复
 * 第二遍「数据截至」（信息量不增，只增高）。
 * 去重：卡脚时刻与页头/页脚的页面总时间相同（含来源没带 asOf 而沿用的情形）
 * 时脚注只写「来源 A」，时间连同原口径收进 title；不同来源时间或 BFF 读取
 * 时刻（readTime）仍照实显示，三态语义与缺因不丢。
 */
export function Freshness({ items, testid }: { items: StampSource[]; testid?: string }) {
  // 同页统一采集时刻：来源自身没带 asOf 时沿用页面值，只有整页都没有才是「—」。
  const pageStamp = useContext(PageStampContext);
  const stamps = items.map(({ source, state }) => ({ source, ...sourceStamp(state) }));
  const primary = stamps.find((stamp) => stamp.shown !== null) ?? stamps[0];
  if (!primary) return <div className="ov5-stamps" data-testid={testid} />;
  const shown = primary.shown ?? pageStamp;
  const readTime = Boolean(primary.shown) && primary.readTime;
  const title = stamps
    .map((stamp) => `${stamp.source}：${stamp.shown ?? '采集时刻未返回'}${stamp.reason ? `（${stamp.reason}）` : ''}`)
    .join(' · ');
  const reasonTitle =
    primary.reason && !shown
      ? `取不到采集时间：${primary.reason}`
      : primary.reason
        ? `本来源未带 asOf，沿用本页采集时刻；原因：${primary.reason}`
        : readTime
          ? '上游未返回采集时刻；此处为 BFF 读取时刻（asOfSource=bff-read-time）'
          : null;
  // 页面总时间已在页头 AsofLine 与页脚上屏：同一分钟不再在卡脚重复，
  // 时间连同「数据截至」口径进 title；readTime 口径不同，不去重。
  const sameAsPage = Boolean(shown) && shown === pageStamp && !readTime;
  const stampTitle = sameAsPage
    ? [`数据截至 ${shown}`, reasonTitle].filter(Boolean).join('；')
    : reasonTitle;
  return (
    <div className="ov5-stamps" data-testid={testid} title={items.length > 1 ? title : undefined}>
      <span className="ov5-stamp" title={stampTitle ?? undefined}>
        <span>{sameAsPage ? `来源 ${primary.source}` : `${readTime ? '数据读取于' : '数据截至'} ${shown ?? '—'} · 来源 ${primary.source}`}</span>
      </span>
    </div>
  );
}

export type KpiIssue = { label: string; state: Loadable<unknown>; gap?: string; onRetry?: () => void };

export function IssueRows({
  issues,
  onRetry,
  testid,
}: {
  issues?: KpiIssue[];
  onRetry?: () => void;
  testid: string;
}) {
  return (
    <>
      {issues?.map((issue) => {
        if (issue.state.k !== 'error') return null;
        // 404 / 明确未接入信封才是「未接入」；其余是读取失败，不再把故障说成没接。
        const unwired = issue.state.notWired === true || issue.state.status === 404;
            // 批 12：卡级 403 与整页一致——权限问题重试不会有第二个结果，
            // 改用 failureCopy('forbidden') 的 403/404 合并句，且这一格不画「重试」。
            const denied = !unwired && issue.state.status === 403;
        const retry = issue.onRetry ?? onRetry;
        return (
          <div className="ov5-kpi-issue" title={issue.gap} key={issue.label}>
            <span>
              {
                  unwired
                    ? `${issue.label}未接入：${issue.state.message}`
                    : denied
                      ? failureCopy('forbidden', { subject: issue.label }).headline
                      : `${issue.label}：${failureCopy('read_failed').headline}`
                }
            </span>
            <RequestId id={issue.state.requestId} />
            {retry && !denied ? (
                  <Button size="sm" outlined onClick={() => retry()} data-testid={`${testid}-issue-retry`}>
                重试
              </Button>
            ) : null}
          </div>
        );
      })}
    </>
  );
}
