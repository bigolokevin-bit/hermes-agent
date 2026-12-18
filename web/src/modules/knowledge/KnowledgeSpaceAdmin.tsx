/**
 * 知识库的库级管理：新建 / 改名 / 删除。
 *
 * 说话方式照这个仓的规矩来：
 *   1. 提交中就写「正在创建…」，不提前说成功；
 *   2. 成功之后才说「已创建」，并说明页面接下来会做什么（进库 / 重新读取）；
 *   3. 失败照实说失败在哪一步、附上游错误码与请求号；401 说「需要登录」；
 *   4. 删除是破坏性动作：确认文案必须写明「库里的文档一起消失、无法撤销」，
 *      不把 200 当唯一证据——删除后由父级重新读取列表来证明它真的没了。
 *
 * 版式：一律用 knowledge.css 里的 `kn-form*` 原生形状（输入框定宽、可聚焦、
 * 不会把旁边表格挤歪）。不借别的模块的 class——那些 CSS 只在各自模块里加载。
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { NOT_LOGGED_IN_COPY } from "@/lib/csrf";
import { failureCopy } from "@/components/console/failureCopy";
import {
  KnowledgeWriteError,
  createKnowledgeSpace,
  deleteKnowledgeSpace,
  renameKnowledgeSpace,
} from "./knowledgeUpload";

const NAME_MAX = 200;

interface Notice {
  tone: "ok" | "error";
  text: string;
  requestId?: string | null;
}

function describe(err: unknown): Notice {
  if (err instanceof KnowledgeWriteError) {
    if (err.kind === "login") return { tone: "error", text: NOT_LOGGED_IN_COPY };
    const tail = err.code ? `（上游错误码 ${err.code}）` : "";
    return {
      tone: "error",
      text: `${failureCopy("read_failed").headline}${tail}`,
      requestId: err.requestId,
    };
  }
  return { tone: "error", text: failureCopy("read_failed").headline };
}

function NoticeLine({ notice }: { notice: Notice }): ReactNode {
  if (notice.tone === "ok") {
    return (
      <p className="kn-form-note" role="status" data-testid="kn-space-admin-ok">
        {notice.text}
      </p>
    );
  }
  return (
    <p className="kn-form-error" role="alert" data-testid="kn-space-admin-error">
      {notice.text}
      {notice.requestId ? <span className="kn-form-hint"> 请求号 {notice.requestId}</span> : null}
    </p>
  );
}

/** 列表面：只放「新建知识库」——点开是独立的对话框，列表不跟着挪位。 */
export function KnowledgeSpaceCreate({
  onCreated,
}: {
  onCreated: (spaceId: string | null) => void;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  const close = () => {
    if (busy) return;
    setOpen(false);
    setNotice(null);
    triggerRef.current?.focus();
  };

  // 打开就把焦点送进库名；Esc 关闭并归还焦点（对话框不抢键盘，也不留在屏后）。
  useEffect(() => {
    if (!open) return;
    nameRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setOpen(false);
        setNotice(null);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const { spaceId } = await createKnowledgeSpace(trimmed, description.trim());
      setName("");
      setDescription("");
      setOpen(false);
      if (spaceId) {
        setNotice({ tone: "ok", text: `已创建「${trimmed}」，正在进入这个库。` });
        onCreated(spaceId);
      } else {
        // 上游没给新库标识：不能假装已经进去了，留在列表重新读取。
        setNotice({ tone: "ok", text: `已创建「${trimmed}」，正在重新读取知识库列表。` });
        onCreated(null);
      }
    } catch (err) {
      setNotice(describe(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="kn-space-bar" data-testid="kn-space-create" aria-label="新建知识库">
      <button
        ref={triggerRef}
        type="button"
        className="kn-form-btn kn-form-btn--primary"
        data-testid="kn-space-create-open"
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
          setNotice(null);
        }}
        disabled={busy}
      >
        新建知识库
      </button>
      {notice ? <NoticeLine notice={notice} /> : null}

      {open ? (
        <div
          className="kn-modal-veil"
          data-testid="kn-space-create-veil"
          onClick={(event) => {
            if (event.target === event.currentTarget) close();
          }}
        >
          <div
            className="kn-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="kn-space-create-title"
          >
            <div className="kn-modal-head">
              <h2 className="kn-form-title" id="kn-space-create-title">
                新建知识库
              </h2>
              <p className="kn-form-hint">建完直接进这个库，再往里上传文档。</p>
            </div>
            <form className="kn-form" onSubmit={submit} data-testid="kn-space-create-form">
              <label className="kn-form-field">
                <span className="kn-form-label">库名（必填，最多 {NAME_MAX} 字）</span>
                <input
                  ref={nameRef}
                  id="kn-space-create-name"
                  className="kn-form-input"
                  data-testid="kn-space-create-name"
                  value={name}
                  maxLength={NAME_MAX}
                  required
                  autoComplete="off"
                  disabled={busy}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <label className="kn-form-field">
                <span className="kn-form-label">说明（可选）</span>
                <input
                  id="kn-space-create-desc"
                  className="kn-form-input"
                  data-testid="kn-space-create-desc"
                  value={description}
                  disabled={busy}
                  autoComplete="off"
                  onChange={(event) => setDescription(event.target.value)}
                />
              </label>
              <div className="kn-form-actions">
                <button
                  type="submit"
                  className="kn-form-btn kn-form-btn--primary"
                  data-testid="kn-space-create-submit"
                  disabled={busy || name.trim() === ""}
                >
                  {busy ? "正在创建…" : "创建"}
                </button>
                <button
                  type="button"
                  className="kn-form-btn"
                  data-testid="kn-space-create-cancel"
                  disabled={busy}
                  onClick={close}
                >
                  取消
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </section>
  );
}

/** 详情面：当前库的改名与删除。 */
export function KnowledgeSpaceManage({
  spaceId,
  spaceName,
  onChanged,
  onDeleted,
}: {
  spaceId: string;
  spaceName: string;
  onChanged: () => void;
  onDeleted: () => void;
}): ReactNode {
  const [mode, setMode] = useState<"idle" | "rename" | "delete">("idle");
  const [name, setName] = useState("");
  const [confirmName, setConfirmName] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const label = spaceName || `知识库 ${spaceId}`;

  const submitRename = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || trimmed === label || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await renameKnowledgeSpace(spaceId, trimmed);
      setNotice({ tone: "ok", text: `已改名为「${trimmed}」，正在重新读取。` });
      setMode("idle");
      onChanged();
    } catch (err) {
      setNotice(describe(err));
    } finally {
      setBusy(false);
    }
  };

  const submitDelete = async (event: FormEvent) => {
    event.preventDefault();
    if (confirmName.trim() !== label || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await deleteKnowledgeSpace(spaceId);
      setNotice({
        tone: "ok",
        text: result.alreadyGone
          ? `「${label}」在上游已不存在，正在回到知识库列表。`
          : `已删除「${label}」，正在回到知识库列表。`,
      });
      setMode("idle");
      onDeleted();
    } catch (err) {
      setNotice(describe(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="kn-form-card" data-testid="kn-space-manage" aria-label="管理这个知识库">
      <div className="kn-form-head">
        <span className="kn-form-title">管理「{label}」</span>
        <button
          type="button"
          className="kn-form-btn"
          data-testid="kn-space-rename-open"
          disabled={busy}
          onClick={() => {
            setMode(mode === "rename" ? "idle" : "rename");
            setName(label);
            setNotice(null);
          }}
        >
          改名
        </button>
        <button
          type="button"
          className="kn-form-btn kn-form-btn--danger"
          data-testid="kn-space-delete-open"
          disabled={busy}
          onClick={() => {
            setMode(mode === "delete" ? "idle" : "delete");
            setConfirmName("");
            setNotice(null);
          }}
        >
          删除这个库
        </button>
      </div>

      {mode === "rename" ? (
        <form className="kn-form" onSubmit={submitRename} data-testid="kn-space-rename-form">
          <label className="kn-form-field">
            <span className="kn-form-label">新的库名（最多 {NAME_MAX} 字）</span>
            <input
              id="kn-space-rename-name"
              className="kn-form-input"
              data-testid="kn-space-rename-name"
              value={name}
              maxLength={NAME_MAX}
              autoComplete="off"
              disabled={busy}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <div className="kn-form-actions">
            <button
              type="submit"
              className="kn-form-btn kn-form-btn--primary"
              data-testid="kn-space-rename-submit"
              disabled={busy || name.trim() === "" || name.trim() === label}
            >
              {busy ? "正在保存…" : "保存新名字"}
            </button>
            <button
              type="button"
              className="kn-form-btn"
              data-testid="kn-space-rename-cancel"
              disabled={busy}
              onClick={() => {
                setMode("idle");
                setNotice(null);
              }}
            >
              取消
            </button>
          </div>
        </form>
      ) : null}

      {mode === "delete" ? (
        <form className="kn-form" onSubmit={submitDelete} data-testid="kn-space-delete-form">
          <p className="kn-form-warn" data-testid="kn-space-delete-confirm">
            删除「{label}」前要先删光库里的文档——服务端不接受带文档的删除。删掉之后无法撤销。要删请输入库名确认。
          </p>
          <label className="kn-form-field">
            <span className="kn-form-label">输入「{label}」确认</span>
            <input
              id="kn-space-delete-name"
              className="kn-form-input"
              data-testid="kn-space-delete-name"
              value={confirmName}
              autoComplete="off"
              disabled={busy}
              onChange={(event) => setConfirmName(event.target.value)}
            />
          </label>
          <div className="kn-form-actions">
            <button
              type="submit"
              className="kn-form-btn kn-form-btn--danger"
              data-testid="kn-space-delete-submit"
              disabled={busy || confirmName.trim() !== label}
            >
              {busy ? "正在删除…" : "确认删除"}
            </button>
            <button
              type="button"
              className="kn-form-btn"
              data-testid="kn-space-delete-cancel"
              disabled={busy}
              onClick={() => {
                setMode("idle");
                setConfirmName("");
                setNotice(null);
              }}
            >
              取消
            </button>
          </div>
        </form>
      ) : null}

      {notice ? <NoticeLine notice={notice} /> : null}
    </section>
  );
}
