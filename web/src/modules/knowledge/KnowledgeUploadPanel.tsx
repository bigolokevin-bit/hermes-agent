/**
 * 知识空间详情页的「上传 → 解析 → 状态如实展示 → 失败可删」面板。
 *
 * 写口三条由 BFF 提供（`/agent-api/api/knowledge/upload|process|file`）；**文件行只来自
 * 文件级读口** `GET /agent-api/api/knowledge/files?knowledgeId=…`——库级列表行（名字是
 * 「库名」而不是文件名）不再拿来冒充文件，也不再从它上面读解析状态或删除钮。
 *
 * 如实的三条：
 *   1. 选文件立刻显示「正在上传：<文件名>」，上传与解析分两段报状态；
 *   2. 文件表与解析状态只认文件级读口的回答，上传成功也不乐观插行；读口里还没出现这个
 *      文件就直说「上游文件列表里还没出现这个文件」；
 *   3. 解析状态按上游数值码逐条翻译；status=3 时给删除钮，删除按**文件编号**（fileId）。
 * 库级列表仍需刷新时由 props `onReload` 负责；面板自己只重拉文件级列表。
 */
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";

import { NOT_LOGGED_IN_COPY } from "@/lib/csrf";
import { failureCopy } from "@/components/console/failureCopy";

