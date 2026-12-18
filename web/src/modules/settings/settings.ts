/* ------------------------------------------------------------------ *
 * 默认设置（`/system?tab=defaults`）——骨架形制的配置表单数据层。
 *
 * 骨架是一张配置表单（17 卡）。写口已落地：`PUT /api/config`（体
 * `{config: {...}}` 只含部分配置，上游 deep-merge），但只对 FIELD_FILLS
 * 声明过的 4 个真字段开放写入（model / fallback_providers /
 * display.compact / checkpoints.max_total_size_mb）；其余骨架字段没有
 * 配置键对应，保持 disabled 骨架化：
 *   - `/api/hermes-summary`  → 运行时（平台 / 版本 / 网关 / 活动员工）
 *   - `/api/health/sources`  → 服务与端口（真实端口与连通态）
 *   - `/api/config` → 调度 / 模型 / 通知 / 网络 / 存储 / 审批 / 规则 / 钩子
 *     九张卡：仅与配置键语义一一对应的字段才填值（FIELD_FILLS），其余保留
 *     「平台未提供」，卡底由 configReadout 逐键声明可读 / 键在值为空 / 无此键。
 *     2026-12-04 之前这九张卡一律写「配置值当前不可读」，与同页直读
 *     `/api/config` 的 ProviderKeyTable / CheckpointTable 自相矛盾。
 *
 * 纪律：缺值不补 0、不估算、不猜默认；工程枚举（hermes-agent / running /
 * ok）一律转人话，原始键值只进 title。
 * ------------------------------------------------------------------ */

import { DENSITY_OPTIONS } from "./settingsWrite";
import { failureCopy } from "@/components/console/failureCopy";
import { filledField, editableField, FIELD_FILLS, type ConfigProbe } from "./configReadout";

/** 单元格专用短标，取自公共失败话术，避免再写第九种说法。 */
const READ_FAILED = failureCopy("label").headline;

export type FieldKind = "select" | "input" | "switch";

/** 可编辑字段的写侧元数据；只有 4 个真字段（FIELD_FILLS 覆盖）才有。 */
export type FieldEdit = {
  /** 可编辑初值（来自 /api/config 回读，与 filledField 同一道闸）。 */
  initial: string;
  /** 编辑控件形态。 */
  control: "text" | "number" | "select";
  /** select 编辑时的选项（密度 舒适/紧凑）。 */
  options?: string[];
  /** input 编辑时的占位提示（存储上限 单位 MB）。 */
  placeholder?: string;
};


export type FieldSpec = {
  key: string;
  /** 行左的字段名（13px）。 */
  label: string;
  kind: FieldKind;
  /** 控件里显示的当前读数；无此键时为「平台未提供」。可编辑字段的初值另由
   *  configReadout.editableField 从同一平台返回派生（同一道闸）。 */
  value: string;
  /** select 的选项；无此键时只有「平台未提供」一项。 */
  options?: string[];
  /** switch 的当前状态；平台未提供时 false 不代表关闭。 */
  checked?: boolean;
  /** 行下 12px 弱色说明（骨架字段说明 / 口径）。 */
  hint?: string;
  /** 该行是否接了真读口。 */
  real?: boolean;
  /** 可编辑写侧元数据；仅 4 个可写字段有。 */
  edit?: FieldEdit;
  /** 只读读数行：画字段名 + 读数文字，不画控件。 */
  readout?: boolean;
};

export type BlockSpec = {
  id: string;
  /** 卡头小标题。 */
  label: string;
  /** 卡头右端微读数。 */
  meta: string;
  /** 可写字段（画控件）。 */
  fields: FieldSpec[];
  /** 只读读数行（不画控件）。 */
  readouts?: FieldSpec[];
  /** 平台未提供的项：一项一句，合一行文字，不画控件。 */
  provided?: string[];
  /** 卡内相关配置读数（原九卡读数）。 */
  readoutCards?: string[];
  /** 卡内表形制块。 */
  tables?: ("keys" | "checkpoints")[];
  /** 读取失败只在卡底声明一次。 */
  availability?: { label: string; reason?: string }[];
  note: string;
};

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string | null {
  if (typeof value === "string" && value.trim() !== "") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

/** ISO 时刻 → 北京时间（UTC+8）`YYYY-MM-DD HH:mm:ss`；解析失败如实回 null。 */
export function fmtInstant(iso: unknown): string | null {
  const raw = text(iso);
  if (!raw) return null;
  const ms = Date.parse(raw);
  if (Number.isNaN(ms)) return null;
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date(ms));
}

/* ------------------------------------------------------------------ *
 * 运行时摘要（`GET /agent-api/api/hermes-summary`）
 * ------------------------------------------------------------------ */

