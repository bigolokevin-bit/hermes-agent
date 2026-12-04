/* ------------------------------------------------------------------ *
 * 卡内「上游配置读数」：把 /api/config 里与这张卡相关的键逐个上屏。
 *
 * 为什么不是直接把值填进骨架字段：骨架字段与配置键不是一一对应
 * （「最大并发运行」↔ max_live_sessions / max_concurrent_sessions 两个候选），
 * 按名字填就是换名假接。这里只报「键 → 路径 → 值/空/无此键」，
 * 字段是否填值由 configReadout 的 FIELD_FILLS 决定。
 * ------------------------------------------------------------------ */

import { failureCopy } from "@/components/console/failureCopy";
import { CARD_CANDIDATES, readCardConfig, type CardConfigState, type ConfigProbe } from "./configReadout";

const STATE_TAG: Record<CardConfigState, string> = {
  loading: "读取中",
  failed: failureCopy("label").headline,
  provided: "已读到",
  nullish: "键在，值为空",
  absent: "回包无此段",
};

export function ConfigCardReadout({ cardId, probe }: { cardId: string; probe: ConfigProbe }) {
  const specs = CARD_CANDIDATES[cardId];
  if (specs === undefined) return null;
  const readout = readCardConfig(cardId, probe);
  const valued = readout.rows.filter((row) => row.state === "value").length;

  return (
    <section className="set5-gap" data-state={readout.state} data-testid={`set5-cfg-${cardId}`}>
      <div className="set5-gap-head">
        <h4 className="set5-gap-title" data-testid={`set5-cfg-title-${cardId}`}>
          上游配置读数
        </h4>
        <span className="set5-gap-tag set5-micro" data-testid={`set5-cfg-tag-${cardId}`}>
          {readout.state === "loading" ? STATE_TAG.loading : `${STATE_TAG[readout.state]}${specs.length > 0 ? ` · ${valued}/${specs.length}` : ""}`}
        </span>
      </div>
      <p className="set5-gap-detail set5-micro" data-testid={`set5-cfg-detail-${cardId}`}>
        {readout.detail}
      </p>
      {readout.rows.length > 0 ? (
        <details className="set5-cfg-more" data-testid={`set5-cfg-more-${cardId}`}>
          <summary className="set5-micro">逐键读数（{readout.rows.length} 项）</summary>
          <ul className="set5-gap-rows" data-testid={`set5-cfg-rows-${cardId}`}>
            {readout.rows.map((row, index) => (
              <li
                key={`${cardId}-${row.path}`}
                data-state={row.state}
                data-testid={`set5-cfg-row-${cardId}-${index}`}
              >
                <span className="set5-gap-row-label">{row.label}</span>
                <span className="set5-gap-row-value">
                  {row.state === "absent" ? row.display : `${row.display}`}
                  <span className="set5-cfg-path"> · /api/config · {row.path}</span>
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
