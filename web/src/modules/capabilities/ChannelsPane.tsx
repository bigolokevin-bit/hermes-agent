// 能力与接入 · 平台接入（骨架 #/capabilities?tab=channels）
//
// 骨架 7 块 + 瓷片区：说明条 / 平台凭据 / 平台状态(瓷片) / 凭证明细 / 可接入的渠道 /
// 发送门 / 熔断 / 最近拦截明细。
//
// 读口真相（2026-11-24 实测，2026-12-04 复核）：两个真读口 —— 网关运行摘要（平台名、
// 连接状态、状态更新时刻、网关级当日计数）与渠道目录（平台清单 + `enabled`/`configured`
// + 每个环境变量只回 `is_set`，不回明文）。模式、限流、逐平台消息数与调用时刻、
// 发送门计数、熔断状态、拦截台账仍平台未提供。
// 规则：整列/整行无读口就不画，缺失只在卡底「数据可用性」声明一次，正文只留「—」；
// 一行真读数都没有的表保留骨架表头 + 一行声明，不把整表抹掉。
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { ConsoleCard } from "@/components/console/ConsoleCard";
import { Pill } from "@/components/console/Pill";
import { GapRow } from "@/components/console/CardFoot";
import { CardTitle, GapBody, PaneHead } from "./PaneBits";
import { GateGapNote, GateRows, gateGaps } from "./ChannelGates";
import { DASH, beijingMinute, count, recordOf, textOf, usePort } from "./paneApi";

type Platform = {
  key: string;
  name: string;
  connected: boolean | null;
  /** 服务端 `state` 原文（证据字段，不翻译、不猜）。 */
  stateRaw: string | null;
};
type Gateway = {
  platforms: Platform[];
  updatedAt: string | null;
  /** gateway 段原文：发送门 / 熔断 / 拦截台账三块的声明按字段存在性判定，见 ChannelGates.tsx。 */
  raw: Record<string, unknown>;
};

/** 渠道目录条目（`/api/messaging/platforms` 的 `platforms[]`）。 */
export type CatalogCredential = {
  /** 人话名称（服务端 `prompt`，缺则退回 `description`）；环境变量名不上屏。 */
  name: string;
  required: boolean;
  /** 服务端只回是否已设置，不回明文；字段缺失时 null。 */
  isSet: boolean | null;
};

export type CatalogRow = {
  id: string;
  name: string;
  /** 服务端 `state` 原文；缺则 null。 */
  stateRaw: string | null;
  description: string | null;
  /** 服务端 `enabled` / `configured`；缺或非布尔时 null（不猜）。旧夹具可省略。 */
  enabled?: boolean | null;
  configured?: boolean | null;
  credentials?: CatalogCredential[];
};

