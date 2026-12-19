/**
 * 定时任务 — 读口 `GET /api/cron/jobs`；新建与暂停/启用经 BFF 写门
 * （`POST /api/cron/jobs`、`.../{id}/pause|resume`，见 ./write.ts）。
 *
 * 写成功只认服务端回读：新建要清单里出现同名行，暂停/启用的 `enabled` 没翻成
 * 期望值就不算生效；页面不提前把状态改绿，而是重新读取服务端。行内「立即执行」
 * 仍是禁用占位（本页不提供 trigger）。缺值是 「—」 加原因；404/403 是一个中性
 * 面板，缺席的路由不会变成样例行。
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { Check, Copy, Inbox, RefreshCw, ShieldAlert, TriangleAlert } from "lucide-react";
import { Badge } from "@nous-research/ui/ui/components/badge";
import { Button } from "@nous-research/ui/ui/components/button";
import { Card, CardContent } from "@nous-research/ui/ui/components/card";
import { Spinner } from "@nous-research/ui/ui/components/spinner";
import { copyTextToClipboard } from "@/lib/clipboard";
import { themedBody } from "@/lib/utils";
import {
  CRON_GAP,
  fetchCronJobs,
  failureInfo,
  isForbidden,
  readFailure,
  type CronRow,
  type FailureCopy,
  type FailureInfo,
} from "./cron";
import { errorMessage } from "@/lib/api-error";
import { createCronJob, setCronJobEnabled } from "./write";
import "./cron.css";
type Phase = "loading" | "ready" | "empty" | "error" | "denied" | "login";
type Forced = "loading" | "empty" | "error" | "denied";
const FORCED = new Set<string>(["loading", "empty", "error", "denied"]);
const STATUS_LABEL = { enabled: "启用", disabled: "停用", unknown: "待核实" } as const;
function RequestId({ failure }: { failure: FailureCopy | null }): ReactNode {
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const id = failure?.requestId ?? null;
  if (!id) {
    return (
      <span className="min-w-0 break-words text-xs text-muted-foreground" data-testid="cron5-request-id">
        请求编号：未提供
      </span>
    );
  }
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1 text-xs text-muted-foreground" data-testid="cron5-request-id">
      请求编号：
      <code className="min-w-0 break-all font-mono">{id}</code>
      <button
        type="button"
        aria-label="复制请求编号"
        className="inline-flex shrink-0 items-center gap-1 underline underline-offset-2"
        onClick={() => {
          void copyTextToClipboard(id).then((ok) => setCopied(ok ? "done" : "failed"));
        }}
      >
        {copied === "done" ? <Check className="h-3 w-3" aria-hidden /> : <Copy className="h-3 w-3" aria-hidden />}
        {copied === "done" ? "已复制" : copied === "failed" ? "复制失败" : "复制"}
      </button>
    </span>
  );
}
function JobRow({
  row,
  pending,
  notice,
  disabled,
  onToggle,
}: {
  row: CronRow;
  pending: boolean;
  notice: FailureCopy | null;
  disabled: boolean;
  onToggle: (row: CronRow) => void;
}): ReactNode {
  const dimmed = row.status !== "enabled";
  return (
    <div
      className={`flex min-w-0 flex-col gap-2 border-b border-border px-4 py-3 last:border-b-0 ${dimmed ? "opacity-60" : ""}`}
      data-testid="cron5-row"
      data-status={row.status}
      title={row.key}
    >
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <p className="min-w-0 break-words text-sm" data-testid="cron5-name">{row.name}</p>
        <Badge tone={row.status === "enabled" ? "success" : row.status === "disabled" ? "destructive" : "secondary"} title={row.statusReason ?? undefined}>
          <span data-testid="cron5-status">{STATUS_LABEL[row.status]}</span>
        </Badge>
      </div>
      <div className="grid min-w-0 gap-x-4 gap-y-1 text-xs text-muted-foreground sm:grid-cols-2">
        <p className="min-w-0 break-words" data-testid="cron5-schedule">
          调度：{row.schedule}
          {row.scheduleReason ? <span className="ml-1">{row.scheduleReason}</span> : null}
        </p>
        <p className="min-w-0 break-words" data-testid="cron5-result">
          最近结果：{row.result === "ok" && row.delivery === "failed" ? "成功，但结果投递失败" : row.resultLabel}
          {row.resultReason ? <span className="ml-1">{row.resultReason}</span> : null}
        </p>
        <p className="min-w-0 break-words" data-testid="cron5-runs">
          已运行：{row.runs === null ? "—" : `${row.runs} 次`}
          {row.runsReason ? <span className="ml-1">{row.runsReason}</span> : null}
        </p>
        {row.delivery ? (
          <p
            className={`min-w-0 break-words ${row.delivery === "failed" ? "text-destructive" : ""}`}
            data-testid="cron5-delivery"
          >
            投递：{row.delivery === "failed" ? "失败" : "未确认"}
            {row.deliveryReason ? <span className="ml-1">{row.deliveryReason}</span> : null}
          </p>
        ) : null}
        <p className="min-w-0 break-words" data-testid="cron5-last">
          上次运行：{row.lastRun ?? "—"}
          {row.lastRunReason ? <span className="ml-1">{row.lastRunReason}</span> : null}
        </p>
        <p className="min-w-0 break-words" data-testid="cron5-next">
          下次运行：{row.nextRun ?? "—"}
          {row.nextRunReason ? <span className="ml-1">{row.nextRunReason}</span> : null}
        </p>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2" data-testid="cron5-actions">
        <button
          type="button"
          data-testid="cron5-toggle"
          disabled={pending || disabled || row.status === "unknown"}
          aria-busy={pending}
          title={
            row.status === "unknown"
              ? "接口没有说明这个任务是否启用，先不猜它的目标状态"
              : disabled
                ? "复现态不写服务"
                : `${row.status === "enabled" ? "暂停" : "启用"}「${row.name}」：经写门执行，以服务端回读为准`
          }
          onClick={() => onToggle(row)}
          className={`rounded-md border border-border px-2.5 py-1 text-xs ${pending || disabled || row.status === "unknown" ? "text-muted-foreground" : "hover:bg-muted"}`}
        >
          {pending ? "处理中…" : row.status === "enabled" ? "暂停" : "启用"}
        </button>
        <button type="button" disabled aria-disabled="true" title="只读视图，不提供立即执行操作" data-testid="cron5-run-now" className="rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground">
          立即执行
        </button>
        {notice ? (
          <p className="min-w-0 basis-full break-words text-xs text-destructive" data-testid="cron5-toggle-error" title={notice.technical ?? undefined}>
            {notice.sentence}
            {notice.requestId ? <span className="ml-1 text-muted-foreground">（请求编号：{notice.requestId}）</span> : null}
          </p>
        ) : null}
      </div>
    </div>
  );
}
/** 写失败的文案：如实说明「有没有改动生效」，不把 502 一律说成超时。 */
function toggleFailure(err: unknown, info: FailureInfo): FailureCopy {
  const status = info.status;
  const unverified = (info.technical ?? "").includes("unverified");
  let sentence: string;
  if (status === 0 || status === -1) sentence = "连不上定时任务服务，这次没有改动任务。";
  else if (status === 401) sentence = "登录状态已经失效，先刷新页面重新登录，再试一次。";
  else if (status === 403) sentence = "当前账号无权暂停或启用这个任务。";
  else if (status === 404) sentence = "这个任务已经不存在了（可能已被删除），重新读取后才能看到最新的清单。";
  else if (status === 429) sentence = "请求太频繁了，请稍等一会儿再试。";
  else if (status === 502 && unverified) sentence = "动作已经被接受，但写门回读仍是旧状态，这次改动没有确认生效，请重试。";
  else if (status === 502) sentence = "写门连不上定时任务服务，这次没有改动任务。";
  else if (status >= 500) sentence = "定时任务服务在处理时出了错，这次改动没有确认。";
  else sentence = errorMessage(err) ?? "暂停或启用没有成功，请稍后重试。";
  return { sentence, requestId: info.requestId, technical: info.technical };
}

