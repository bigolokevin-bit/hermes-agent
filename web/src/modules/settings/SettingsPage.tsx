import { useEffect, useState } from "react";
import { Button, Input, Select, SelectOption } from "@nous-research/ui";
import { ConsoleCard } from "@/components/console/ConsoleCard";
import { fetchJSON } from "@/lib/api";
import { currentFixtureState } from "../../shell/fixtures";
import {
  buildBlocks,
  readRuntimeFacts,
  readSourcePorts,
  type BlockSpec,
  type FieldSpec,
  type RuntimeFacts,
  type SourcesFacts,
} from "./settings";
import { CheckpointTable } from "./ConfigTables";
import { ConfigGapNotes } from "./ConfigGaps";
import { ConfigCardReadout } from "./ConfigReadoutCard";
import { type ConfigProbe } from "./configReadout";
import {
  buildPartialConfig,
  saveConfigPartial,
  validateModelText,
  validateStLimit,
  WRITABLE_FIELDS,
} from "./settingsWrite";
import { ProviderKeyTable } from "./ProviderKeyTable";
import "./settings.css";

const LOADING_RUNTIME: RuntimeFacts = { phase: "loading", values: {}, collectedAt: null };
const LOADING_SOURCES: SourcesFacts = { phase: "loading", rows: [], collectedAt: null };
const ABSENT_RUNTIME: RuntimeFacts = { phase: "unavailable", values: {}, collectedAt: null };
const ABSENT_SOURCES: SourcesFacts = { phase: "unavailable", rows: [], collectedAt: null };
const LOADING_CONFIG: ConfigProbe = { phase: "loading", data: null, error: null };
/** 预览态（empty/error）：平台返回按空对象处理，逐键声明「无此键」，不假装读到。 */
const ABSENT_CONFIG: ConfigProbe = { phase: "ready", data: {}, error: null };

type SaveState =
  | { kind: "idle" }
  | { kind: "saved" }
  | { kind: "failed"; sentence: string; requestId: string | null; code: string | null };

/**
 * 字段控件：只有带 `edit` 且拿到基线值的字段才画控件（文本 / 数字 / 下拉）。
 * 不可写字段不画控件，由 FieldRow 按只读读数上屏。
 */
