/**
 * 人员与访问 · 人员目录（`/identity`）。
 *
 * 真读口（本轮实测）：成员台账 /api/employees、成员计数 /api/employee-stats、
 * 数字员工矩阵 /api/matrix、本租户身份 /api/auth/me。按骨架 density 排：
 * 绑定条 + 归属筛选 + 台账表 + 口径/待处理 + 状态/额度/最近变动。
 *
 * 纪律：整列没有读口就不渲染这一列，缺失在卡底「数据可用性」声明一次（走基元），
 * 正文只留单值的 `—`。角色、可管理员工、最近登录三列因此不出现在表头；管理员名单
 * 没有读口。最近管理员操作**有**读口（/api/audit），但该读口拒绝无过滤全表扫描
 * （只带 limit 回 400 console.missing_filter），所以这张卡只取「最近 7 天」窗口并在
 * 卡底写明窗口边界，不叫「最近 N 条」。窗口外为空时卡底写「窗口真为空」。
 * 所有数字来自本轮读到的行，不补 0、不搬骨架的示例数字。
 */
import { useEffect, useId, useMemo, useState } from "react";
import { Link } from "react-router";

import { failureCopy } from "@/components/console/failureCopy";
import { Pill } from "@/components/console/Pill";
import { failureInfo, fetchList, isDenied } from "@/modules/audit/api";

import {
  BindBar,
  DASH,
  DeclRow,
  GapNote,
  IdCard,
  IdentityHead,
  KvList,
  PlannedButton,
} from "./bits";
import {
  bindSummary,
  departmentBuckets,
  filterMembers,
  indexMatrix,
  ledgerTotals,
  lifecyclePill,
  memberSummary,
  money,
  recentChanges,
  shortCode,
  stampShort,
  statLines,
  thousands,
  UNASSIGNED,
  type MemberRow,
} from "./model";
import { useIdentity } from "./useIdentity";
import {
  RECENT_ROW_LIMIT,
  RECENT_WINDOW_DAYS,
  recentActionRows,
  recentWindow,
  recentWindowNote,
  recentWindowTitle,
  type RecentActionRow,
} from "./recentAdminActions";
import "./identity.css";

const STATUS_OPTIONS = [
  { value: "", label: "全部状态" },
  { value: "active", label: "在职" },
  { value: "draft", label: "待激活" },
  { value: "paused", label: "已暂停" },
  { value: "suspended", label: "已停用" },
] as const;

type BindView = "all" | "bound" | "unbound";

const BIND_VIEWS: { id: BindView; label: string }[] = [
  { id: "all", label: "全体成员" },
  { id: "bound", label: "已绑定账号" },
  { id: "unbound", label: "未绑定账号" },
];

/** 「最近管理员操作」卡自己的三种腿：读取中 / 读到行 / 读不到（403 与其它分开说）。 */
type RecentState =
  | { phase: "loading" }
  | { phase: "ok"; rows: RecentActionRow[] }
  | { phase: "error"; denied: boolean; message: string; requestId: string | null };

function MemberCell({ row }: { row: MemberRow }) {
  const initial = Array.from(row.name)[0] ?? "·";
  return (
    <span className="id-who" title={row.id}>
      <span className="id-ava" aria-hidden="true">
        {initial}
      </span>
      <span className="id-who__text">
        <Link className="id-who__name id-rowlink" to={`/employees/${encodeURIComponent(row.id)}`}>
          {row.name}
        </Link>
        <span className="id-who__sub">{shortCode(row.id)}</span>
        {/* 窄屏裁掉部门列时，这一行顶上去，行高仍是 40px。 */}
        <span className="id-who__dept">
          {row.department ?? UNASSIGNED}
          <span className="id-dept__sep" aria-hidden="true">
            {" · "}
          </span>
          {row.title ?? "未填岗位"}
        </span>
      </span>
    </span>
  );
}

