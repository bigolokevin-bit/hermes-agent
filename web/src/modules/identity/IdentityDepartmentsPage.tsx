/**
 * 人员与访问 · 组织与部门（`/identity?tab=departments`）。
 *
 * 真读口：成员台账 /api/employees + 数字员工矩阵 /api/matrix + 部门名册
 * /api/departments（2026-12-15 SB2 实测 200，解析见 model.ts 的 departmentsFrom）。
 * 名册行带 id / 名称 / parent_id / path / 排序（2026-12-15 实测字段），组织树按名册
 * 父子链建真层级：根 = 无父或父不在名册内，成环节点提根保留计数，零成员部门照常出现。
 * 名册未接线时回退「按成员部门拼一层」，缺口文案随实际接线状态说。
 * 成员 department 匹配名册先 id 后 name，对不上的落「未归属」并计数；人数读名册
 * memberCount 真值，响应没有该字段才按台账现算并在缺口区说清口径。
 * 名册行没有负责人字段也没有预算字段（实测确认）⇒ 那两列整列不渲染。
 *
 * 有真值的部分做成真密度：员工数 / 在职 / 待激活按行现算，员工月费合计取矩阵的
 * monthlyCostUsd 相加，占月费总额的分母是全租户员工月费合计。副行只写算得出的段。
 */
import { useMemo } from "react";
import { Link } from "react-router";
import { failureCopy } from "@/components/console/failureCopy";

import { Pill, type PillTone } from "@/components/console/Pill";

import { DASH, DeclRow, IdCard, IdentityHead, KvList, PlannedButton } from "./bits";
import {
  deptForest,
  deptStats,
  indexMatrix,
  ledgerTotals,
  lifecyclePill,
  money,
  thousands,
  type DeptStat,
  type DeptTreeNode,
} from "./model";
import { useIdentity } from "./useIdentity";
import "./identity.css";

/** 占比：分母为 0 或缺值时不编一个百分比。 */
function share(part: number | null, whole: number | null): string | null {
  if (part === null || whole === null || whole <= 0) return null;
  return `${((part / whole) * 100).toFixed(1)}%`;
}

/** 部门态由台账生命周期现算：全在职 / 含待激活 / 只有待激活 / 空部门。 */
function groupState(group: DeptStat): { tone: PillTone; label: string } {
  if (group.members.length === 0) return { tone: "mut", label: "空部门" };
  if (group.pending > 0 && group.active > 0) return { tone: "warn", label: `含待激活 ${group.pending}` };
  if (group.pending > 0) return { tone: "warn", label: `待激活 ${group.pending}` };
  return { tone: "ok", label: "全员在职" };
}

/**
 * 组织树的一支：部门行（人数 + 名册 id 进 title）+ 直属成员逐行 + 子部门递归。
 * 人数读名册 memberCount 真值；字段缺才按台账现算（只数直接挂靠成员）。
 */
function DeptBranch({ node }: { node: DeptTreeNode }) {
  const count = node.declared ?? node.members.length;
  return (
    <li className="id-tree__leaf">
      <span className="id-tree__row">
        <span className="id-tree__name" title={node.id ? `名册 id ${node.id}` : undefined}>
          {node.name}
        </span>
        <span className="id-tree__n id-mono">{count}</span>
      </span>
      {node.children.length > 0 ? (
        <ul className="id-tree">
          {node.children.map((child) => (
            <DeptBranch key={child.key} node={child} />
          ))}
        </ul>
      ) : null}
      {node.members.length > 0 ? (
        <span className="id-tree__kids">
          {node.members.map((member) => {
            const pill = lifecyclePill(member.lifecycle);
            return (
              <span className="id-tree__kid" key={member.id}>
                <Link className="id-rowlink id-tree__kid-name" to={`/employees/${encodeURIComponent(member.id)}`}>
                  {member.name}
                </Link>
                <span className="id-tree__kid-st">{pill.label}</span>
              </span>
            );
          })}
        </span>
      ) : null}
    </li>
  );
}

