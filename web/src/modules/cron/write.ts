/**
 * 定时任务写口 — 暂停/启用走 BFF 写门 `POST /api/cron/jobs/{id}/pause|resume`。
 *
 * 三门头一个都不能少：`x-console-write`（声明这是控制台写）、
 * `Idempotency-Key`（重复点击只落一次）、`X-Console-CSRF`（来自 csrfWriteHeaders）。
 * 写门的成功判据是回包里的 `verified`：服务端在动作之后又 GET 了一次任务，
 * 只有 `id` 对得上且 `enabled` 真翻成期望值才算生效。没有 verified ⇒ 不谎报成功。
 * 读口仍在 `cron.ts`；这里只有 toggle，不提供「立即执行」。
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
