import { useEffect, useState } from "react";
import { Button } from "@nous-research/ui";
import { fetchJSON } from "@/lib/api";

/**
 * console-capabilities-gates 2.1 —— Provider 密钥表。
 *
 * 读口：`GET /api/config`（9122 → Hermes 仪表盘 54458），平台返回里的 `providers` 是本环境
 * 当前配置的 provider 映射。实测本环境为 `{}`（**已确认没有**：读取成功、确实一个都没配），
 * 所以空对象写「本环境没有配置任何 provider · 不是读取失败」，请求本身失败则写
 * 「读取失败 + 点名读口 + 原因」（读口真实在线，失败是瞬时/服务端，不能写成平台未提供）。
 *
 * 纪律（2.1 五条口径）：
 *   1. 空对象 = 已确认没有；读口失败 = 读取失败（不是平台未提供）。
 *   2. 末四位不许编：上游没给 maskedKey / last4 就写「上游不返回密钥尾号」，
 *      也不用 id 截断或 hash 冒充。密钥值本身永不上屏，连占位符都不给。
 *   3. 轮换 / 删除没有写口 ⇒ 按钮 disabled + aria-disabled + data-available="0"，
 *      title 写「上游无密钥写口」，按钮保持可见。
 *   4. 每行只写上游真字段（provider 名 / 是否已配置 / 是否当前默认 / 末四位 / 最近轮换），
 *      缺字段写「上游无此字段」。
 *   5. maskedKey 出现即显示尾号并撤掉「上游不返回密钥尾号」这句（有回归用例钉住）。
 */

const CONFIG_URL = "/api/config";
const NO_TAIL = "平台不返回密钥尾号";
const NO_FIELD = "平台无此字段";
const NO_WRITE = "平台未提供密钥写入口";

export interface ProviderRow {
  name: string;
  configured: string;
  isDefault: string;
  tail: string;
  /** 末四位是否来自上游（false 时 tail 是「上游不返回密钥尾号」） */
  hasTail: boolean;
  rotatedAt: string;
}

type Phase =
  | { kind: "loading" }
  | { kind: "ready"; rows: ProviderRow[] }
  | { kind: "failed"; reason: string };

const pick = (obj: Record<string, unknown>, names: string[]): { found: boolean; value: unknown } => {
  for (const name of names) {
    if (name in obj) return { found: true, value: obj[name] };
  }
  return { found: false, value: undefined };
};

const asText = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : null;

/** 上游若给的是已掩码的串，只取尾部四位上屏；原串只进 title，不整串铺开。 */
function tailOf(raw: string): string {
  const trimmed = raw.trim();
  const digitsTail = trimmed.match(/([0-9A-Za-z]{4})$/);
  return digitsTail ? digitsTail[1] : trimmed.slice(-4);
}