import {
  KnowledgeWriteError,
  UPLOAD_TOO_LARGE_COPY,
  deleteKnowledgeFile,
  fetchKnowledgeFiles,
  parseStatusText,
  processKnowledgeFiles,
  uploadKnowledgeFile,
  type FileRow,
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

const DELETE_TITLE = "解析失败：删除是唯一回滚手段，没有批量删除";
/** 读口里还没有这个文件名：这是「还没出现」，不是「没有解析状态」。 */
const FILES_NOT_YET = "上游文件列表里还没出现这个文件";
/** 有这一行、但上游没给文件编号：没有可传给删除口的 id。 */
const NO_FILE_ID = "上游没给文件编号，无法删除";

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

/** 上传的文件在文件级列表里找对应的那一行：先按文件名，再按路径尾段；找不到就是不插行。 */
function matchFile(files: FileRow[], attempt: Attempt): FileRow | null {
  const tail = baseName(attempt.path);
  return (
    files.find((row) => row.fileName === attempt.name) ??
    (tail ? files.find((row) => row.fileName === tail) : undefined) ??
    null
  );
}

export function KnowledgeUploadPanel({
  spaceId,
  onReload,
}: {
  spaceId: string;
  /** 让页面重拉库级列表（上传/解析/删除之后都靠它，面板不本地改库级行）。 */
  onReload: () => void;
}): ReactNode {
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [files, setFiles] = useState<FileRow[]>([]);
  const [filesError, setFilesError] = useState<string | null>(null);

  const busy = attempt !== null && (attempt.stage === "uploading" || attempt.stage === "processing");

  const loadFiles = useCallback(async () => {
    try {
      const next = await fetchKnowledgeFiles(spaceId);
      setFiles(next);
      setFilesError(null);
    } catch (err) {
      // 读失败就把文件表清空并如实说原因：绝不拿空表冒充「没有文件」。
      setFiles([]);
      setFilesError(failureOf(err).copy);
    }
  }, [spaceId]);

  useEffect(() => {
    void loadFiles();
  }, [loadFiles]);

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
      // 文件已在上游落盘：文件级读口重拉一次，行和删除钮都以读口为准。
      void loadFiles();
      onReload();
      return;
    }

    setAttempt({ key, name: file.name, path: filePath, stage: "submitted" });
    void loadFiles();
    onReload();
  }

  function onChange(event: ChangeEvent<HTMLInputElement>) {
    if (busy) return;
    const file = event.currentTarget.files?.[0] ?? null;
    // 同一个文件再选一次也要触发 change：立刻清空 input 的值。
    event.currentTarget.value = "";
    if (file) void run(file);
  }

  async function remove(row: FileRow, deleteKey: string) {
    if (row.fileId === null) return;
    setDeleting(deleteKey);
    setNotice(null);
    try {
      await deleteKnowledgeFile(String(row.fileId), spaceId);
      // 只重拉读口：行什么时候消失由服务端这次回答决定，不本地删。
      void loadFiles();
      onReload();
    } catch (err) {
      setNotice({ stage: "delete", ...failureOf(err) });
    } finally {
      setDeleting(null);
    }
  }

  // 解析请求还在路上时不设行：只有「解析请求被拒」或已提交后才展示本次上传那一行。
  const visible =
    attempt && attempt.stage !== "uploading" && attempt.stage !== "processing" ? attempt : null;
  const matched = visible ? matchFile(files, visible) : null;
  // 解析失败（status 3）的文件都能删：不只限本次上传，历史失败文件也有回滚入口。
  // 上游没给 fileId 的行仍然列出来（如实说不能删），但绝不给一个会指错对象的按钮。
  const failedFiles = files.filter(
    (row) => row.parseStatus === 3 && row !== matched,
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
        <button
          type="button"
          className="knw5-drill"
          data-testid="kn-upload-refresh-files"
          onClick={() => void loadFiles()}
        >
          刷新解析状态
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
          上传后由知识服务解析；列表以文件级读口重拉的为准，进度不替代结果。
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

      {filesError ? (
        <p className="knw5-error" data-testid="kn-upload-files-error" role="alert">
          <b>读取文件列表失败</b>
          <span data-testid="kn-upload-files-error-copy">{filesError}</span>
        </p>
      ) : null}

      {visible ? (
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
                  <span data-testid={`kn-upload-status-${visible.key}`}>
                    {visible.stage === "process_failed"
                      ? "解析请求被拒"
                      : matched
                        ? parseStatusText(matched.parseStatus)
                        : FILES_NOT_YET}
                  </span>
                </td>
                <td data-label="操作">
                  {!matched ? (
                    <span className="knw5-sub">—</span>
                  ) : visible.stage === "process_failed" || matched.parseStatus === 3 ? (
                    matched.fileId === null ? (
                      <span className="knw5-sub" data-testid={`kn-upload-no-fileid-${visible.key}`}>
                        {NO_FILE_ID}
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="knw5-drill"
                        data-testid={`kn-upload-delete-${visible.key}`}
                        title={DELETE_TITLE}
                        disabled={deleting === `attempt-${visible.key}`}
                        onClick={() => void remove(matched, `attempt-${visible.key}`)}
                      >
                        {deleting === `attempt-${visible.key}` ? "正在删除…" : "删除该文件"}
                      </button>
                    )
                  ) : (
                    <span className="knw5-sub">—</span>
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : null}

      {files.length > 0 ? (
        <>
          <p className="knw5-sub" data-testid="kn-upload-files-title">
            上游文件列表（解析状态以这次读口回答为准）
          </p>
          <div className="knw5-scroll">
            <table className="knw5-table kn-upload-table" data-testid="kn-upload-files">
              <thead>
                <tr>
                  <th scope="col">文件名</th>
                  <th scope="col">解析状态</th>
                </tr>
              </thead>
              <tbody>
                {files.map((row, index) => (
                  <tr key={`${row.fileId ?? "no-id"}-${index}`} data-testid={`kn-upload-file-row-${index}`}>
                    <td data-label="文件名">{row.fileName ?? "—"}</td>
                    <td data-label="解析状态">
                      <span data-testid={`kn-upload-file-status-${index}`}>
                        {parseStatusText(row.parseStatus)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      {failedFiles.length > 0 ? (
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
                {failedFiles.map((row, index) => {
                  const deleteKey = `failed-${index}`;
                  return (
                    <tr key={`${row.fileId ?? "no-id"}-${index}`} data-testid={`kn-upload-failed-row-${index}`}>
                      <td data-label="文件名">{row.fileName ?? "—"}</td>
                      <td data-label="解析状态">
                        <span data-testid={`kn-upload-failed-status-${index}`}>
                          {parseStatusText(row.parseStatus)}
                        </span>
                      </td>
                      <td data-label="操作">
                        {row.fileId === null ? (
                          <span className="knw5-sub" data-testid={`kn-upload-failed-no-fileid-${index}`}>
                            {NO_FILE_ID}
                          </span>
                        ) : (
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
                        )}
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