/** 新建失败的文案：说清「有没有建成」，未确认的不说成失败也不说成成功。 */
function createFailure(err: unknown, info: FailureInfo): FailureCopy {
  const status = info.status;
  const unverified = (info.technical ?? "").includes("unverified");
  let sentence: string;
  if (status === 0 || status === -1) sentence = "连不上定时任务服务，这次没有创建任务。";
  else if (status === 401) sentence = "登录状态已经失效，先刷新页面重新登录，再试一次。";
  else if (status === 403) sentence = "当前账号无权创建定时任务。";
  else if (status === 404) sentence = "定时任务写操作没有接入，这次没有创建任务。";
  else if (status === 429) sentence = "请求太频繁了，请稍等一会儿再试。";
  else if (status === 502 && unverified) sentence = "任务可能已经创建，但写门回读在清单里找不到它，这次没有确认建成，请重新读取后再决定是否重试。";
  else if (status === 502) sentence = "写门连不上定时任务服务，这次没有创建任务。";
  else if (status >= 500) sentence = "定时任务服务在处理时出了错，这次创建没有确认。";
  else sentence = errorMessage(err) ?? "创建任务失败，请检查调度表达式与任务内容后重试。";
  return { sentence, requestId: info.requestId, technical: info.technical };
}

const FIELD_CLASS = "w-full min-w-0 rounded-md border border-border bg-background px-2.5 py-1.5 text-sm";

