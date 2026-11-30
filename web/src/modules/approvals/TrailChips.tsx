// console-approvals-trail 1.1：待处理页的关系/类型 chips 行。
//
// 这一行只负责**入口与 URL 语义**：选中哪一个，就把哪一组参数写进查询串，
// 刷新与粘链能复现同一选择。真正的过滤何时生效由 1.2（关系维）/ 2.1（我发起的）
// 决定——读口还没接上时不得用「未过滤的全量」冒充筛选结果，所以本组件只声明
// 「选了什么」，并在选中非默认项时由调用方挂一句「尚未接读口」的说明。
//
// URL 约定（两形制同源：pathname 与 hash 都由同一份查询串驱动）：
//   全部待办      → 两个参数都不带
//   我发起的      → ?view=mine         （关系维，深链行见 shell/routes.ts:248）
//   配置发布      → ?type=config-publish（类型维；hash 形制实测保留剩余参数）
//   （?view=release 是另一条面——发布面会把整页接管，本行不参与。）
import type { ReactNode } from "react";

export type TrailKey = "all" | "mine" | "config-publish";

export interface TrailDef {
  key: TrailKey;
  label: string;
  /** 写进 URL 的参数名与值；`all` 两者都 null 表示「把两个参数都删掉」。 */
  param: "view" | "type" | null;
  value: string | null;
  hint: string;
}

export const TRAIL_DEFS: TrailDef[] = [
  {
    key: "all",
    label: "全部待办",
    param: null,
    value: null,
    hint: "收件人维度：当前账号待处理的全量，服务端按登录者注入收件人。",
  },
  {
    key: "mine",
    label: "我发起的",
    param: "view",
    value: "mine",
    hint: "发起人维度：需要按发起人过滤队列（上游暂无该参数，接线前不代表筛选结果）。",
  },
  {
    key: "config-publish",
    label: "配置发布",
    param: "type",
    value: "config-publish",
    hint: "类型维度：只看配置发布类审批（类型过滤接线前不代表筛选结果）。",
  },
];

/**
 * 查询串 → 选中的 chip。
 *   关系维走 `?view=mine`（深链行见 shell/routes.ts:248，hash/pathname 两形制同源）；
 *   类型维走 `?type=config-publish`（hash 形制经桥接保留剩余参数，实测落
 *   `/approvals?type=config-publish`）。
 * `?view=release` 由发布面整页接管，本行不参与，按未选中处理。
 */
export function trailOf(view: string | null, type: string | null): TrailKey {
  if (view === "mine") return "mine";
  if (type === "config-publish") return "config-publish";
  return "all";
}

export function TrailChips({
  selected,
  onPick,
}: {
  selected: TrailKey;
  onPick: (key: TrailKey) => void;
}): ReactNode {
  return (
    <div className="apr5-trail" role="group" aria-label="待办分组" data-testid="apr5-trail-chips">
      {TRAIL_DEFS.map((def) => {
        const active = def.key === selected;
        return (
          <button
            key={def.key}
            type="button"
            className="apr5-trail__chip"
            data-testid={`apr5-trail-${def.key}`}
            data-selected={active ? "1" : "0"}
            aria-pressed={active}
            title={def.hint}
            onClick={() => onPick(def.key)}
          >
            {def.label}
          </button>
        );
      })}
    </div>
  );
}
