/**
 * 失败态话术的公共判定：一个状态键一句话术，站点不再各写一套。
 *
 * 唯一事实源是 `docs/_artifacts/failure-copy-inventory.md` §2「建议唯一话术」：
 * 已迁 `not_wired` / `bad_shape` / `timeout`（批一）与 `forbidden` / `detail_gone`
 * （批二），话术逐字取自该表；`read_failed` / `label` 仍是 TODO（批三），
 * 调用它们会显式抛错，生产站点暂用原文。
 *
 * 为什么要收在这里：同一句话在 141 个站点手搓，改一次要改 59 个文件；
 * 而且 `not_wired` / `bad_shape` 的站点大多挂着「重试」按钮——同一份回包重试
 * 不会有第二个结果，唯一真正可重试的是 `timeout`。`retryable` 就是这条判据。
 */

export type FailureKey =
  | "not_wired"
  | "bad_shape"
  | "timeout"
  | "read_failed"
  | "forbidden"
  | "detail_gone"
  | "label";

/** 各键点名要用的上下文：读口名 / 回包里缺的段名与字段名。 */
export interface FailureCopyContext {
  /** not_wired：哪个读口没有接入。 */
  port?: string;
  /** bad_shape：回包里缺的段名（或字段名）。 */
  segment?: string;
  /** bad_shape：因此读不到的字段。 */
  field?: string;
  /**
   * forbidden / detail_gone：句首那个主语（「这项数据」「这条记录」…）。
   * 省略时与盘点表原文逐字一致，给站点只在必要时换主语。
   */
  subject?: string;
}

export interface FailureCopy {
  /** 句子层：屏幕上那一句，不含工程语言（路由/状态码/上游代号）。 */
  headline: string;
  /** 可选的补充说明；没有就留 null。 */
  detail?: string | null;
  /** 站点是否必须给出请求编号（本批只做判定，不新增 rid 渲染）。 */
  needRequestId: boolean;
  /** 是否值得给「重试」：只有 timeout 为真。 */
  retryable: boolean;
}

/**
 * 按状态键取话术。`read_failed` / `label` 还是批三的事：未迁移的键显式抛错，
 * 免得有人顺手调用了还没定稿的键、把两套话术混进同一个页面。
 */
export function failureCopy(key: FailureKey, ctx: FailureCopyContext = {}): FailureCopy {
  switch (key) {
    case "not_wired":
      // 读口名 + 不报声明；重试无用，也不要请求编号。
      return {
        headline: `缺读口：${ctx.port ?? ""}没有接入，这一项不报。`,
        detail: null,
        needRequestId: false,
        retryable: false,
      };
    case "bad_shape":
      // 段名/字段名 + 请求编号；同一份回包重试无效。
      return {
        headline: `回包里没有${ctx.segment ?? ""}这一段，${ctx.field ?? ""}读不到。`,
        detail: null,
        needRequestId: true,
        retryable: false,
      };
    case "timeout":
      // 唯一真正可重试的键。
      return {
        headline: "控制台暂时没有回应，请稍后重试。",
        detail: null,
        needRequestId: true,
        retryable: true,
      };
    case "forbidden":
      // 403/404 合并句：反枚举，不分辨「还没接入」与「没权限」；重试 403 无用。
      return {
        headline: `${ctx.subject ?? "这项数据"}当前读不到：可能还没有接入，也可能当前账号没有查看权限。`,
        detail: null,
        needRequestId: true,
        retryable: false,
      };
    case "detail_gone":
      // 记录已不在或给不出可打开的标识：下一步是刷新列表，重试详情没有意义。
      return {
        headline: `${ctx.subject ?? "这条记录"}没有给出可打开的单据标识，详情读不到。请刷新列表后再试。`,
        detail: null,
        needRequestId: false,
        retryable: false,
      };
    // TODO(批三)：read_failed / label 尚未迁移，
    // 这些键的站点仍用原文；定稿前不要调用它们。
    case "read_failed":
    case "label":
      throw new Error(`failureCopy：${key} 还没迁移（批三），站点仍用原文`);
  }
}
