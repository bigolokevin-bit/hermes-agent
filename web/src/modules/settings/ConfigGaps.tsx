/* ------------------------------------------------------------------ *
 * console-capabilities-gates 2.3 —— 三处 kv 占位行的替代物。
 *
 * 原来是四行只读 kv（已配置供应商 / 密钥库 / 最近轮换 / 轮换周期、保留数量 /
 * 自动检查点 / 最近检查点 / 占用容量），值一律「未读到」，看不出缺的是哪个读口。
 * 这里把它们换成块级声明：说清「未接入 + 为什么 + 需要什么字段」（2.3 口径 1），
 * 并且声明**跟着回包走**——一旦回包里出现那些字段，声明消失、改出真数据
 * （口径 3，可证伪回归）。
 *
 * 三态（口径 2）在同一块里分开说：
 *   missing  回包没有这一段 / 字段不存在（上游没这个读口）
 *   zero     段在、对象为空（真 0，按「无」写，不是缺读口）
 *   provided 字段出现（声明让位，出真值）
 *   failed   请求失败（写原因，不写「无」）
 * 失败与真空集永不共用一句话。
 * ------------------------------------------------------------------ */

import { useEffect, useState } from "react";
import { fetchJSON } from "@/lib/api";
import { failureCopy } from "@/components/console/failureCopy";

type GapState = "loading" | "missing" | "zero" | "provided" | "failed";

type GapRow = { label: string; value: string };

type Gap = {
  id: string;
  title: string;
  state: GapState;
  /** 为什么现在给不出（缺读口时点名路径与缺失字段）。 */
  detail: string;
  /** 需要什么才能接（路径原文 + 字段形状）。 */
  port: string;
  needs: string;
  rows: GapRow[];
};

// 6.4 实机取证发现的真缺陷（2026-12-02）：这里原写 `/agent-api/api/config`，而 9122 只把
// `/api/config` 直通 Hermes 54458（`/agent-api/*` 走 BFF，BFF 没有这条路由 ⇒ 404），
// 于是设置页三块永远显示「读取失败」，与同页 Provider 表、检查点表（都读 /api/config）互相矛盾。
const CONFIG_URL = "/api/config";

