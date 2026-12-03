/**
 * 「用哪个模型」—— 按员工（profile）写主模型配置。
 *
 * 与上方 SOUL 正文是两个动作、两条状态：SOUL 走 `PUT /api/profiles/<slug>/soul`，
 * 这里走 `POST /api/model/set?profile=<slug>`；互不触发、互不覆盖。
 *
 * 生效时机是运行时事实：写入的是该档的 config.yaml，下一次新会话才读它，
 * 正在进行的会话沿用旧模型。所以成功文案只说「下一次新会话生效」，不出现「立即生效」。
 *
 * 三个如实态：
 * - 清单读不到（读口失败 / 回包里一个模型都没有）→ 两个选择器都不渲染，明说原因并禁保存；
 * - 当前配置读不到 → 「当前值未知」+ 原因（不猜一个默认模型填上去）；
 * - 写失败 → 上游 code · message 原样上屏，不给任何成功字样。
 */
import { useEffect, useState } from "react";
import { Button } from "@nous-research/ui";

import { ConsoleSelect } from "@/shell/ConsoleSelect";
import { ApiError } from "@/lib/api-error";
import { api, fetchJSON } from "@/lib/api";
import { employeeProfileName } from "@/modules/chat/employeeProfile";
import { failureLine, writeFailure } from "@/modules/employee-detail/employeeEdits";
import {
  MODEL_LIST_UNREADABLE,
  MODEL_SAVED_TEXT,
  modelAssignmentBody,
  modelInfoUrl,
  modelOptionsUrl,
  readCurrentModel,
  readModelChoices,
  type CurrentModel,
  type ModelChoiceRead,
  explainModelRead,
} from "@/modules/employee-detail/modelChoice";

type Load<T> =
  | { phase: "loading" }
  | { phase: "ready"; data: T }
  | { phase: "failed"; message: string };

type Write =
  | { k: "idle" }
  | { k: "saving" }
  | { k: "saved"; text: string }
  | { k: "confirm"; text: string }
  | { k: "failed"; text: string; requestId: string | null };

function readMessage(err: unknown): string {
  if (err instanceof ApiError) return `${err.status} · ${err.message}`;
  return err instanceof Error ? err.message : String(err);
}