/** 部门 / 岗位：两截都是台账字段，空值写人话「未归属 / 未填岗位」，不占破折号。 */
function DeptCell({ row }: { row: MemberRow }) {
  return (
    <span className="id-dept" title={row.department ? row.department : "台账这一行没有填部门"}>
      {row.department ?? UNASSIGNED}
      <span className="id-dept__sep" aria-hidden="true">
        {" · "}
      </span>
      {row.title ?? "未填岗位"}
    </span>
  );
}

export function IdentityPeoplePage() {
  const { phase, data, message, denied, requestId, reload } = useIdentity();
  const [keyword, setKeyword] = useState("");
  const [dept, setDept] = useState("");
  const [status, setStatus] = useState("");
  const [view, setView] = useState<BindView>("all");
  const searchId = useId();

  const members = useMemo(() => data?.members ?? [], [data]);
  const summary = useMemo(() => memberSummary(members), [members]);
  const buckets = useMemo(() => departmentBuckets(members), [members]);
  const binds = useMemo(() => bindSummary(members), [members]);
  const matrixIndex = useMemo(() => indexMatrix(data?.matrix ?? []), [data]);
  const totals = useMemo(() => ledgerTotals(data?.matrix ?? []), [data]);
  const stats = useMemo(() => statLines(data?.stats ?? null, members), [data, members]);
  const changes = useMemo(() => recentChanges(members, 3), [members]);

// 最近管理员操作：独立读 /api/audit 的有界窗口，不跟成员台账的成败绑在一起。
const [auditWindow] = useState(() => recentWindow(new Date()));
const [recent, setRecent] = useState<RecentState>({ phase: "loading" });
useEffect(() => {
  let live = true;
  void fetchList(
    null,
    { action: null, from: auditWindow.from, to: auditWindow.to, actor: null, resource: null },
    RECENT_ROW_LIMIT,
  )
    .then((page) => {
      if (!live) return;
      if (!page) {
        setRecent({ phase: "error", denied: false, message: failureCopy("bad_shape").headline, requestId: null });
        return;
      }
      setRecent({ phase: "ok", rows: recentActionRows(page) });
    })
    .catch((err: unknown) => {
      if (!live) return;
      const info = failureInfo(err);
      const denied = isDenied(info.status);
      setRecent({
        phase: "error",
        denied,
        message: denied ? failureCopy("forbidden").headline : failureCopy("read_failed").headline,
        requestId: info.requestId,
      });
    });
  return () => {
    live = false;
  };
}, [auditWindow]);

  const visible = useMemo(() => {
    const byKeyword = filterMembers(members, keyword);
    const scoped =
      view === "bound"
        ? byKeyword.filter((row) => row.owner)
        : view === "unbound"
          ? byKeyword.filter((row) => !row.owner)
          : byKeyword;
    const byDept = dept ? scoped.filter((row) => (row.department ?? UNASSIGNED) === dept) : scoped;
    return status ? byDept.filter((row) => (row.lifecycle ?? "未标注") === status) : byDept;
  }, [members, keyword, dept, status, view]);

  const matrixReady = data?.matrixReady === true && (data?.matrix.length ?? 0) > 0;
  const anyCost = matrixReady && (data?.matrix ?? []).some((row) => row.monthlyCostUsd !== null);
  // 矩阵里没有金额读数的行不进合计，所以这一卡的金额只是可读行之和——
  // 口径要说在脸上，别让「本轮无金额」或一个偏小的数被读成整份（2026-12-04）。
  const costGap = matrixReady ? Math.max(0, (data?.matrix?.length ?? 0) - totals.costLines) : 0;
  const anyTokens = matrixReady && (data?.matrix ?? []).some((row) => row.dailyTokens !== null);
  const anyUpdated = members.some((row) => row.updatedAt !== null);
  const cols = 3 + (anyCost ? 1 : 0) + (anyTokens ? 1 : 0) + (anyUpdated ? 1 : 0);

  const accountName = data?.identity?.displayName ?? null;
  const orgId = data?.identity?.orgId ?? null;

  const pending = useMemo(() => {
    const items: { key: string; text: string; action: string; tone: "warn" | "info" }[] = [];
    const draft = members.filter((row) => row.lifecycle === "draft");
    if (draft.length > 0) {
      items.push({
        key: "draft",
        text: `${draft.map((row) => row.name).join("、")} 尚未激活`,
        action: "重发邀请",
        tone: "warn",
      });
    }
    const unassigned = members.filter((row) => !row.department);
    if (unassigned.length > 0) {
      items.push({
        key: "unassigned",
        text: `${unassigned.map((row) => row.name).join("、")} 未填部门`,
        action: "补部门",
        tone: "info",
      });
    }
    if (binds.unbound > 0) {
      items.push({
        key: "unbound",
        text: `${binds.unbound} 名成员未绑定后台账号`,
        action: "提醒绑定",
        tone: "info",
      });
    }
    return items;
  }, [members, binds.unbound]);

  const sub =
    phase === "ready" ? (
      <>
        <b className="id-num">{summary.total}</b> 名成员
        <span className="id-sep" aria-hidden="true">
          ·
        </span>
        <b className="id-num">{summary.active}</b> 在职
        <span className="id-sep" aria-hidden="true">
          ·
        </span>
        <b className="id-num">{summary.pending}</b> 待激活
        {summary.other > 0 ? (
          <>
            <span className="id-sep" aria-hidden="true">
              ·
            </span>
            <b className="id-num">{summary.other}</b> 其它状态
          </>
        ) : null}
      </>
    ) : (
      "成员台账读取中…"
    );

  /** 同一块缺失只在这里出现一次：没有读口的列与被整块摘掉的骨架卡。 */
  const availability = [
    { label: "角色", reason: "角色定义已在「角色与权限」屏接入；本表不列角色列" },
    { label: "可管理员工", reason: "成员管理关系没有读口" },
    { label: "最近登录", reason: "登录时刻没有读口" },
    { label: "管理员名单", reason: "平台角色只给名称与成员数，没有管理员级别，故整块不渲染" },
    { label: "真人成员名录", reason: "统一用户名录属于组织目录屏；本表来自数字员工台账" },
    ...(matrixReady ? [] : [{ label: "月费上限与额度", reason: "本轮未取到数字员工矩阵" }]),
    ...(anyUpdated ? [] : [{ label: "台账更新时刻", reason: "本轮未取到更新字段" }]),
  ];

  return (
    <section className="id-page" data-testid="identity-people">
      <IdentityHead
        testId="identity-people-sub"
        sub={sub}
        title={orgId ? `租户 ${orgId}` : undefined}
        acts={
          <>
            <PlannedButton testId="identity-people-import">导入成员</PlannedButton>
            <PlannedButton primary testId="identity-people-invite">
              邀请成员
            </PlannedButton>
          </>
        }
      />

      {phase === "loading" ? (
        <div className="id-skeleton" aria-busy="true" aria-label="读取中">
          <span />
          <span />
          <span />
        </div>
      ) : phase === "error" ? (
        <div className="id-block" role={denied ? "status" : "alert"} data-testid="identity-people-state">
          <b>{denied ? "无权查看" : "读不到成员台账"}</b>
          <span title={requestId ? `请求号 ${requestId}` : undefined}>{message}</span>
          {denied ? null : (
            <button type="button" className="id-btn" onClick={reload}>
              重试
            </button>
          )}
        </div>
      ) : (
        <>
          <BindBar testId="identity-people-bind">
            <b>身份绑定</b>
            <span className="id-mono">{binds.total}</span> 行台账
            <span className="id-sep" aria-hidden="true">
              ·
            </span>
            <span className="id-bind-tag ok">已绑定 {binds.bound}</span>
            <span className="id-bind-tag warn">未绑定 {binds.unbound}</span>
            {accountName ? (
              <>
                <span className="id-sep" aria-hidden="true">
                  ·
                </span>
                <span className="id-bind-tag mut">指向账号 {accountName}</span>
              </>
            ) : null}
            <span className="id-grow" />
            <PlannedButton testId="identity-people-bind-open">查看绑定</PlannedButton>
          </BindBar>

          <div className="id-chips" role="group" aria-label="按绑定状态筛选">
            {BIND_VIEWS.map((item) => {
              const n =
                item.id === "bound" ? binds.bound : item.id === "unbound" ? binds.unbound : binds.total;
              return (
                <button
                  type="button"
                  key={item.id}
                  className="console-chip-btn"
                  aria-pressed={view === item.id}
                  onClick={() => setView(item.id)}
                >
                  {item.label} {n}
                </button>
              );
            })}
            <span className="id-chips__hint">绑定状态指台账里的归属后台账号，与角色无关。</span>
          </div>

          <IdCard
            title="成员台账"
            count={`${summary.total} 条 · 显示 ${visible.length}`}
            testId="identity-people-card"
            flush
            note="行与金额都取自本轮读到的成员台账和数字员工矩阵；金额按美元两位小数原样呈现，不做换算。"
            availability={availability}
          >
            <div className="id-filterbar">
              <input
                id={searchId}
                className="id-input"
                type="search"
                placeholder="搜索姓名、岗位、部门"
                aria-label="搜索成员"
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
              />
              <select
                className="id-select"
                aria-label="部门"
                value={dept}
                onChange={(event) => setDept(event.target.value)}
              >
                <option value="">全部部门</option>
                {buckets.map((bucket) => (
                  <option key={bucket.name} value={bucket.name}>
                    {bucket.name}
                  </option>
                ))}
              </select>
              <select
                className="id-select"
                aria-label="状态"
                value={status}
                onChange={(event) => setStatus(event.target.value)}
              >
                {STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <span className="id-grow" />
              <span className="id-meta" data-testid="identity-people-count">
                {summary.total} 条 · 显示 {visible.length}
              </span>
            </div>

            <div className="id-tw">
              <table className="id-table id-table--people" data-testid="identity-people-table">
                <thead>
                  <tr>
                    <th scope="col">成员</th>
                    <th scope="col" className="id-col-dept">
                      部门 / 岗位
                    </th>
                    {anyCost ? (
                      <th scope="col" className="id-right id-hidesm">
                        月费上限
                      </th>
                    ) : null}
                    {anyTokens ? (
                      <th scope="col" className="id-right id-hidesm">
                        日 token 上限
                      </th>
                    ) : null}
                    <th scope="col" className="id-col-st">
                      状态
                    </th>
                    {anyUpdated ? (
                      <th scope="col" className="id-right id-hidesm">
                        台账更新
                      </th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {visible.length === 0 ? (
                    <DeclRow colSpan={cols}>
                      {members.length === 0
                        ? "台账里没有成员行：这是真为空，本轮一条也没读到。"
                        : "上面三处条件放宽后就会有行：当前筛选没有命中成员。"}
                    </DeclRow>
                  ) : (
                    visible.map((row) => {
                      const pill = lifecyclePill(row.lifecycle);
                      const line = matrixIndex.get(row.id);
                      return (
                        <tr key={row.id} data-testid={`identity-people-row-${row.id}`}>
                          <td>
                            <MemberCell row={row} />
                          </td>
                          <td className="id-cell-sm id-col-dept">
                            <DeptCell row={row} />
                          </td>
                          {anyCost ? (
                            <td
                              className="id-right id-mono id-hidesm"
                              title={line ? "数字员工矩阵同 id 行" : "矩阵里没有这一行"}
                            >
                              {money(line?.monthlyCostUsd) ?? DASH}
                            </td>
                          ) : null}
                          {anyTokens ? (
                            <td className="id-right id-mono id-hidesm">
                              {thousands(line?.dailyTokens) ?? DASH}
                            </td>
                          ) : null}
                          <td className="id-col-st">
                            <Pill tone={pill.tone}>{pill.label}</Pill>
                          </td>
                          {anyUpdated ? (
                            <td className="id-right id-mono id-hidesm">
                              {stampShort(row.updatedAt) ?? DASH}
                            </td>
                          ) : null}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </IdCard>

          <div className="id-grid2">
            <IdCard title="成员与数字员工" count="两类主体" testId="identity-people-scope-card">
              {/* 两类主体的差别用字段对照表达；解释性长句收进折叠，屏上不铺段落。 */}
              <dl className="id-scope">
                <div>
                  <dt>成员</dt>
                  <dd>HR 主体：有部门、角色与登录方式</dd>
                </div>
                <div>
                  <dt>数字员工</dt>
                  <dd>执行主体：有模型、技能与预算</dd>
                </div>
              </dl>
              <details className="id-scope-more">
                <summary>读到的范围</summary>
                <p>
                  一个人可以管理多名数字员工，但两者不共用同一份列表。本轮台账读到的是数字员工主体，
                  因此这一屏只写台账确实带着的字段：姓名、岗位、部门、生命周期态、归属账号与额度；
                  角色与登录时刻等页面动作接通后才会出现。
                </p>
              </details>
            </IdCard>

            <IdCard
              title="待处理"
              count={pending.length > 0 ? `${pending.length} 项` : "本轮无"}
              testId="identity-people-todo-card"
              note="三项都由本轮台账现算：待激活、未填部门、未绑定后台账号。"
            >
              {pending.length === 0 ? (
                <GapNote>本轮台账里没有待处理项。</GapNote>
              ) : (
                <div className="id-todo">
                  {pending.map((item) => (
                    <div className="id-todo__row" key={item.key}>
                      <span className={`id-todo__dot id-todo__dot--${item.tone}`} aria-hidden="true" />
                      <span className="id-todo__text">{item.text}</span>
                      <PlannedButton testId={`identity-people-todo-${item.key}`}>{item.action}</PlannedButton>
                    </div>
                  ))}
                </div>
              )}
            </IdCard>
          </div>

          <div className="id-grid3">
            <IdCard
              title="成员状态"
              count={`${stats.length} 态`}
              testId="identity-people-stats-card"
              note="计数读口给的是本轮全台账的状态分布；合计与台账行数来自同一轮读取。"
            >
              <KvList
                rows={[
                  {
                    k: "成员合计",
                    v: <span className="id-hnum">{statsTotal(data?.stats?.total, summary.total)}</span>,
                  },
                  ...stats.map((line) => ({
                    k: line.label,
                    v: <span className="id-hnum id-hnum--sub">{line.value}</span>,
                  })),
                ]}
              />
            </IdCard>

            <IdCard
              title="额度与预算"
              count={matrixReady ? `${totals.costLines} 行有金额${costGap > 0 ? ` · ${costGap} 行无金额` : ""}` : "本轮未取到"}
              testId="identity-people-budget-card"
              note="金额与额度取数字员工矩阵的预算字段，按本轮读到的行相加；读不到的行不进合计，并在这一卡点名有几行没有金额。"
            >
              {matrixReady ? (
                <KvList
                  rows={[
                    {
                      k: "月费上限合计",
                      v: (
                <span className="id-hnum">
                  {money(totals.monthlyCost) ?? "本轮无金额"}
                  {costGap > 0 ? (
                    <span className="id-gap-note" data-testid="identity-people-total-gap">
                      （{costGap} 行无金额，这一格只是可读行之和）
                    </span>
                  ) : null}
                </span>
              ),
                    },
                    { k: "日 token 上限合计", v: thousands(totals.dailyTokens) ?? "本轮无额度" },
                    { k: "单次上限最高", v: money(totals.perRunMax) ?? "本轮无单次值" },
                    { k: "覆盖成员", v: `${data?.matrix.length ?? 0} 行矩阵` },
                  ]}
                />
              ) : (
                <GapNote>本轮没有读到数字员工矩阵，这一卡不写金额，也不写零占位。</GapNote>
              )}
            </IdCard>

            <IdCard
              title="台账最近变动"
              count={`${changes.length} 行`}
              testId="identity-people-changes-card"
              flush
              note="变动时刻取成员台账的更新字段并按北京时间排序，不是管理员操作日志。"
            >
              <div className="id-tw">
                <table className="id-table id-table--changes">
                  <thead>
                    <tr>
                      <th scope="col" className="id-right">
                        更新
                      </th>
                      <th scope="col">成员</th>
                      <th scope="col" className="id-col-st">
                        状态
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {changes.length === 0 ? (
                      <DeclRow colSpan={3}>本轮台账里没有带更新时刻的行。</DeclRow>
                    ) : (
                      changes.map((row) => {
                        const pill = lifecyclePill(row.lifecycle);
                        return (
                          <tr key={`change-${row.id}`}>
                            <td className="id-right id-mono">{stampShort(row.updatedAt) ?? DASH}</td>
                            <td className="id-cell-sm">
                              <Link className="id-rowlink" to={`/employees/${encodeURIComponent(row.id)}`}>
                                {row.name}
                              </Link>
                            </td>
                            <td className="id-col-st">
                              <Pill tone={pill.tone}>{pill.label}</Pill>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </IdCard>
            <IdCard
              title="最近管理员操作"
              count={
                recent.phase === "loading"
                  ? "读取中…"
                  : recent.phase === "error"
                    ? "不可用"
                    : `${recent.rows.length} 条`
              }
              testId="identity-people-audit-card"
              flush
              note={recentWindowNote(RECENT_WINDOW_DAYS)}
              titleAttr={recentWindowTitle(auditWindow)}
            >
              {recent.phase === "loading" ? (
                <p className="id-decl">读取最近 {RECENT_WINDOW_DAYS} 天的审计事件…</p>
              ) : recent.phase === "error" ? (
                <GapNote>
                  {recent.denied
                    ? "无权查看审计事件。"
                    : `${recent.message}（最近 ${RECENT_WINDOW_DAYS} 天窗口）`}
                </GapNote>
              ) : recent.rows.length === 0 ? (
                <p className="id-decl">
                  最近 {RECENT_WINDOW_DAYS} 天窗口内没有审计事件：这是窗口真为空，不是读不到。
                </p>
              ) : (
                <div className="id-tw">
                  <table className="id-table" data-testid="identity-people-audit-table">
                    <thead>
                      <tr>
                        <th scope="col" className="id-right">
                          时间
                        </th>
                        <th scope="col">操作人</th>
                        <th scope="col">动作</th>
                        <th scope="col" className="id-col-dept">
                          对象
                        </th>
                        <th scope="col" className="id-col-st">
                          结果
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {recent.rows.map((row) => (
                        <tr key={`recent-${row.key}`}>
                          <td className="id-right id-mono" title={row.atTitle ?? undefined}>
                            {row.at ?? "时刻不可读"}
                          </td>
                          <td className="id-cell-sm">{row.actor}</td>
                          <td className="id-cell-sm">{row.action}</td>
                          <td className="id-cell-sm">{row.resource}</td>
                          <td className="id-col-st">
                            <Pill tone={row.tone}>{row.outcome}</Pill>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </IdCard>
          </div>
        </>
      )}
    </section>
  );
}

/** 合计优先取计数读口，读不到就用台账行数（两者同源，不引入第三种口径）。 */
function statsTotal(fromStats: number | null | undefined, fromLedger: number): number {
  return typeof fromStats === "number" ? fromStats : fromLedger;
}

export default IdentityPeoplePage;