/** 逐 provider 的「加密方式 / 密钥建立时刻」候选字段名。 */
const KEY_ALG_FIELDS = ["key_alg", "keyAlg", "key_encryption", "keyEncryption", "cipher", "encryption"];
const KEY_CREATED_FIELDS = ["key_created_at", "keyCreatedAt", "key_created", "keyCreated"];
/** 逐 provider 的「最近轮换 / 轮换周期」候选字段名。 */
const ROTATED_FIELDS = ["last_rotated_at", "lastRotatedAt", "last_rotated", "rotatedAt", "rotated_at"];
const ROTATION_DAYS_FIELDS = ["rotation_period_days", "rotationPeriodDays", "rotation_days", "rotationDays"];

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function str(value: unknown): string | null {
  if (typeof value === "string" && value.trim() !== "") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function pick(row: Record<string, unknown>, fields: string[]): { field: string; value: string } | null {
  for (const field of fields) {
    const value = str(row[field]);
    if (value !== null) return { field, value };
  }
  return null;
}

function hasAny(row: Record<string, unknown>, fields: string[]): string | null {
  for (const field of fields) if (Object.prototype.hasOwnProperty.call(row, field)) return field;
  return null;
}

interface ProviderEntry {
  name: string;
  row: Record<string, unknown>;
}

function providerEntries(config: Record<string, unknown>): { present: boolean; entries: ProviderEntry[] } {
  const present = Object.prototype.hasOwnProperty.call(config, "providers");
  const raw = record(config.providers);
  return {
    present,
    entries: Object.entries(raw).map(([name, value]) => ({ name, row: record(value) })),
  };
}

/** 密钥库：加密方式与密钥建立时刻。 */
export function keystoreGap(config: Record<string, unknown>): Gap {
  const { present, entries } = providerEntries(config);
  const base = {
    id: "keystore",
    title: "密钥库",
    port:
      "/api/config 的 providers[] 逐 provider 给 key_alg（加密方式）与 key_created_at（密钥建立时刻）；" +
      "/api/providers、/api/credentials 实测 404，没有逐 provider 的密钥元数据端点。",
    needs: "每个 provider 一行：key_alg、key_created_at。",
  };
  const rows: GapRow[] = [];
  for (const entry of entries) {
    const alg = pick(entry.row, KEY_ALG_FIELDS);
    const created = pick(entry.row, KEY_CREATED_FIELDS);
    if (alg === null && created === null) continue;
    rows.push({
      label: entry.name,
      value: [alg ? `加密方式 ${alg.value}` : "加密方式未给出", created ? `建立于 ${created.value}` : "建立时刻未给出"].join(" · "),
    });
  }
  if (rows.length > 0) {
    return {
      ...base,
      state: "provided",
      detail: `上游已提供密钥元数据字段，本块按回包出真值（共 ${rows.length} 个 provider）。`,
      rows,
    };
  }
  if (!present) {
    return {
      ...base,
      state: "missing",
      detail: failureCopy("bad_shape", { segment: "providers", field: "provider 密钥元数据" }).headline,
      rows: [],
    };
  }
  if (entries.length === 0) {
    return {
      ...base,
      state: "zero",
      detail:
        "本环境没有配置任何 provider（真 0），因此没有密钥元数据可读；" +
        "上游回包的 provider 对象里也没有 key_alg / key_created_at 这类字段，接入时要这两个字段。",
      rows: [],
    };
  }
  const missingField = hasAny(entries[0].row, KEY_ALG_FIELDS) === null && hasAny(entries[0].row, KEY_CREATED_FIELDS) === null;
  return {
    ...base,
    state: "missing",
    detail: missingField
      ? failureCopy("bad_shape", { segment: "key_alg / key_created_at", field: "加密方式与建立时刻" }).headline
      : "provider 行里有字段名但本次取值为空，属真空集，按真 0 处理。",
    rows: [],
  };
}

/** 最近轮换：最近轮换时刻与轮换周期。 */
export function rotationGap(config: Record<string, unknown>): Gap {
  const { present, entries } = providerEntries(config);
  const base = {
    id: "rotation",
    title: "最近轮换",
    port:
      "需要逐 provider 的 last_rotated_at（最近轮换时刻）与 rotation_period_days（轮换周期）；" +
      "/api/providers、/api/credentials 实测 404，配置里也没有轮换历史。",
    needs: "每个 provider 一行：last_rotated_at、rotation_period_days；或一条轮换事件流（provider / 时刻 / 结果）。",
  };
  const rows: GapRow[] = [];
  for (const entry of entries) {
    const at = pick(entry.row, ROTATED_FIELDS);
    const days = pick(entry.row, ROTATION_DAYS_FIELDS);
    if (at === null && days === null) continue;
    rows.push({
      label: entry.name,
      value: [at ? `最近轮换 ${at.value}` : "最近轮换未给出", days ? `周期 ${days.value} 天` : "周期未给出"].join(" · "),
    });
  }
  if (rows.length > 0) {
    return {
      ...base,
      state: "provided",
      detail: `上游已提供轮换字段，本块按回包出真值（共 ${rows.length} 个 provider）。`,
      rows,
    };
  }
  if (!present) {
    return { ...base, state: "missing", detail: failureCopy("bad_shape", { segment: "providers", field: "轮换记录" }).headline, rows: [] };
  }
  if (entries.length === 0) {
    return {
      ...base,
      state: "zero",
      detail: "本环境没有配置任何 provider（真 0），因此也没有轮换记录可读；这不等于「轮换过但没有记录」。",
      rows: [],
    };
  }
  return {
    ...base,
    state: "missing",
    detail: "provider 有行，但行里没有 last_rotated_at / rotation_period_days 字段，轮换记录读不到。",
    rows: [],
  };
}

/** 检查点快照清单：最近快照时刻与占用容量。 */
export function snapshotGap(config: Record<string, unknown>): Gap {
  const base = {
    id: "snapshots",
    title: "检查点快照清单",
    port:
      "/api/config 的 checkpoints 段目前只有策略级字段（保留数量、保留天数、占用上限等），" +
      "没有 snapshots[]；需要一个逐快照的列表读口。",
    needs: "快照数组，每项 id / created_at / size_mb；或一个 GET 快照列表的端点。",
  };
  const hasCheckpoints = Object.prototype.hasOwnProperty.call(config, "checkpoints");
  if (!hasCheckpoints) {
    return { ...base, state: "missing", detail: failureCopy("bad_shape", { segment: "checkpoints", field: "快照清单" }).headline, rows: [] };
  }
  const checkpoints = record(config.checkpoints);
  const hasSnapshots = Object.prototype.hasOwnProperty.call(checkpoints, "snapshots");
  if (!hasSnapshots) {
    return {
      ...base,
      state: "missing",
      detail: "checkpoints 段在（策略级字段可读），但里面没有 snapshots 数组，逐快照的时刻与占用读不到。",
      rows: [],
    };
  }
  const list = Array.isArray(checkpoints.snapshots) ? checkpoints.snapshots : null;
  if (list === null) {
    return { ...base, state: "missing", detail: "checkpoints.snapshots 不是数组，形状不认识，不猜。", rows: [] };
  }
  if (list.length === 0) {
    return { ...base, state: "zero", detail: "上游回了空数组：当前没有快照（真 0），不是读不到。", rows: [] };
  }
  const rows: GapRow[] = list.slice(0, 20).map((item, index) => {
    const row = record(item);
    const id = str(row.id) ?? str(row.snapshot_id) ?? `#${index + 1}`;
    const at = str(row.created_at) ?? str(row.createdAt);
    const size = str(row.size_mb) ?? str(row.sizeMb);
    return {
      label: id,
      value: [at ? `创建于 ${at}` : "创建时刻未给出", size ? `${size} MB` : "占用未给出"].join(" · "),
    };
  });
  return { ...base, state: "provided", detail: `上游已提供快照清单，本块按回包出真值（共 ${list.length} 条）。`, rows };
}

const STATE_TAG: Record<Exclude<GapState, "loading">, string> = {
  missing: "未接入",
  zero: "无（真 0）",
  provided: "已接入",
  failed: failureCopy("label").headline,
};

function GapBlock({ gap }: { gap: Gap }) {
  return (
    <section className="set5-gap" data-testid={`set5-gap-${gap.id}`} data-state={gap.state}>
      <div className="set5-gap-head">
        <h4 className="set5-gap-title" data-testid={`set5-gap-title-${gap.id}`}>
          {gap.title}
        </h4>
        <span className="set5-gap-tag set5-micro" data-testid={`set5-gap-tag-${gap.id}`}>
          {gap.state === "loading" ? "读取中" : STATE_TAG[gap.state]}
        </span>
      </div>
      {/* 首层只留标题 + 状态徽标；「缺什么 / 需要什么 / 缺的读口」收进详情，
          三项仍逐条保留，不与失败态或真 0 合并。 */}
      <details className="set5-gap-more" data-testid={`set5-gap-more-${gap.id}`}>
        <summary className="set5-micro">详情</summary>
        <p className="set5-gap-detail set5-micro" data-testid={`set5-gap-detail-${gap.id}`}>
          {gap.detail}
        </p>
        {gap.state !== "provided" ? (
          <>
            <p className="set5-gap-port set5-micro" data-testid={`set5-gap-port-${gap.id}`}>
              需要的读口：{gap.port}
            </p>
            <p className="set5-gap-needs set5-micro" data-testid={`set5-gap-needs-${gap.id}`}>
              需要什么才能接：{gap.needs}
            </p>
          </>
        ) : null}
      </details>
      {gap.state === "provided" ? (
        <ul className="set5-gap-rows" data-testid={`set5-gap-rows-${gap.id}`}>
          {gap.rows.map((row, index) => (
            <li key={`${gap.id}-${index}`} data-testid={`set5-gap-row-${gap.id}-${index}`}>
              <span className="set5-gap-row-label">{row.label}</span>
              <span className="set5-gap-row-value">{row.value}</span>
            </li>
          ))}
        </ul>
      ) : null}

    </section>
  );
}

export function ConfigGapNotes({ scope }: { scope: "keys" | "checkpoints" }) {
  const [config, setConfig] = useState<Record<string, unknown> | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const body = await fetchJSON<unknown>(CONFIG_URL);
        if (!alive) return;
        setConfig(record(body));
        setFailure(null);
      } catch (error) {
        if (!alive) return;
        setConfig(null);
        setFailure(error instanceof Error && error.message.trim() !== "" ? error.message : "读取配置失败");
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const failed = (id: string, title: string): Gap => ({
    id,
    title,
    state: "failed",
    detail: `这次没读到配置：${failure ?? "未知原因"}。不写「无」，也不补 0。`,
    port: CONFIG_URL,
    needs: "",
    rows: [],
  });

  if (failure !== null) {
    return (
      <div className="set5-gaps" data-testid={`set5-gaps-${scope}`}>
        <GapBlock gap={failed(scope === "keys" ? "keystore" : "snapshots", scope === "keys" ? "密钥库" : "检查点快照清单")} />
        {scope === "keys" ? <GapBlock gap={failed("rotation", "最近轮换")} /> : null}
      </div>
    );
  }

  const gaps: Gap[] =
    config === null
      ? scope === "keys"
        ? [
            { id: "keystore", title: "密钥库", state: "loading", detail: "正在读取配置…", port: "", needs: "", rows: [] },
            { id: "rotation", title: "最近轮换", state: "loading", detail: "正在读取配置…", port: "", needs: "", rows: [] },
          ]
        : [{ id: "snapshots", title: "检查点快照清单", state: "loading", detail: "正在读取配置…", port: "", needs: "", rows: [] }]
      : scope === "keys"
        ? [keystoreGap(config), rotationGap(config)]
        : [snapshotGap(config)];

  return (
    <div className="set5-gaps" data-testid={`set5-gaps-${scope}`}>
      {gaps.map((gap) => (
        <GapBlock key={gap.id} gap={gap} />
      ))}
    </div>
  );
}
