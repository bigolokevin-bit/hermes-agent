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
import type { ConfigProbe } from "./configReadout";
import { ProviderKeyTable } from "./ProviderKeyTable";
import "./settings.css";

/** 只读控件统一 tooltip：写入口未开放，控件一律骨架化。 */
const READONLY_TITLE = "只读：写入口未开放";

const LOADING_RUNTIME: RuntimeFacts = { phase: "loading", values: {}, collectedAt: null };
const LOADING_SOURCES: SourcesFacts = { phase: "loading", rows: [], collectedAt: null };
const ABSENT_RUNTIME: RuntimeFacts = { phase: "unavailable", values: {}, collectedAt: null };
const ABSENT_SOURCES: SourcesFacts = { phase: "unavailable", rows: [], collectedAt: null };
const LOADING_CONFIG: ConfigProbe = { phase: "loading", data: null, error: null };
/** 预览态（empty/error）：回包按空对象处理，逐键声明「无此键」，不假装读到。 */
const ABSENT_CONFIG: ConfigProbe = { phase: "ready", data: {}, error: null };

/**
 * 只读控件：全部 disabled + aria-disabled，title 说明写入口未开放。
 * select 用设计系统 Select（role=combobox，非原生 select），input/switch 同源。
 */
function FieldControl({ field }: { field: FieldSpec }) {
  const testid = `set5-ctl-${field.key}`;

  if (field.kind === "switch") {
    return (
      <Switch
        checked={field.checked ?? false}
        onCheckedChange={() => {}}
        disabled
        aria-disabled="true"
        aria-label={`${field.label}（只读）`}
        title={READONLY_TITLE}
        data-testid={testid}
      />
    );
  }

  if (field.kind === "select") {
    return (
      <span className="set5-ctl-select-wrap" aria-disabled="true" title={READONLY_TITLE} data-testid={testid}>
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
      aria-label={`${field.label}（只读）`}
      title={READONLY_TITLE}
      value={field.value}
      onChange={() => {}}
      data-testid={testid}
    />
  );
}

/** 一行 = label（左，13px）| 控件（右）| 当前值/说明（12px 弱色，行下）。 */
function FieldRow({ field }: { field: FieldSpec }) {
  return (
    <div className="set5-field" data-testid={`set5-field-${field.key}`}>
      <span className="set5-field-label">{field.label}</span>
      <span className="set5-field-control">
        <FieldControl field={field} />
      </span>
      {field.hint ? <span className="set5-field-hint set5-micro">{field.hint}</span> : null}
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

function BlockCard({ block, config }: { block: BlockSpec; config: ConfigProbe }) {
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
          <FieldRow key={field.key} field={field} />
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
  const updated =
    runtimeView.collectedAt ??
    sourcesView.collectedAt ??
    (runtimeView.phase === "loading" || sourcesView.phase === "loading" ? "读取中…" : "未读到");

  return (
    <section className="set5-page" data-testid="set5-page">
      <header className="set5-head">
        <div className="min-w-0">
          <h2 className="set5-title" data-testid="set5-title">默认设置</h2>
          <p className="set5-sub" data-testid="set5-sub">运行时 · 密钥 · 插件 · 检查点</p>
        </div>
        <div className="set5-toolbar" data-testid="set5-toolbar">
          <Button size="sm" outlined disabled aria-disabled="true" title={READONLY_TITLE} data-testid="set5-save">
            保存
          </Button>
          <Button size="sm" outlined disabled aria-disabled="true" title={READONLY_TITLE} data-testid="set5-reset">
            重置
          </Button>
          {/* 首层只说「只读」；为什么不能写已在两个按钮的 title 里，不再重复一句。 */}
          <span className="set5-micro">只读环境</span>
        </div>
      </header>

      {/* 首层留「更新时刻 + 对象」；缺值口径进详情，不再是首屏一整行。 */}
      <div className="set5-caliber set5-micro" data-testid="set5-caliber">
        <span>更新 {updated} · 运行时摘要 + 服务探测</span>
        <details>
          <summary>详情</summary>
          <span>范围 本环境只读事实 · 口径 缺值按缺口标注，不补 0、不估算</span>
        </details>
      </div>

      <div className="set5-stack" data-testid="set5-content">
        {blocks.map((block) => (
          <BlockCard key={block.id} block={block} config={configView} />
        ))}
      </div>
    </section>
  );
}