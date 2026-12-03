/**
 * 定时任务写口 — 新建与暂停/启用都走 BFF 写门
 * （`POST /api/cron/jobs`、`POST /api/cron/jobs/{id}/pause|resume`）。
 *
 * 三门头一个都不能少：`x-console-write`（声明这是控制台写）、
 * `Idempotency-Key`（重复点击只落一次）、`X-Console-CSRF`（来自 csrfWriteHeaders）。
 * 写门的成功判据是回包里的 `verified`：暂停/启用之后又 GET 了一次任务，只有
 * `id` 对得上且 `enabled` 真翻成期望值才算生效；新建之后写门在**回源之前**先给
 * 清单拍一张 id 快照，写后只认「不在快照里」的新增行（name 不是唯一键，同名任务
 * 可以并存，按名字取行会把旧任务当成本次结果），并且 `verified.id` 必须是非空
 * 字符串。没有 verified 或 id 为空 ⇒ 不谎报成功。
 * 读口仍在 `cron.ts`；这里不提供「立即执行」，也不接受脚本/模型等运行期字段。
 */
import { fetchJSON } from "@/lib/api";
import { ApiError } from "@/lib/api-error";
import { csrfWriteHeaders } from "@/lib/csrf";

let writeSeq = 0;

export interface CronToggleVerified {
  id: string;
  enabled: boolean;
  state: string | null;
}

export type CronToggleResult =
  | { ok: true; verified: CronToggleVerified }
  | { ok: false; reason: "no_session" };

/** 写门回包没有 verified 时抛的错：带 502 与 console.write_unverified，页面据此说「未确认生效」。 */
function unverifiedWrite(url: string): ApiError {
  return new ApiError("write unverified", {
    status: 502,
    body: JSON.stringify({ code: "console.write_unverified" }),
    url,
  });
}

export async function setCronJobEnabled(jobId: string, enabled: boolean): Promise<CronToggleResult> {
  const csrf = csrfWriteHeaders();
  if (!csrf) return { ok: false, reason: "no_session" };
  writeSeq += 1;
  const action = enabled ? "resume" : "pause";
  const out = await fetchJSON<{
    ok: boolean;
    verified?: Record<string, unknown>;
    upstream?: Record<string, unknown> | null;
  }>(
    `/agent-api/api/cron/jobs/${encodeURIComponent(jobId)}/${action}`,
    {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "x-console-write": "1",
        "Idempotency-Key": `cron-toggle-${writeSeq}`,
        ...csrf,
      },
      body: "{}",
    },
    { skipProfileScope: true },
  );
  const verified = out?.verified;
  if (!verified || verified.id !== jobId || verified.enabled !== enabled) {
    throw unverifiedWrite(`/agent-api/api/cron/jobs/${jobId}/${action}`);
  }
  return {
    ok: true,
    verified: {
      id: jobId,
      enabled,
      state: typeof verified.state === "string" ? verified.state : null,
    },
  };
}

export interface CronCreateInput {
  name: string;
  schedule: string;
  prompt: string;
  /** 有限运行次数；留空=一直运行（上游 repeat 缺省语义）。 */
  repeat?: number;
}

export interface CronCreatedVerified {
  id: string | null;
  name: string;
  enabled: boolean;
}

export type CronCreateResult =
  | { ok: true; verified: CronCreatedVerified }
  | { ok: false; reason: "no_session" };

/**
 * 新建任务走写门 `POST /api/cron/jobs`。成功判据同样是 `verified`：服务端在
 * 建完之后又读了整张清单，只有清单里出现同名且 enabled 的行才算建成。
 * 建成的 job id 由回读行给出（上游回包不参与判定），可能为空——那就只报名字。
 */
export async function createCronJob(input: CronCreateInput): Promise<CronCreateResult> {
  const csrf = csrfWriteHeaders();
  if (!csrf) return { ok: false, reason: "no_session" };
  writeSeq += 1;
  const body: Record<string, unknown> = {
    name: input.name.trim(),
    schedule: input.schedule.trim(),
    prompt: input.prompt.trim(),
  };
  if (typeof input.repeat === "number" && Number.isFinite(input.repeat)) body.repeat = input.repeat;
  const out = await fetchJSON<{
    ok: boolean;
    verified?: Record<string, unknown>;
    upstream?: Record<string, unknown> | null;
  }>(
    "/agent-api/api/cron/jobs",
    {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "x-console-write": "1",
        "Idempotency-Key": `cron-create-${writeSeq}`,
        ...csrf,
      },
      body: JSON.stringify(body),
    },
    { skipProfileScope: true },
  );
  const verified = out?.verified;
  const name = typeof verified?.name === "string" ? verified.name : null;
  // id 必须是个真实字符串：新建后前端要靠它定位这一行（停/启用都按 id 打）。
  // 只验名字不验 id，会让「同名旧行」或「漏回 id」的响应被当成建成。
  const verifiedId = typeof verified?.id === "string" && verified.id
    ? verified.id
    : null;
  if (!verified || !name || !verifiedId || name.trim() !== body.name
    || verified.enabled !== true) {
    throw unverifiedWrite("/agent-api/api/cron/jobs");
  }
  return {
    ok: true,
    verified: {
      id: verifiedId,
      name,
      enabled: true,
    },
  };
}
