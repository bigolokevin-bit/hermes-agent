// console-approvals-trail 1.1 + 1.2：待处理页的关系/类型 chips 行。
//
// 这一行负责**入口与诚实标注**：哪些维度能筛、哪些不能。
//
// 1.2（总控裁定 2026-12-01）：`我发起的`（关系维）与 `配置发布`（类型维）两个维度
// 都没有读口——上游 `list_approvals(assignee,status,limit,cursor,scope)` 只认收件人与
// scope，没有 requestedBy / 类型过滤参数。所以这两个 chip 一律 **disabled**，不写 URL，
// 也不假装筛选结果：让用户分享 ?type=config-publish 给别人却看到全量队列，比不做更危险。
//
// URL 约定（历史链接仍能解析，但只用于「告诉你这个维度没接通」）：
//   全部待办      → 两个参数都不带
//   我发起的      → ?view=mine          （关系维，深链行见 shell/routes.ts:248）
//   配置发布      → ?type=config-publish（类型维；hash 形制经桥接保留剩余参数）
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
  /** 读口是否接通。未接通 ⇒ chip 禁用、不写 URL。 */
  available: boolean;
}

/** 未接通维度的统一 title（总控 1.2 口径，逐字）。 */
export const TRAIL_UNAVAILABLE_TITLE =
  "平台接口 list_approvals 无 requestedBy/类型过滤参数，接线前不可筛";

export const TRAIL_DEFS: TrailDef[] = [
  {
    key: "all",
    label: "全部待办",
    param: null,
    value: null,
    hint: "收件人维度：当前账号待处理的全量，服务端按登录者注入收件人。",
    available: true,
  },
  {
    key: "mine",
    label: "我发起的",
    param: "view",
    value: "mine",
    hint: TRAIL_UNAVAILABLE_TITLE,
    available: false,
  },
  {
    key: "config-publish",
    label: "配置发布",
    param: "type",
    value: "config-publish",
    hint: TRAIL_UNAVAILABLE_TITLE,
    available: false,
  },
];

/**
 * 查询串 → 选中的 chip。
 *   关系维走 `?view=mine`（深链行见 shell/routes.ts:248，hash/pathname 两形制同源）；
 *   类型维走 `?type=config-publish`（hash 形制经桥接保留剩余参数，实测落
 *   `/approvals?type=config-publish`）。
 * 这两个维度之所以还能被「选中」，只是为了把历史链接识别出来并显式标注未接通，
 * 不表示队列真的按它们过滤过。`?view=release` 由发布面整页接管，本行不参与。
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
        // 未接通维度：即使 URL 里带着它（历史链接），也显示为「未接通」态而不是选中态。
        const unavailableHere = !def.available && active;
        return (
          <button
            key={def.key}
            type="button"
            className="apr5-trail__chip"
            data-testid={`apr5-trail-${def.key}`}
            data-selected={active ? "1" : "0"}
            data-available={def.available ? "1" : "0"}
            aria-pressed={def.available ? active : false}
            aria-disabled={def.available ? undefined : true}
            disabled={!def.available}
            title={def.hint}
            onClick={def.available ? () => onPick(def.key) : undefined}
          >
            {def.label}
            {unavailableHere ? " · 未接通" : null}
          </button>
        );
      })}
    </div>
  );
}