export function ModelChoiceSection({ empId }: { empId: string }) {
  const profile = employeeProfileName(empId);
  const [options, setOptions] = useState<Load<ModelChoiceRead>>({ phase: "loading" });
  const [current, setCurrent] = useState<Load<CurrentModel | null>>({ phase: "loading" });
  const [nonce, setNonce] = useState(0);
  const [picked, setPicked] = useState<{ provider: string; model: string } | null>(null);
  const [write, setWrite] = useState<Write>({ k: "idle" });

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    setOptions({ phase: "loading" });
    setCurrent({ phase: "loading" });
    fetchJSON<unknown>(modelOptionsUrl(profile))
      .then((body) => {
        if (!cancelled) setOptions({ phase: "ready", data: readModelChoices(body) });
      })
      .catch((err: unknown) => {
        if (!cancelled) setOptions({ phase: "failed", message: readMessage(err) });
      });
    fetchJSON<unknown>(modelInfoUrl(profile))
      .then((body) => {
        if (!cancelled) setCurrent({ phase: "ready", data: readCurrentModel(body) });
      })
      .catch((err: unknown) => {
        if (!cancelled) setCurrent({ phase: "failed", message: readMessage(err) });
      });
    return () => {
      cancelled = true;
    };
  }, [profile, nonce]);

  if (!profile) return null;

  const choices = options.phase === "ready" ? options.data.providers : [];
  const listReadable = options.phase === "ready" && options.data.total > 0;
  const known = current.phase === "ready" ? current.data : null;
  const firstWithModels = choices.find((p) => p.models.length > 0)?.slug ?? "";
  const activeProvider =
    picked !== null
      ? picked.provider
      : known !== null && known.provider !== ""
        ? known.provider
        : firstWithModels;
  const activeModel =
    picked !== null
      ? picked.model
      : known !== null && (known.provider === "" || known.provider === activeProvider)
        ? known.model
        : "";
  const models = choices.find((p) => p.slug === activeProvider)?.models ?? [];
  const saving = write.k === "saving";
  const canSave = listReadable && activeProvider !== "" && activeModel !== "" && !saving;

  const currentLine =
    current.phase === "loading"
      ? "正在读取该员工的模型配置…"
      : current.phase === "failed"
        ? `当前值未知：该员工的模型配置没读出来（${explainModelRead(current.message).label}）；本节不猜值。`
        : current.data === null
          ? "当前值未知：该员工的配置档案里还没有模型（model 段为空）。"
          : `当前配置：${current.data.provider || "提供方未回传"} · ${current.data.model}（下一次新会话会用它）`;

  const listFailure = options.phase === "failed" ? explainModelRead(options.message) : null;
  const unreadableReason =
    listFailure !== null
      ? listFailure.label
      : options.phase === "ready"
        ? "回包里没有任何可选模型"
        : "";

  const save = async (confirmExpensive: boolean) => {
    if (!profile || !canSave) return;
    setWrite({ k: "saving" });
    try {
      const res = await api.setModelAssignment(
        modelAssignmentBody(activeProvider, activeModel, confirmExpensive),
        profile,
      );
      if (res.confirm_required === true) {
        setWrite({
          k: "confirm",
          text: res.confirm_message ?? "该模型可能需要额外确认，服务端没有写入。",
        });
        return;
      }
      if (res.ok !== true) {
        setWrite({
          k: "failed",
          text: `模型配置没有保存成功：服务端未确认写入（回包 ok=${String(res.ok)}）`,
          requestId: null,
        });
        return;
      }
      setPicked({ provider: activeProvider, model: activeModel });
      setWrite({ k: "saved", text: MODEL_SAVED_TEXT });
      setNonce((n) => n + 1);
    } catch (err: unknown) {
      const f = writeFailure(err);
      setWrite({
        k: "failed",
        text: `模型配置没有保存成功：${failureLine(f)}`,
        requestId: f.requestId,
      });
    }
  };

  return (
    <>
      <div className="console-divider" />
      <div className="edw-form" data-testid="edcfg-model-assign">
      <h4 className="edw-form-title">用哪个模型</h4>
      <p className="edw-write-note" data-testid="edcfg-model-assign-current">
        {currentLine}
      </p>

      {options.phase === "loading" ? (
        <p className="edw-write-note" data-testid="edcfg-model-assign-loading">
          正在读取模型清单…
        </p>
      ) : !listReadable ? (
        <p
          className="edw-write-note"
          data-testid="edcfg-model-assign-unreadable"
          title={listFailure !== null ? listFailure.detail : undefined}
        >
          {MODEL_LIST_UNREADABLE}（{unreadableReason}）。读不到清单时不给空下拉，也不会写入配置。
        </p>
      ) : (
        <>
          <div className="edw-form-grid">
            <div className="edw-form-field">
              <span className="edw-form-label">提供方</span>
              <ConsoleSelect
                aria-label="提供方"
                data-testid="edcfg-model-assign-provider"
                value={activeProvider}
                disabled={saving}
                onChange={(v) => {
                  setPicked({ provider: v, model: "" });
                  if (write.k !== "idle") setWrite({ k: "idle" });
                }}
                options={[
                  { value: "", label: "选择提供方" },
                  ...choices.map((p) => ({
                    value: p.slug,
                    label: p.label,
                    disabled: p.models.length === 0,
                  })),
                ]}
              />
            </div>
            <div className="edw-form-field">
              <span className="edw-form-label">模型</span>
              <ConsoleSelect
                aria-label="模型"
                data-testid="edcfg-model-assign-model"
                value={activeModel}
                disabled={saving || activeProvider === ""}
                onChange={(v) => {
                  setPicked({ provider: activeProvider, model: v });
                  if (write.k !== "idle") setWrite({ k: "idle" });
                }}
                options={[
                  { value: "", label: activeProvider === "" ? "先选提供方" : "选择模型" },
                  ...models.map((m) => ({ value: m, label: m })),
                ]}
              />
            </div>
          </div>
        </>
      )}

      <div className="edw-form-actions">
        <Button
          size="sm"
          onClick={() => void save(false)}
          disabled={!canSave}
          aria-disabled={!canSave ? "true" : undefined}
          data-testid="edcfg-model-assign-save"
        >
          {saving ? "保存中…" : "保存模型"}
        </Button>
      </div>

      {write.k === "saving" ? (
        <p className="edw-write-note" role="status" data-kind="saving" data-testid="edcfg-model-assign-status">
          正在写入模型配置…
        </p>
      ) : null}
      {write.k === "saved" ? (
        <p className="edw-write-ok" role="status" data-kind="saved" data-testid="edcfg-model-assign-status">
          {write.text}
        </p>
      ) : null}
      {write.k === "confirm" ? (
        <>
          <p className="edw-write-note" role="status" data-testid="edcfg-model-assign-confirm">
            还没有写入：{write.text}
          </p>
          <div className="edw-form-actions">
            <Button
              size="sm"
              onClick={() => void save(true)}
              disabled={!canSave}
              data-testid="edcfg-model-assign-confirm-save"
            >
              确认使用该模型
            </Button>
          </div>
        </>
      ) : null}
      {write.k === "failed" ? (
        <p className="edw-write-error" role="alert" data-testid="edcfg-model-assign-error">
          {write.text}
          {write.requestId ? (
            <span className="edw-write-rid">请求编号 {write.requestId}</span>
          ) : null}
        </p>
      ) : null}

      <p className="edw-write-note" data-testid="edcfg-model-assign-note">
        保存只写该员工档案（<code className="font-mono">{profile}</code>）的 config.yaml：
        下一次新会话生效，正在进行的会话不变；要换当前这段对话的模型，用会话里的 /model。
      </p>
    </div>
    </>
  );
}