export type RuntimeFacts = {
  /** loading = 还在读；unavailable = 读失败但如实说；ready = 读到。 */
  phase: "loading" | "unavailable" | "ready";
  /** 字段 → 屏上人话值；缺键即「平台未提供」。 */
  values: Record<string, string>;
  collectedAt: string | null;
};

const PLATFORM_LABELS: Record<string, string> = {
  "hermes-agent": "Hermes 运行时",
};
const GATEWAY_LABELS: Record<string, string> = {
  running: "运行中",
  draining: "排空中",
  stopped: "已停止",
};
const STATUS_LABELS: Record<string, string> = {
  ok: "正常",
  degraded: "降级",
  connected: "已连接",
  disconnected: "已断开",
};

const human = (map: Record<string, string>, value: string | null): string | null =>
  value ? map[value] ?? null : null;

/**
 * 只搬运运行时摘要里的值，不推导、不补默认：
 * 缺字段不建档（渲染成「平台未提供」），工程枚举翻成人话。
 */
export function readRuntimeFacts(payload: unknown): RuntimeFacts {
  const root = record(payload);
  const gateway = record(root.gateway);
  if (Object.keys(gateway).length === 0) {
    return { phase: "unavailable", values: {}, collectedAt: null };
  }
  const values: Record<string, string> = {};
  const platform = human(PLATFORM_LABELS, text(gateway.platform));
  if (platform) values.platform = platform;
  const version = text(gateway.version);
  if (version && version !== "unknown") values.version = version;
  const gatewayState = human(GATEWAY_LABELS, text(gateway.gateway_state));
  if (gatewayState) values.gateway = gatewayState;
  const status = human(STATUS_LABELS, text(gateway.status));
  if (status) values.status = status;
  if (typeof gateway.active_agents === "number" && Number.isFinite(gateway.active_agents)) {
    values.active = String(gateway.active_agents);
  }
  return { phase: "ready", values, collectedAt: fmtInstant(gateway.updated_at) };
}

/* ------------------------------------------------------------------ *
 * 服务探测（`GET /agent-api/api/health/sources`）
 * ------------------------------------------------------------------ */

export type SourceRow = { id: string; name: string; port: string; state: string };
export type SourcesFacts = {
  phase: "loading" | "unavailable" | "ready";
  rows: SourceRow[];
  collectedAt: string | null;
};

/** 已知服务的屏上人话名（上游 id 是工程键，不上屏）。 */
export const SOURCE_NAMES: Record<string, string> = {
  console: "控制台服务",
  runtime: "Hermes 运行时",
  bisheng: "毕升知识库",
};
const SOURCE_ORDER = ["console", "runtime", "bisheng"] as const;

const SOURCE_STATE: Record<string, string> = {
  ok: "正常",
  down: "探测失败",
  degraded: "降级",
};
const sourceState = (value: string | null): string => (value ? SOURCE_STATE[value] ?? "平台未提供" : "平台未提供");

export function readSourcePorts(payload: unknown): SourcesFacts {
  const root = record(payload);
  const list = Array.isArray(root.sources) ? root.sources : [];
  if (list.length === 0) {
    return { phase: "unavailable", rows: [], collectedAt: null };
  }
  const rows: SourceRow[] = list.map((value, index) => {
    const entry = record(value);
    const id = text(entry.id) ?? `source-${index}`;
    return {
      id,
      name: SOURCE_NAMES[id] ?? "其他服务",
      port: text(entry.port) ?? "平台未提供",
      state: sourceState(text(entry.state)),
    };
  });
  const rank = (id: string): number => {
    const at = SOURCE_ORDER.indexOf(id as (typeof SOURCE_ORDER)[number]);
    return at < 0 ? SOURCE_ORDER.length : at;
  };
  rows.sort((a, b) => rank(a.id) - rank(b.id));
  return { phase: "ready", rows, collectedAt: fmtInstant(root.asOf) };
}

/* ------------------------------------------------------------------ *
 * 卡片装配
 * ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ *
 * 分组装配：4 组（运行时 / 调度 / 模型 / 存储与安全）
 * 不可写、不可读的项不画控件；能对上的配置值才给可编辑控件。
 * ------------------------------------------------------------------ */