/** 新建任务：默认收起；提交走写门，建成与否以服务端回读清单为准。 */
function CreateForm({ disabled, onCreated }: { disabled: boolean; onCreated: (name: string) => void }): ReactNode {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [schedule, setSchedule] = useState("");
  const [prompt, setPrompt] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState<string | null>(null);
  const [notice, setNotice] = useState<FailureCopy | null>(null);
  const submit = useCallback(async () => {
    if (busy || disabled) return;
    const trimmedName = name.trim();
    const trimmedSchedule = schedule.trim();
    const trimmedPrompt = prompt.trim();
    const repeatRaw = repeat.trim();
    if (!trimmedName || !trimmedSchedule || !trimmedPrompt) {
      setNotice({ sentence: "名称、调度表达式、任务内容都要填；缺一项平台会拒绝，这里先不提交。", requestId: null, technical: null });
      return;
    }
    let repeatValue: number | undefined;
    if (repeatRaw) {
      const parsed = Number(repeatRaw);
      if (!/^\d+$/.test(repeatRaw) || !Number.isFinite(parsed) || parsed < 1) {
        setLocal("运行次数要么留空（一直运行），要么写正整数。");
        return;
      }
      repeatValue = parsed;
    }
    setBusy(true);
    setLocal(null);
    setNotice(null);
    try {
      const result = await createCronJob({ name: trimmedName, schedule: trimmedSchedule, prompt: trimmedPrompt, repeat: repeatValue });
      if (!result.ok) {
        setNotice({ sentence: "登录状态已经失效，先刷新页面重新登录，再试一次。", requestId: null, technical: null });
        return;
      }
      setName("");
      setSchedule("");
      setPrompt("");
      setRepeat("");
      setOpen(false);
      onCreated(result.verified.name);
    } catch (err) {
      setNotice(createFailure(err, failureInfo(err)));
    } finally {
      setBusy(false);
    }
  }, [busy, disabled, name, onCreated, prompt, repeat, schedule]);
  if (!open) {
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="cron5-create-open"
          disabled={disabled}
          title={disabled ? "复现态不写服务" : "新建一个定时任务：名称 + 调度 + 内容，提交后按服务端回读确认"}
          onClick={() => setOpen(true)}
          className={`rounded-md border border-border px-2.5 py-1 text-xs ${disabled ? "text-muted-foreground" : "hover:bg-muted"}`}
        >
          新建任务
        </button>
        <span className="min-w-0 break-words text-xs text-muted-foreground">
          投递固定「仅保存到本机（local）」；其它渠道与脚本任务请用命令行创建。
        </span>
      </div>
    );
  }
  return (
    <form
      className="flex min-w-0 flex-col gap-2 rounded-md border border-border bg-card px-4 py-3"
      data-testid="cron5-create-form"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <p className="min-w-0 break-words text-sm">新建定时任务</p>
      <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
        名称
        <input className={FIELD_CLASS} data-testid="cron5-create-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="例如：每日异常汇总" />
      </label>
      <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
        调度表达式
        <input className={FIELD_CLASS} data-testid="cron5-create-schedule" value={schedule} onChange={(event) => setSchedule(event.target.value)} placeholder="例如：every 2h 或 0 9 * * *" />
      </label>
      <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
        任务内容
        <textarea className={`${FIELD_CLASS} min-h-20`} data-testid="cron5-create-prompt" value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="每次触发时要执行的话" />
      </label>
      <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
        运行次数（可选）
        <input className={FIELD_CLASS} data-testid="cron5-create-repeat" value={repeat} onChange={(event) => setRepeat(event.target.value)} placeholder="留空 = 一直运行，例如 3" inputMode="numeric" />
      </label>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <button
          type="submit"
          data-testid="cron5-create-submit"
          disabled={busy || disabled}
          aria-busy={busy}
          className={`rounded-md border border-border px-2.5 py-1 text-xs ${busy || disabled ? "text-muted-foreground" : "hover:bg-muted"}`}
        >
          {busy ? "提交中…" : "提交新建"}
        </button>
        <button
          type="button"
          data-testid="cron5-create-cancel"
          disabled={busy}
          onClick={() => {
            setOpen(false);
            setLocal(null);
            setNotice(null);
          }}
          className="rounded-md border border-border px-2.5 py-1 text-xs hover:bg-muted"
        >
          取消
        </button>
      </div>
      {local ? (
        <p className="min-w-0 break-words text-xs text-destructive" data-testid="cron5-create-local">
          {local}
        </p>
      ) : null}
      {notice ? (
        <p className="min-w-0 break-words text-xs text-destructive" data-testid="cron5-create-error" title={notice.technical ?? undefined}>
          {notice.sentence}
          {notice.requestId ? <span className="ml-1 text-muted-foreground">（请求编号：{notice.requestId}）</span> : null}
        </p>
      ) : null}
    </form>
  );
}

