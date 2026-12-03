/**
 * 知识空间详情页的「上传 → 解析 → 状态如实展示 → 失败可删」面板。
 *
 * 三条写口都已由 BFF 上线（`/agent-api/api/knowledge/upload|process|file`）。
 * 这里只做三件如实的事：
 *   1. 选文件立刻显示「正在上传：<文件名>」，上传与解析分两段报状态；
 *   2. 列表行**只**来自列表读口重拉（`onReload`），上传/解析阶段不乐观插行；
 *   3. 解析状态按上游数值码逐条翻译；status=3 或解析请求被拒时才给「删除该文件」。
 * 删除成功后才把这一行收起，并再拉一次列表，不做本地删除冒充服务端结果。
 */
import { useRef, useState, type ChangeEvent, type ReactNode } from "react";

import { NOT_LOGGED_IN_COPY } from "@/lib/csrf";
import { failureCopy } from "@/components/console/failureCopy";

import type { DocRow } from "./knowledge";
import {
  KnowledgeWriteError,
  UPLOAD_TOO_LARGE_COPY,
  deleteKnowledgeFile,
  parseStatusText,
  processKnowledgeFiles,
  uploadKnowledgeFile,
} from "./knowledgeUpload";

type Stage = "uploading" | "processing" | "process_failed" | "submitted";

interface Attempt {
  key: number;
  name: string;
  path: string | null;
  stage: Stage;
}

interface Notice {
  /** 失败发生在哪一段：上传 / 解析 / 删除；屏上据此分开说，不混成一句。 */
  stage: "upload" | "process" | "delete";
  copy: string;
  requestId: string | null;
}

const DELETE_TITLE = "上传成功但解析失败：删除是唯一回滚手段，没有批量删除";

function failureOf(err: unknown): { copy: string; requestId: string | null } {
  if (err instanceof KnowledgeWriteError) {
    if (err.kind === "too_large") return { copy: UPLOAD_TOO_LARGE_COPY, requestId: err.requestId };
    if (err.kind === "login") return { copy: NOT_LOGGED_IN_COPY, requestId: null };
    const key = err.kind === "network" ? "timeout" : "read_failed";
    return { copy: failureCopy(key).headline, requestId: err.requestId };
  }
  return { copy: failureCopy("read_failed").headline, requestId: null };
}

function baseName(path: string | null): string | null {
  if (!path) return null;
  const parts = path.split(/[\\/]/);
  return parts.length > 0 ? parts[parts.length - 1] : null;
}

/** 上传的文件在列表里找对应的那一行：先按文件名，再按 id/路径尾段；找不到就是不插行。 */
function matchRow(rows: DocRow[], attempt: Attempt): DocRow | null {
  const tail = baseName(attempt.path);
  return (
    rows.find((row) => row.name === attempt.name) ??
    (tail ? rows.find((row) => row.name === tail) : undefined) ??
    (attempt.path ? rows.find((row) => row.id === attempt.path) : undefined) ??
    null
  );
}