function FieldControl({
  field,
  value,
  onValueChange,
}: {
  field: FieldSpec;
  value?: string;
  onValueChange?: (value: string) => void;
}) {
  const testid = `set5-ctl-${field.key}`;
  const edit = field.edit;
  if (edit === undefined) return null;
  const onChange = (next: string) => onValueChange?.(next);

  if (edit.control === "select") {
    return (
      <span className="set5-ctl-select-wrap" data-testid={testid}>
        <Select className="set5-ctl-select" value={value} onValueChange={onChange}>
          {(edit.options ?? []).map((option) => (
            <SelectOption key={option} value={option}>
              {option}
            </SelectOption>
          ))}
        </Select>
      </span>
    );
  }

  return (
    <Input
      className="set5-ctl-input"
      inputMode={edit.control === "number" ? "numeric" : undefined}
      placeholder={edit.placeholder}
      aria-label={field.label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      data-testid={testid}
    />
  );
}

/** 一行 = label（左，13px）| 控件或只读读数（右）| 说明（12px 弱色，行下）；校验错误顶替说明行。 */
function FieldRow({
  field,
  value,
  error,
  onValueChange,
}: {
  field: FieldSpec;
  value?: string;
  error?: string;
  onValueChange?: (value: string) => void;
}) {
  const editable = field.edit !== undefined;
  return (
    <div className="set5-field" data-testid={`set5-field-${field.key}`} data-readout={editable ? undefined : "true"}>
      <span className="set5-field-label">{field.label}</span>
      <span className="set5-field-control">
        {editable ? (
          <FieldControl field={field} value={value} onValueChange={onValueChange} />
        ) : (
          <span className="set5-field-value" data-testid={`set5-value-${field.key}`}>
            {value ?? field.value}
          </span>
        )}
      </span>
      {error ? (
        <span className="set5-field-error set5-micro" role="alert" data-testid={`set5-error-${field.key}`}>
          {error}
        </span>
      ) : field.hint ? (
        <span className="set5-field-hint set5-micro">{field.hint}</span>
      ) : null}
    </div>
  );
}

function BlockCard({
  block,
  config,
  valueOf,
  errors,
  onValueChange,
}: {
  block: BlockSpec;
  config: ConfigProbe;
  valueOf: (key: string) => string | undefined;
  errors: Record<string, string>;
  onValueChange: (key: string, value: string) => void;
}) {
  const tables = block.tables ?? [];
  return (
    <ConsoleCard
      label={block.label}
      action={block.meta}
      availability={block.availability}
      note={block.note}
      data-testid={`set5-card-${block.id}`}
    >
      <div className="set5-fields">
        {block.fields.map((field) => (
          <FieldRow
            key={field.key}
            field={field}
            value={valueOf(field.key)}
            error={errors[field.key]}
            onValueChange={(value) => onValueChange(field.key, value)}
          />
        ))}
        {(block.readouts ?? []).map((field) => (
          <FieldRow key={field.key} field={field} value={field.value} />
        ))}
      </div>
      {block.provided !== undefined && block.provided.length > 0 ? (
        <p className="set5-provided set5-micro" data-testid={`set5-provided-${block.id}`}>
          平台未提供：{block.provided.join("、")}。
        </p>
      ) : null}
      {(block.readoutCards ?? []).map((cardId) => (
        <ConfigCardReadout key={cardId} cardId={cardId} probe={config} />
      ))}
      {tables.includes("checkpoints") ? (
        <>
          <CheckpointTable />
          <ConfigGapNotes scope="checkpoints" />
        </>
      ) : null}
      {tables.includes("keys") ? (
        <>
          <ProviderKeyTable />
          <ConfigGapNotes scope="keys" />
        </>
      ) : null}
    </ConsoleCard>
  );
}

export function SettingsPage() {
  const [runtime, setRuntime] = useState<RuntimeFacts>(LOADING_RUNTIME);
  const [sources, setSources] = useState<SourcesFacts>(LOADING_SOURCES);
  const [config, setConfig] = useState<ConfigProbe>(LOADING_CONFIG);
  /** 编辑态：字段 key → 当前输入；未改动 / 未种子时不存在，控件回落到基线值。 */
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>({ kind: "idle" });
  const forced = currentFixtureState();

  useEffect(() => {
    // 预览态（?state=loading/empty/error）只派生读数，不取数、不落空白页。
    if (currentFixtureState()) return;
    let alive = true;
    void (async () => {
      const [summary, health, configRead] = await Promise.allSettled([
        fetchJSON<unknown>("/agent-api/api/hermes-summary"),
        fetchJSON<unknown>("/agent-api/api/health/sources"),
        fetchJSON<unknown>("/api/config"),
      ]);
      if (!alive) return;
      setRuntime(summary.status === "fulfilled" ? readRuntimeFacts(summary.value) : ABSENT_RUNTIME);
      setSources(health.status === "fulfilled" ? readSourcePorts(health.value) : ABSENT_SOURCES);
      setConfig(
        configRead.status === "fulfilled"
          ? {
              phase: "ready",
              data:
                configRead.value !== null && typeof configRead.value === "object" && !Array.isArray(configRead.value)
                  ? (configRead.value as Record<string, unknown>)
                  : {},
              error: null,
            }
          : {
              phase: "failed",
              data: null,
              error:
                configRead.reason instanceof Error && configRead.reason.message.trim() !== ""
                  ? configRead.reason.message
                  : "读取配置失败",
            },
      );
    })();

    return () => { alive = false; };
  }, []);

  const previewAbsent = forced === "empty" || forced === "error";
  const runtimeView = previewAbsent ? ABSENT_RUNTIME : runtime;
  const sourcesView = previewAbsent ? ABSENT_SOURCES : sources;
  const configView = previewAbsent ? ABSENT_CONFIG : config;
  const blocks = buildBlocks(runtimeView, sourcesView, configView);

  // 基线 = 当前平台返回派生的可编辑初值（与 FieldSpec.edit.initial 同源）。
  const baseline: Record<string, string> = {};
  for (const block of blocks) {
    for (const field of block.fields) {
      if (field.edit !== undefined) baseline[field.key] = field.edit.initial;
    }
  }

  const fieldErrors: Record<string, string> = {};
  for (const key of WRITABLE_FIELDS) {
    const edited = edits[key];
    if (edited === undefined) continue;
    if (key === "st-limit") {
      const checked = validateStLimit(edited);
      if (!checked.ok) fieldErrors[key] = checked.error;
    } else if (key === "model-text") {
      const checked = validateModelText(edited);
      if (!checked.ok) fieldErrors[key] = checked.error;
    }
  }

  const dirtyKeys = WRITABLE_FIELDS.filter(
    (key) => baseline[key] !== undefined && edits[key] !== undefined && edits[key] !== baseline[key],
  );
  const hasFieldErrors = Object.keys(fieldErrors).length > 0;
  const canSave = dirtyKeys.length > 0 && !hasFieldErrors && !saving;
  const canReset = dirtyKeys.length > 0 && !saving;

  const valueOf = (key: string): string | undefined => edits[key] ?? baseline[key];

  const onFieldChange = (key: string, value: string) => {
    setSaveState({ kind: "idle" });
    setEdits((prev) => ({ ...prev, [key]: value }));
  };

  /** 重置只还原表单到已读到的配置值，不发请求。 */
  const onReset = () => {
    setEdits({});
    setSaveState({ kind: "idle" });
  };

  const onSave = async () => {
    if (!canSave) return;
    const partial = buildPartialConfig(baseline, edits);
    if (partial === null) return;
    setSaving(true);
    const result = await saveConfigPartial(partial);
    setSaving(false);
    if (result.ok) {
      // 回读为准：写成功后以 GET /api/config 平台返回刷新读数，清掉编辑态，不做乐观更新。
      setConfig({ phase: "ready", data: result.config, error: null });
      setEdits({});
      setSaveState({ kind: "saved" });
    } else {
      // 失败保持编辑态（用户看得见自己提交了什么），真实失败态如实上屏。
      setSaveState({ kind: "failed", sentence: result.sentence, requestId: result.requestId, code: result.code });
    }
  };

  const updated =
    runtimeView.collectedAt ??
    sourcesView.collectedAt ??
    (runtimeView.phase === "loading" || sourcesView.phase === "loading" ? "读取中…" : "平台未提供");

  const saveTitle = saving
    ? "正在保存…"
    : canSave
      ? "把改动写入 /api/config，成功后回读确认"
      : dirtyKeys.length === 0
        ? "没有改动可保存"
        : "有改动未通过校验，请先修正";
  const resetTitle = canReset ? "还原为已读到的配置值（不发请求）" : "没有需要还原的改动";
  const failureParts = [
    saveState.kind === "failed" && saveState.code !== null ? saveState.code : null,
    saveState.kind === "failed" && saveState.requestId !== null ? `请求编号 ${saveState.requestId}` : null,
  ].filter((part): part is string => part !== null);

  return (
    <section className="set5-page" data-testid="set5-page">
      <header className="set5-head">
        <div className="min-w-0">
          <h2 className="set5-title" data-testid="set5-title">默认设置</h2>
          <p className="set5-sub" data-testid="set5-sub">运行时 · 调度 · 模型 · 存储与安全</p>
        </div>
        <div className="set5-toolbar" data-testid="set5-toolbar">
          <Button
            size="sm"
            outlined
            disabled={!canSave}
            aria-disabled={!canSave}
            title={saveTitle}
            data-testid="set5-save"
            onClick={() => { void onSave(); }}
          >
            保存
          </Button>
          <Button
            size="sm"
            outlined
            disabled={!canReset}
            aria-disabled={!canReset}
            title={resetTitle}
            data-testid="set5-reset"
            onClick={onReset}
          >
            重置
          </Button>
          {saveState.kind === "saved" ? (
            <span className="set5-micro" role="status" data-testid="set5-save-status">
              已保存
            </span>
          ) : null}
          {saveState.kind === "failed" ? (
            <span
              className="set5-micro set5-save-failed"
              role="alert"
              data-testid="set5-save-status"
              title={failureParts.length > 0 ? failureParts.join(" · ") : undefined}
            >
              {saveState.sentence}
              {saveState.requestId !== null || saveState.code !== null ? (
                <details className="set5-save-detail">
                  <summary>详情</summary>
                  <span>
                    {saveState.requestId !== null ? `请求编号 ${saveState.requestId}` : "无请求编号"}
                    {saveState.code !== null ? ` · ${saveState.code}` : ""}
                  </span>
                </details>
              ) : null}
            </span>
          ) : null}
          {/* 首层只承诺字段级写状态：4 项可修改，其余只读。 */}
          <span className="set5-micro">4 项可修改，保存后回读确认</span>
        </div>
      </header>

      {/* 首层留「更新时刻 + 对象」；缺值口径进详情，不再是首屏一整行。 */}
      <div className="set5-caliber set5-micro" data-testid="set5-caliber">
        <span>更新 {updated} · 运行时摘要、服务探测与平台配置</span>
        <details>
          <summary>详情</summary>
          <span>范围 运行时摘要 + 服务探测 + 平台配置 · 口径 缺值按缺口标注，不补 0、不估算；4 项可修改</span>
        </details>
      </div>

      <div className="set5-stack" data-testid="set5-content">
        {blocks.map((block) => (
          <BlockCard
            key={block.id}
            block={block}
            config={configView}
            valueOf={valueOf}
            errors={fieldErrors}
            onValueChange={onFieldChange}
          />
        ))}
      </div>
    </section>
  );
}