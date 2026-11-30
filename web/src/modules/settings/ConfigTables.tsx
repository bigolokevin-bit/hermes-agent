import { useEffect, useState } from "react";
import { fetchJSON } from "@/lib/api";

/**
 * console-capabilities-gates 2.2 —— 最近轮换表 + 检查点表（与 2.1 的 Provider 密钥表同一形制）。
 *
 * 先分清哪张表有读口：
 *   · 检查点：`GET /api/config` 的 `checkpoints` 是**真实策略值**（上限、自动创建、保留天数…）
 *     ⇒ 做成「项 / 值 / 来源字段」表，值逐字来自回包，缺字段写「上游无此字段」。
 *   · 最近轮换：**没有任何读口**（`/api/providers`、`/api/credentials` 均 404，`/api/config`
 *     也没有轮换记录）⇒ 整块只出块级声明 + 「因此本页不提供轮换历史」，
 *     **不建空表框架**：一张永远空的表会让人以为「轮换过但没记录」。
 *
 * 两处都遵守同一套三态：真零写「无」、缺读口写「未接入 + 点名读口」、失败写原因；禁 0 冒充。
 */

const CONFIG_URL = "/api/config";
const NO_FIELD = "上游无此字段";

type Phase =
  | { kind: "loading" }
  | { kind: "ready"; policies: CheckpointRow[] }
  | { kind: "absent"; reason: string }
  | { kind: "failed"; reason: string };

export interface CheckpointRow {
  label: string;
  value: string;
  field: string;
}

/** 检查点策略的字段清单（上游 `/api/config` 的 `checkpoints` 内实测键名）。 */
const CHECKPOINT_FIELDS: { key: string; label: string }[] = [
  { key: "max_snapshots", label: "保留数量上限" },
  { key: "enabled", label: "自动创建" },
  { key: "retention_days", label: "保留天数" },
  { key: "min_interval_hours", label: "最小间隔（小时）" },
  { key: "max_total_size_mb", label: "总占用上限（MB）" },
  { key: "max_file_size_mb", label: "单文件上限（MB）" },
  { key: "auto_prune", label: "超出自动清理" },
];

const valueText = (value: unknown): string => {
  if (value === true) return "是";
  if (value === false) return "否";
  if (value === null || value === undefined) return NO_FIELD;
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return value.trim() === "" ? NO_FIELD : value.trim();
  return NO_FIELD;
};

export function readCheckpointRows(config: unknown): CheckpointRow[] | null | "absent" {
  if (config === null || typeof config !== "object") return null;
  const root = config as Record<string, unknown>;
  if (!("checkpoints" in root)) return "absent";
  const checkpoints = root.checkpoints;
  if (checkpoints === null || typeof checkpoints !== "object" || Array.isArray(checkpoints)) return "absent";
  const box = checkpoints as Record<string, unknown>;
  return CHECKPOINT_FIELDS.map(({ key, label }) => ({
    label,
    value: valueText(box[key]),
    field: `checkpoints.${key}`,
  }));
}

export function CheckpointTable() {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const body = await fetchJSON<unknown>(CONFIG_URL);
        if (!alive) return;
        const rows = readCheckpointRows(body);
        if (rows === null) {
          setPhase({ kind: "failed", reason: "配置读口的回包形状读不出检查点策略" });
          return;
        }
        if (rows === "absent") {
          setPhase({ kind: "absent", reason: "配置回包里没有 checkpoints 这一段" });
          return;
        }
        setPhase({ kind: "ready", policies: rows });
      } catch (cause) {
        if (!alive) return;
        const reason = cause instanceof Error && cause.message ? cause.message : "配置读口这次没有答上来";
        setPhase({ kind: "failed", reason });
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="set5-ctable" data-testid="set5-checkpoint" data-phase={phase.kind}>
      <div className="set5-ctable-head">
        <h3 className="set5-ctable-title" data-testid="set5-checkpoint-title">
          检查点策略
        </h3>
        <span className="set5-micro" data-testid="set5-checkpoint-source">
          来源：/api/config 的 checkpoints
        </span>
      </div>

      {phase.kind === "loading" ? (
        <p className="set5-micro" data-testid="set5-checkpoint-loading">
          正在读取配置…
        </p>
      ) : null}

      {phase.kind === "absent" ? (
        <p className="set5-ctable-note" data-testid="set5-checkpoint-absent">
          未接入：配置读口 /api/config 里没有 checkpoints 这一段（{phase.reason}）。这不是「没有检查点策略」。
        </p>
      ) : null}

      {phase.kind === "failed" ? (
        <p className="set5-ctable-note" data-testid="set5-checkpoint-failed">
          这次没读到检查点策略：{phase.reason}。不写「无检查点」，也不补 0。
        </p>
      ) : null}

      {phase.kind === "ready" ? (
        <>
          <div className="set5-ctable-scroll" data-testid="set5-checkpoint-scroll" tabIndex={0}>
            <table className="set5-ftable" data-testid="set5-checkpoint-table">
              <thead>
                <tr>
                  <th scope="col">项</th>
                  <th scope="col">值</th>
                  <th scope="col">来源字段</th>
                </tr>
              </thead>
              <tbody>
                {phase.policies.map((row) => (
                  <tr key={row.field} data-testid={`set5-checkpoint-row-${row.field}`}>
                    <td data-testid={`set5-checkpoint-label-${row.field}`}>{row.label}</td>
                    <td data-testid={`set5-checkpoint-value-${row.field}`} className="set5-ctable-mono">
                      {row.value}
                    </td>
                    <td data-testid={`set5-checkpoint-field-${row.field}`} className="set5-ctable-mono set5-micro">
                      {row.field}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="set5-ctable-foot set5-micro" data-testid="set5-checkpoint-foot">
            快照列表（每条快照的时刻与大小）没有读口，本表只呈现策略值；「无」只会出现在上游真的给了空集合的列。
          </p>
        </>
      ) : null}
    </div>
  );
}

/**
 * 最近轮换：上游没有轮换记录读口 ⇒ 只出块级声明，不建空表。
 */
export function RotationNote() {
  return (
    <section className="set5-ctable" data-testid="set5-rotation" data-state="absent">
      <div className="set5-ctable-head">
        <h3 className="set5-ctable-title" data-testid="set5-rotation-title">
          最近轮换
        </h3>
      </div>
      <p className="set5-ctable-note" data-testid="set5-rotation-declaration">
        上游没有密钥轮换记录读口（/api/providers、/api/credentials 不可达，配置里也没有轮换历史）。
      </p>
      <p className="set5-ctable-note" data-testid="set5-rotation-notice">
        因此本页不提供轮换历史：这里不放一张永远空的表，空表会被读成「轮换过但没有记录」。
      </p>
    </section>
  );
}
