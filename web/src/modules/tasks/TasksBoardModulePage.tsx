/**
 * Lane work · T14 task board (`#/work`, board tab).
 *
 * Read-only: list reads five status columns, detail reads one task. There is
 * no drag/transition call, so the board can never show a state the backend
 * did not confirm. Missing values render "—"; unknown states stay unknown.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { RequestIdCopy } from "@/components/RequestIdCopy";
import { AlertTriangle, Inbox, RefreshCw, ShieldAlert, TriangleAlert, X } from "lucide-react";

import { Button } from "@nous-research/ui/ui/components/button";
import { Card, CardContent } from "@nous-research/ui/ui/components/card";
import {
  actionFailure,
  actorLabel,
  assignTask,
  beijing,
  BOARD_STATUSES,
  cancelTask,
  CRON_PATH,
  detailError,
  DISPATCH_CONDITION_COPY,
  DISPATCH_RETRY_COPY,
  EMPTY_BOARD,
  loadBoard,
  loadDetail,
  loadFiltered,
  loadNamesOnly,
  money,
  PERIODIC_ONESHOT_COPY,
  plannedLabel,
  priorityLabel,
  progressParts,
  runHref,
  short8,
  shortRef,
  sourceLabel,
  statusLabel,
  statusLabelTitle,
  statusValueLabel,
  ASSIGNED_WAIT_COPY,
  type BoardState,
  type FilterResult,
  type TaskActionFailure,
  type TaskDetail,
  type TaskRow,
} from "./tasksBoard";
import { TaskCreateForm } from "./TaskCreateForm";
import { ConsoleSelect } from "@/shell/ConsoleSelect";
import { ConsoleCard } from "@/components/console/ConsoleCard";
import { Pill } from "@/components/console/Pill";
import "./tasks-density.css";

/** 组内排序键：优先级高→低，同级按更新时间新→旧；未知按最后。 */
const PRIORITY_RANK: Record<string, number> = { high: 0, urgent: 0, normal: 1, low: 2 };

/** 骨架三列：未开始（后端 open，不论是否已指派）/ 进行中 / 今日完成（done 且北京今天关闭）。 */
const BOARD_COLUMNS = ["open", "in_progress", "done_today"] as const;
type BoardColumn = (typeof BOARD_COLUMNS)[number];

const COLUMN_LABEL: Record<BoardColumn, string> = {
  open: "未开始",
  in_progress: "进行中",
  done_today: "今日完成",
};

/** 关闭时间落在北京时间今天：骨架「今日完成」的取数口径。 */
function closedToday(row: TaskRow): boolean {
  if (row.status !== "done" || !row.closedAt) return false;
  const ms = Date.parse(row.closedAt);
  if (!Number.isFinite(ms)) return false;
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return fmt.format(new Date(ms)) === fmt.format(new Date());
}

/** 计划任务 = 来源不是人工（定时/系统）。来源没回传的行不猜，只留在「全部任务」里。 */
function isScheduledRow(row: TaskRow): boolean {
  return Boolean(row.sourceKind && row.sourceKind !== "manual");
}

/**
 * 行落哪一列：open / in_progress / done 且北京今天关闭。
 * 落不进列的（已取消、非今日完成、待核实）返回 null——它们不许被丢掉，
 * 阻塞另有告警带，其余收进「已取消 / 其他终态」折叠区（Oracle P1-03）。
 */
function columnOf(row: TaskRow): BoardColumn | null {
  if (row.status === "open") return "open";
  if (row.status === "in_progress") return "in_progress";
  if (row.status === "done" && closedToday(row)) return "done_today";
  return null;
}

/** 组内排序：优先级高→低，同级按更新时间新→旧（列、阻塞带、终态区共用）。 */
function rowSort(a: TaskRow, b: TaskRow): number {
  return (
    (PRIORITY_RANK[a.priority ?? ""] ?? 3) - (PRIORITY_RANK[b.priority ?? ""] ?? 3) ||
    String(b.updatedAt ?? "").localeCompare(String(a.updatedAt ?? ""))
  );
}

/** 落不进三列、也不属于阻塞带的行：已取消 / 非今日完成 / 状态待核实。 */
function isTerminalRow(row: TaskRow): boolean {
  return row.status !== "blocked" && columnOf(row) === null;
}

/**
 * 骨架「排期」表七列：名称 | 运行员工 | 频率 | 下次触发 | 近 7 天 | 上次 | 操作。
 * 列结构是骨架定义性的，缺读口只允许格内空着——所以这里不整列收、也不逐行写散文。
 * 375 档照骨架 `.tw` 的做法：表本身横滚，列名一个不少，页面不横溢。
 */
const SCHEDULE_COLS =
  "grid grid-cols-[minmax(0,1.7fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,0.85fr)_minmax(0,0.6fr)_minmax(0,0.6fr)_minmax(0,0.5fr)] gap-x-3";

/** 排期表格子：列名只在表头出现一次，格子只放值。 */
function ScheduleCell({ testId, children }: { testId: string; children?: ReactNode }) {
  return (
    <div className="min-w-0 truncate" data-testid={testId}>
      <span className="min-w-0" data-testid={`${testId}-value`}>{children}</span>
    </div>
  );
}

type DetailState =
  | { k: "idle" }
  | { k: "loading"; id: string }
  | { k: "ready"; id: string; data: TaskDetail }
  | { k: "error"; id: string; status: number; message: string; requestId: string | null };

/**
 * QA V4-R4 条目2: 错误面板要有真出口。壳与页脚没有既有联系入口（grep：
 * src/shell 内 0 个 mailto/联系），所以给带注释的 mailto 缺省，不是死链。
 * 运维给出真实地址后替换此常量。
 */
const CONTACT_ADMIN_HREF = "mailto:workspace-admin@hermes.local?subject=Hermes%20%E6%8E%A7%E5%88%B6%E5%8F%B0%E9%97%AE%E9%A2%98%E5%8F%8D%E9%A6%88";