function boolOf(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function credentialsOf(row: Record<string, unknown> | null): CatalogCredential[] {
  const raw = row?.env_vars;
  if (!Array.isArray(raw)) return [];
  const out: CatalogCredential[] = [];
  for (const item of raw) {
    const entry = recordOf(item);
    if (!entry) continue;
    const name = textOf(entry.prompt) ?? textOf(entry.description);
    if (!name) continue;
    out.push({
      name,
      required: entry.required === true,
      isSet: boolOf(entry.is_set),
    });
  }
  return out;
}

/** 认识的目录状态值；不在集合里的原样进「未识别」单列，不归到任何一边。 */
const KNOWN_STATES = new Set([
  "connected",
  "disconnected",
  "disabled",
  "error",
  "needs_auth",
  "not_configured",
  "unconfigured",
  "pending",
  "stopped",
  "idle",
]);

export function parseCatalog(body: unknown): CatalogRow[] | null {
  const root = recordOf(body);
  const raw = root.platforms;
  if (!Array.isArray(raw)) return null;
  return raw.map((item) => {
    const row = recordOf(item);
    const id = textOf(row.id) ?? textOf(row.platform) ?? "";
    return {
      id: id.toLowerCase(),
      name: textOf(row.name) ?? textOf(row.label) ?? (id || "未命名平台"),
      stateRaw: textOf(row.state),
      description: textOf(row.description),
      enabled: boolOf(row.enabled),
      configured: boolOf(row.configured),
      credentials: credentialsOf(row),
    };
  });
}

export type PlatformSplit = {
  /** 已连接：以网关连接明细为准（state === connected）。 */
  connected: Platform[];
  /** 可接入：目录里未出现在连接明细中的项。 */
  connectable: CatalogRow[];
  /** 目录回了状态值但不在已知集合里：单列，不归边。 */
  unknownState: CatalogRow[];
  /** 明细有、目录没有（目录未收录）：仍算已连接，但要标注目录缺口。 */
  gatewayOnly: Platform[];
  /** 目录说 connected、明细未上报连接：以明细为准记可接入，但要把冲突说出来。 */
  catalogConnectedOnly: CatalogRow[];
};

/**
 * 两个清单做集合互斥（3.1）：以**连接明细**（网关运行摘要）扣除**目录**
 * （渠道目录）。目录说 connected 但连接明细没报的，以连接明细为准记可接入，
 * 并带上「目录与明细不一致」的说明，不静默当成已连接。
 */
export function splitPlatforms(gateway: Platform[], catalog: CatalogRow[]): PlatformSplit {
  const connectedKeys = new Set(gateway.filter((row) => row.connected === true).map((row) => row.key.toLowerCase()));
  const connectable: CatalogRow[] = [];
  const unknownState: CatalogRow[] = [];
  for (const row of catalog) {
    if (connectedKeys.has(row.id)) continue;
    const state = (row.stateRaw ?? "").toLowerCase();
    if (state !== "" && !KNOWN_STATES.has(state)) {
      unknownState.push(row);
      continue;
    }
    connectable.push(row);
  }
  const connectedRows = gateway.filter((row) => row.connected === true);
  const catalogIds = new Set(catalog.map((row) => row.id));
  const gatewayOnly = connectedRows.filter((row) => !catalogIds.has(row.key.toLowerCase()));
  const catalogConnectedOnly = catalog.filter(
    (row) => (row.stateRaw ?? "").toLowerCase() === "connected" && !connectedKeys.has(row.id),
  );
  return { connected: connectedRows, connectable, unknownState, gatewayOnly, catalogConnectedOnly };
}

/** 必需凭据的已设置/缺失统计；状态未知的项单列，不并进「未设置」。 */
export type CredentialSummary = {
  requiredTotal: number;
  requiredSet: number;
  unknown: number;
  missing: string[];
};

export function credentialSummary(row: CatalogRow): CredentialSummary {
  const required = (row.credentials ?? []).filter((item) => item.required);
  const missing = required.filter((item) => item.isSet === false).map((item) => item.name);
  return {
    requiredTotal: required.length,
    requiredSet: required.filter((item) => item.isSet === true).length,
    unknown: required.filter((item) => item.isSet === null).length,
    missing,
  };
}

export function credentialsCell(row: CatalogRow): string {
  const summary = credentialSummary(row);
  if (summary.requiredTotal === 0) return "无必需凭据";
  const base = `${summary.requiredSet}/${summary.requiredTotal} 已设置`;
  if (summary.unknown > 0) return `${base} · ${summary.unknown} 项状态未知`;
  if (summary.missing.length > 0) return `${base} · 缺 ${summary.missing.join("、")}`;
  return base;
}

const PLATFORM_LABEL: Record<string, string> = {
  api_server: "API 服务",
  feishu: "飞书",
  lark: "飞书",
  telegram: "Telegram",
  slack: "Slack",
  whatsapp: "WhatsApp",
  discord: "Discord",
  email: "Email",
  matrix: "Matrix",
  dingtalk: "钉钉",
  teams: "Microsoft Teams",
};

function parseGateway(body: unknown): Gateway | null {
  const root = recordOf(body);
  const gateway = recordOf(root.gateway);
  const platforms = recordOf(gateway.platforms);
  if (platforms === null || Object.keys(platforms).length === 0) {
    // 网关没有报平台也算读到了：平台清单为空是已确认没有，不是解析失败。
    if (body === null) return null;
    return { platforms: [], updatedAt: textOf(gateway.updated_at), raw: gateway };
  }
  const rows = Object.entries(platforms).map(([key, value]) => {
    const entry = recordOf(value);
    const state = (textOf(entry.state) ?? "").toLowerCase();
    return {
      key,
      name: PLATFORM_LABEL[key.toLowerCase()] ?? key,
      connected: state === "connected" || state === "ok" || state === "running" ? true : state ? false : null,
      // 证据字段：服务端报的状态原文原样保留，页面上与连接时刻一起出。
      stateRaw: textOf(entry.state),
    };
  });
  return { platforms: rows, updatedAt: textOf(gateway.updated_at), raw: gateway };
}

function emptyGateway(data: Gateway): boolean {
  return data.platforms.length === 0;
}

export function CapChannelsPane() {
  const gateway = usePort("/api/hermes-summary", parseGateway, emptyGateway, "网关运行摘要");
  const catalogPort = usePort(
    "/api/messaging/platforms",
    parseCatalog,
    (rows) => rows.length === 0,
    "渠道目录",
  );
  const data = gateway.read.k === "ready" ? gateway.read.data : null;
  const grounded = gateway.read.k === "ready" || gateway.read.k === "empty";
  const platforms = data?.platforms ?? [];
  // 3.3：三块（发送门 / 熔断 / 拦截台账）都没有独立读口，只在网关摘要里找候选段；
  // 读失败时把原因带进声明，不写恒为 0 的计数。
  const gatewayFailure =
    gateway.read.k === "missing" || gateway.read.k === "error" ? gateway.read.note : null;
  const gates = gateGaps(data?.raw ?? null, gatewayFailure);
  const connected = grounded ? platforms.filter((p) => p.connected === true).length : null;
  const updated = beijingMinute(data?.updatedAt ?? null);
  const catalogReady = catalogPort.read.k === "ready" || catalogPort.read.k === "empty";
  // 3.2：目录这份平台返回没有采集时刻字段，所以记「读取于」= 本次请求完成的本地时刻，
  // 与明细的「采集时刻」分开写，不把两者混成一个时间。
  const [catalogAt, setCatalogAt] = useState<string | null>(null);
  useEffect(() => {
    if (catalogReady) setCatalogAt(new Date().toISOString());
  }, [catalogReady]);
  const catalogRows = catalogPort.read.k === "ready" ? catalogPort.read.data : [];
  const enabledCatalog = catalogRows.filter((row) => row.enabled === true);
  // 集合互斥只在两份清单都读到后成立：缺一边就只出有证据的那一边，另一半写明读不到。
  const split = catalogReady && grounded ? splitPlatforms(platforms, catalogRows) : null;

  return (
    <div className="cap-pane" data-testid="cap-channels">
      <PaneHead
        showNative={false}
        sub="网关级凭证与运行状态 · 员工侧绑定在「员工配置 · 通信与身份」"
        readout={
          grounded
            ? `平台 ${count(platforms.length)} · 已连接 ${count(connected)}`
            : `平台 ${DASH} · 已连接 ${DASH}`
        }
        readoutTitle="网关运行摘要里的平台连接读数"
      />

      {/* 1 说明条 */}
      <ConsoleCard>
        <div className="cap-inline">
          <span className="cap-note">渠道绑定在员工配置中维护，这里只管平台凭证与运行状态。</span>
          <span className="cap-grow" />
          <Link className="cap-link" to="/employees">
            去员工列表 →
          </Link>
        </div>
      </ConsoleCard>

      {/* 2 平台凭据（网关级）：目录回 enabled/configured 与每个变量的 is_set；
          只显示「是否已设置」，明文永不经过本页。未启用平台不在这里点名。 */}
      <ConsoleCard
        label={<CardTitle title="平台凭据" />}
        action={<span className="cap-action">网关级 · 员工侧不持有</span>}
        availability={[
          { label: "凭据明文", reason: "页面只回是否已设置，不返回任何明文" },
          { label: "限流" },
        ]}
        note="启用状态与「是否已设置」来自渠道目录；密钥值不会经过本页"
      >
        {catalogReady && enabledCatalog.length > 0 ? (
          <div data-testid="cap-credential-rows">
            {enabledCatalog.map((row) => {
              return (
                <div className="cap-inline" key={row.id} data-testid={`cap-credential-${row.id}`}>
                  <span className="cap-tile-name">{row.name}</span>
                  <Pill tone={row.configured === true ? "ok" : row.configured === false ? "warn" : "mut"}>
                    {row.configured === true ? "已配置" : row.configured === false ? "未配置" : "配置状态未知"}
                  </Pill>
                  <span className="cap-grow" />
                  <span className="cap-mono cap-mut">{credentialsCell(row)}</span>
                </div>
              );
            })}
            <p className="cap-para cap-mut" data-testid="cap-credential-others">
              {catalogRows.length > enabledCatalog.length
                ? `另有 ${catalogRows.length - enabledCatalog.length} 个未启用的平台不在这里点名；启用后才会校验其必需凭据。`
                : "目录里的平台都已启用。"}
            </p>
          </div>
        ) : catalogReady ? (
          <p className="cap-para" data-testid="cap-credential-empty">
            目录没有已启用的平台（已确认没有）：启用平台后这里会列出已设置与缺失的凭据。
          </p>
        ) : (
          <p className="cap-para">
            <GapBody
              read={catalogPort.read}
              loading="正在读取渠道目录…"
              zero="渠道目录回了空清单（已确认没有）"
              onRetry={catalogPort.reload}
              retrying={catalogPort.retrying}
            />
          </p>
        )}
      </ConsoleCard>

      {/* 3 已连接平台（来源：网关运行摘要 `gateway.platforms`）。
          每张瓷片必须带三件证据：平台名 / 服务端 state 原文 / 采集时刻；
          缺哪件就写「服务端未提供 X」，不拿一个绿点代替读数。 */}
      <div className="cap-tiles" data-testid="cap-channel-tiles">
        {platforms.map((platform) => (
          <div className="cap-tile" key={platform.key} data-testid="cap-channel-row">
            <div className="cap-tile-head">
              <span className="cap-tile-name">{platform.name}</span>
              {platform.connected === true ? (
                <Pill tone="ok">已连接</Pill>
              ) : platform.connected === false ? (
                <Pill tone="warn">未连接</Pill>
              ) : (
                <Pill tone="mut">状态未知</Pill>
              )}
            </div>
            <div className="cap-inline" data-testid={`cap-channel-state-${platform.key}`}>
              <span className="cap-note">服务端状态</span>
              <span className="cap-grow" />
              <span
                className="cap-mono cap-mut"
                title={platform.stateRaw ? undefined : "服务端没有给出状态值。"}
              >
                {platform.stateRaw ?? "—"}
              </span>
            </div>
            {split?.gatewayOnly.some((row) => row.key.toLowerCase() === platform.key.toLowerCase()) ? (
              <div className="cap-inline" data-testid={`cap-channel-notincatalog-${platform.key}`}>
                <span className="cap-note">目录未收录</span>
                <span className="cap-grow" />
                <span className="cap-mono cap-mut">渠道目录里没有这个平台</span>
              </div>
            ) : null}
            <div className="cap-inline" data-testid={`cap-channel-at-${platform.key}`}>
              <span className="cap-note">采集时刻</span>
              <span className="cap-grow" />
              <span className="cap-mono cap-mut">{updated}</span>
            </div>
          </div>
        ))}
        {platforms.length === 0 ? (
          <div className="cap-tile">
            <div className="cap-tile-head">
              <span className="cap-tile-name">平台</span>
            </div>
            <p className="cap-para">
              <GapBody
                read={gateway.read}
                loading="正在读取网关运行摘要…"
                zero="网关没有报出任何平台（已确认没有）"
                onRetry={gateway.reload}
                retrying={gateway.retrying}
              />
            </p>
          </div>
        ) : null}
      </div>

      {/* 4 凭证明细：平台与「是否已设置」有读口；模式/限流/最近调用/操作仍无读口，
          保留骨架表头，缺列在卡底点名。 */}
      <ConsoleCard
        label={<CardTitle title="凭证明细" />}
        action={
          <span className="cap-action">
            {grounded ? `${count(connected)} / ${count(platforms.length)} 已连接` : "已连接读数无"}
          </span>
        }
        flush
        availability={
          catalogReady
            ? [
                { label: "列「模式」" },
                { label: "列「限流 / 分钟」" },
                { label: "列「最近调用」", reason: "网关只报全局当日计数，不按平台拆消息数与回调时刻" },
                { label: "列「操作」", reason: "轮换与验证暂不能操作" },
              ]
            : [
                { label: "列「凭证」", reason: "渠道目录未读到，无法判断凭据是否已设置" },
                { label: "列「模式」" },
                { label: "列「限流 / 分钟」" },
                { label: "列「最近调用」", reason: "网关只报全局当日计数，不按平台拆消息数与回调时刻" },
                { label: "列「操作」", reason: "轮换与验证暂不能操作" },
              ]
        }
        note="凭据只显示是否已设置（不含明文）；模式与调用时刻来自网关，本控制台没有逐平台读数"
      >
        <div className="cap-tw">
          <table className="cap-t">
            <thead>
              <tr>
                <th>平台</th>
                <th>凭证</th>
                <th>模式</th>
                <th className="cap-num cap-sm-hide">限流 / 分钟</th>
                <th>最近调用</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {catalogReady && enabledCatalog.length > 0 ? (
                enabledCatalog.map((row) => (
                  <tr key={row.id} data-testid={`cap-credential-row-${row.id}`}>
                    <td>{row.name}</td>
                    <td>{credentialsCell(row)}</td>
                    <td className="cap-num">—</td>
                    <td className="cap-num cap-sm-hide">—</td>
                    <td className="cap-num">—</td>
                    <td className="cap-num">—</td>
                  </tr>
                ))
              ) : (
                <GapRow colSpan={6}>
                  {grounded ? (
                    catalogReady ? (
                      "目录没有已启用的平台（已确认没有），本表没有可填真读数的行。"
                    ) : (
                      <GapBody
                        read={catalogPort.read}
                        loading="正在读取渠道目录…"
                        zero="渠道目录回了空清单（已确认没有）"
                        onRetry={catalogPort.reload}
                        retrying={catalogPort.retrying}
                      />
                    )
                  ) : (
                    <GapBody
                      read={gateway.read}
                      loading="正在读取网关运行摘要…"
                      zero="网关没有报出任何平台（已确认没有）"
                      onRetry={gateway.reload}
                      retrying={gateway.retrying}
                    />
                  )}
                </GapRow>
              )}
            </tbody>
          </table>
        </div>
      </ConsoleCard>

      {/* 5 可接入的渠道 */}
      <ConsoleCard
        label={<CardTitle title="可接入的渠道" />}
        action={
          split
            ? <span className="cap-action" data-testid="cap-channel-connectable-count">{`${count(split.connectable.length)} 个可接入`}</span>
            : <span className="cap-action">读数无</span>
        }
        availability={[{ label: "准入条件", reason: "平台未提供可开通平台的开通条件；这里只列目录状态" }]}
      >
        <p className="cap-para cap-mut">
          来源：渠道目录（平台清单与目录状态）。连接明细来自网关运行摘要，两份已做集合互斥：
          已连接的平台只出现在上面，不在这里重复。
        </p>
        {split === null ? null : (
          <div data-testid="cap-channel-source" data-authority="gateway" data-conflicts={split.catalogConnectedOnly.length} data-gateway-only={split.gatewayOnly.length}>
            <p className="cap-para cap-mut" data-testid="cap-channel-source-authority">
              两份读数冲突时以连接明细为准：连接明细是网关实际运行状态，目录只表示「这个平台存在、理论上可配」。
            </p>
            <div className="cap-inline" data-testid="cap-channel-source-gateway-at">
              <span className="cap-note">明细采集时刻</span>
              <span className="cap-grow" />
              <span className="cap-mono cap-mut">{data?.updatedAt ? updated : "服务端未提供采集时刻"}</span>
            </div>
            <div className="cap-inline" data-testid="cap-channel-source-catalog-at">
              <span className="cap-note">目录本次客户端读取于</span>
              <span className="cap-grow" />
              <span className="cap-mono cap-mut">
                {catalogAt ? beijingMinute(catalogAt) : "读取时刻未记录"}
                <span className="cap-mut">（读取时刻，不是服务端生成时刻）</span>
              </span>
            </div>
            {split.catalogConnectedOnly.length === 0 ? null : (
              <div data-testid="cap-channel-conflicts">
                {split.catalogConnectedOnly.map((row) => (
                  <p className="cap-para" key={row.id} data-testid={`cap-channel-conflict-${row.id}`}>
                    目录说 connected，明细未上报连接：以明细为准记「可接入，尚未连接」，请到网关侧确认。
                  </p>
                ))}
              </div>
            )}
          </div>
        )}
        {split === null ? (
          <p className="cap-para" data-testid="cap-channel-connectable-gap">
            {grounded ? (
              <GapBody
                read={catalogPort.read}
                loading="正在读取渠道目录…"
                zero="渠道目录回了空清单（已确认没有）"
                onRetry={catalogPort.reload}
                retrying={catalogPort.retrying}
              />
            ) : (
              <GapBody
                read={gateway.read}
                loading="正在读取网关运行摘要…"
                zero="网关没有报出任何平台（已确认没有）"
                onRetry={gateway.reload}
                retrying={gateway.retrying}
              />
            )}
          </p>
        ) : (
          <>
            {split.connectable.length === 0 ? (
              <p className="cap-para" data-testid="cap-channel-connectable-empty">
                目录里没有可接入的平台（已确认没有）：目录里的平台要么已连接，要么状态未识别。
              </p>
            ) : (
              <ul className="cap-list" data-testid="cap-channel-connectable">
                {split.connectable.map((row) => (
                  <li
                    className="cap-inline"
                    key={row.id}
                    data-testid={`cap-channel-connectable-${row.id}`}
                    data-state={row.stateRaw ?? ""}
                  >
                    <span className="cap-tile-name">{row.name}</span>
                    <Pill tone="mut">可接入，尚未连接</Pill>
                    <span className="cap-grow" />
                    <span className="cap-mono cap-mut" title={row.stateRaw ? undefined : "服务端平台返回没有给出状态值。"}>{row.stateRaw ?? "—"}</span>
                  </li>
                ))}
              </ul>
            )}
            {split.unknownState.length === 0 ? null : (
              <div data-testid="cap-channel-unknown">
                {split.unknownState.map((row) => (
                  <p className="cap-para cap-mut" key={row.id} data-testid={`cap-channel-unknown-${row.id}`}>
                    {row.name}：服务端返回了未识别的状态：{row.stateRaw ?? "（空值）"}
                  </p>
                ))}
              </div>
            )}
          </>
        )}
        <p className="cap-para">接入后仍需在「员工身份绑定」里绑定账号，凭证本身不绑定员工。</p>
      </ConsoleCard>

      <div className="cap-g2">
        {/* 6 发送门 */}
        <ConsoleCard
          label={<CardTitle title="发送门" />}
          action={<span className="cap-action">全部对外消息</span>}
          availability={[
            { label: "放行计数" },
            { label: "拦截计数" },
            { label: "超时退回计数" },
            { label: "管理员代发开关", reason: "暂不能修改" },
          ]}
        >
          <GateGapNote gap={gates.sendGate} testid="cap-send-gate" />
          <GateRows gap={gates.sendGate} testid="cap-send-gate" />
        </ConsoleCard>

        {/* 7 熔断 */}
        <ConsoleCard
          label={<CardTitle title="熔断" />}
          availability={[
            { label: "熔断状态与触发史" },
            { label: "冷却与恢复策略", reason: "阈值未经证，不写触发与否" },
          ]}
        >
          <GateGapNote gap={gates.breaker} testid="cap-breaker" />
          <GateRows gap={gates.breaker} testid="cap-breaker" />
        </ConsoleCard>
      </div>

      {/* 8 最近拦截明细（骨架：发送状态段下的表）：整表无读口，保留骨架表头 + 一行声明 */}
      <ConsoleCard
        label={<CardTitle title="最近拦截明细" />}
        action={<span className="cap-action">近 24 小时</span>}
        flush
        availability={[{ label: "拦截台账", reason: "拦截事件清单平台未提供" }]}
        note={
          <span className="cap-inline">
            <span className="cap-note">审批与拦截明细另有两处入口</span>
            <Link className="cap-link" to="/approvals">
              审批与发布门 →
            </Link>
            <Link className="cap-link" to="/work?tab=runs">
              运行证据 →
            </Link>
          </span>
        }
      >
        <div className="cap-tw">
          <table className="cap-t" data-testid="cap-blocks-table" data-state={gates.recentBlocks.state}>
            <thead>
              <tr>
                <th className="cap-num">时间</th>
                <th>员工</th>
                <th>动作</th>
                <th>对象</th>
                <th>原因</th>
                <th>结果</th>
              </tr>
            </thead>
            <tbody>
              {gates.recentBlocks.state === "provided" ? (
                gates.blocks.map((row, index) => (
                  <tr key={`block-${index}`} data-testid={`cap-block-row-${index}`}>
                    <td className="cap-mono">{row.at || "未给出"}</td>
                    <td>{row.employee || "未给出"}</td>
                    <td>{row.action || "未给出"}</td>
                    <td>{row.target || "未给出"}</td>
                    <td>{row.reason || "未给出"}</td>
                    <td>{row.result || "未给出"}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6}>
                    <GateGapNote gap={gates.recentBlocks} testid="cap-recent-blocks" />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </ConsoleCard>
    </div>
  );
}
