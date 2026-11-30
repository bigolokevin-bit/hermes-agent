/**
 * console-capabilities-gates 1.1 —— 「异常」视图的纯派生层。
 *
 * 上游没有「异常分类（策略拒绝 / 告警）」字段（勘查见
 * openspec/changes/console-capabilities-gates/evidence-survey.md），审计事件只有
 * `outcome ∈ {success, denied, failure}` 与 `decision`。所以这里只做 outcome 派生，
 * 不造分类，也不把缺字段说成成功或失败：
 *
 *   分母 = 本次读取到的事件里 outcome 属于三者之一的行数
 *   分子 = outcome ∈ {denied, failure}
 *   缺 outcome / outcome 取其它值（如 unknown）→ 不进分母，单独计数并在界面注明。
 */

export const ANOMALY_LIMIT = 200;
export const ANOMALY_OUTCOMES = ["success", "denied", "failure"] as const;
export type AnomalyOutcome = (typeof ANOMALY_OUTCOMES)[number];

export interface AnomalyRow {
  /** 事件编号；回包没给就是 null，界面写「未标注」而不是编一个。 */
  id: string | null;
  /** 发生时刻；回包只给 recordedAt 时用它并在行内标注是记录时刻。 */
  at: string | null;
  /** 员工维度只认 resource.type === "employee" 的行；其它资源不猜员工。 */
  employee: string | null;
  action: string | null;
  outcome: AnomalyOutcome;
  /** 原因：先取 error.code，再取 decision；两者都没有就是 null。 */
  reason: string | null;
}

/**
 * 可能承载「异常分类」的字段名。上游当前一个都没有（勘查：事件只有
 * outcome/decision/error.code），这里保留一张名单，是为了让声明**跟着事实走**：
 * 哪天回包里出现其中任何一个，视图就不再声称「没有分类能力」。
 */
export const CLASSIFICATION_FIELDS = ["category", "severity", "anomalyCategory", "anomaly_category", "riskLevel", "risk_level"] as const;

export interface AnomalyParsed {
  /** 回包里 events 数组的长度（读到的原始条数）。 */
  read: number;
  /** outcome 属于三者之一的行。 */
  rows: AnomalyRow[];
  /** outcome 为空（缺字段）的行数。 */
  emptyOutcome: number;
  /** outcome 有值但不属于三者之一的行数（如 unknown）。 */
  otherOutcome: number;
  /** 那些“其它取值”的原样值，去重后给界面点名，不猜测含义。 */
  otherValues: string[];
  /** 回包里出现过的事件顶层字段名（去重、按首次出现顺序），用于把「没有分类字段」写成可核对的事实。 */
  eventFields: string[];
  /** 回包里真实出现的分类字段名（键存在即算，哪怕取值为空/null）；为空表示上游没有这个字段。 */
  classificationFields: string[];
}

export interface AnomalyStats {
  read: number;
  /** 分母：本次读取到的、有可识别 outcome 的调用数。 */
  inDenominator: number;
  denied: number;
  failure: number;
  /** 分子：denied + failure。 */
  anomalies: number;
  /** 不在分母里的条数（缺字段或其它取值），界面必须点名。 */
  skipped: number;
  emptyOutcome: number;
  otherOutcome: number;
  otherValues: string[];
  /** 异常占比；分母为 0 时是 null（界面写「—」，不写 0%）。 */
  rate: number | null;
}

function str(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed === "" ? null : trimmed;
  }
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return null;
}

function obj(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function known(outcome: string): outcome is AnomalyOutcome {
  return (ANOMALY_OUTCOMES as readonly string[]).includes(outcome);
}

/**
 * 回包 → 可派生行。形状不认（没有 events 数组）返回 null：那是「读不懂这份回答」，
 * 不是「零条异常」。
 */
export function anomalyParsedOf(body: unknown): AnomalyParsed | null {
  const root = obj(body);
  if (root === null || !Array.isArray(root.events)) return null;
  const raw = root.events as unknown[];
  const rows: AnomalyRow[] = [];
  let emptyOutcome = 0;
  let otherOutcome = 0;
  const otherValues: string[] = [];
  const eventFields: string[] = [];
  const classificationFields: string[] = [];
  for (const item of raw) {
    const event = obj(item);
    if (event === null) {
      // 数组里不是对象 ⇒ 这一条读不出 outcome，按「未计入」处理，不当作成功。
      emptyOutcome += 1;
      continue;
    }
    // 字段存在性：键在即算「上游有这个字段」，取值空/null 属「这次为空」，
    // 两者不能混成同一句话（1.3 口径 2）。
    for (const key of Object.keys(event)) {
      if (!eventFields.includes(key)) eventFields.push(key);
      if ((CLASSIFICATION_FIELDS as readonly string[]).includes(key) && !classificationFields.includes(key)) {
        classificationFields.push(key);
      }
    }
    const outcomeRaw = str(event.outcome) ?? "";
    if (outcomeRaw === "") {
      emptyOutcome += 1;
      continue;
    }
    const outcome = outcomeRaw.toLowerCase();
    if (!known(outcome)) {
      otherOutcome += 1;
      if (!otherValues.includes(outcomeRaw)) otherValues.push(outcomeRaw);
      continue;
    }
    const resource = obj(event.resource);
    const error = obj(event.error);
    const resourceType = resource === null ? null : str(resource.type);
    rows.push({
      id: str(event.eventId),
      at: str(event.occurredAt) ?? str(event.recordedAt),
      employee: resourceType === "employee" && resource !== null ? str(resource.id) : null,
      action: str(event.action),
      outcome,
      reason: (error === null ? null : str(error.code)) ?? str(event.decision),
    });
  }
  return { read: raw.length, rows, emptyOutcome, otherOutcome, otherValues, eventFields, classificationFields };
}

export function anomalyStatsOf(parsed: AnomalyParsed): AnomalyStats {
  const denied = parsed.rows.filter((row) => row.outcome === "denied").length;
  const failure = parsed.rows.filter((row) => row.outcome === "failure").length;
  const inDenominator = parsed.rows.length;
  const anomalies = denied + failure;
  return {
    read: parsed.read,
    inDenominator,
    denied,
    failure,
    anomalies,
    skipped: parsed.emptyOutcome + parsed.otherOutcome,
    emptyOutcome: parsed.emptyOutcome,
    otherOutcome: parsed.otherOutcome,
    otherValues: parsed.otherValues,
    rate: inDenominator === 0 ? null : anomalies / inDenominator,
  };
}

/** 异常清单：只列 denied / failure，按时刻倒序（时刻缺失的排最后，原序保留）。 */
export function anomalyRowsOf(parsed: AnomalyParsed): AnomalyRow[] {
  const rows = parsed.rows.filter((row) => row.outcome === "denied" || row.outcome === "failure");
  return rows
    .map((row, index) => ({ row, index, ms: row.at === null ? Number.NaN : new Date(row.at).getTime() }))
    .sort((a, b) => {
      const aOk = Number.isFinite(a.ms);
      const bOk = Number.isFinite(b.ms);
      if (aOk && bOk) return b.ms - a.ms || a.index - b.index;
      if (aOk) return -1;
      if (bOk) return 1;
      return a.index - b.index;
    })
    .map((item) => item.row);
}

export function anomalyUrl(from: string, to: string, limit = ANOMALY_LIMIT): string {
  const query = new URLSearchParams({ from, to, limit: String(limit) });
  return `/agent-api/api/audit?${query.toString()}`;
}