/** QA V4-R4 条目5: 缺编号时给可执行的话术，不写「未提供」。 */
function BoardSkeleton() {
  return (
    <div className="grid min-w-0 gap-3 md:grid-cols-3" data-testid="tsk4-loading" aria-busy="true">
      {BOARD_COLUMNS.map((column) => (
        <Card key={column} className="min-w-0">
          <CardContent className="space-y-3 p-4">
            <div className="h-4 w-20 animate-pulse rounded bg-muted" />
            {[0, 1].map((i) => (
              <div key={i} className="h-20 animate-pulse rounded-lg bg-muted/60" />
            ))}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function DetailField({ label, children, num }: { label: string; children: React.ReactNode; num?: boolean }) {
  return (
    <div className="ui-c-field">
      <dt className="ui-c-field-label">{label}</dt>
      <dd className={num ? "ui-c-field-value ui-c-num" : "ui-c-field-value"}>{children}</dd>
    </div>
  );
}

/**
 * progressNote 原文：字符逐字保留，只把 `rn_` 形制的 run id 变成链接
 * （运行页已支持 /runs?run=<id>，不另发明路径）。
 */
function ProgressText({ text, testId }: { text: string; testId?: string }) {
  const parts = progressParts(text);
  return (
    <span className="min-w-0 break-words" data-testid={testId}>
      {parts.map((part, i) =>
        part.t === "run" ? (
          <Link
            key={`${part.v}-${i}`}
            to={runHref(part.v)}
            className="underline underline-offset-2"
            title={`到运行页看这条 run：${part.v}`}
            data-testid="tsk4-run-link"
          >
            {part.v}
          </Link>
        ) : (
          <span key={`t-${i}`}>{part.v}</span>
        ),
      )}
    </span>
  );
}

function TaskDetailCard({
  state,
  nameMap,
  onClose,
  onRetry,
}: {
  state: DetailState;
  nameMap: Record<string, string>;
  onClose: () => void;
  onRetry: () => void;
}) {
  if (state.k === "idle") return null;
  const title = state.k === "ready" ? state.data.title : "任务详情";
  return (
    <Card className="min-w-0" data-testid={`tsk4-detail-${state.k}`}>
      <CardContent className="ui-c-container min-w-0 space-y-4 p-4">
        <div className="ui-c-head ui-c-head--plain ui-c-head--start">
          <div className="ui-c-head-text">
            {state.k === "ready" ? (
              <Link
                to={`/tasks/${encodeURIComponent(state.data.taskId)}`}
                className="ui-c-head-title ui-c-head-title--lead hover:underline"
                title={state.data.taskId}
                data-testid="tsk4-detail-link"
              >
                {title}
              </Link>
            ) : (
              <h2 className="ui-c-head-title ui-c-head-title--lead" title={title}>{title}</h2>
            )}
            <p className="ui-c-head-sub" title="深链 /tasks/<任务编号> 可直开；分享与刷新都保持同一屏。" data-testid="tsk4-detail-note">
              详情支持按任务深链（/tasks/ 加任务编号）；页面里显示的是短码，完整编号在标题悬停。
            </p>
            {state.k === "ready" ? (
              <p className="ui-c-head-sub ui-c-num">
                {statusLabel(state.data.status, state.data.assignee)} · 更新 {beijing(state.data.updatedAt)}
              </p>
            ) : null}
          </div>
          <span className="ui-c-head-actions">
            <Button size="sm" outlined onClick={onClose} prefix={<X className="h-3.5 w-3.5" />}>
              关闭
            </Button>
          </span>
        </div>

        {state.k === "loading" ? (
          <div className="space-y-2" aria-busy="true">
            <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
            <div className="h-4 w-1/2 animate-pulse rounded bg-muted" />
          </div>
        ) : state.k === "error" ? (
          <div className="space-y-2" role="alert">
            <p className="text-sm">{state.message}</p>
            <p className="break-words text-xs text-muted-foreground">
              <RequestIdCopy requestId={state.requestId} fallback="本次请求未记录编号，可复制时间与操作路径反馈" />
            </p>
            <Button size="sm" outlined onClick={onRetry} prefix={<RefreshCw className="h-3.5 w-3.5" />} data-testid="tsk4-detail-retry">
              重试
            </Button>
          </div>
        ) : (
          <dl className="ui-c-fields ui-c-fields--compact">
            <DetailField label="优先级">{priorityLabel(state.data.priority).text}</DetailField>
            <DetailField label="负责人">{actorLabel(state.data.assignee, nameMap)}</DetailField>
            <DetailField label="截止时间" num>{beijing(state.data.dueAt)}</DetailField>
            {/* 计划开始时间（不是截止）：域侧有值才回这个键，缺失就明说未设置，
                绝不留空白、也不按 0 或「已到期」推断。 */}
            <DetailField label="计划开始" num>
              <span data-testid="tsk4-detail-planned" title="计划开始时间＝最早可以开始的时间，不是截止">
                {plannedLabel(state.data.plannedAt)}
              </span>
            </DetailField>
            <DetailField label="成本" num>
              {typeof state.data.cost === "number" && Number.isFinite(state.data.cost)
                ? money(state.data.cost)
                : <span title="后台没有回传这条任务的成本。">—</span>}
            </DetailField>
            <DetailField label="来源">
              <span title={state.data.source ? undefined : "后台没有回传这条任务的来源信息。"}>{sourceLabel(state.data.source)}</span>
            </DetailField>
            <DetailField label="创建人">{actorLabel(state.data.createdBy, nameMap)}</DetailField>
            <DetailField label="创建时间" num>{beijing(state.data.createdAt)}</DetailField>
            <DetailField label="任务编号">
              <span className="ui-c-id" title={state.data.taskId}>{shortRef(state.data.taskId)}</span>
            </DetailField>
            <DetailField label="完成时间" num>
              {/* 有 closedAt 就按北京时区给时间；没有就点名缺，不拿更新时间顶。 */}
              <span data-testid="tsk4-detail-closed">
                {state.data.closedAt
                  ? beijing(state.data.closedAt)
                  : state.data.status === "done" || state.data.status === "cancelled"
                    ? "后台没有回传完成时间"
                    : "尚未完成"}
              </span>
            </DetailField>
            <DetailField label="关联任务" num>
              {state.data.relatedTaskIds?.length ? `${state.data.relatedTaskIds.length} 项` : "—"}
            </DetailField>
            <div className="ui-c-field--span">
              <DetailField label="说明">{state.data.description ?? "—"}</DetailField>
            </div>
            <div className="ui-c-field--span">
              <DetailField label="最近进展">
                {/* 原文逐字上屏；其中的 rn_ run id 变成运行页链接，不改写文字。 */}
                {state.data.progressNote ? (
                  <ProgressText text={state.data.progressNote} testId="tsk4-detail-progress" />
                ) : (
                  <span data-testid="tsk4-detail-progress" title="后台没有回传这条任务的进展说明。">
                    后台没有回传进展说明
                  </span>
                )}
              </DetailField>
            </div>
            {state.data.status === "blocked" || state.data.status === "cancelled" ? (
              <div className="ui-c-field--span">
                <DetailField label="状态原因">{state.data.statusReason ?? "—"}</DetailField>
              </div>
            ) : null}
            <div className="ui-c-field--span">
              <DetailField label="最近事件">
                {state.data.events && state.data.events.length > 0 ? (
                  <ul className="ui-c-rows min-w-0">
                    {state.data.events.slice(0, 3).map((ev, i) => (
                      <li className="ui-c-row ui-c-num" key={ev.eventId ?? `ev-${i}`} title={ev.eventId ?? undefined}>
                        {beijing(ev.at)} · {ev.kind ?? "事件"}
                        {ev.note ? ` · ${ev.note}` : ""}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span title="后台没有回传这条任务的事件记录。">无事件</span>
                )}
              </DetailField>
            </div>
          </dl>
        )}
        {/* 详情抽屉的只读「执行链路」：讲清任务与周期怎么分工、什么时候会被认领、
            跑砸了会发生什么。工程语言（域端点、错误代号）只进 title，不上屏。 */}
        {state.k === "ready" ? (
          <div className="ui-c-section space-y-2" data-testid="tsk4-exec-chain">
            <p className="ui-c-field-label" data-testid="tsk4-exec-chain-title">执行链路</p>
            {state.data.status === "open" && state.data.assignee?.id ? (
              <p className="text-xs text-muted-foreground" data-testid="tsk4-detail-assigned-note">
                {ASSIGNED_WAIT_COPY}
              </p>
            ) : null}
            <ul className="ui-c-rows min-w-0">
              <li
                className="ui-c-row"
                data-testid="tsk4-exec-1"
                title="建单带上 schedule / cron / repeat / every 任一键，后台会拒收（task.periodic_not_supported）"
              >
                {PERIODIC_ONESHOT_COPY}
              </li>
              <li
                className="ui-c-row"
                data-testid="tsk4-exec-2"
                title="派发器按指派对象与计划开始时间认领；计划时间未到就留在未开始列"
              >
                {DISPATCH_CONDITION_COPY}
              </li>
              <li
                className="ui-c-row"
                data-testid="tsk4-exec-3"
                title="认领后进入运行；连续两次执行失败由后台把任务迁到已阻塞（需人工处理）"
              >
                {DISPATCH_RETRY_COPY}
              </li>
            </ul>
            <p className="text-xs text-muted-foreground" data-testid="tsk4-detail-periodic-hint">
              要每天或每周重复做一件事，这里建不出来——
              <Link to={CRON_PATH} className="ml-1 underline underline-offset-2" data-testid="tsk4-cron-link">
                去定时任务页建定时任务
              </Link>
              。
            </p>
          </div>
        ) : null}
        {state.k === "ready" ? (
          <div className="ui-c-section flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              outlined
              disabled
              data-planned="true"
              aria-disabled="true"
              title="状态迁移将在后续版本开放，这里暂时不能操作。"
              data-testid="tsk4-detail-transition"
            >
              迁移
            </Button>
            <span className="text-xs text-muted-foreground">状态迁移将在后续版本开放。</span>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

/**
 * 行内两个动作：改派（选员工 → POST task-assign）与取消（二次确认 → POST
 * task-cancel）。成功后由看板重新拉列表（不做乐观更新）；失败只在行内报原因，
 * 行上的状态文本保持与失败前逐字相同——状态只由服务端回答决定。
 */
function TaskRowActions({
  row,
  employees,
  onChanged,
}: {
  row: TaskRow;
  employees: { id: string; label: string }[];
  onChanged: () => void;
}) {
  const [mode, setMode] = useState<"idle" | "reassign" | "cancel">("idle");
  const [pick, setPick] = useState(row.assignee?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<TaskActionFailure | null>(null);

  const run = useCallback(
    async (kind: "reassign" | "cancel") => {
      if (busy) return;
      if (kind === "reassign" && !pick) {
        setFailure({ message: "先选一位员工再确认改派。", requestId: null });
        return;
      }
      setBusy(true);
      setFailure(null);
      try {
        if (kind === "reassign") await assignTask(row.taskId, pick);
        else await cancelTask(row.taskId);
        setMode("idle");
        onChanged();
      } catch (err: unknown) {
        // 行不改：失败时状态文本原样留在屏上，只有这块多出一行原因。
        setFailure(actionFailure(err));
      } finally {
        setBusy(false);
      }
    },
    [busy, pick, row.taskId, onChanged],
  );

  const openReassign = () => {
    setFailure(null);
    setPick(row.assignee?.id ?? "");
    setMode("reassign");
  };

  return (
    <div className="console-board__actions" data-testid={`tsk4-actions-${row.taskId}`}>
      {mode === "idle" ? (
        <>
          <button
            type="button"
            className="console-chip-btn"
            data-testid={`tsk4-reassign-${row.taskId}`}
            disabled={busy}
            onClick={openReassign}
          >
            改派
          </button>
          {row.status !== "cancelled" ? (
            <button
              type="button"
              className="console-chip-btn"
              data-testid={`tsk4-cancel-${row.taskId}`}
              disabled={busy}
              onClick={() => {
                setFailure(null);
                setMode("cancel");
              }}
            >
              取消任务
            </button>
          ) : null}
        </>
      ) : mode === "reassign" ? (
        <div className="flex min-w-0 flex-col gap-1">
          <ConsoleSelect
            aria-label={`把任务改派给：${row.title}`}
            data-testid={`tsk4-reassign-pick-${row.taskId}`}
            className="console-select"
            value={pick}
            onChange={setPick}
            options={[
              { value: "", label: "选择员工" },
              ...employees.map((emp) => ({ value: emp.id, label: emp.label })),
            ]}
          />
          {employees.length === 0 ? (
            <span className="console-sub">员工目录还没读到，暂时不能改派。</span>
          ) : null}
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              className="console-chip-btn"
              data-testid={`tsk4-reassign-ok-${row.taskId}`}
              disabled={busy || employees.length === 0}
              onClick={() => void run("reassign")}
            >
              {busy ? "提交中…" : "确认改派"}
            </button>
            <button
              type="button"
              className="console-chip-btn"
              data-testid={`tsk4-reassign-abort-${row.taskId}`}
              disabled={busy}
              onClick={() => setMode("idle")}
            >
              放弃
            </button>
          </div>
        </div>
      ) : (
        <div className="flex min-w-0 flex-col gap-1">
          <span className="console-sub" data-testid={`tsk4-cancel-warn-${row.taskId}`}>
            取消后状态变为已取消，且当前域服务不支持重开。
          </span>
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              className="console-chip-btn"
              data-testid={`tsk4-cancel-ok-${row.taskId}`}
              disabled={busy}
              onClick={() => void run("cancel")}
            >
              {busy ? "提交中…" : "确认取消"}
            </button>
            <button
              type="button"
              className="console-chip-btn"
              data-testid={`tsk4-cancel-abort-${row.taskId}`}
              disabled={busy}
              onClick={() => setMode("idle")}
            >
              放弃
            </button>
          </div>
        </div>
      )}
      {failure ? (
        <p className="console-sub" role="alert" data-testid={`tsk4-action-error-${row.taskId}`}>
          {failure.message}
          <RequestIdCopy
            requestId={failure.requestId}
            fallback="本次请求未记录编号，可复制时间与操作路径反馈"
          />
        </p>
      ) : null}
    </div>
  );
}

/**
 * 看板列与「已取消 / 其他终态」区共用的任务卡（Oracle P1-03）：同一套字段、
 * 同一套行内动作，testid 沿用原卡（tsk4-card-/tsk4-open-/tsk4-status- 等），
 * 密度 CSS 与既有断言不必搬家。落不进三列的行也走这张卡，不许被丢。
 */
function BoardTaskCard({
  row,
  nameMap,
  showCost,
  employees,
  onOpen,
  onAction,
}: {
  row: TaskRow;
  nameMap: Record<string, string>;
  showCost: boolean;
  employees: { id: string; label: string }[];
  onOpen: (taskId: string) => void;
  onAction: () => void;
}) {
  const priority = priorityLabel(row.priority);
  const tone = priority.tone === "warning" ? "warn" : "mut";
  return (
    <div
      data-testid={`tsk4-card-${row.taskId}`}
      className="console-board__card"
    >
      <button
        type="button"
        data-testid={`tsk4-open-${row.taskId}`}
        aria-label={`查看任务 ${row.title}`}
        className="console-board__open"
        onClick={() => onOpen(row.taskId)}
      >
        <h3 className="console-board__name">{row.title}</h3>
      </button>
      <div className="console-board__meta">
        <span className="truncate">{actorLabel(row.assignee, nameMap)}</span>
        <Pill
          tone={tone}
          dot={false}
          title={`优先级：${priority.text}`}
        >
          {priority.text}
        </Pill>
        <Pill
          tone="mut"
          dot={false}
          title={statusLabelTitle(row.status, row.assignee)}
          data-testid={`tsk4-status-${row.taskId}`}
        >
          {statusLabel(row.status, row.assignee)}
        </Pill>
      </div>
      <div className="console-board__foot">
        <span>
          {`更新 ${beijing(row.updatedAt)}`}
          {showCost && typeof row.cost === "number" ? ` · 成本 ${money(row.cost)}` : ""}
        </span>
      </div>
      {/* 计划开始时间如实呈现：域侧回包只在有值时给该键，
      键缺失就是「未设置计划时间」，不摆 0 也不留空白。 */}
      <div className="console-board__foot">
        <span className="ui-c-num" data-testid={`tsk4-planned-${row.taskId}`}>
          {plannedLabel(row.plannedAt)}
        </span>
      </div>
      {row.status === "done" ? (
        // 完成时间只在已完成行出现；缺 closedAt 就说缺，不拿更新时间顶。
        <div className="console-board__foot">
          <span className="ui-c-num" data-testid={`tsk4-closed-${row.taskId}`}>
            {row.closedAt ? `完成 ${beijing(row.closedAt)}` : "后台没有回传完成时间"}
          </span>
        </div>
      ) : null}
      {row.status === "open" && row.assignee?.id ? (
        <p className="console-board__footnote" data-testid={`tsk4-assigned-note-${row.taskId}`}>
          {ASSIGNED_WAIT_COPY}
        </p>
      ) : null}
      {row.progressNote ? (
        <div className="console-board__foot">
          <ProgressText text={row.progressNote} testId={`tsk4-progress-${row.taskId}`} />
        </div>
      ) : null}
      <TaskRowActions
        row={row}
        employees={employees}
        onChanged={onAction}
      />
    </div>
  );
}

export function TasksBoardModulePage() {
  const [params, setParams] = useSearchParams();
  const forced = params.get("state");
  const forceRid = params.get("rid");
  const [board, setBoard] = useState<BoardState>(EMPTY_BOARD);
  const [tick, setTick] = useState(0);
  // R40 deep link: /tasks/<taskId> opens the drawer straight from the URL;
  // on the board the same drawer lives in ?task=, so refresh keeps state and
  // browser back closes (or reopens) it instead of losing it.
  const location = useLocation();
  const navigate = useNavigate();
  const deepTaskId = (() => {
    const m = location.pathname.match(/^\/tasks\/([^/]+)$/);
    return m ? decodeURIComponent(m[1]) : null;
  })();
  const selected = deepTaskId ?? params.get("task");
  const [detail, setDetail] = useState<DetailState>({ k: "idle" });
  const [createOpen, setCreateOpen] = useState(false);
  // P2: real filter + cursor paging leg. The URL carries the filter state so
  // a refreshed or shared page reopens exactly the same answer.
  const fStatus = params.get("status");
  const fAssignee = params.get("assignee");
  const fCursor = params.get("cursor");
  const filterActive = Boolean(fStatus) || Boolean(fAssignee);
  // R41: the single-query panel view follows the STATUS filter only. An
  // assignee filter keeps the five-column board and is passed to each leg,
  // so column counts stay linked to the filter instead of hiding the board.
  const panelActive = Boolean(fStatus);
  const [filtered, setFiltered] = useState<FilterResult | null>(null);
  const [cursorStack, setCursorStack] = useState<string[]>([]);
  // 骨架 filterbar：搜索只筛这一页已经读到的行，不冒充服务端搜索。
  const [q, setQ] = useState("");
  // 骨架来源 chip：全部任务 / 计划任务（非人工来源）。计划任务不只筛看板，
  // 还切到骨架的「排期」表（名称|运行员工|频率|下次触发|近 7 天|上次|操作）。
  const [sourceFilter, setSourceFilter] = useState<"all" | "scheduled">("all");

  const patchParams = useCallback((next: Record<string, string | null>) => {
    const draft = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) {
      if (v === null) draft.delete(k);
      else draft.set(k, v);
    }
    setParams(draft, { replace: true });
  }, [params, setParams]);

  const applyFilter = useCallback((next: { status?: string | null; assignee?: string | null }) => {
    patchParams({
      status: next.status === undefined ? fStatus : next.status,
      assignee: next.assignee === undefined ? fAssignee : next.assignee,
      cursor: null,
    });
    setCursorStack([]);
    setFiltered(null);
  }, [fStatus, fAssignee, patchParams]);

  const clearFilter = useCallback(() => {
    patchParams({ status: null, assignee: null, cursor: null });
    setCursorStack([]);
    setFiltered(null);
  }, [patchParams]);

  const nextPage = useCallback(() => {
    if (filtered?.phase !== "ready" || !filtered.nextCursor) return;
    setCursorStack((stack) => [...stack, fCursor ?? ""]);
    patchParams({ cursor: filtered.nextCursor });
    setFiltered(null);
  }, [filtered, fCursor, patchParams]);

  const prevPage = useCallback(() => {
    setCursorStack((stack) => {
      if (stack.length === 0) return stack;
      const prev = stack[stack.length - 1];
      patchParams({ cursor: prev === "" ? null : prev });
      setFiltered(null);
      return stack.slice(0, -1);
    });
  }, [patchParams]);

  useEffect(() => {
    if (!panelActive) {
      setFiltered(null);
      return;
    }
    let alive = true;
    void loadFiltered({ status: fStatus, assignee: fAssignee, cursor: fCursor }).then((res) => {
      if (alive) setFiltered(res);
    });
    return () => { alive = false; };
  }, [panelActive, fStatus, fAssignee, fCursor, tick]);

  const assigneeOptions = useMemo(
    () =>
      Object.entries(board.nameMap).map(([id, name]) => ({
        value: `employee:${id}`,
        label: `${name} · ${short8(id)}`,
      })),
    [board.nameMap],
  );

  // 改派动作直接用员工目录（与筛选、新建表单同源），不新造数据源。
  const employeeChoices = useMemo(
    () =>
      Object.entries(board.nameMap).map(([id, name]) => ({
        id,
        label: `${name} · ${short8(id)}`,
      })),
    [board.nameMap],
  );

  const openTask = useCallback(
    (taskId: string) => {
      if (deepTaskId) {
        navigate(`/tasks/${encodeURIComponent(taskId)}`);
        return;
      }
      const draft = new URLSearchParams(params);
      draft.set("task", taskId);
      setParams(draft);
    },
    [deepTaskId, navigate, params, setParams],
  );

  const closeTask = useCallback(() => {
    if (deepTaskId) {
      navigate("/work?tab=board");
      return;
    }
    const draft = new URLSearchParams(params);
    draft.delete("task");
    setParams(draft);
  }, [deepTaskId, navigate, params, setParams]);

  const afterCreate = useCallback((taskId: string) => {
    // Refresh the board and open the new task's detail through the real link.
    openTask(taskId);
    setTick((n) => n + 1);
  }, [openTask]);

  useEffect(() => {
    let alive = true;
    if (forced === "loading") {
      setBoard({ ...EMPTY_BOARD, phase: "loading" });
      return () => { alive = false; };
    }
    if (forced === "empty") {
      setBoard({ phase: "empty", rows: [], status: 200, message: "", requestId: null, nameMap: {} });
      return () => { alive = false; };
    }
    if (forced === "denied") {
      setBoard({
        phase: "denied",
        rows: [],
        status: 403,
        message: "没有查看任务看板的权限，或该数据源平台未提供。",
        requestId: forceRid ?? null,
        nameMap: {},
      });
      return () => { alive = false; };
    }
    if (forced === "error") {
      setBoard({
        phase: "error",
        rows: [],
        status: 502,
        message: "任务服务暂时没有响应，请稍后重试。",
        requestId: forceRid ?? null,
        nameMap: {},
      });
      return () => { alive = false; };
    }
    setBoard((prev) => ({ ...prev, phase: "loading" }));
    // P2: the filter view replaces the columns, so only the directory leg
    // runs — one real /api/tasks query comes from loadFiltered below.
    const loader = panelActive ? loadNamesOnly : () => loadBoard(fAssignee);
    void loader().then((next) => {
      if (alive) setBoard(next);
    });
    return () => { alive = false; };
  }, [forced, forceRid, tick, panelActive, fAssignee]);

  useEffect(() => {
    if (!selected) {
      setDetail({ k: "idle" });
      return () => {};
    }
    let alive = true;
    // R40: ?state= swaps the detail content itself, not just the corner tag.
    if (forced === "loading") {
      setDetail({ k: "loading", id: selected });
      return () => { alive = false; };
    }
    if (forced === "error" || forced === "empty" || forced === "denied") {
      setDetail({
        k: "error",
        id: selected,
        status: forced === "denied" ? 403 : forced === "empty" ? 404 : 502,
        message:
          forced === "denied"
            ? "没有查看这条任务的权限，或该数据源平台未提供。"
            : forced === "empty"
              ? "这条任务没有可展示的内容：后台返回为空，不是加载失败。"
              : "任务详情没能加载出来：接口暂时不可达。",
        requestId: forceRid ?? "preview-request",
      });
      return () => { alive = false; };
    }
    setDetail({ k: "loading", id: selected });
    void loadDetail(selected)
      .then((data) => alive && setDetail({ k: "ready", id: selected, data }))
      .catch((err: unknown) => {
        if (!alive) return;
        const info = detailError(err);
        setDetail({ k: "error", id: selected, ...info });
      });
    return () => { alive = false; };
  }, [selected, tick, forced, forceRid]);

  const visibleRows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return board.rows.filter((row) => {
      if (sourceFilter === "scheduled" && !isScheduledRow(row)) return false;
      if (!needle) return true;
      return (
        row.title.toLowerCase().includes(needle) ||
        actorLabel(row.assignee, board.nameMap).toLowerCase().includes(needle)
      );
    });
  }, [board.rows, board.nameMap, q, sourceFilter]);

  const grouped = useMemo(() => {
    const map = new Map<BoardColumn, TaskRow[]>();
    for (const column of BOARD_COLUMNS) map.set(column, []);
    for (const row of visibleRows) {
      const column = columnOf(row);
      if (column !== null) map.get(column)!.push(row);
    }
    for (const rows of map.values()) rows.sort(rowSort);
    return map;
  }, [visibleRows]);

  // 阻塞与终态行不在三列里，但都不许丢（Oracle P1-03）：阻塞走看板顶部告警带；
  // 已取消、非今日完成、状态待核实的行收进列下方「已取消 / 其他终态」折叠区，
  // 用与列相同的任务卡逐行渲染——不再只报一个数，也不再静默丢行。
  const blockedRows = useMemo(
    () => visibleRows.filter((row) => row.status === "blocked").sort(rowSort),
    [visibleRows],
  );
  const terminalRows = useMemo(
    () => visibleRows.filter(isTerminalRow).sort(rowSort),
    [visibleRows],
  );

  const counts = useMemo(() => {
    const open = board.rows.filter((row) => row.status === "open").length;
    const blocked = board.rows.filter((row) => row.status === "blocked").length;
    const inProgress = board.rows.filter((row) => row.status === "in_progress").length;
    return { open, blocked, inProgress };
  }, [board.rows]);

  // 今日完成按关闭时间落在北京时间今天算；没有关闭时间的不计，也不补数。
  const todayDone = useMemo(() => board.rows.filter(closedToday).length, [board.rows]);

  // 顶部汇总的对账口径（Oracle P1-03）：全板行数 = 未开始 + 进行中 + 今日完成
  // + 阻塞（告警带）+ 已取消/其他终态（折叠区）。两个口径都按全板行算，
  // 不随页内搜索/来源筛选缩水——筛选后的「本页」读数由筛选条单独报。
  const terminalTotal = useMemo(
    () => board.rows.filter(isTerminalRow).length,
    [board.rows],
  );
  // 「今日完成」列外、完成于其他日期的行数：列内脚注点名去向，不静默丢。
  const doneOtherDays = useMemo(
    () => terminalRows.filter((row) => row.status === "done").length,
    [terminalRows],
  );

  const scheduledCount = useMemo(
    () => board.rows.filter(isScheduledRow).length,
    [board.rows],
  );

  // 破折号治理（2026-11-24）：成本整列无读口时不渲染该列，缺失只在卡底点名一次。
  // 有回传的行照常显示金额；没有回传的行不摆「—」占位，也不按 0 计。
  const costCoverage = useMemo(() => {
    const priced = board.rows.filter((row) => typeof row.cost === "number" && Number.isFinite(row.cost)).length;
    return { any: priced > 0, missing: board.rows.length - priced, total: board.rows.length };
  }, [board.rows]);

  // QA V4-R4 条目1: 取数失败或还在加载时，汇总不给硬零——只有请求成功且
  // 数据确为空才允许显示 0。
  const countsUnknown = board.phase === "loading" || board.phase === "error" || board.phase === "denied";
  const countsUnreadable = board.phase === "error" || board.phase === "denied";
  const boardReady = board.phase === "ready" || board.phase === "empty";
  // P2-4：今天完成数只在「今日完成」列头上报一次（本列 0/N 条），
  // 顶部副行不再复述同一个数，避免同屏两处「今日完成 0」。
  const subLine = boardReady
    ? `${board.rows.length} 个任务 · ${counts.open} 未开始 · ${counts.inProgress} 进行中 · ${counts.blocked} 阻塞 · ${terminalTotal} 已取消/其他终态`
    : null;

  const retry = useCallback(() => {
    setTick((n) => n + 1);
  }, []);

  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="tsk4-board">
      {/* 骨架页头：外壳已给唯一 H1；这里只放副行真读数与两个动作。 */}
      <header className="console-toolbar" data-testid="tsk4-head">
        <p className="console-sub" data-testid="tsk4-sub">
          {subLine ?? "按后端状态看任务；拖动排序未启用，状态不会被前端改写。"}
        </p>
        <span className="console-grow" />
        <div className="flex shrink-0 items-center gap-2">
          <Button
            size="sm"
            outlined
            onClick={() => setCreateOpen((v) => !v)}
            data-testid="tsk4-create-open"
          >
            {createOpen ? "收起新建" : "新建任务"}
          </Button>
          <Button
            size="sm"
            outlined
            onClick={retry}
            disabled={board.phase === "loading"}
            aria-busy={board.phase === "loading"}
            prefix={<RefreshCw className={"h-4 w-4" + (board.phase === "loading" ? " animate-spin" : "")} />}
          >
            刷新
          </Button>
        </div>
      </header>

      {/* 1.2 能力边界声明（对应 1.1 的读口缺口）：派人/排期字段在上游任务读口里
          本来就不存在，所以这块常显——不随筛选、空集或读失败消失，也不给任何
          建议人选。写明缺什么，比留一整块空白诚实。 */}
      <section
        className="tsk4-plan-gap"
        data-testid="tsk4-plan-gap"
        data-capability="assignee-schedule"
        data-missing="candidates,budget,schedule"
      >
        <p className="tsk4-plan-gap__title" data-testid="tsk4-plan-gap-title">
          本视图不提供派人建议：只有截止时间与计划开始时间。
        </p>
        {/* 字段清单是排障用的证据，不是首屏该读的段落：收进一行可展开的详情。 */}
        <details className="tsk4-plan-gap__detail" data-testid="tsk4-plan-gap-detail">
          <summary>详情</summary>
          <p>
            任务数据源现有字段：标题、指派对象、来源、状态、优先级、截止时间、计划开始时间、进度备注；没有候选人、预算与排期时刻，所以这一栏不画建议人选。
          </p>
        </details>
        {/* 周期诉求的出口：这里建不了，点名去定时任务页。 */}
        <p className="tsk4-plan-gap__detail" data-testid="tsk4-plan-gap-cron">
          {PERIODIC_ONESHOT_COPY}：
          <Link to={CRON_PATH} className="underline underline-offset-2" data-testid="tsk4-board-cron-link">
            定时任务页
          </Link>
          。
        </p>
      </section>

      {/* 看板顶部常显声明：写口是真的，执行体还没接入。这句是用户唯一能读到
          真相的地方，不随筛选、空集或读失败消失。 */}
      <p className="console-sub" data-testid="tasks-summary-caveat">
        任务是指派台账：改派与取消会写回服务端；已指派的任务由派发器认领后进入运行。
      </p>

      {createOpen ? (
        <TaskCreateForm
          nameMap={board.nameMap}
          onCreated={afterCreate}
          onClose={() => setCreateOpen(false)}
        />
      ) : null}

      {/* 骨架 chips：来源筛选，不是页签；一屏仍只有外壳那一排 tab。 */}
      <div className="console-toolbar" data-testid="tsk4-chips">
        <button
          type="button"
          className="console-chip-btn"
          aria-pressed={sourceFilter === "all"}
          data-testid="tsk4-chip-all"
          onClick={() => setSourceFilter("all")}
        >
          全部任务 {boardReady ? board.rows.length : "—"}
        </button>
        <button
          type="button"
          className="console-chip-btn"
          aria-pressed={sourceFilter === "scheduled"}
          data-testid="tsk4-chip-scheduled"
          onClick={() => setSourceFilter("scheduled")}
        >
          计划任务 {boardReady ? scheduledCount : "—"}
        </button>
        <span className="console-sub">「计划任务」按任务来源筛选，切到排期表；不单独占一排页签</span>
      </div>

      {/* filterbar：状态与负责人是真参数；优先级服务端未开放，禁用并说明。 */}
      <ConsoleCard flush>
        <div
          className="console-filterbar"
          role="group"
          aria-label="任务筛选"
          data-testid="tsk4-filter"
        >
          <input
            type="search"
            className="console-input"
            placeholder="搜索任务或员工"
            aria-label="搜索任务"
            data-testid="tsk4-search"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            title="只筛当前已加载的看板行；不会向服务再要一次数据"
          />
          <ConsoleSelect
            aria-label="按状态筛选"
            data-testid="tsk4-filter-status"
            className="console-select"
            value={fStatus ?? ""}
            onChange={(next) => applyFilter({ status: next === "" ? null : next })}
            options={[
              { value: "", label: "状态：按看板列展示" },
              { value: "all", label: "全部（单查询聚合）" },
              ...BOARD_STATUSES.map((st) => ({ value: st, label: statusValueLabel(st) })),
            ]}
          />
          <ConsoleSelect
            aria-label="按负责人筛选"
            data-testid="tsk4-filter-assignee"
            className="console-select"
            value={fAssignee ?? ""}
            onChange={(next) => applyFilter({ assignee: next === "" ? null : next })}
            options={[
              { value: "", label: "负责人：不限" },
              ...assigneeOptions,
            ]}
          />
          <ConsoleSelect
            aria-label="按优先级筛选"
            data-testid="tsk4-filter-priority"
            className="console-select opacity-60"
            value=""
            onChange={() => undefined}
            disabled
            title="服务端优先级筛选尚未开放：带上它后台会返回未过滤的全量，为避免假过滤此处暂不可用"
            options={[{ value: "", label: "优先级：暂不可筛" }]}
          />
          <Button
            size="sm"
            outlined
            data-testid="tsk4-filter-clear"
            disabled={!filterActive && q === "" && sourceFilter === "all"}
            onClick={() => {
              clearFilter();
              setQ("");
              setSourceFilter("all");
            }}
          >
            清空筛选
          </Button>
          <span className="console-grow" />
          <span className="console-sub console-mono" data-testid="status">
            {countsUnknown ? "未开始 — · 阻塞 —" : `未开始 ${counts.open} · 阻塞 ${counts.blocked}`}
          </span>
          {countsUnreadable ? (
            <span data-testid="tasks-summary-unreadable" className="console-sub">
              {board.phase === "denied" ? "暂时读不到任务数据（没有查看权限）" : "暂时读不到任务数据，请稍后重试"}
            </span>
          ) : null}
          <span className="console-sub console-mono" data-testid="tsk4-filter-count">
            本页 {boardReady ? visibleRows.length : "—"} / {boardReady ? board.rows.length : "—"} 条
          </span>
        </div>
      </ConsoleCard>

      {countsUnreadable ? (
        <details className="console-sub" data-testid="tasks-summary-caveat-detail">
          <summary className="cursor-pointer">详情</summary>
          <p className="mt-1">
            {board.phase === "denied" ? "没有查看权限时数字不作零处理" : "接口不可达时数字不作零处理"}：读不到就是「—」，不按 0 算。
            {board.requestId ? `请求编号：${board.requestId}` : ""}
          </p>
        </details>
      ) : null}

      <TaskDetailCard
        state={detail}
        nameMap={board.nameMap}
        onClose={closeTask}
        onRetry={() => setTick((n) => n + 1)}
      />

      {panelActive ? (
        <section className="min-w-0 space-y-3" data-testid="tsk4-filter-view">
          {!filtered ? (
            <BoardSkeleton />
          ) : filtered.phase !== "ready" ? (
            <Card data-testid={`tsk4-filter-${filtered.phase}`}>
              <CardContent className="flex min-w-0 items-start gap-3 p-4">
                {filtered.phase === "denied" ? (
                  <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
                )}
                <div className="min-w-0">
                  <p className="text-sm">
                    {filtered.phase === "denied" ? "暂时看不到符合条件的任务" : "任务筛选没能加载出来"}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">{filtered.message || "后台没有给出原因。"}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    <RequestIdCopy requestId={filtered.requestId} fallback="本次请求未记录编号，可复制时间与操作路径反馈" />
                  </p>
                  <Button size="sm" outlined className="mt-2" data-testid="tsk4-filter-retry" onClick={() => setTick((n) => n + 1)}>
                    重试
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : filtered.rows.length === 0 ? (
            <Card data-testid="tsk4-filter-empty">
              <CardContent className="flex min-w-0 items-start gap-3 p-4">
                <Inbox className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="text-sm">没有符合条件的任务。</p>
                  <p className="mt-1 text-xs text-muted-foreground">这是服务端的真实回答：当前筛选组合下没有任务；不是加载失败。</p>
                  <Button size="sm" outlined className="mt-2" onClick={clearFilter}>清空筛选</Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card data-testid="tsk4-filter-list">
              <CardContent className="p-0">
                <div className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,0.7fr)_minmax(0,0.9fr)_minmax(0,1.1fr)_minmax(0,0.8fr)] gap-2 border-b border-border px-4 py-2 text-xs text-muted-foreground sm:grid">
                  <span>任务</span>
                  <span>负责人</span>
                  <span>优先级</span>
                  <span>状态</span>
                  <span>更新</span>
                  <span>花费</span>
                </div>
                <ul className="divide-y divide-border">
                  {filtered.rows.map((row) => (
                    <li
                      key={row.taskId}
                      data-testid={`tsk4-filter-row-${row.taskId}`}
                      className="grid grid-cols-1 gap-1 px-4 py-3 text-sm sm:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,0.7fr)_minmax(0,0.9fr)_minmax(0,1.1fr)_minmax(0,0.8fr)] sm:items-center sm:gap-2"
                    >
                      <button
                        type="button"
                        className="min-w-0 truncate text-left hover:underline focus-visible:underline"
                        onClick={() => openTask(row.taskId)}
                      >
                        {row.title}
                      </button>
                      {/* 单查询视图同样如实呈现计划开始时间：域侧缺键＝未设置，说人话。 */}
                      <span
                        className="ui-c-num block min-w-0 truncate text-xs text-muted-foreground"
                        data-testid={`tsk4-filter-planned-${row.taskId}`}
                      >
                        {plannedLabel(row.plannedAt)}
                      </span>
                      <span className="min-w-0 truncate text-xs text-muted-foreground">{actorLabel(row.assignee, board.nameMap)}</span>
                      <span className="text-xs">{priorityLabel(row.priority).text}</span>
                      <span className="text-xs">
                        <span data-testid={`tsk4-filter-status-${row.taskId}`} title={statusLabelTitle(row.status, row.assignee)}>
                          {statusLabel(row.status, row.assignee)}
                        </span>
                        {row.status === "open" && row.assignee?.id ? (
                          <span
                            className="block truncate text-xs text-muted-foreground"
                            data-testid={`tsk4-filter-assigned-${row.taskId}`}
                          >
                            {ASSIGNED_WAIT_COPY}
                          </span>
                        ) : null}
                      </span>
                      <span className="font-mono text-xs text-muted-foreground">{beijing(row.updatedAt)}</span>
                      <span className="text-xs">{money(row.cost)}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
          <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="tsk4-page">
            <Button
              size="sm"
              outlined
              data-testid="tsk4-page-prev"
              disabled={cursorStack.length === 0}
              title={cursorStack.length === 0 ? "回放从当前页开始，上一页需要重新筛选进入" : undefined}
              onClick={prevPage}
            >
              上一页
            </Button>
            <span data-testid="tsk4-page-info">第 {cursorStack.length + 1} 页 · 本页最多 50 条{filtered?.phase === "ready" && filtered.nextCursor ? "" : " · 已到最后一页"}</span>
            <Button
              size="sm"
              outlined
              data-testid="tsk4-page-next"
              disabled={filtered?.phase !== "ready" || !filtered.nextCursor}
              onClick={nextPage}
            >
              下一页
            </Button>
          </div>
        </section>
      ) : null}

      {!panelActive && board.phase === "loading" ? <BoardSkeleton /> : null}

      {/* UI-B 空态组合：留白按令牌（p-10=40px 不在清单，收进 space-6/8）；
        * 单一主操作=「新建任务」——空态没有可清的筛选维度，根因出口就是创建
        * 第一条任务，所以主操作落进卡内（标题行按钮保持次级，屏上唯一实心）。 */}
      {!panelActive && board.phase === "empty" ? (
        <Card data-testid="tsk4-empty">
          <CardContent className="flex flex-col items-center gap-[var(--space-3)] px-[var(--space-6)] py-[var(--space-8)] text-center">
            <Inbox className="h-8 w-8 text-muted-foreground" />
            <h2 className="text-lg font-semibold">还没有任务</h2>
            <p className="max-w-prose text-sm text-muted-foreground">任务进入看板后会按状态出现在这里。</p>
            <div className="flex flex-wrap items-center justify-center gap-[var(--space-2)] pt-[var(--space-2)]">
              <Button size="sm" onClick={() => setCreateOpen(true)} data-testid="tsk4-empty-create">
                新建任务
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {!panelActive && (board.phase === "error" || board.phase === "denied") ? (
        <Card data-testid={`tsk4-${board.phase}`}>
          <CardContent className="flex min-w-0 flex-col items-start gap-[var(--space-3)] px-[var(--space-4)] py-[var(--space-6)]">
            {board.phase === "denied" ? (
              <ShieldAlert className="h-5 w-5 text-amber-400" />
            ) : (
              <AlertTriangle className="h-5 w-5 text-rose-400" />
            )}
            <div className="min-w-0">
              <h2 className="text-base font-semibold">
                {board.phase === "denied" ? "任务看板暂不可见" : "任务没能加载出来"}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">{board.message}</p>
              <p className="mt-2 break-words text-xs text-muted-foreground">
                <RequestIdCopy
                  requestId={board.requestId}
                  fallback="本次请求未记录编号，可复制时间与操作路径反馈"
                />
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-[var(--space-2)]">
              <Button size="sm" onClick={retry} data-testid="tsk4-retry" prefix={<RefreshCw className="h-4 w-4" />}>
                重试
              </Button>
              <Link
                to="/overview"
                data-testid="tsk4-back"
                className="inline-flex h-8 items-center rounded-md px-3 text-sm text-muted-foreground hover:bg-muted/40 hover:text-foreground"
              >
                返回控制台
              </Link>
              <a
                href={CONTACT_ADMIN_HREF}
                data-testid="tsk4-contact"
                className="inline-flex h-8 items-center rounded-md px-3 text-sm text-muted-foreground hover:bg-muted/40 hover:text-foreground"
              >
                联系管理员
              </a>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {!panelActive && sourceFilter === "all" && board.phase === "ready" ? (
        <>
          {/* 阻塞不占列，但也不许丢：顶部一条告警带，前 3 条 + 查看全部。 */}
          {blockedRows.length > 0 ? (
            <div className="console-blocked" data-testid="tsk4-blocked-band" role="status">
              <div className="console-blocked__head">
                <TriangleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <b data-testid="tsk4-blocked-count">{blockedRows.length} 项被阻塞</b>
                <span className="console-grow" />
                <Link
                  className="console-blocked__more"
                  to="/work?status=blocked"
                  data-testid="tsk4-blocked-all"
                  title="按阻塞状态筛选任务；运行面没有阻塞这一档状态"
                >
                  查看全部
                </Link>
              </div>
              <ul className="console-blocked__list">
                {blockedRows.slice(0, 3).map((row) => (
                  <li key={row.taskId} data-testid={`tsk4-blocked-item-${row.taskId}`}>
                    <button type="button" className="min-w-0 truncate text-left hover:underline" onClick={() => openTask(row.taskId)}>
                      {row.title}
                    </button>
                    <span className="text-muted-foreground">{actorLabel(row.assignee, board.nameMap)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="console-board" data-testid="tsk4-columns">
            {BOARD_COLUMNS.map((column) => {
              const rows = grouped.get(column) ?? [];
              return (
                <section
                  key={column}
                  className="console-board__col"
                  /* 空列钩子：这一列确实没有行（真读数），CSS 据此收紧为紧凑提示态，
                     不再随最高列拉伸撑出空白。 */
                  data-empty={rows.length === 0 ? "true" : undefined}
                  data-testid={`tsk4-col-${column}`}
                >
                  <div className="console-board__head">
                    <h2
                      className="console-board__title"
                      title={
                        column === "done_today"
                          ? "只收今天（北京时间）关闭的任务；完成于其他日期的任务收在下方「已取消 / 其他终态」"
                          : undefined
                      }
                    >
                      {COLUMN_LABEL[column]}
                    </h2>
                    {rows.length === 0 ? (
                      // 列读成功、真没有行：这是挣来的 0，不写成缺数符号。
                      <span className="console-board__count ui-c-num" title="这一列为空是真读数：本页确实没有落进这一列的任务">
                        0
                      </span>
                    ) : (
                      <span className="console-board__count" title="排序：优先级（高→低），同级按更新时间（新→旧）">
                        {rows.length} 条（本页已加载）
                      </span>
                    )}
                  </div>
                  {rows.length === 0 ? (
                    <p className="console-board__empty" data-testid={`tsk4-emptycol-${column}`}>
                      {column === "done_today" ? "今天还没有完成的任务" : "本列暂无任务"}
                      {fAssignee ? "（当前正按负责人筛选，清空筛选或换一位负责人可见更多）" : ""}
                    </p>
                  ) : (
                    rows.map((row) => (
                      <BoardTaskCard
                        key={row.taskId}
                        row={row}
                        nameMap={board.nameMap}
                        showCost={costCoverage.any}
                        employees={employeeChoices}
                        onOpen={openTask}
                        onAction={retry}
                      />
                    ))
                  )}
                  {/* 「今日完成」的范围只讲今天（北京时间）：完成于其他日期的任务不进本列，
                  脚注点名去向，三列与终态区加起来对得上顶部汇总（Oracle P1-03）。 */}
                  {column === "done_today" && doneOtherDays > 0 ? (
                    <p
                      className="console-board__footnote"
                      data-testid="tsk4-done-othernote"
                      title="完成于其他日期的任务不进「今日完成」列，收在列下方的「已取消 / 其他终态」区"
                    >
                      另有 {doneOtherDays} 项完成于今天以外，收在下方「已取消 / 其他终态」
                    </p>
                  ) : null}
                </section>
              );
            })}
          </div>
          {/* Oracle P1-03：三列之外的终态行的家。可折叠：收起时只报数量与范围，
          展开后用与列相同的任务卡逐行渲染。没有这种行就不渲染，不造假空区。 */}
          {terminalRows.length > 0 ? (
            <details className="tsk4-terminal" data-testid="tsk4-terminal">
              <summary
                className="tsk4-terminal__summary"
                data-testid="tsk4-terminal-summary"
                title="已取消、完成于今天以外、或状态待核实的任务收在这里；与三列不重复，总数与看板顶部汇总一致"
              >
                <span className="tsk4-terminal__label">已取消 / 其他终态</span>
                <span className="ui-c-num tsk4-terminal__count" data-testid="tsk4-terminal-count">
                  {terminalRows.length}
                </span>
                <span className="tsk4-terminal__hint">展开逐条查看</span>
              </summary>
              <div className="tsk4-terminal__list">
                {terminalRows.map((row) => (
                  <BoardTaskCard
                    key={row.taskId}
                    row={row}
                    nameMap={board.nameMap}
                    showCost={costCoverage.any}
                    employees={employeeChoices}
                    onOpen={openTask}
                    onAction={retry}
                  />
                ))}
              </div>
            </details>
          ) : null}
        </>
      ) : null}

      {!panelActive && sourceFilter === "scheduled" && boardReady ? (
        <ConsoleCard
          flush
          data-testid="tsk4-schedule"
          note="排期是任务来源的一种筛选 · 表内只读；「暂停」等写操作等后端接口就绪"
          availability={[
            {
              label: "频率 / 下次触发",
              reason:
                "任务数据源只回标题、负责人、来源与状态，不回调度计划；这两列保留表头与行结构，格内留空，不拿别的字段顶替",
            },
            {
              label: "近 7 天 / 上次",
              reason: "没有按任务聚合的成功率与上次执行数据源；要核这几列请到运行面按任务筛选看真实记录",
            },
          ]}
        >
          <div className="overflow-x-auto">
            <div className="min-w-[620px]">
              <div className={`${SCHEDULE_COLS} console-grid-head`} data-testid="tsk4-schedule-head">
                <span className="console-grid-head__cell">名称</span>
                <span className="console-grid-head__cell">运行员工</span>
                <span className="console-grid-head__cell">频率</span>
                <span className="console-grid-head__cell">下次触发</span>
                <span className="console-grid-head__cell console-grid-head__cell--right">近 7 天</span>
                <span className="console-grid-head__cell">上次</span>
                <span className="console-grid-head__cell console-grid-head__cell--right">操作</span>
              </div>
              {visibleRows.length === 0 ? null : (
                <ul className="min-w-0" data-testid="tsk4-schedule-rows">
                  {visibleRows.map((row) => (
                    <li
                      key={row.taskId}
                      className={`console-grid-row ${SCHEDULE_COLS} items-center px-3 py-2 text-sm`}
                      data-testid={`tsk4-schedule-row-${row.taskId}`}
                    >
                      <ScheduleCell testId={`tsk4-schedule-name-${row.taskId}`}>
                        <button
                          type="button"
                          className="min-w-0 truncate text-left hover:underline focus-visible:underline"
                          onClick={() => openTask(row.taskId)}
                        >
                          {row.title}
                        </button>
                      </ScheduleCell>
                      <ScheduleCell testId={`tsk4-schedule-owner-${row.taskId}`}>
                        <span className="text-xs text-muted-foreground">{actorLabel(row.assignee, board.nameMap)}</span>
                      </ScheduleCell>
                      <ScheduleCell testId={`tsk4-schedule-freq-${row.taskId}`} />
                      <ScheduleCell testId={`tsk4-schedule-next-${row.taskId}`} />
                      <ScheduleCell testId={`tsk4-schedule-week-${row.taskId}`} />
                      <ScheduleCell testId={`tsk4-schedule-last-${row.taskId}`} />
                      <ScheduleCell testId={`tsk4-schedule-act-${row.taskId}`}>
                        <button
                          type="button"
                          className="console-chip-btn"
                          disabled
                          aria-disabled="true"
                          title="规划中：后端写接口未就绪"
                          data-testid={`tsk4-schedule-pause-${row.taskId}`}
                        >
                          暂停
                        </button>
                      </ScheduleCell>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          {visibleRows.length === 0 ? (
            <p className="console-sub px-3 py-3" data-testid="tsk4-schedule-empty">
              {board.rows.length === 0
                ? "这一页还没有任务，排期表自然是空的。"
                : "当前这一页没有来源=定时或系统的任务；任务来源不由前端改写，读到就会出现在这里。"}
            </p>
          ) : null}
        </ConsoleCard>
      ) : null}

      {!panelActive && sourceFilter === "all" && board.phase === "ready" && visibleRows.length === 0 ? (
        <p className="console-sub" data-testid="tsk4-no-match">
          {board.rows.length === 0
            ? "看板这一页还没有任务。"
            : "没有匹配当前搜索或来源筛选的任务；搜索只筛已加载的看板行，清空即回到全部。"}
        </p>
      ) : null}

      {!panelActive && sourceFilter === "all" && boardReady ? (
        <ConsoleCard
          note="拖动排序未启用；看板顺序按任务状态由后端决定"
          availability={[
            costCoverage.any
              ? {
                  label: "任务成本",
                  reason: `${costCoverage.missing} 条没有回传成本；缺的不按 0 计，也不在卡面摆占位符`,
                }
              : { label: "任务成本", reason: "任务数据源这次没有回传成本；有回传的行会自动恢复显示，缺的不按 0 计" },
            { label: "今日目标数", reason: "没有数据源返回每日完成目标；这里不再列没有来源的目标对比" },
          ]}
        >
          <div className="console-toolbar console-sub" data-testid="tsk4-board-foot">
            <span className="console-mono">今日完成 {todayDone}</span>
            <span className="console-grow" />
            <span className="console-mono">本页 {visibleRows.length} 条</span>
          </div>
        </ConsoleCard>
      ) : null}
    </div>
  );
}

export default TasksBoardModulePage;