export function IdentityDepartmentsPage() {
  const { phase, data, message, denied, requestId, reload } = useIdentity();

  const members = useMemo(() => data?.members ?? [], [data]);
  const matrixIndex = useMemo(() => indexMatrix(data?.matrix ?? []), [data]);
  const groups = useMemo(() => deptStats(members, matrixIndex), [members, matrixIndex]);
  const totals = useMemo(() => ledgerTotals(data?.matrix ?? []), [data]);
  const roster = data?.departments ?? [];
  const rosterWired = data?.departmentsWired === true;
  const forest = useMemo(() => deptForest(roster, members), [roster, members]);

  const named = groups.filter((group) => !group.unassigned);
  /** 部门数：名册接线后以名册为准（零成员部门也算），未接线才从成员反推。 */
  const deptCount = rosterWired ? roster.length : named.length;
  const active = members.filter((row) => row.lifecycle === "active").length;
  const pending = members.filter((row) => row.lifecycle === "draft").length;

  const hasCost = groups.some((group) => group.monthlyCost !== null);
  const hasTokens = groups.some((group) => group.dailyTokens !== null);
  const feeTotal = hasCost ? totals.monthlyCost : null;
  // 矩阵里有行没给金额时，上面的合计只是可读行之和——总卡片要跟着点名。
  const costGap = hasCost ? Math.max(0, (data?.matrix?.length ?? 0) - totals.costLines) : 0;

  const cols = 3 + 2 + (hasCost ? 2 : 0);

  const sub =
    phase === "ready" ? (
      <>
        <b className="id-num">{deptCount}</b> 个部门
        <span className="id-sep" aria-hidden="true">
          ·
        </span>
        <b className="id-num">{members.length}</b> 名成员
        {hasCost ? (
          <>
            <span className="id-sep" aria-hidden="true">
              ·
            </span>
            员工月费合计 <b className="id-num">{money(feeTotal)}</b>
          </>
        ) : null}
      </>
    ) : (
      "部门与成员读取中…"
    );

  /** 每块缺失只声明一次：树讲层级与人数的口径，表讲负责人与预算，构成卡讲消耗。
   * 名册接线后层级与空部门已按父子链解决，不再列为缺口；只点名还剩的真口径缺口。
   * 未接线才说「平台未提供」，三态不合并、不假 0。 */
  const noRoster = "本轮没有部门名册数据，这两列不显示";
  const treeGaps = rosterWired
    ? [
        ...(roster.length > 0 && roster.every((row) => row.members === null)
          ? [
              {
                label: "部门人数",
                reason: "名册行没有人数统计，按成员台账现算（只数直接挂靠该部门的成员）",
              },
            ]
          : []),
        ...(forest.unmatched > 0
          ? [
              {
                label: "成员未匹配名册",
                reason: `${forest.unmatched} 名成员的部门对不上名册里的任何部门，已归入「未归属」`,
              },
            ]
          : []),
      ]
    : [
        {
          label: "部门层级与上下级",
          reason: "没有部门名册数据，层级按成员所在部门拼一层",
        },
        {
          label: "空部门",
          reason: failureCopy("read_failed").headline,
        },
      ];
  const tableGaps = [
    {
      label: "部门负责人",
      reason: rosterWired ? "名册行没有负责人字段" : noRoster,
    },
    {
      label: "月度预算",
      reason: rosterWired ? "名册行没有预算字段" : noRoster,
    },
    ...(hasCost ? [] : [{ label: "员工月费合计与占比", reason: "本轮没有取到数字员工矩阵" }]),
  ];

  return (
    <section className="id-page" data-testid="identity-departments">
      <IdentityHead
        testId="identity-departments-sub"
        sub={sub}
        acts={
          <>
            <PlannedButton testId="identity-dept-hierarchy">调整层级</PlannedButton>
            <PlannedButton primary testId="identity-dept-create">
              新建部门
            </PlannedButton>
          </>
        }
      />

      {phase === "loading" ? (
        <div className="id-skeleton" aria-busy="true" aria-label="读取中">
          <span />
          <span />
        </div>
      ) : phase === "error" ? (
        <div className="id-block" role={denied ? "status" : "alert"} data-testid="identity-departments-state">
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
          <div className="console-split">
            <IdCard
              title="组织树"
              count={`${deptCount} 个部门`}
              testId="identity-dept-tree-card"
              note={
                rosterWired
                  ? "每一支来自部门名册的父子关系；成员按部门挂靠，对不上的归入未归属，不给它编一个部门名。"
                  : "每一支都来自成员所在部门；没有写部门的行单独归为未归属，不给它编一个部门名。"
              }
              titleAttr={
                rosterWired
                  ? "成员部门对名册先按 id 后按名称匹配（排障口径）。"
                  : undefined
              }
              availability={treeGaps}
            >
              <ul className="id-tree">
                <li className="id-tree__root">
                  <span className="id-tree__name">全部成员</span>
                  <span className="id-tree__n id-mono">{members.length}</span>
                </li>
                {forest.roots.map((node) => (
                  <DeptBranch key={node.key} node={node} />
                ))}
              </ul>
            </IdCard>

            <div className="id-stack">
              {hasCost ? (
                <IdCard
                  title="部门月费构成"
                  count={`合计 ${money(feeTotal) ?? "—"}`}
                  testId="identity-dept-cost-card"
                  note="每段是员工月费上限占全租户的比例，不是预算消耗。"
                  titleAttr="消耗口径要等预算数据接入后才会出现。"
                  availability={[{ label: "本月已用", reason: "部门名册与用量聚合都没有数据" }]}
                >
                  <div className="id-bars">
                    {groups.map((group) => {
                      const ratio = share(group.monthlyCost, feeTotal);
                      return (
                        <div className="id-bar" key={group.name}>
                          <span className="id-bar__name">{group.name}</span>
                          <span className="id-bar__track" aria-hidden="true">
                            <i
                              style={{
                                width: ratio === null ? "0%" : ratio,
                              }}
                            />
                          </span>
                          <span className="id-bar__val">
                            {money(group.monthlyCost) ?? DASH}
                            {ratio ? ` · ${ratio}` : ""}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </IdCard>
              ) : null}

              <IdCard title="全租户合计" count="口径" testId="identity-dept-total-card">
                <KvList
                  rows={[
                    { k: "部门", v: <span className="id-hnum">{deptCount}</span> },
                    { k: "成员", v: <span className="id-hnum">{members.length}</span> },
                    { k: "在职", v: <span className="id-hnum">{active}</span> },
                    { k: "待激活", v: <span className="id-hnum">{pending}</span> },
                    ...(hasCost
                      ? [
                          {
                            k: "员工月费合计",
                            v: (
                              <span className="id-hnum">
                                {money(feeTotal) ?? DASH}
                                {costGap > 0 ? (
                                  <span className="id-sub" data-testid="identity-dept-total-gap">
                                    {" "}
                                    · {costGap} 行无金额（只是可读行之和）
                                  </span>
                                ) : null}
                              </span>
                            ),
                          },
                        ]
                      : []),
                    ...(hasTokens
                      ? [
                          {
                            k: "日 token 上限合计",
                            v: <span className="id-hnum">{thousands(totals.dailyTokens) ?? DASH}</span>,
                          },
                        ]
                      : []),
                  ]}
                />
              </IdCard>
            </div>
          </div>

          <IdCard
            title="部门月费明细"
            count={`${groups.length} 行 · 按部门`}
            testId="identity-dept-table-card"
            flush
            note="员工数按成员台账现算；员工月费合计为该部门成员月费上限相加，占比的分母是全租户员工月费合计。"
            availability={tableGaps}
          >
            <div className="id-tw">
              <table className="id-table id-table--dept" data-testid="identity-dept-table">
                <thead>
                  <tr>
                    <th scope="col">部门</th>
                    <th scope="col" className="id-right">
                      员工数
                    </th>
                    <th scope="col" className="id-right id-hidesm">
                      在职
                    </th>
                    <th scope="col" className="id-right id-hidesm">
                      待激活
                    </th>
                    {hasCost ? (
                      <th scope="col" className="id-right id-hidesm">
                        员工月费合计
                      </th>
                    ) : null}
                    {hasCost ? (
                      <th scope="col" className="id-right id-hidesm">
                        占月费总额
                      </th>
                    ) : null}
                    <th scope="col" className="id-col-st">
                      状态
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {groups.length === 0 ? (
                    <DeclRow colSpan={cols}>台账里没有部门可数：这是真为空，不是没读到。</DeclRow>
                  ) : (
                    groups.map((group) => {
                      const state = groupState(group);
                      return (
                        <tr key={group.name}>
                          <td>{group.name}</td>
                          <td className="id-right id-mono">{group.members.length}</td>
                          <td className="id-right id-mono id-hidesm">{group.active}</td>
                          <td className="id-right id-mono id-hidesm">{group.pending}</td>
                          {hasCost ? (
                            <td
                              className="id-right id-mono id-hidesm"
                              title={
                                group.costMissing > 0
                                  ? `本组有 ${group.costMissing} 名成员没有金额读数，这一格只是可读成员之和`
                                  : undefined
                              }
                            >
                              {money(group.monthlyCost) ?? DASH}
                              {group.costMissing > 0 ? (
                                <span className="id-sub" data-testid="identity-dept-cost-missing">
                                  {" "}
                                  · {group.costMissing} 名无金额
                                </span>
                              ) : null}
                            </td>
                          ) : null}
                          {hasCost ? (
                            <td className="id-right id-mono id-hidesm">
                              {share(group.monthlyCost, feeTotal) ?? DASH}
                            </td>
                          ) : null}
                          <td className="id-col-st">
                            <Pill tone={state.tone}>{state.label}</Pill>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </IdCard>
        </>
      )}
    </section>
  );
}

export default IdentityDepartmentsPage;