/**
 * 知识库的库级管理：新建 / 改名 / 删除。
 *
 * 说话方式照这个仓的规矩来：
 *   1. 提交中就写「正在创建…」，不提前说成功；
 *   2. 成功之后才说「已创建」，并说明页面接下来会做什么（进库 / 重新读取）；
 *   3. 失败照实说失败在哪一步、附上游错误码与请求号；401 说「需要登录」；
 *   4. 删除是破坏性动作：确认文案必须写明「库里的文档一起消失、无法撤销」，
 *      不把 200 当唯一证据——删除后由父级重新读取列表来证明它真的没了。
 */
import { useState, type FormEvent, type ReactNode } from "react";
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
      <p className="knw5-sub" role="status" data-testid="kn-space-admin-ok">
        {notice.text}
      </p>
    );
  }
  return (
    <p className="knw5-error" role="alert" data-testid="kn-space-admin-error">
      {notice.text}
      {notice.requestId ? <span className="knw5-sub"> 请求号 {notice.requestId}</span> : null}
    </p>
  );
}

/** 列表面：只放「新建知识库」。 */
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

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed === "" || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const { spaceId } = await createKnowledgeSpace(trimmed, description.trim());
      setNotice({ tone: "ok", text: `已创建「${trimmed}」，正在进入这个库。` });
      setName("");
      setDescription("");
      onCreated(spaceId);
    } catch (err) {
      setNotice(describe(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      className="kn-upload-panel"
      data-testid="kn-space-create"
      aria-label="新建知识库"
    >
      <div className="kn-upload-bar">
        <button
          type="button"
          className="knw5-drill"
          data-testid="kn-space-create-open"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
            setNotice(null);
          }}
          disabled={busy}
        >
          {open ? "收起新建表单" : "新建知识库"}
        </button>
        <span className="knw5-sub">
          建完直接进库，然后在库里选文件上传；解析状态在文件行上如实显示。
        </span>
      </div>
      {open ? (
        <form onSubmit={submit} data-testid="kn-space-create-form">
          <label className="knw5-sub" htmlFor="kn-space-create-name">
            库名（必填，最多 {NAME_MAX} 字）
          </label>
          <input
            id="kn-space-create-name"
            data-testid="kn-space-create-name"
            value={name}
            maxLength={NAME_MAX}
            required
            disabled={busy}
            onChange={(event) => setName(event.target.value)}
          />
          <label className="knw5-sub" htmlFor="kn-space-create-desc">
            说明（可选）
          </label>
          <textarea
            id="kn-space-create-desc"
            data-testid="kn-space-create-desc"
            value={description}
            rows={2}
            disabled={busy}
            onChange={(event) => setDescription(event.target.value)}
          />
          <div className="knw5-actions">
            <button
              type="submit"
              className="knw5-drill"
              data-testid="kn-space-create-submit"
              disabled={busy || name.trim() === ""}
            >
              {busy ? "正在创建…" : "创建"}
            </button>
            <button
              type="button"
              className="knw5-drill"
              data-testid="kn-space-create-cancel"
              disabled={busy}
              onClick={() => {
                setOpen(false);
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

/** 详情面：改名 / 删库。 */
export function KnowledgeSpaceManage({
  spaceId,
  spaceName,
  onChanged,
  onDeleted,
}: {
  spaceId: string;
  /** 屏上已有的库名；没有就退回标识，绝不编一个名字出来。 */
  spaceName: string;
  onChanged: () => void;
  onDeleted: () => void;
}): ReactNode {
  const [mode, setMode] = useState<"idle" | "rename" | "delete">("idle");
  const [name, setName] = useState(spaceName);
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  const label = spaceName !== "" ? spaceName : `空间 ${spaceId}`;

  const submitRename = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed === "" || busy) return;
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

  const submitDelete = async () => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const { alreadyGone } = await deleteKnowledgeSpace(spaceId);
      setNotice({
        tone: "ok",
        text: alreadyGone
          ? `「${label}」在上游已不存在，列表会按上游重新读。`
          : `已删除「${label}」，正在回到空间列表。`,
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
    <section
      className="kn-upload-panel"
      data-testid="kn-space-manage"
      aria-label="管理这个知识库"
    >
      <div className="kn-upload-bar">
        <span className="knw5-sub">当前库：{label}</span>
        <button
          type="button"
          className="knw5-drill"
          data-testid="kn-space-rename-open"
          disabled={busy}
          onClick={() => {
            setName(spaceName);
            setMode(mode === "rename" ? "idle" : "rename");
            setNotice(null);
          }}
        >
          改名
        </button>
        <button
          type="button"
          className="knw5-drill"
          data-testid="kn-space-delete-open"
          disabled={busy}
          onClick={() => {
            setConfirmText("");
            setMode(mode === "delete" ? "idle" : "delete");
            setNotice(null);
          }}
        >
          删除这个库
        </button>
      </div>
      {mode === "rename" ? (
        <form onSubmit={submitRename} data-testid="kn-space-rename-form">
          <label className="knw5-sub" htmlFor="kn-space-rename-name">
            新库名（必填，最多 {NAME_MAX} 字）
          </label>
          <input
            id="kn-space-rename-name"
            data-testid="kn-space-rename-name"
            value={name}
            maxLength={NAME_MAX}
            required
            disabled={busy}
            onChange={(event) => setName(event.target.value)}
          />
          <div className="knw5-actions">
            <button
              type="submit"
              className="knw5-drill"
              data-testid="kn-space-rename-submit"
              disabled={busy || name.trim() === "" || name.trim() === spaceName}
            >
              {busy ? "正在改名…" : "保存新名字"}
            </button>
            <button
              type="button"
              className="knw5-drill"
              data-testid="kn-space-rename-cancel"
              disabled={busy}
              onClick={() => setMode("idle")}
            >
              取消
            </button>
          </div>
        </form>
      ) : null}
      {mode === "delete" ? (
        <div data-testid="kn-space-delete-confirm">
          <p className="knw5-error">
            删除「{label}」会连同库里的文档一起消失，无法撤销。要删请输入库名确认。
          </p>
          <label className="knw5-sub" htmlFor="kn-space-delete-name">
            输入库名确认
          </label>
          <input
            id="kn-space-delete-name"
            data-testid="kn-space-delete-name"
            value={confirmText}
            disabled={busy}
            onChange={(event) => setConfirmText(event.target.value)}
          />
          <div className="knw5-actions">
            <button
              type="button"
              className="knw5-drill"
              data-testid="kn-space-delete-submit"
              disabled={busy || confirmText.trim() !== label}
              onClick={submitDelete}
            >
              {busy ? "正在删除…" : "确认删除"}
            </button>
            <button
              type="button"
              className="knw5-drill"
              data-testid="kn-space-delete-cancel"
              disabled={busy}
              onClick={() => setMode("idle")}
            >
              取消
            </button>
          </div>
        </div>
      ) : null}
      {notice ? <NoticeLine notice={notice} /> : null}
    </section>
  );
}
