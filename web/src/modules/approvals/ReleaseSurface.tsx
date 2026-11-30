/**
 * 对外上线面（`/approvals?tab=pending&view=release`）。
 *
 * 深链 `?view=release` 过去与「待处理」完全同屏、无一句说明（console-release-surface 1.1）。
 * 这里渲染的是**上线面**：只列已经实测通过的上线动作入口，并把三件当前没有读口/写口的事
 * 逐一写明缺哪个口 —— 不造读口、不摆示例行、不把「已保存」说成「已上线」。
 *
 * 判据源：
 *  - 生命周期切换：`POST /agent-api/api/employee-transitions`（员工配置页「生命周期」节）
 *  - 访问三态：`PATCH /agent-api/api/employee` + `access-members`（配置页「权限与授权」节）
 *  - 实时配置：`PATCH` 六字段（配置页「身份与组织」/「模型与提示词」节）
 *  - 审批决策：`POST /agent-api/api/approval/decision`（待处理队列）
 */
import type { ReactNode } from "react";
import { Link } from "react-router";

import { ReleaseGateCard } from "./PendingCards";

interface ActionRow {
  key: string;
  label: string;
  to: string;
  port: string;
  where: string;
}

const ACTION_ROWS: ActionRow[] = [
  {
    key: "lifecycle",
    label: "切换 lifecycle（上岗 / 停用）",
    to: "/employees",
    port: "写口已实测：员工生命周期切换",
    where: "进员工详情 → 配置 → 生命周期",
  },
  {
    key: "access",
    label: "调访问三态（仅负责人 / 白名单 / 不限制）",
    to: "/employees",
    port: "写口已实测：员工访问设置",
    where: "进员工详情 → 配置 → 权限与授权",
  },
  {
    key: "live-config",
    label: "改实时配置（身份、模型与提示词）",
    to: "/employees",
    port: "写口已实测：员工实时配置六字段",
    where: "进员工详情 → 配置 → 身份与组织 / 模型与提示词",
  },
  {
    key: "decision",
    label: "做审批决定（通过 / 驳回）",
    to: "/approvals?tab=pending",
    port: "写口已实测：审批决策",
    where: "在待处理队列里对单张票做决定",
  },
];

const GAP_ROWS: { key: string; label: string; reason: string }[] = [
  {
    key: "history",
    label: "上线记录",
    reason: "缺读口：没有「上线记录」读口，生效目标、生效时刻、操作者都读不到；本页不摆历史行。",
  },
  {
    key: "rollback",
    label: "回滚",
    reason: "缺写口：没有回滚写口，也就没有「上一生效版本」可回；本页不给回滚按钮，避免点了没反应。",
  },
  {
    key: "channel",
    label: "通道绑定",
    reason: "缺读口也缺写口：渠道绑定不属于本 change，渠道可达性只能作上线前检查项，本页不展示绑定状态。",
  },
];

export function ReleaseSurface(): ReactNode {
  return (
    <div className="min-w-0 max-w-full space-y-4" data-testid="apr5-release-surface">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-base font-semibold" data-testid="apr5-release-title">
          对外上线
        </h2>
        <Link to="/approvals?tab=pending" className="text-xs underline" data-testid="apr5-release-back">
          ← 回到待处理队列
        </Link>
      </div>
      <p className="max-w-prose min-w-0 break-words text-xs text-muted-foreground" data-testid="apr5-release-sub">
        这里是「对外上线」面，不是待处理队列：队列里的审批决定仍在待处理里做。下面只列已经实测可用的上线动作入口，
        以及三件当前没有读口或写口的事 —— 缺什么就写明缺哪个口，不摆示例行。
      </p>

      <section className="min-w-0 space-y-2" data-testid="apr5-release-actions" aria-label="可执行的上线动作">
        <h3 className="text-sm font-medium">可执行的上线动作</h3>
        <ul className="min-w-0 space-y-2">
          {ACTION_ROWS.map((row) => (
            <li
              key={row.key}
              className="min-w-0 rounded border border-border p-3"
              data-testid={`apr5-release-action-${row.key}`}
            >
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                <Link to={row.to} className="text-sm underline">
                  {row.label}
                </Link>
                <span className="text-xs text-muted-foreground" data-testid={`apr5-release-port-${row.key}`}>
                  {row.port}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{row.where}</p>
            </li>
          ))}
        </ul>
      </section>

      <ReleaseGateCard />

      <section className="min-w-0 space-y-2" data-testid="apr5-release-gaps" aria-label="暂无读口或写口的上线环节">
        <h3 className="text-sm font-medium">暂无读口或写口的上线环节</h3>
        <ul className="min-w-0 space-y-2">
          {GAP_ROWS.map((row) => (
            <li
              key={row.key}
              className="min-w-0 rounded border border-dashed border-border p-3 text-xs"
              data-testid={`apr5-release-gap-${row.key}`}
            >
              <b className="mr-2">{row.label}</b>
              <span className="text-muted-foreground">{row.reason}</span>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground" data-testid="apr5-release-no-fixtures">
          本页不写示例行，也不把一次「已保存」说成一次「已上线」；三者补口后另立 change。
        </p>
      </section>
    </div>
  );
}