export function CronModulePage(): ReactNode {
  const [params, setParams] = useSearchParams();
  const forcedRaw = params.get("state");
  const forced = forcedRaw && FORCED.has(forcedRaw) ? (forcedRaw as Forced) : null;
  const [phase, setPhase] = useState<Phase>("loading");
  const [rows, setRows] = useState<CronRow[]>([]);
  const [failure, setFailure] = useState<FailureCopy | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [toggleNotice, setToggleNotice] = useState<{ key: string; failure: FailureCopy } | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const retry = useCallback(() => {
    if (forced) {
      const next = new URLSearchParams(params);
      next.delete("state");
      setParams(next);
    }
    setAttempt((n) => n + 1);
  }, [forced, params, setParams]);
  const toggle = useCallback(
    async (row: CronRow) => {
      if (busyKey !== null || forced || row.status === "unknown") return;
      const enable = row.status !== "enabled";
      setBusyKey(row.key);
      setToggleNotice(null);
      setFlash(null);
      try {
        const result = await setCronJobEnabled(row.key, enable);
        if (!result.ok) {
          setToggleNotice({
            key: row.key,
            failure: { sentence: "登录状态已经失效，先刷新页面重新登录，再试一次。", requestId: null, technical: null },
          });
          return;
        }
        setFlash(`已${enable ? "启用" : "暂停"}「${row.name}」；下面按服务端回读重新读取清单。`);
        reload();
      } catch (err) {
        setToggleNotice({ key: row.key, failure: toggleFailure(err, failureInfo(err)) });
      } finally {
        setBusyKey(null);
      }
    },
    [busyKey, forced, reload],
  );
  useEffect(() => {
    if (forced) {
      if (forced === "loading") setPhase("loading");
      else if (forced === "empty") setPhase("empty");
      else if (forced === "error") {
        setPhase("error");
        setFailure({ sentence: "这条腿是用 ?state=error 复现的，服务此刻没有回答过。", requestId: null, technical: null });
      } else {
        setPhase("denied");
        setFailure({ sentence: "这条腿是用 ?state=denied 复现的，服务此刻没有回答过。", requestId: null, technical: null });
      }
      setRows([]);
      return;
    }
    let alive = true;
    setPhase("loading");
    setFailure(null);
    fetchCronJobs()
      .then((next) => {
        if (!alive) return;
        setRows(next);
        setPhase(next.length ? "ready" : "empty");
      })
      .catch((err: unknown) => {
        if (!alive) return;
        const info = failureInfo(err);
        setFailure(readFailure(err, info));
        setPhase(info.status === 401 ? "login" : isForbidden(info.status) ? "denied" : "error");
      });
    return () => {
      alive = false;
    };
  }, [attempt, forced]);
  const body = (() => {
    if (phase === "loading") {
      return (
        <div className="flex min-w-0 flex-col gap-2" data-testid="cron5-loading" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="animate-pulse rounded-md border border-border bg-card px-4 py-4" aria-hidden>
              <div className="h-3 w-1/3 rounded-sm bg-muted" />
              <div className="mt-3 h-2.5 w-2/3 rounded-sm bg-muted/70" />
            </div>
          ))}
        </div>
      );
    }
    if (phase === "denied" || phase === "login" || phase === "error") {
      const denied = phase === "denied";
      const login = phase === "login";
      return (
        <Card
          role="alert"
          className={denied ? "border-border bg-card" : "border-destructive/40 bg-destructive/5"}
          data-testid={denied ? "cron5-denied" : login ? "cron5-login" : "cron5-error"}
          title={denied ? CRON_GAP : failure?.technical ?? undefined}
        >
          <CardContent className="flex min-w-0 flex-col items-start gap-2 px-4 py-6">
            <div className="flex min-w-0 items-center gap-2 text-sm">
              {denied ? <ShieldAlert className="h-4 w-4" aria-hidden /> : <TriangleAlert className="h-4 w-4" aria-hidden />}
              <span className="min-w-0 break-words">
                {denied ? "定时任务数据源平台未提供" : login ? "需要重新登录" : "定时任务没能加载出来"}
              </span>
            </div>
            <p className="max-w-prose break-words text-xs text-muted-foreground">
              {failure?.sentence ?? "读取定时任务时出了问题，请稍后重试。"}
            </p>
            {denied ? (
              <Link
                to="/approvals"
                data-testid="cron5-apply"
                className="inline-flex min-w-0 items-center gap-1 text-xs underline underline-offset-4"
              >
                去审批中心提交开通申请
              </Link>
            ) : null}
            <RequestId failure={failure} />
            <Button size="sm" outlined onClick={retry} prefix={<RefreshCw className="h-3.5 w-3.5" />} data-testid="cron5-retry">
              重试
            </Button>
          </CardContent>
        </Card>
      );
    }
    if (phase === "empty") {
      return (
        <Card className="border-border bg-card" data-testid="cron5-empty">
          <CardContent className="flex min-w-0 flex-col items-center gap-2 px-4 py-10 text-center">
            <Inbox className="h-6 w-6 text-muted-foreground" aria-hidden />
            <p className={`min-w-0 break-words text-sm ${themedBody}`}>服务已响应，没有定时任务</p>
            <p className="max-w-prose break-words text-xs text-muted-foreground">
              这不是加载失败，也不展示样例；用上面的「新建任务」创建后，这里会按服务端回读重新读取。
            </p>
            {/* PC-2/3.4（R-OP-1）：空相不再放第二个读取入口——页头工具条的
                「重新读取」是唯一默认读入口；「重试」只在失败相出现。 */}
          </CardContent>
        </Card>
      );
    }
    return (
      <Card className="border-border bg-card" data-testid="cron5-list">
        <CardContent className="p-0">
          {rows.map((row) => (
          <JobRow
            key={row.key}
            row={row}
            pending={busyKey === row.key}
            notice={toggleNotice?.key === row.key ? toggleNotice.failure : null}
            disabled={forced !== null}
            onToggle={(target) => void toggle(target)}
          />
        ))}
        </CardContent>
      </Card>
    );
  })();
  return (
    <div
      className="cron5-page flex min-w-0 w-full max-w-full flex-col gap-3"
      data-testid="cron5-page"
      data-page="cron"
    >
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          {/* 标题由外壳 TopBar 唯一给出；模块内不再放第二个 h1。 */}
          {/* PC-2/3.4：页头只留一句人话摘要；工程口径收进折叠，默认收起。 */}
          <p className="min-w-0 break-words text-xs text-muted-foreground">
            查看定时任务的运行时刻、累计次数与最近结果（含投递是否送达）。
          </p>
          <details className="min-w-0 text-xs text-muted-foreground" data-testid="cron5-header-details">
            <summary className="cursor-pointer underline underline-offset-2">口径说明</summary>
            <p className="mt-1 max-w-prose break-words">
              新建与暂停/启用经写门执行、以服务端回读为准，本页不提供立即执行，也不显示任何凭据值。
            </p>
          </details>
        </div>
        <Button
          size="sm"
          outlined
          onClick={reload}
          disabled={phase === "loading" || forced !== null}
          data-testid="cron5-refresh"
          prefix={phase === "loading" ? <Spinner className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 w-3.5" />}
        >
          重新读取
        </Button>
      </div>
      {forced ? (
        <p className="min-w-0 break-words text-xs text-warning" data-testid="cron5-forced-note" title={CRON_GAP}>
          {`这是用 ?state=${forced} 复现出来的状态，不是服务此刻的回答。`}
        </p>
      ) : null}
      <p className="min-w-0 break-words text-xs text-muted-foreground" aria-live="polite" data-testid="cron5-status-line">
        {phase === "loading"
          ? "正在读取定时任务…"
          : phase === "ready"
            ? `读取成功：${rows.length} 个定时任务`
            : phase === "empty"
              ? "读取成功，定时任务清单是空的"
              : phase === "denied" || phase === "login"
                ? "这一面当前看不到内容"
                : "这次读取没有成功"}
      </p>
      {flash ? (
        <p className="min-w-0 break-words text-xs text-success" aria-live="polite" data-testid="cron5-write-flash">
          {flash}
        </p>
      ) : null}
      {phase === "ready" || phase === "empty" ? (
        <CreateForm
          disabled={forced !== null}
          onCreated={(created) => {
            setFlash(`已创建「${created}」；下面按服务端回读重新读取清单。`);
            reload();
          }}
        />
      ) : null}
      {body}
    </div>
  );
}
export default CronModulePage;