export function readProviderRows(config: unknown): ProviderRow[] | null {
  if (config === null || typeof config !== "object") return null;
  const root = config as Record<string, unknown>;
  if (!("providers" in root)) return null;
  const providers = root.providers;
  if (providers === null || typeof providers !== "object" || Array.isArray(providers)) return null;

  const rows: ProviderRow[] = [];
  for (const [name, raw] of Object.entries(providers as Record<string, unknown>)) {
    const info = raw !== null && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    const configuredRaw = pick(info, ["configured", "is_configured", "isConfigured"]);
    const defaultRaw = pick(info, ["default", "is_default", "isDefault", "current"]);
    const tailRaw = pick(info, ["last4", "last4Key", "key_last4", "maskedKey", "masked_key", "mask"]);
    const rotatedRaw = pick(info, ["lastRotatedAt", "last_rotated_at", "rotatedAt", "rotated_at", "lastRotated"]);

    const configured =
      !configuredRaw.found
        ? NO_FIELD
        : configuredRaw.value === true
          ? "已配置"
          : configuredRaw.value === false
            ? "未配置"
            : NO_FIELD;
    const isDefault =
      !defaultRaw.found
        ? NO_FIELD
        : defaultRaw.value === true
          ? "当前默认"
          : defaultRaw.value === false
            ? "否"
            : NO_FIELD;

    const tailText = tailRaw.found ? asText(tailRaw.value) : null;
    const hasTail = tailText !== null;
    const rotated = rotatedRaw.found ? asText(rotatedRaw.value) : null;

    rows.push({
      name,
      configured,
      isDefault,
      tail: hasTail ? `…${tailOf(tailText)}` : NO_TAIL,
      hasTail,
      rotatedAt: rotated ?? NO_FIELD,
    });
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

function WriteButton({ label, provider }: { label: string; provider: string }) {
  return (
    <Button
      size="sm"
      outlined
      disabled
      aria-disabled="true"
      data-available="0"
      data-testid={`set5-provkey-${label === "轮换" ? "rotate" : "remove"}-${provider}`}
      title={`${NO_WRITE}：这个按钮不会发出任何请求`}
    >
      {label}
    </Button>
  );
}

export function ProviderKeyTable() {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const body = await fetchJSON<unknown>(CONFIG_URL);
        if (!alive) return;
        const rows = readProviderRows(body);
        if (rows === null) {
          setPhase({ kind: "failed", reason: "配置数据源的平台返回里没有可识别的 provider 表" });
          return;
        }
        setPhase({ kind: "ready", rows });
      } catch (cause) {
        if (!alive) return;
        const reason = cause instanceof Error && cause.message ? cause.message : "配置数据源这次没有答上来";
        setPhase({ kind: "failed", reason });
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const rows = phase.kind === "ready" ? phase.rows : [];

  return (
    <div className="set5-provkeys" data-testid="set5-provkeys" data-phase={phase.kind}>
      <div className="set5-provkeys-head">
        <h3 className="set5-provkeys-title" data-testid="set5-provkeys-title">
          Provider 密钥
        </h3>
        <span className="set5-micro" data-testid="set5-provkeys-source">
          来源：/api/config 的 providers
        </span>
      </div>

      {phase.kind === "loading" ? (
        <p className="set5-micro" data-testid="set5-provkeys-loading">
          正在读取配置…
        </p>
      ) : null}

      {phase.kind === "failed" ? (
        <p className="set5-provkeys-note" data-testid="set5-provkeys-failed">
          读取失败：配置数据源 /api/config 这次没读到（{phase.reason}）。这不是「没有配置任何 provider」，也不是「平台未提供」。
        </p>
      ) : null}

      {phase.kind === "ready" ? (
        <>
          {phase.rows.length === 0 ? (
            <p className="set5-provkeys-note" data-testid="set5-provkeys-zero">
              本环境没有配置任何 provider。这是读取成功的已确认没有，不是读取失败。
            </p>
          ) : null}
          <div className="set5-provkeys-scroll" data-testid="set5-provkeys-scroll" tabIndex={0}>
            <table className="set5-provkeys-table" data-testid="set5-provkeys-table">
              <thead>
                <tr>
                  <th scope="col">供应商</th>
                  <th scope="col">已配置</th>
                  <th scope="col">当前默认</th>
                  <th scope="col">末四位</th>
                  <th scope="col">轮换</th>
                  <th scope="col">操作</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr data-testid="set5-provkeys-row-empty">
                    <td colSpan={6} className="set5-micro">
                      没有可列的供应商行（已确认没有）。
                    </td>
                  </tr>
                ) : (
                  rows.map((row) => (
                    <tr key={row.name} data-testid={`set5-provkeys-row-${row.name}`}>
                      <td data-testid={`set5-provkeys-name-${row.name}`} className="set5-provkeys-name">
                        {row.name}
                      </td>
                      <td data-testid={`set5-provkeys-configured-${row.name}`}>{row.configured}</td>
                      <td data-testid={`set5-provkeys-default-${row.name}`}>{row.isDefault}</td>
                      <td data-testid={`set5-provkeys-last4-${row.name}`} className="set5-provkeys-mono">
                        {row.tail}
                      </td>
                      <td data-testid={`set5-provkeys-rotated-${row.name}`}>{row.rotatedAt}</td>
                      <td className="set5-provkeys-ops">
                        <WriteButton label="轮换" provider={row.name} />
                        <WriteButton label="删除" provider={row.name} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <p className="set5-provkeys-foot set5-micro" data-testid="set5-provkeys-foot">
            密钥值本身不上屏（也不给占位符）：平台只写不读。轮换与删除没有写操作，按钮保持可见但点不动。
          </p>
        </>
      ) : null}
    </div>
  );
}