export function buildBlocks(runtime: RuntimeFacts, sources: SourcesFacts, config?: ConfigProbe): BlockSpec[] {
  const v = runtime.values;
  const probe: ConfigProbe = config ?? { phase: "loading", data: null, error: null };
  const runtimePending = runtime.phase === "loading";
  const sourcesPending = sources.phase === "loading";

  // 只读读数行：字段名 + 读数，不画控件。缺值只说「平台未提供」或「读取失败」。
  const readout = (key: string, label: string, value: string | null, hint?: string, pending = runtimePending): FieldSpec => ({
    key,
    label,
    kind: "input",
    value: value ?? (pending ? "读取中…" : "平台未提供"),
    hint,
    real: value !== null,
    readout: true,
  });

  // 只有 FIELD_FILLS 声明的 4 个键拿到可编辑控件；键不在 / 值为空 / 读取失败时不画控件。
  const writable = (key: string, label: string, editHint?: string): FieldSpec => {
    const filled = filledField(key, probe);
    if (filled === null) {
      const failed = probe.phase === "failed";
      return {
        key,
        label,
        kind: "input",
        value: failed ? READ_FAILED : "平台未提供",
        hint: failed ? "这次没读到配置，暂不能修改" : "平台没有提供这一项，暂不能修改",
        real: false,
        readout: true,
      };
    }
    const editable = editableField(key, probe);
    const format = FIELD_FILLS[key]?.format;
    let edit: FieldEdit | undefined;
    if (editable !== null && format !== undefined) {
      if (format === "density") {
        edit = { initial: editable.value, control: "select", options: [...DENSITY_OPTIONS] };
      } else if (format === "mb") {
        edit = { initial: editable.value, control: "number", placeholder: "MB" };
      } else {
        edit = { initial: editable.value, control: "text" };
      }
    }
    return {
      key,
      label,
      kind: "input",
      value: filled.value,
      hint: editHint,
      real: true,
      edit,
    };
  };

  const runtimeReadouts: FieldSpec[] = [
    readout("runtime-platform", "平台", v.platform ?? null, v.platform ? undefined : "运行时摘要没有返回这一项"),
    readout("runtime-version", "版本", v.version ?? null, v.version ? undefined : "运行时摘要没有返回版本号"),
    readout("runtime-gateway", "网关状态", v.gateway ?? null),
    readout("runtime-active", "活动员工", v.active ?? null, "缺值不补 0"),
  ];

  const sourceReadouts: FieldSpec[] = SOURCE_ORDER.map((id) => {
    const row = sources.phase === "ready" ? sources.rows.find((entry) => entry.id === id) : undefined;
    return readout(
      `source-${id}`,
      `${SOURCE_NAMES[id]!}端口`,
      row ? `${row.port} · ${row.state}` : null,
      row ? undefined : "服务探测没有返回这一项",
      sourcesPending,
    );
  });

  const runtimeNote =
    runtime.phase === "loading" || sources.phase === "loading"
      ? "正在读取运行时读数…"
      : runtime.collectedAt
        ? `采于 ${runtime.collectedAt} · 来源：运行时摘要与服务探测`
        : `${READ_FAILED}，缺值不补 0、不估算`;

  return [
    {
      id: "runtime",
      label: "运行时",
      meta: "运行时摘要 · 服务探测",
      fields: [writable("notify-density", "默认密度", "舒适 / 紧凑，保存后回读确认")],
      readouts: [...runtimeReadouts, ...sourceReadouts],
      availability:
        runtime.phase === "unavailable" || sources.phase === "unavailable"
          ? [{ label: "运行时摘要与服务探测", reason: `${READ_FAILED}，不代表已停止或为 0` }]
          : undefined,
      note: runtimeNote,
    },
    {
      id: "schedule",
      label: "调度",
      meta: "只读",
      fields: [],
      provided: [
        "最大并发运行",
        "单次运行超时",
        "最小间隔",
        "错过触发策略",
        "失败重试",
        "检索默认值（Top-K、相关度、切分、重叠、引用）",
        "出站模式与代理",
        "出站请求日志",
        "维护窗口",
        "审批链与两条 SLA",
        "自动通过规则",
        "运行时钩子",
      ],
      readoutCards: ["schedule", "retrieval", "network", "approval", "rules", "hooks"],
      note: "只上屏平台已有的相关配置，对不上的不按字段名填值。",
    },
    {
      id: "models",
      label: "模型",
      meta: "可按员工覆盖",
      fields: [
        writable("model-text", "默认文本模型", "直接填写模型名，保存后回读确认"),
        writable("model-fallback", "回退链", "多个模型用逗号分隔；清空后保存即清空回退链"),
      ],
      provided: ["默认嵌入模型", "自动降级并继续任务", "模型价目"],
      readoutCards: ["models"],
      note: "文本模型与回退链可修改，保存后回读确认。",
    },
    {
      id: "storage",
      label: "存储与安全",
      meta: "检查点 · 密钥",
      fields: [writable("st-limit", "存储上限", "只填数字，单位 MB")],
      provided: ["当前占用", "最近校验", "手动快照", "检查点快照清单"],
      readoutCards: ["storage"],
      tables: ["checkpoints", "keys"],
      note: "存储上限可修改；密钥保存后不可查看，只能替换。",
    },
  ];
}
