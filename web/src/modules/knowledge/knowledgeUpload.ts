/**
 * 知识库写口（上传 → 解析 → 删除）的薄封装。
 *
 * 为什么不在 `lib/api.ts` 里加：上传是 `multipart/form-data`（Content-Type 由浏览器
 * 带 boundary 写，手设会坏），删除的 200/404 平台返回不一定是 JSON；现有 `fetchJSON`
 * 成功一律 `res.json()`，`fetchJsonStrict` 只做 GET。这里按同一套会话约定（会话
 * token 头 + cookie + 同源）补三个函数，全局封装不动。
 *
 * 上游契约（BFF `apps/console/server.py` @ lane/console-task-actions）：
 *   POST   /agent-api/api/knowledge/upload/{knowledgeId}  multipart，唯一字段 `file`
 *          → 200 `{status_code, status_message, data:{file_path}}`
 *          → 413 `knowledge.upload_too_large`（BFF 200MB 上限，不转发上游）
 *   POST   /agent-api/api/knowledge/process  `{knowledgeId, fileList:[{filePath}]}`
 *   DELETE /agent-api/api/knowledge/file/{fileId}  200/404 透传
 * 写请求必须带 CSRF 双提交头（`lib/csrf`）；没有会话就不发请求。
 */
import { csrfWriteHeaders } from "@/lib/csrf";

const SESSION_HEADER = "X-Hermes-Session-Token";

/** 200MB 上限由 BFF 说了算；这句是 413 的逐字文案，不再加前缀。 */
export const UPLOAD_TOO_LARGE_COPY = "文件超过 200MB，没有上传。";

export type KnowledgeWriteKind = "login" | "too_large" | "network" | "upstream";

export class KnowledgeWriteError extends Error {
  readonly kind: KnowledgeWriteKind;
  readonly status: number;
  readonly requestId: string | null;
  readonly code: string | null;

  constructor(
    kind: KnowledgeWriteKind,
    message: string,
    opts: { status?: number; requestId?: string | null; code?: string | null } = {},
  ) {
    super(message);
    this.name = "KnowledgeWriteError";
    this.kind = kind;
    this.status = opts.status ?? 0;
    this.requestId = opts.requestId ?? null;
    this.code = opts.code ?? null;
  }
}

function recordOf(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function codeOf(body: unknown): string | null {
  const rec = recordOf(body);
  if (!rec) return null;
  if (typeof rec.code === "string" && rec.code.trim()) return rec.code.trim();
  const detail = recordOf(rec.detail);
  if (detail && typeof detail.code === "string" && detail.code.trim()) return detail.code.trim();
  return null;
}

/** 上传平台返回里的文件路径：只认 `data.file_path`（兼容 camel 形），取不到就是没成。 */
export function uploadedFilePath(body: unknown): string | null {
  const rec = recordOf(body);
  const data = rec ? recordOf(rec.data) : null;
  for (const value of [data?.file_path, data?.filePath]) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function bishengStatus(body: unknown): number | null {
  const rec = recordOf(body);
  if (!rec) return null;
  const raw = rec.status_code ?? rec.statusCode;
  return typeof raw === "number" && Number.isFinite(raw) ? raw : null;
}

interface WriteAnswer {
  status: number;
  requestId: string | null;
  text: string;
}

async function writeFetch(url: string, init: RequestInit): Promise<WriteAnswer> {
  const headers = new Headers(init.headers);
  const token = typeof window === "undefined" ? null : window.__HERMES_SESSION_TOKEN__;
  if (token) headers.set(SESSION_HEADER, token);

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers,
      credentials: "include",
      mode: "same-origin",
    });
  } catch {
    throw new KnowledgeWriteError("network", "知识服务当前不可达，请检查连接后重试。");
  }

  const requestId =
    response.headers.get("x-console-request-id") ?? response.headers.get("x-request-id");
  const text = await response.text().catch(() => "");

  if (response.status === 413) {
    throw new KnowledgeWriteError("too_large", UPLOAD_TOO_LARGE_COPY, {
      status: 413,
      requestId,
      code: codeOf(parseJson(text)),
    });
  }
  if (!response.ok) {
    throw new KnowledgeWriteError("upstream", `平台回 ${response.status}`, {
      status: response.status,
      requestId,
      code: codeOf(parseJson(text)),
    });
  }
  return { status: response.status, requestId, text };
}

