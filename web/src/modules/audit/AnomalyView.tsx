/**
 * console-capabilities-gates 1.1 —— 审计事件页的「异常」视图骨架。
 *
 * 三块：异常计数 / 异常事件清单 / 最近拦截。
 * - 计数与清单来自一次审计读取（`GET /agent-api/api/audit?from&to&limit=200`），
 *   只按 `outcome` 派生（denied + failure），不造「异常分类」——上游没有这个字段。
 * - 「最近拦截」没有结构化读口：messaging 的 gate / queue / events 三个子路径实测 404，
 *   `/api/messaging/platforms` 只回平台配置，网关拦截只落在 gateway.log 原文（`/api/logs`
 *   能翻到但不按事件归一），见 evidence-survey.md；所以第三块只声明缺读口，不画 0、不摆样例行。
 * - 员工 / 能力两个过滤维度没有读口，这排不画筛选控件，并在块内说明。
 */

import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";

import { fetchJSON } from "@/lib/api";

import {
  ANOMALY_LIMIT,
  anomalyParsedOf,
  anomalyRowsOf,
  anomalyStatsOf,
  anomalyUrl,
  type AnomalyRow,
} from "./anomaly";
import { failureInfo, isDenied } from "./api";
import { auditTimeView } from "./timeActor";
import { DEFAULT_WINDOW, WINDOW_CHOICES, filterWindowOf, windowBounds, type FilterWindowKey } from "./window";
import "./audit-375-a11y.css";

type Phase =
  | { kind: "loading" }
  | {
      kind: "ready";
      read: number;
      rows: AnomalyRow[];
      stats: ReturnType<typeof anomalyStatsOf>;
      eventFields: string[];
      classificationFields: string[];
    }
  | { kind: "denied"; status: number; requestId: string | null }
  | { kind: "error"; status: number; requestId: string | null; reason: string };

const OUTCOME_LABEL: Record<AnomalyRow["outcome"], string> = {
  success: "success（成功）",
  denied: "denied（拒绝）",
  failure: "failure（失败）",
};

function percentOf(rate: number | null): string {
  if (rate === null) return "—";
  const pct = rate * 100;
  return `${Number.isInteger(pct) ? pct : pct.toFixed(1)}%`;
}

