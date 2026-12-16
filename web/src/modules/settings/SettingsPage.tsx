import { useEffect, useState } from "react";
import { Button, Input, Select, SelectOption, Switch } from "@nous-research/ui";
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

/**
 * 骨架控件 tooltip：写口已开放，只是这个字段没有对应配置键，仅展示。
 * 不再用「全页只读」这种不实口径。
 */
const SKELETON_TITLE = "未读到该配置项；仅展示，写入口未开放";

const LOADING_RUNTIME: RuntimeFacts = { phase: "loading", values: {}, collectedAt: null };
const LOADING_SOURCES: SourcesFacts = { phase: "loading", rows: [], collectedAt: null };
const ABSENT_RUNTIME: RuntimeFacts = { phase: "unavailable", values: {}, collectedAt: null };
const ABSENT_SOURCES: SourcesFacts = { phase: "unavailable", rows: [], collectedAt: null };
const LOADING_CONFIG: ConfigProbe = { phase: "loading", data: null, error: null };
/** 预览态（empty/error）：回包按空对象处理，逐键声明「无此键」，不假装读到。 */
const ABSENT_CONFIG: ConfigProbe = { phase: "ready", data: {}, error: null };

type SaveState =
  | { kind: "idle" }
  | { kind: "saved" }
  | { kind: "failed"; sentence: string; requestId: string | null; code: string | null };

/**
 * 字段控件：有 `edit` 且拿到基线值时渲染可编辑控件（text/number/select）；
 * 否则是骨架控件：disabled + aria-disabled，title 如实说「未读到该配置项」。
 * select 用设计系统 Select（role=combobox，非原生 select），input/switch 同源。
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
  const editable = edit !== undefined && value !== undefined && onValueChange !== undefined;

  if (editable && edit.control === "select") {
    return (
      <span className="set5-ctl-select-wrap" data-testid={testid}>
        <Select
          className="set5-ctl-select"
          value={value}
          onValueChange={onValueChange}
        >
          {(edit.options ?? []).map((option) => (
            <SelectOption key={option} value={option}>
              {option}
            </SelectOption>
          ))}
        </Select>
      </span>
    );
  }

  if (editable) {
    return (
      <Input
        className="set5-ctl-input"
        inputMode={edit.control === "number" ? "numeric" : undefined}
        placeholder={edit.placeholder}
        aria-label={field.label}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        data-testid={testid}
      />
    );
  }

  if (field.kind === "switch") {
    // 4 个真字段里没有 switch；开关一律骨架化。
    return (
      <Switch
        checked={field.checked ?? false}
        onCheckedChange={() => {}}
        disabled
        aria-disabled="true"
        aria-label={`${field.label}（未读到）`}
        title={SKELETON_TITLE}
        data-testid={testid}
      />
    );
  }

  if (field.kind === "select") {
    return (
      <span className="set5-ctl-select-wrap" aria-disabled="true" title={SKELETON_TITLE} data-testid={testid}>
        <Select
          className="set5-ctl-select"
          disabled
          value={field.value}
          onValueChange={() => {}}
        >
          {(field.options ?? [field.value]).map((option) => (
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
      disabled
      readOnly
      aria-disabled="true"
      aria-label={`${field.label}（未读到）`}
      title={SKELETON_TITLE}
      value={field.value}
      onChange={() => {}}
      data-testid={testid}
    />
  );
}

/** 一行 = label（左，13px）| 控件（右）| 当前值/说明（12px 弱色，行下）；校验错误顶替说明行。 */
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
  return (
    <div className="set5-field" data-testid={`set5-field-${field.key}`}>
      <span className="set5-field-label">{field.label}</span>
      <span className="set5-field-control">
        <FieldControl field={field} value={value} onValueChange={onValueChange} />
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

const CONFIG_CARDS = new Set([
  "schedule",
  "retrieval",
  "models",
  "notify",
  "network",
  "storage",
  "approval",
  "rules",
  "hooks",
]);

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
      </div>
      {/* console-capabilities-gates 2.1 / 2.2 / 2.3：默认设置三块改表形制，
          原来的 kv 只读行已删除；读不到的维度由 ConfigGapNotes 逐块声明
          「未接入 + 为什么 + 需要什么字段」，且声明跟着回包走（字段出现即让位给真值）。 */}
      {CONFIG_CARDS.has(block.id) ? <ConfigCardReadout cardId={block.id} probe={config} /> : null}
      {block.id === "keys" ? (
        <>
          <ProviderKeyTable />
          <ConfigGapNotes scope="keys" />
        </>
      ) : null}
      {block.id === "checkpoints" ? (
        <>
          <CheckpointTable />
          <ConfigGapNotes scope="checkpoints" />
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

  // 基线 = 当前回包派生的可编辑初值（与 FieldSpec.edit.initial 同源）。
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
      // 回读为准：写成功后以 GET /api/config 回包刷新读数，清掉编辑态，不做乐观更新。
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
    (runtimeView.phase === "loading" || sourcesView.phase === "loading" ? "读取中…" : "未读到");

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
          <p className="set5-sub" data-testid="set5-sub">运行时 · 密钥 · 插件 · 检查点</p>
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
          {/* 首层只说写口状态；为什么某些字段不能写已在各控件的 title 里。 */}
          <span className="set5-micro">配置写已开放（保存后回读确认）</span>
        </div>
      </header>

      {/* 首层留「更新时刻 + 对象」；缺值口径进详情，不再是首屏一整行。 */}
      <div className="set5-caliber set5-micro" data-testid="set5-caliber">
        <span>更新 {updated} · 运行时摘要 + 服务探测</span>
        <details>
          <summary>详情</summary>
          <span>范围 运行时摘要 + 服务探测 + /api/config · 口径 缺值按缺口标注，不补 0、不估算；4 项配置可写</span>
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