function csrfOrThrow(): Record<string, string> {
  const csrf = csrfWriteHeaders();
  if (!csrf) throw new KnowledgeWriteError("login", "需要登录后才能提交。");
  return csrf;
}

/** 上传一个文件；成功返回上游给的 `file_path`（下一步解析要用它）。 */
export async function uploadKnowledgeFile(
  knowledgeId: string,
  file: File,
): Promise<{ filePath: string }> {
  const csrf = csrfOrThrow();
  const form = new FormData();
  // 唯一的表单字段名就是 `file`：BFF 与 Bisheng 都只读这一个键。
  form.append("file", file);
  const answer = await writeFetch(
    `/agent-api/api/knowledge/upload/${encodeURIComponent(knowledgeId)}`,
    { method: "POST", headers: csrf, body: form },
  );
  const body = parseJson(answer.text);
  const filePath = uploadedFilePath(body);
  const statusCode = bishengStatus(body);
  if (filePath === null || (statusCode !== null && statusCode !== 200)) {
    throw new KnowledgeWriteError("upstream", "上传平台返回没有可用的文件路径", {
      status: answer.status,
      requestId: answer.requestId,
      code: codeOf(body),
    });
  }
  return { filePath };
}

/** 让上游解析这批文件（仓库里只有这一个文件，所以 fileList 恒为一项）。 */
export async function processKnowledgeFiles(
  knowledgeId: string,
  fileList: Array<{ filePath: string }>,
): Promise<void> {
  const csrf = csrfOrThrow();
  await writeFetch("/agent-api/api/knowledge/process", {
    method: "POST",
    headers: { "content-type": "application/json", ...csrf },
    body: JSON.stringify({ knowledgeId, fileList }),
  });
}

/**
 * 文件级读口的一行：只描述**上游给的文件**，不冒充库行。
 * 四个字段都是「上游没给就是 null」——绝不 `?? ""`、绝不把缺失写成 0。
 */
export interface FileRow {
  fileId: number | null;
  fileName: string | null;
  parseStatus: number | null;
  updatedAt: string | null;
}

const FILES_BAD_SHAPE = "文件列表平台返回形状不符";

function intOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

function nonEmptyOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function fileRowOf(value: unknown, index: number): FileRow {
  const rec = recordOf(value);
  if (!rec) {
    throw new KnowledgeWriteError("upstream", `${FILES_BAD_SHAPE}：第 ${index + 1} 项不是对象`);
  }
  return {
    fileId: intOrNull(rec.fileId),
    fileName: nonEmptyOrNull(rec.fileName),
    parseStatus: intOrNull(rec.parseStatus),
    updatedAt: typeof rec.updatedAt === "string" ? rec.updatedAt : null,
  };
}

/**
 * 读某个知识库的文件级列表（BFF `GET /agent-api/api/knowledge/files`）。
 *
 * 只读：不发 CSRF 头、不带 Idempotency-Key；但仍沿用同一套会话约定
 * （会话 token 头 + cookie + 同源）。形状严格：`items` 不是数组、某项不是对象
 * 都是坏形 → 抛错；字段级只做「合法值或 null」，不猜、不填默认值。
 */
export async function fetchKnowledgeFiles(spaceId: string): Promise<FileRow[]> {
  const url = `/agent-api/api/knowledge/files?knowledgeId=${encodeURIComponent(spaceId)}`;
  const headers = new Headers({ accept: "application/json" });
  const token = typeof window === "undefined" ? null : window.__HERMES_SESSION_TOKEN__;
  if (token) headers.set(SESSION_HEADER, token);

  let response: Response;
  try {
    response = await fetch(url, {
      method: "GET",
      headers,
      credentials: "include",
      mode: "same-origin",
    });
  } catch {
    throw new KnowledgeWriteError("network", "知识服务当前不可达，请检查连接后重试。");
  }

  const requestId =
    response.headers.get("x-console-request-id") ?? response.headers.get("x-request-id");
  const text = await response.text().catch(() => "");
  const body = parseJson(text);

  if (!response.ok) {
    throw new KnowledgeWriteError("upstream", `平台回 ${response.status}`, {
      status: response.status,
      requestId,
      code: codeOf(body),
    });
  }

  const rec = recordOf(body);
  if (!rec || !Array.isArray(rec.items)) {
    throw new KnowledgeWriteError("upstream", `${FILES_BAD_SHAPE}：缺少 items 数组`, {
      status: response.status,
      requestId,
      code: codeOf(body),
    });
  }
  return rec.items.map((item, index) => fileRowOf(item, index));
}