export function KnowledgeUploadPanel({
  spaceId,
  rows,
  onReload,
}: {
  spaceId: string;
  /** 当前已加载的列表行（来自列表读口）；面板不往这里插任何东西。 */
  rows: DocRow[];
  /** 让页面重拉列表（上传/解析/删除之后都靠它，不本地改行）。 */
  onReload: () => void;
}): ReactNode {
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  const busy = attempt !== null && (attempt.stage === "uploading" || attempt.stage === "processing");

  async function run(file: File) {
    const key = seq.current;
    seq.current += 1;
    setNotice(null);
    setAttempt({ key, name: file.name, path: null, stage: "uploading" });

    let filePath: string;
    try {
      ({ filePath } = await uploadKnowledgeFile(spaceId, file));
    } catch (err) {
      setAttempt(null);
      setNotice({ stage: "upload", ...failureOf(err) });
      return;
    }

    setAttempt({ key, name: file.name, path: filePath, stage: "processing" });
    try {
      await processKnowledgeFiles(spaceId, [{ filePath }]);
    } catch (err) {
      setAttempt({ key, name: file.name, path: filePath, stage: "process_failed" });
      setNotice({ stage: "process", ...failureOf(err) });
      // 文件已在上游落盘，列表里可能已经出现：重拉一次，行和删除钮都以读口为准。
      onReload();
      return;
    }

    setAttempt({ key, name: file.name, path: filePath, stage: "submitted" });
    onReload();
  }

  function onChange(event: ChangeEvent<HTMLInputElement>) {
    if (busy) return;
    const file = event.currentTarget.files?.[0] ?? null;
    // 同一个文件再选一次也要触发 change：立刻清空 input 的值。
    event.currentTarget.value = "";
    if (file) void run(file);
  }

  async function remove(row: DocRow, deleteKey: string) {
    setDeleting(deleteKey);
    setNotice(null);
    try {
      await deleteKnowledgeFile(row.id);
      // 只重拉列表：行什么时候消失由服务端这次回答决定，不本地删。
      onReload();
    } catch (err) {
      setNotice({ stage: "delete", ...failureOf(err) });
    } finally {
      setDeleting(null);
    }
  }

  const visible = attempt && attempt.stage !== "uploading" ? attempt : null;
  const matched = visible ? matchRow(rows, visible) : null;
  // 列表里已有解析失败（status 3）的文件也能删：不只限本次上传，否则「失败可删」
  // 只在当前标签页有效，历史失败文件永远没有回滚入口。
  const failedRows = rows.filter(
    (row) => row.parseStatus === 3 && row.id !== "" && row.id !== (matched?.id ?? null),
  );

  return (
    <section className="kn-upload-panel" data-testid="kn-upload-panel" aria-label="上传文件并查看解析状态">
      <div className="kn-upload-bar">
        <button
          type="button"
          className="knw5-drill"
          data-testid="kn-upload-button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
        >
          上传文件
        </button>
        <input
          ref={inputRef}
          type="file"
          className="knw5-sr-only"
          data-testid="kn-upload-input"
          aria-label="选择要上传的文件"
          onChange={onChange}
        />
        <span className="knw5-sub">
          上传后由知识服务解析；列表以读口重拉的为准，进度不替代结果。
        </span>
      </div>

      {attempt?.stage === "uploading" ? (
        <p className="knw5-sub" data-testid="kn-upload-progress" role="status" data-phase="upload">
          {`正在上传：${attempt.name}`}
        </p>
      ) : null}
      {attempt?.stage === "processing" ? (
        <p className="knw5-sub" data-testid="kn-upload-progress" role="status" data-phase="process">
          {`已上传，正在提交解析：${attempt.name}`}
        </p>
      ) : null}

      {notice ? (
        <p className="knw5-error" data-testid="kn-upload-error" role="alert" data-stage={notice.stage}>
          <b data-testid="kn-upload-error-stage">
            {notice.stage === "upload" ? "上传失败" : notice.stage === "process" ? "解析请求被拒" : "删除失败"}
          </b>
          <span data-testid="kn-upload-error-copy">{notice.copy}</span>
          {notice.requestId ? (
            <span data-testid="kn-upload-error-rid">{`请求编号：${notice.requestId}`}</span>
          ) : null}
        </p>
      ) : null}

      {visible && matched ? (
        <div className="knw5-scroll">
          <table className="knw5-table kn-upload-table" data-testid="kn-upload-list">
            <thead>
              <tr>
                <th scope="col">文件名</th>
                <th scope="col">解析状态</th>
                <th scope="col">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr data-testid={`kn-upload-row-${visible.key}`}>
                <td data-label="文件名">{visible.name}</td>
                <td data-label="解析状态">
                  <span
                    data-testid={`kn-upload-status-${visible.key}`}
                    title={visible.stage === "process_failed" ? "解析请求被拒，文件仍在上游" : matched.parseStatusHint ?? undefined}
                  >
                    {visible.stage === "process_failed"
                      ? "解析请求被拒"
                      : parseStatusText(matched.parseStatus)}
                  </span>
                </td>
                <td data-label="操作">
                  {visible.stage === "process_failed" || matched.parseStatus === 3 ? (
                    <button
                      type="button"
                      className="knw5-drill"
                      data-testid={`kn-upload-delete-${visible.key}`}
                      title={DELETE_TITLE}
                      disabled={deleting === `attempt-${visible.key}` || matched.id === ""}
                      onClick={() => void remove(matched, `attempt-${visible.key}`)}
                    >
                      {deleting === `attempt-${visible.key}` ? "正在删除…" : "删除该文件"}
                    </button>
                  ) : (
                    <span className="knw5-sub">—</span>
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : null}

      {visible && !matched ? (
        <p className="knw5-sub" data-testid={`kn-upload-note-${visible.key}`}>
          {`已上传的「${visible.name}」还没出现在列表里；解析状态以列表读口为准，刷新后再看。`}
        </p>
      ) : null}

      {failedRows.length > 0 ? (
        <>
          <p className="knw5-sub" data-testid="kn-upload-failed-title">
            列表里解析失败的文件（删除是唯一回滚手段，没有批量删除）
          </p>
          <div className="knw5-scroll">
            <table className="knw5-table kn-upload-table" data-testid="kn-upload-failed-list">
              <thead>
                <tr>
                  <th scope="col">文件名</th>
                  <th scope="col">解析状态</th>
                  <th scope="col">操作</th>
                </tr>
              </thead>
              <tbody>
                {failedRows.map((row, index) => {
                  const deleteKey = `failed-${index}`;
                  return (
                    <tr key={row.id} data-testid={`kn-upload-failed-row-${index}`}>
                      <td data-label="文件名">{row.name}</td>
                      <td data-label="解析状态">
                        <span data-testid={`kn-upload-failed-status-${index}`}>
                          {parseStatusText(row.parseStatus)}
                        </span>
                      </td>
                      <td data-label="操作">
                        <button
                          type="button"
                          className="knw5-drill"
                          data-testid={`kn-upload-failed-delete-${index}`}
                          title={DELETE_TITLE}
                          disabled={deleting === deleteKey}
                          onClick={() => void remove(row, deleteKey)}
                        >
                          {deleting === deleteKey ? "正在删除…" : "删除该文件"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </section>
  );
}