export function AnomalyView() {
  const [params] = useSearchParams();
  const asked = filterWindowOf(params.get("window"));
  // 自定义窗的边界是地址上的 from/to；读不出就按 7 天读，并在窗口行说明，
  // 不把「读不出自定义窗」当成「没有异常」。
  const custom = asked === "custom" ? { from: params.get("from"), to: params.get("to") } : null;
  const customUsable =
    custom !== null &&
    typeof custom.from === "string" &&
    custom.from.trim() !== "" &&
    typeof custom.to === "string" &&
    custom.to.trim() !== "" &&
    !Number.isNaN(new Date(custom.from).getTime()) &&
    !Number.isNaN(new Date(custom.to).getTime());
  const windowKey: FilterWindowKey = asked === "custom" && customUsable ? "custom" : asked === "custom" ? DEFAULT_WINDOW : asked;

  const bounds = useMemo(() => {
    if (asked === "custom" && customUsable) return { from: custom.from as string, to: custom.to as string };
    return windowBounds(windowKey === "custom" ? DEFAULT_WINDOW : windowKey);
  }, [asked, customUsable, custom?.from, custom?.to, windowKey]);

  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setPhase({ kind: "loading" });
    fetchJSON<unknown>(anomalyUrl(bounds.from, bounds.to, ANOMALY_LIMIT))
      .then((body) => {
        if (!alive) return;
        const parsed = anomalyParsedOf(body);
        if (parsed === null) {
          // 形状读不懂 ≠ 零条异常。
          setPhase({ kind: "error", status: -1, requestId: null, reason: "审计读口回包不是事件列表（读不懂这份回答）" });
          return;
        }
        setPhase({
          kind: "ready",
          read: parsed.read,
          rows: anomalyRowsOf(parsed),
          stats: anomalyStatsOf(parsed),
          eventFields: parsed.eventFields,
          classificationFields: parsed.classificationFields,
        });
      })
      .catch((err: unknown) => {
        if (!alive) return;
        const info = failureInfo(err);
        if (isDenied(info.status)) {
          setPhase({ kind: "denied", status: info.status, requestId: info.requestId });
          return;
        }
        const reason =
          info.status === -1
            ? "审计读口这次没有答上来（网络或服务不可达）"
            : info.status === 0
              ? "请求没有到达服务端（断网或网关不通）"
              : `审计读口返回 ${info.status}`;
        setPhase({ kind: "error", status: info.status, requestId: info.requestId, reason });
      });
    return () => {
      alive = false;
    };
  }, [bounds.from, bounds.to, attempt]);

  return (
    <div className="flex min-w-0 w-full max-w-full flex-col gap-3" data-testid="agent-v2-page-audit" data-page="audit-anomaly">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-medium" data-testid="cg1-title">
            异常
          </h2>
        </div>
        <Link className="text-xs underline underline-offset-2" to="/audit" data-testid="cg1-back">
          回审计事件
        </Link>
      </div>

      {/* 1.3：分类能力的块级结论。它只陈述「上游有没有这个字段」这一件事，
          并且写成可核对的三行证据；「有字段但本窗口没取到取值」属真空集，另行说明，
          两种情形不共用一句话。字段清单实时取自本次回包，不写死。 */}
      {phase.kind === "ready" ? (
        phase.classificationFields.length === 0 ? (
          <section className="rounded-md border border-dashed border-border p-3" data-testid="cg1-classification" data-classification="missing">
            <h3 className="text-sm font-medium" data-testid="cg1-declaration">
              本环境没有异常分类能力
            </h3>
            <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-4 text-xs text-muted-foreground">
              <li data-testid="cg1-evidence-fields">
                上游审计事件的实际字段：{phase.eventFields.length > 0 ? phase.eventFields.join("、") : "本次回包没有事件，字段名无从核对"}
                ；其中没有 category / severity 这类分类字段。
              </li>
              <li data-testid="cg1-evidence-derivation">本视图只按 outcome 派生（denied + failure），不推断分类。</li>
              <li data-testid="cg1-evidence-unavailable">分类维度的过滤与统计整块不提供——这不是「即将上线」。</li>
            </ul>
            <p className="mt-1 min-w-0 break-words text-xs text-muted-foreground" data-testid="cg1-classification-diff">
              这句只断言「上游没有这个字段」；若字段存在而本窗口没有取值，那是真空集，按真 0 处理，不会写成这句。
            </p>
          </section>
        ) : (
          <section className="rounded-md border border-border p-3" data-testid="cg1-classification-found" data-classification="provided">
            <h3 className="text-sm font-medium" data-testid="cg1-declaration">
              上游已提供分类字段：{phase.classificationFields.join("、")}
            </h3>
            <p className="mt-1 min-w-0 break-words text-xs text-muted-foreground" data-testid="cg1-classification-next">
              上游已提供分类字段，请另开 change 接入分类视图；在此之前本视图仍只按 outcome 派生，不做分类，
              也不在分类维度上提供过滤或统计。
            </p>
            <p className="mt-1 min-w-0 break-words text-xs text-muted-foreground" data-testid="cg1-classification-diff">
              字段存在而某条取值为空，那是这一条没有分类，不是「上游没有这个字段」——两种情形本页分开说。
            </p>
          </section>
        )
      ) : null}

      <div className="flex min-w-0 flex-wrap items-center gap-2" role="group" aria-label="异常视图时间窗" data-testid="cg1-windows">
        <span className="text-xs text-muted-foreground">时间窗</span>
        {WINDOW_CHOICES.map((choice) => (
          <Link
            key={choice.value}
            to={`/audit?anomaly=1&window=${choice.value}`}
            aria-current={windowKey === choice.value ? "true" : undefined}
            className={`h-8 min-w-0 rounded-md border px-2 text-xs leading-8 ${
              windowKey === choice.value ? "border-primary text-foreground" : "border-border text-muted-foreground hover:bg-muted/40"
            }`}
            data-testid={`cg1-window-${choice.value}`}
          >
            {choice.label}
          </Link>
        ))}
        <span className="min-w-0 break-words text-xs text-muted-foreground" data-testid="cg1-filters-missing">
          员工与能力两个过滤维度没有读口，这排不画筛选控件；窗口读的是 {windowLabelOf(windowKey)}。
        </span>
      </div>

      {phase.kind === "loading" ? (
        <p className="text-xs text-muted-foreground" data-testid="cg1-loading" aria-live="polite">
          正在读取本次窗口的事件…
        </p>
      ) : null}

      {phase.kind === "denied" ? (
        <div className="rounded-md border border-border p-3 text-xs" role="alert" data-testid="cg1-denied">
          <b>审计读口对你没有开放（{phase.status}）</b>
          <p>异常计数与清单都读不到；这里不写 0，也不拿样例顶替。</p>
          {phase.requestId ? <p>请求编号：{phase.requestId}</p> : null}
        </div>
      ) : null}

      {phase.kind === "error" ? (
        <div className="rounded-md border border-border p-3 text-xs" role="alert" data-testid="cg1-fail">
          <b>这次没读到异常数据：{phase.reason}</b>
          <p>这不是「零条异常」。重试只重发这一次读取。</p>
          {phase.requestId ? <p>请求编号：{phase.requestId}</p> : null}
          <button
            type="button"
            className="mt-2 h-8 rounded-md border border-border px-2 text-xs"
            data-testid="cg1-retry"
            onClick={() => setAttempt((n) => n + 1)}
          >
            重试
          </button>
        </div>
      ) : null}

      {phase.kind === "ready" ? (
        <>
          <section className="rounded-md border border-border p-3" data-testid="cg1-counts" aria-label="异常计数">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1 text-xs">
              <span data-testid="cg1-count-denominator">
                分母：本次读取到 {phase.stats.inDenominator} 条有 outcome 的调用
              </span>
              <span data-testid="cg1-count-anomalies">异常 {phase.stats.anomalies} 条</span>
              <span data-testid="cg1-count-denied">denied {phase.stats.denied}</span>
              <span data-testid="cg1-count-failure">failure {phase.stats.failure}</span>
              <span data-testid="cg1-count-rate">异常占比 {percentOf(phase.stats.rate)}</span>
            </div>
            <p className="mt-1 min-w-0 break-words text-xs text-muted-foreground" data-testid="cg1-count-skipped">
              另有 {phase.stats.skipped} 条未计入：
              {phase.stats.emptyOutcome > 0 ? `缺 outcome ${phase.stats.emptyOutcome} 条` : "缺 outcome 0 条"}
              {phase.stats.otherOutcome > 0
                ? `；outcome 为其它取值 ${phase.stats.otherOutcome} 条（${phase.stats.otherValues.join("、")}）`
                : "；outcome 为其它取值 0 条"}
              。这些既不当作成功，也不当作异常。
            </p>
            <p className="mt-1 min-w-0 break-words text-xs text-muted-foreground" data-testid="cg1-count-scope">
              本次共读取 {phase.stats.read} 条事件（上限 {ANOMALY_LIMIT} 条）；读到的窗口之外的记录不在这里。
            </p>
          </section>

          <section className="rounded-md border border-border p-3" data-testid="cg1-list" aria-label="异常事件清单">
            <h3 className="text-xs font-medium">异常事件清单</h3>
            <p className="min-w-0 break-words text-xs text-muted-foreground" data-testid="cg1-list-note">
              「能力」列不画：审计事件没有能力 / 工具标识，action 是域动作码，不是能力。
            </p>
            {phase.rows.length === 0 ? (
              <p className="mt-2 text-xs" data-testid="cg1-empty">
                本次窗口内没有异常（denied / failure）事件。
                {phase.stats.read > 0 ? `本次共读取 ${phase.stats.read} 条事件——这是真零，不是读不到。` : ""}
              </p>
            ) : (
              // 375 档：列不许折行（时间列曾折 3 行、一屏只看 5 行），一律 nowrap，
              // 超宽由这个容器横向滚 —— 页面本身不溢出。
              <div className="mt-2 overflow-x-auto" data-testid="cg1-table-scroll" data-scroll="x" tabIndex={0} aria-label="异常事件表（容器内横向滚动）">
                <table className="w-full min-w-[720px] text-xs" data-testid="cg1-table">
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th className="py-1 pr-2 font-medium">时间</th>
                      <th className="py-1 pr-2 font-medium">员工</th>
                      <th className="py-1 pr-2 font-medium">动作</th>
                      <th className="py-1 pr-2 font-medium">outcome</th>
                      <th className="py-1 font-medium">原因</th>
                    </tr>
                  </thead>
                  <tbody>
                    {phase.rows.map((row, index) => {
                      const time = auditTimeView(row.at);
                      return (
                        <tr key={row.id ?? `row-${index}`} data-testid={`cg1-row-${index}`} className="border-t border-border/60">
                          <td className="whitespace-nowrap py-1 pr-2 align-top" data-testid={`cg1-at-${index}`} title={time.title}>
                            {time.text}
                          </td>
                          <td className="whitespace-nowrap py-1 pr-2 align-top" data-testid={`cg1-employee-${index}`}>
                            {row.employee ?? "未标注（非员工资源）"}
                          </td>
                          <td className="whitespace-nowrap py-1 pr-2 align-top" data-testid={`cg1-action-${index}`}>
                            {row.action ?? "未标注"}
                          </td>
                          <td className="whitespace-nowrap py-1 pr-2 align-top" data-testid={`cg1-outcome-${index}`}>
                            {OUTCOME_LABEL[row.outcome]}
                          </td>
                          <td className="py-1 align-top" data-testid={`cg1-reason-${index}`}>
                            {row.reason ?? "记录里没有给出原因"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}

      <section className="rounded-md border border-dashed border-border p-3" data-testid="cg1-recent-blocks" aria-label="最近拦截">
        <h3 className="text-xs font-medium">最近拦截</h3>
        <p className="mt-1 min-w-0 break-words text-xs text-muted-foreground" data-testid="cg1-recent-missing">
          缺读口：发送门 / 熔断 / 队列都没有可读端点（messaging 的 gate、queue、events 三个子路径 404；
          messaging platforms 只回平台配置）。网关拦截只落在 gateway.log 原文，日志读口能翻到但不按事件归一。
          这一块不写 0 拦截，也不拿「全部放行」冒充绿灯。
        </p>
      </section>
    </div>
  );
}

function windowLabelOf(key: FilterWindowKey): string {
  return WINDOW_CHOICES.find((choice) => choice.value === key)?.label ?? WINDOW_CHOICES.find((c) => c.value === DEFAULT_WINDOW)!.label;
}