/** 删单个文件。404（已不存在）算「已经没有这个文件」，由调用方当成可消失。 */
export async function deleteKnowledgeFile(
  fileId: string,
  spaceId = "",
): Promise<{ alreadyGone: boolean }> {
  const csrf = csrfOrThrow();
  // 知识库原生的删除口长在库里（/space/{id}/files/{fid}）：不带 spaceId 只会打到旧的
  // 库级删除口，对知识库文件恒 25008（权限投影未就绪），所以调用方必须把库标识带上。
  const q = spaceId ? `?spaceId=${encodeURIComponent(spaceId)}` : "";
  try {
    await writeFetch(`/agent-api/api/knowledge/file/${encodeURIComponent(fileId)}${q}`, {
      method: "DELETE",
      headers: csrf,
    });
    return { alreadyGone: false };
  } catch (err) {
    if (err instanceof KnowledgeWriteError && err.status === 404) return { alreadyGone: true };
    throw err;
  }
}

/**
 * 上游文件解析状态码 → 屏上一句话。数值码逐条照 BiSheng 语义写死；
 * 认不出的码**原样显示数字**并标「未识别的状态码」，不猜、不折成成功。
 * 状态缺失时写「列表未返回解析状态」——绝不能因为「没报错」就写「已入库」。
 */
export const PARSE_STATUS_COPY: Record<number, string> = {
  1: "处理中",
  2: "解析成功",
  3: "解析失败",
  4: "重建中",
  5: "排队",
  6: "超 24h 未解析",
  7: "内容违规",
};

export function parseStatusText(code: number | null): string {
  if (code === null) return "列表未返回解析状态";
  const known = PARSE_STATUS_COPY[code];
  return known ?? `${code} · 未识别的状态码`;
}

/** 库级写口（BFF `/api/knowledge/spaces`）：建库回新 id，改名/删库按 id 打。 */
function spaceIdOf(body: unknown): string | null {
  const rec = recordOf(body);
  const data = rec?.data;
  if (!data || typeof data !== "object") return null;
  const raw = (data as Record<string, unknown>).id;
  if (typeof raw === "number" && Number.isFinite(raw)) return String(raw);
  return typeof raw === "string" && raw.trim() !== "" ? raw.trim() : null;
}

export async function createKnowledgeSpace(
  name: string,
  description: string,
): Promise<{ spaceId: string | null }> {
  const csrf = csrfOrThrow();
  const answer = await writeFetch("/agent-api/api/knowledge/spaces", {
    method: "POST",
    headers: { ...csrf, "Content-Type": "application/json" },
    body: JSON.stringify({ name, description }),
  });
  return { spaceId: spaceIdOf(parseJson(answer.text)) };
}

export async function renameKnowledgeSpace(spaceId: string, name: string): Promise<void> {
  const csrf = csrfOrThrow();
  await writeFetch(`/agent-api/api/knowledge/spaces/${encodeURIComponent(spaceId)}`, {
    method: "PUT",
    headers: { ...csrf, "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
}

export async function deleteKnowledgeSpace(spaceId: string): Promise<{ alreadyGone: boolean }> {
  const csrf = csrfOrThrow();
  try {
    await writeFetch(`/agent-api/api/knowledge/spaces/${encodeURIComponent(spaceId)}`, {
      method: "DELETE",
      headers: csrf,
    });
    return { alreadyGone: false };
  } catch (err) {
    if (err instanceof KnowledgeWriteError && err.status === 404) return { alreadyGone: true };
    throw err;
  }
}
