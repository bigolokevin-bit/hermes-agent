// 能力与接入 · 工具与 MCP（骨架 console-v4-skeleton.html `data-mod="capabilities"` 工具页）
//
// 骨架 4 块：内置工具 / 服务器 / 接入待授权 / 工具命名冲突。四块都在。
// 两个真读口：工具登记（工具或工具集行）与 MCP 服务器清单。服务端此刻不可达时照实写
// 平台未提供的列（沙箱、近 7 天调用、出站、授权状态）整列不画，不摆示例工具名。
// 工具按用途分组、英文名作副行、作用讲一句中文；表里没有的工具照实显示服务端的英文名。
import { useEffect, useState } from "react";
import { Pill, type PillTone } from "@/components/console/Pill";
import { CardFoot } from "@/components/console/CardFoot";
import { failureCopy } from "@/components/console/failureCopy";
import { CardHead, GapBody, GapNote, PaneHead } from "./PaneBits";
import { DASH, asOfLabel, count, listOf, recordOf, textOf, usePort } from "./paneApi";
import { catalogEntry, groupTools } from "./toolsCatalog";

type ToolRow = {
  key: string;
  name: string | null;
  purpose: string | null;
  risk: "低" | "中" | "高" | null;
  sandbox: string | null;
  isDefault: "开" | "关" | null;
};

type WriteNote = { phase: "busy" | "ok" | "fail"; text: string; requestId: string | null };

/** MCP 服务器写口（经 BFF 写门 `/agent-api/*`，不再裸写仪表盘）。
 *  三关：登录身份 fail-closed / CSRF 同源+双提交 cookie / Idempotency-Key；
 *  BFF 写后回读清单校验落地，取不到行回 502 `console.write_unverified`。
 *  形状按服务端 Pydantic 模型 MCPServerCreate：name 必填，url 与 command 二选一；
 *  重名 409、被插件占用 409、被安全校验拒绝 400、不存在 404。 */
const SERVER_WRITE_URL = "/agent-api/api/mcp/servers";

/** 双提交 CSRF：BFF 登录时下发 `console_csrf` cookie，写动作须在头里复述同一值。 */
function csrfCookie(): string | null {
  const hit = document.cookie.match(/(?:^|;\s*)console_csrf=([^;]+)/);
  return hit ? decodeURIComponent(hit[1]) : null;
}

async function serverWrite(
  method: "POST" | "DELETE",
  name: string,
  body?: Record<string, unknown>,
): Promise<{ ok: boolean; message: string; requestId: string | null }> {
  const url = method === "DELETE" ? `${SERVER_WRITE_URL}/${encodeURIComponent(name)}` : SERVER_WRITE_URL;
  const headers: Record<string, string> = {
    "x-console-write": "1",
    "idempotency-key": `mcp-${method.toLowerCase()}-${Date.now().toString(36)}`,
  };
  if (method === "POST") headers["content-type"] = "application/json";
  const csrf = csrfCookie();
  if (csrf) headers["x-console-csrf"] = csrf;
  const res = await fetch(url, {
    method,
    credentials: "include",
    mode: "same-origin",
    headers,
    body: method === "POST" ? JSON.stringify(body ?? {}) : undefined,
  });
  const requestId = res.headers.get("x-request-id") ?? res.headers.get("x-console-request-id");
  // 先取文本再解析：非 JSON 的错误体（网关页/空体）不该把真实状态码丢掉，
  // 也不该让 detail 解析失败退化成「HTTP 409」。
  let payload: unknown = null;
  try {
    const raw = await res.text();
    payload = raw.trim() === "" ? null : JSON.parse(raw);
  } catch {
    payload = null;
  }
  if (res.ok) return { ok: true, message: "", requestId };
  const rec = recordOf(payload);
  const message = textOf(rec.detail) ?? textOf(rec.message) ?? textOf(rec.code) ?? `HTTP ${res.status}`;
  return { ok: false, message, requestId };
}

type ToolEntry = { name: string; description: string | null };

/** 工具清单的四种形状，文案互不冒充（5.3 口径 3）：
 *  listed = 平台返回里给了非空 tools[]；empty = 给了空数组（已确认没有）；
 *  all = 字段在但值为 null（服务端语义「不限制工具」）；absent = 根本没有这个字段。 */
type ToolListMode = "listed" | "empty" | "all" | "absent";

type ServerRow = {
  key: string;
  name: string | null;
  transport: string | null;
  tools: number | null;
  outbound: string | null;
  status: { label: string; tone: PillTone } | null;
  toolMode: ToolListMode;
  toolList: ToolEntry[];
};

const RISK_LABEL: Record<string, "低" | "中" | "高"> = {
  low: "低",
  medium: "中",
  mid: "中",
  high: "高",
  低: "低",
  中: "中",
  高: "高",
};

const SERVER_STATE: Record<string, { label: string; tone: PillTone }> = {
  connected: { label: "已连接", tone: "ok" },
  ok: { label: "已连接", tone: "ok" },
  ready: { label: "已连接", tone: "ok" },
  degraded: { label: "降级", tone: "warn" },
  failed: { label: "握手失败", tone: "bad" },
  error: { label: "握手失败", tone: "bad" },
  disabled: { label: "已停用", tone: "mut" },
};

function parseTools(body: unknown): ToolRow[] | null {
  const items = listOf(body);
  if (items === null) return null;
  return items.map((item, index) => {
    const row = recordOf(item);
    const rawRisk = (textOf(row.risk) ?? textOf(row.risk_level) ?? "").trim();
    const risk = RISK_LABEL[rawRisk.toLowerCase()] ?? null;
    const def = row["default"] ?? row.defaultEnabled;
    const sandbox = textOf(row.sandbox) ?? textOf(row.sandbox_mode);
    return {
      key: textOf(row.key) ?? textOf(row.name) ?? textOf(row.id) ?? `tool-${index}`,
      name: textOf(row.label) ?? textOf(row.name) ?? textOf(row.key),
      purpose: textOf(row.description) ?? textOf(row.purpose),
      risk,
      sandbox,
      isDefault: def === true ? "开" : def === false ? "关" : null,
    };
  });
}

function parseServers(body: unknown): ServerRow[] | null {
  const items = listOf(body);
  if (items === null) return null;
  return items.map((item, index) => {
    const row = recordOf(item);
    const rawState = (textOf(row.state) ?? textOf(row.status) ?? "").toLowerCase();
    const tools = Array.isArray(row.tools) ? row.tools.length : null;
    const hasToolsField = Object.prototype.hasOwnProperty.call(row, "tools");
    const toolMode: ToolListMode = Array.isArray(row.tools)
      ? row.tools.length > 0
        ? "listed"
        : "empty"
      : hasToolsField && row.tools === null
        ? "all"
        : "absent";
    // 名称逐字来自平台返回；描述缺失留 null，上屏写「平台返回未带描述」，不拿名称回填。
    const toolList: ToolEntry[] = Array.isArray(row.tools)
      ? row.tools.map((item, toolIndex) => {
          const entry = recordOf(item);
          return {
            name: textOf(entry.name) ?? textOf(entry.tool) ?? textOf(entry.id) ?? textOf(item) ?? `tool-${toolIndex}`,
            description: textOf(entry.description) ?? textOf(entry.desc),
          };
        })
      : [];
    const outbound = Array.isArray(row.outbound)
      ? row.outbound.length
        ? row.outbound.join(" · ")
        : "无"
      : textOf(row.outbound);
    return {
      key: textOf(row.id) ?? textOf(row.name) ?? `server-${index}`,
      name: textOf(row.name) ?? textOf(row.id),
      transport: textOf(row.transport) ?? textOf(row.kind),
      tools,
      outbound,
      status: rawState ? SERVER_STATE[rawState] ?? { label: rawState, tone: "mut" } : null,
      toolMode,
      toolList,
    };
  });
}

export function CapToolsPane() {
  // 仪表盘侧（54458）没有裸 `/api/tools` 读口（实测 404 No such API endpoint），
  // 真读口是 toolsets；直连工具组清单，不再挂仪表盘那条死腿。BFF 的
  // `/api/tools` 是有的（它把 toolsets 探测包成 {tools:[…]}），但本 pane 走
  // toolsets 直读不经过那层包装。
  const tools = usePort("/api/tools/toolsets", parseTools, (rows) => rows.length === 0, "工具登记");
  const servers = usePort("/api/mcp/servers", parseServers, (rows) => rows.length === 0, "MCP 服务器清单");
  // 5.2：服务器增删经 BFF 写门（/agent-api/api/mcp/servers）。表单不取数，只在提交时写；
  // 写后按服务端重读清单（BFF 已做过一次写后回读校验，前端再读是为上屏真相）。
  const [addName, setAddName] = useState("");
  const [addKind, setAddKind] = useState<"stdio" | "url">("stdio");
  const [addTarget, setAddTarget] = useState("");
  const [addBusy, setAddBusy] = useState(false);
  const [addNote, setAddNote] = useState<WriteNote | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [rowNotes, setRowNotes] = useState<Record<string, WriteNote>>({});
  // 5.3：展开工具清单只用本行 payload，不发请求。
  const [expandedServers, setExpandedServers] = useState<Record<string, boolean>>({});

  const addReady = addName.trim() !== "" && addTarget.trim() !== "" && !addBusy;
  const addBlockedReason =
    addName.trim() === ""
      ? "名称必填"
      : addTarget.trim() === ""
        ? addKind === "stdio"
          ? "本地命令必填"
          : "远程地址必填"
        : null;

  const submitAdd = async () => {
    const name = addName.trim();
    const target = addTarget.trim();
    if (name === "" || target === "" || addBusy) return;
    setAddBusy(true);
    setAddNote({ phase: "busy", text: `正在添加 ${name}…`, requestId: null });
    const body = addKind === "stdio" ? { name, command: target } : { name, url: target };
    const result = await serverWrite("POST", name, body);
    setAddBusy(false);
    if (result.ok) {
      setAddNote({
        phase: "ok",
        text: `已添加：${name}（服务端已接受，随后按服务端重读清单）`,
        requestId: result.requestId,
      });
      setAddName("");
      setAddTarget("");
      servers.reload();
      return;
    }
    setAddNote({
      phase: "fail",
      text: `没有添加成功：${result.message}。清单未变，不当作已添加。`,
      requestId: result.requestId,
    });
  };

  const removeServer = async (row: ServerRow) => {
    const name = row.name ?? "";
    setConfirming(null);
    if (name === "") return;
    setRowNotes((prev) => ({ ...prev, [row.key]: { phase: "busy", text: `正在移除 ${name}…`, requestId: null } }));
    const result = await serverWrite("DELETE", name);
    if (result.ok) {
      setRowNotes((prev) => ({
        ...prev,
        [row.key]: { phase: "ok", text: `已移除：${name}（服务端已接受，随后按服务端重读清单）`, requestId: result.requestId },
      }));
      servers.reload();
      return;
    }
    setRowNotes((prev) => ({
      ...prev,
      [row.key]: {
        phase: "fail",
        text: `没有移除成功：${result.message}。清单未变，不当作已删除。`,
        requestId: result.requestId,
      },
    }));
  };

  const toolRows = tools.read.k === "ready" ? tools.read.data : [];
  const toolGroups = groupTools(toolRows);
  // P2-9：≤720px 用卡片读工具（表格只保留在桌面）。jsdom 没有 matchMedia，
  // 该值为 false ⇒ 测试仍按桌面表断言，卡片分支只在真实窄屏出现。
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = typeof window.matchMedia === "function" ? window.matchMedia("(max-width: 720px)") : null;
    if (!mq) return;
    const sync = () => setNarrow(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  const serverRows = servers.read.k === "ready" ? servers.read.data : [];
  const toolCount = tools.read.k === "ready" ? toolRows.length : tools.read.k === "empty" ? 0 : null;
  const serverCount =
    servers.read.k === "ready" ? serverRows.length : servers.read.k === "empty" ? 0 : null;

  // 列只在有源时才画：沙箱与近 7 天调用、出站与授权状态平台未提供，整列不出现。
  const showRisk = toolRows.some((row) => row.risk !== null);
  const showSandbox = toolRows.some((row) => row.sandbox !== null);
  const showDefault = toolRows.some((row) => row.isDefault !== null);
  const toolCols = 2 + (showRisk ? 1 : 0) + (showSandbox ? 1 : 0) + (showDefault ? 1 : 0);

  const showTransport = serverRows.some((row) => row.transport !== null);
  const showToolCount = serverRows.some((row) => row.tools !== null);
  const showOutbound = serverRows.some((row) => row.outbound !== null);
  const showServerState = serverRows.some((row) => row.status !== null);
  const serverCols =
    1 + (showTransport ? 1 : 0) + (showToolCount ? 1 : 0) + (showOutbound ? 1 : 0) + (showServerState ? 1 : 0) + 1;

  return (
    <div className="cap-pane" data-testid="cap-tools">
      <PaneHead
        showNative={false}
        sub={`${count(toolCount)} 个内置工具 · ${count(serverCount)} 个 MCP 服务器 · 授权数未提供`}
        readout={asOfLabel(tools.read)}
        readoutTitle="工具登记的读取时刻（北京时间）"
      />

      {/* 1 内置工具 */}
      <div className="console-card">
        <CardHead title="内置工具" action="按用途分组" />
        {toolRows.length > 0 && !narrow ? (
          <div className="cap-tw">
            <div className="cap-scrollhint" aria-hidden="true">左右滑动查看全部列</div>
            <table className="cap-t">
              <thead>
                <tr>
                  <th>工具</th>
                  <th>作用</th>
                  {showRisk ? <th>风险</th> : null}
                  {showSandbox ? <th className="cap-sm-hide">沙箱</th> : null}
                  {showDefault ? <th>默认</th> : null}
                </tr>
              </thead>
              <tbody>
                {toolGroups.map(({ group: groupName, rows: groupRows }) => [
                <tr
                  key={`grp-${groupName}`}
                  className="cap-group-row"
                  data-testid={`cap-tool-group-${groupName}`}
                >
                  <td colSpan={toolCols}>{groupName}</td>
                </tr>,
                ...groupRows.map((row) => {
                  const entry = catalogEntry(row.name ?? row.key);
                  return (
                    <tr key={row.key} data-testid="cap-tool-row">
                      <td>
                        <div className="cap-tool-name">{entry.name ?? row.name ?? DASH}</div>
                        {entry.name ? (
                          <div className="cap-tool-alias cap-mono cap-mut">{row.name}</div>
                        ) : null}
                      </td>
                      <td className="cap-mut">{entry.purpose ?? row.purpose ?? DASH}</td>
                    {showRisk ? (
                      <td>
                        {row.risk ? (
                          <Pill tone={row.risk === "高" ? "bad" : row.risk === "中" ? "warn" : "mut"}>
                            {row.risk}
                          </Pill>
                        ) : (
                          <span className="cap-mut">{DASH}</span>
                        )}
                      </td>
                    ) : null}
                    {showSandbox ? (
                      <td className="cap-mut cap-sm-hide">{row.sandbox ?? DASH}</td>
                    ) : null}
                    {showDefault ? (
                      <td>
                        {row.isDefault ? (
                          <Pill tone={row.isDefault === "开" ? "ok" : "mut"}>{row.isDefault}</Pill>
                        ) : (
                          <span className="cap-mut">{DASH}</span>
                        )}
                      </td>
                    ) : null}
                    </tr>
                  );
                }),
              ])
              }
              </tbody>
            </table>
          </div>
        ) : null}
        {toolRows.length > 0 && narrow ? (
          <div className="cap-tools-cards" data-testid="cap-tools-cards">
            {toolGroups.map(({ group: groupName, rows: groupRows }) => (
              <section key={groupName} className="cap-tools-group" data-testid={`cap-tools-group-${groupName}`}>
                <h3 className="cap-tools-group__title">{groupName}</h3>
                {groupRows.map((row) => {
                  const entry = catalogEntry(row.name ?? row.key);
                  return (
                    <div key={row.key} className="cap-tool-card" data-testid="cap-tool-card">
                      <div className="cap-tool-card__name">
                        {entry.name ?? row.name ?? DASH}
                        {entry.name ? <span className="cap-tool-alias cap-mono"> {row.name}</span> : null}
                      </div>
                      <p className="cap-tool-card__purpose">{entry.purpose ?? row.purpose ?? DASH}</p>
                      {row.risk || row.sandbox || row.isDefault ? (
                        <div className="cap-tool-card__meta">
                          {showRisk && row.risk ? (
                            <Pill tone={row.risk === "高" ? "bad" : row.risk === "中" ? "warn" : "mut"}>{row.risk}</Pill>
                          ) : null}
                          {showSandbox && row.sandbox ? <span className="cap-mut">沙箱 {row.sandbox}</span> : null}
                          {showDefault && row.isDefault ? <span className="cap-mut">默认 {row.isDefault}</span> : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </section>
            ))}
          </div>
        ) : null}
        {toolRows.length === 0 ? (
          <div className="console-card__body">
            <GapNote>
              <GapBody
                read={tools.read}
                loading="正在读取工具登记…"
                zero="登记里没有工具（已确认没有，不是读取失败）"
                onRetry={tools.reload}
                retrying={tools.retrying}
              />
            </GapNote>
          </div>
        ) : null}
        <CardFoot

          note="沙箱与近 7 天调用平台未提供，整列不画；「默认」是新建员工时的初值，高风险工具永远需要门禁"
          right={toolCount === null ? undefined : `${toolCount} 个工具`}
        />
      </div>

      {/* 2 服务器 */}
      <div className="console-card">
        <CardHead title="服务器" action="MCP 连接" />
        {/* 5.2：新增服务器（经 BFF 写门 POST /agent-api/api/mcp/servers）。表单不自取数；
            提交按钮旁复述将写入什么，空名称/空目标禁用并写明原因。 */}
        <div className="console-card__body">
          <div className="cap-filters" data-testid="cap-server-add">
            <input
              className="cap-input"
              data-testid="cap-server-add-name"
              aria-label="服务器名称"
              placeholder="服务器名称（必填）"
              value={addName}
              onChange={(event) => setAddName(event.target.value)}
            />
            <select
              className="cap-input"
              data-testid="cap-server-add-transport"
              aria-label="传输方式"
              value={addKind}
              onChange={(event) => setAddKind(event.target.value === "url" ? "url" : "stdio")}
            >
              <option value="stdio">stdio（本地命令）</option>
              <option value="url">http / sse（远程地址）</option>
            </select>
            <input
              className="cap-input"
              data-testid="cap-server-add-target"
              aria-label={addKind === "stdio" ? "本地命令" : "远程地址"}
              placeholder={addKind === "stdio" ? "本地命令，例如 npx -y @scope/server" : "远程地址，例如 https://host/mcp"}
              value={addTarget}
              onChange={(event) => setAddTarget(event.target.value)}
            />
            <button
              type="button"
              className="cap-btn cap-btn--primary"
              data-testid="cap-server-add-submit"
              disabled={!addReady}
              aria-disabled={!addReady}
              data-available={addReady ? "1" : "0"}
              title={addBlockedReason ?? "把这条服务器写进配置后按服务端重读清单"}
              onClick={() => void submitAdd()}
            >
              添加服务器
            </button>
            <span className="cap-mut cap-micro" data-testid="cap-server-add-hint">
              将添加：{addName.trim() === "" ? "（未填名称）" : addName.trim()}（
              {addKind === "stdio" ? "stdio 本地命令" : "http / sse 远程地址"}）
              {addBlockedReason === null ? "" : ` · 还不能提交：${addBlockedReason}`}
            </span>
          </div>
          {addNote ? (
            <p className="cap-mut cap-micro" data-testid="cap-server-add-note" data-phase={addNote.phase}>
              {addNote.text}
              {addNote.requestId === null ? "" : ` 请求编号 ${addNote.requestId}`}
            </p>
          ) : null}
        </div>
        {serverRows.length > 0 ? (
          <div className="cap-tw">
            <table className="cap-t">
              <thead>
                <tr>
                  <th>名称</th>
                  {showTransport ? <th>传输</th> : null}
                  {showToolCount ? <th className="cap-num">工具</th> : null}
                  {showOutbound ? <th className="cap-sm-hide">出站</th> : null}
                  {showServerState ? <th>状态</th> : null}
                  <th className="cap-num">操作</th>
                </tr>
              </thead>
              <tbody>
                {serverRows.map((row) => {
                  const note = rowNotes[row.key];
                  return [
                  <tr key={row.key} data-testid="cap-server-row">
                    <td className="cap-mono">{row.name ?? DASH}</td>
                    {showTransport ? <td className="cap-mut">{row.transport ?? DASH}</td> : null}
                    {showToolCount ? (
                      <td className="cap-num">{row.tools === null ? DASH : count(row.tools)}</td>
                    ) : null}
                    {showOutbound ? (
                      <td className="cap-mut cap-sm-hide">{row.outbound ?? DASH}</td>
                    ) : null}
                    {showServerState ? (
                      <td>
                        {row.status ? (
                          <Pill tone={row.status.tone}>{row.status.label}</Pill>
                        ) : (
                          <span className="cap-mut">{DASH}</span>
                        )}
                      </td>
                    ) : null}
                    <td className="cap-num">
                      <button
                        type="button"
                        className="cap-btn"
                        data-testid={`cap-server-toggle-${row.key}`}
                        aria-expanded={expandedServers[row.key] === true}
                        aria-controls={`cap-server-tools-${row.key}`}
                        onClick={() =>
                          setExpandedServers((prev) => ({ ...prev, [row.key]: prev[row.key] !== true }))
                        }
                      >
                        {expandedServers[row.key] === true ? "收起工具" : "展开工具"}
                      </button>
                      <button
                        type="button"
                        className="cap-btn"
                        data-testid={`cap-server-remove-${row.key}`}
                        onClick={() => setConfirming(row.key)}
                      >
                        移除
                      </button>
                    </td>
                  </tr>,
                  expandedServers[row.key] === true ? (
                    <tr key={`tools-${row.key}`} id={`cap-server-tools-${row.key}`} data-testid={`cap-server-tools-${row.key}`}>
                      <td colSpan={serverCols}>
                        {row.toolMode === "listed" ? (
                          <>
                          <p className="cap-mut cap-micro" data-testid={`cap-server-tools-listed-note-${row.key}`}>
                            下面是这个服务器启用的工具名（配置层，来自平台返回的工具清单）；服务器实际注册的工具目录要连上它才拿得到，本页不拿配置当目录。
                          </p>
                          <ul className="cap-tool-list" data-testid={`cap-server-tool-list-${row.key}`}>
                            {row.toolList.map((tool, index) => (
                              <li key={`${row.key}-tool-${index}`} data-testid={`cap-server-tool-${row.key}-${index}`}>
                                <span className="cap-mono" data-testid={`cap-server-tool-name-${row.key}-${index}`}>
                                  {tool.name}
                                </span>
                                <span className="cap-mut cap-micro" data-testid={`cap-server-tool-desc-${row.key}-${index}`}>
                                  {tool.description ?? "平台没有给出描述"}
                                </span>
                              </li>
                            ))}
                          </ul>
                          </>
                        ) : row.toolMode === "empty" ? (
                          <p className="cap-mut cap-micro" data-testid={`cap-server-tools-empty-${row.key}`}>
                            这个服务器没有注册工具（已确认没有）。
                          </p>
                        ) : row.toolMode === "all" ? (
                          <p className="cap-mut cap-micro" data-testid={`cap-server-tools-all-${row.key}`}>
                            该服务器未限制工具：平台返回里 tools 为 null，表示全部工具对它可用。
                          </p>
                        ) : (
                          <div className="cap-mut cap-micro" data-testid={`cap-server-tools-absent-${row.key}`}>
                            <span>平台未提供：服务器工具目录。</span>
                            <span>平台返回里没有工具清单，看不出这个服务器注册了哪些工具。</span>
                          </div>
                        )}
                      </td>
                    </tr>
                  ) : null,
                  confirming === row.key ? (
                    <tr key={`confirm-${row.key}`} data-testid={`cap-server-confirm-${row.key}`}>
                      <td colSpan={serverCols}>
                        <div className="cap-filters">
                          <span className="cap-mut cap-micro" data-testid={`cap-server-confirm-text-${row.key}`}>
                            {`确认移除 ${row.name ?? "（服务端未回名称）"}（当前状态：${
                              row.status?.label ?? "服务端未回状态"
                            }）？移除后这个服务器的工具在员工侧立即不可见。`}
                          </span>
                          <button
                            type="button"
                            className="cap-btn cap-btn--danger"
                            data-testid={`cap-server-confirm-yes-${row.key}`}
                            onClick={() => void removeServer(row)}
                          >
                            确认移除
                          </button>
                          <button
                            type="button"
                            className="cap-btn"
                            data-testid={`cap-server-confirm-no-${row.key}`}
                            onClick={() => setConfirming(null)}
                          >
                            取消
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : null,
                  note ? (
                    <tr key={`result-${row.key}`} data-testid={`cap-server-result-${row.key}`}>
                      <td colSpan={serverCols}>
                        <span
                          className="cap-mut cap-micro"
                          data-testid={`cap-server-result-note-${row.key}`}
                          data-phase={note.phase}
                        >
                          {note.text}
                          {note.requestId === null ? "" : ` 请求编号 ${note.requestId}`}
                        </span>
                      </td>
                    </tr>
                  ) : null,
                  ];
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="console-card__body">
            <GapNote>
              <GapBody
                read={servers.read}
                loading="正在读取 MCP 服务器…"
                zero="服务器清单是空的（已确认没有，不是读取失败）"
                onRetry={servers.reload}
                retrying={servers.retrying}
              />
            </GapNote>
            <p className="cap-mut cap-micro" data-testid="cap-server-tools-none">
              没有服务器，就没有可展开的工具清单。
            </p>
          </div>
        )}
        <CardFoot

          note="出站范围与近 7 天调用平台未提供，整列不画；关掉的工具在员工侧不可见"
          right={serverCount === null ? undefined : `${serverCount} 个服务器`}
        />
      </div>

      <div className="cap-g2">
        {/* 3 待授权 */}
        <div className="console-card">
          <CardHead title="接入待授权" action="请求队列" />
          <div className="console-card__body">
            <GapNote>平台未提供：还没有可审批的服务器、出站范围与请求人。</GapNote>
            <p className="cap-para">
              出站范围未声明时等同于开放全部出站；这类请求在批准前必须逐条登记域名。
            </p>
          </div>
        </div>

        {/* 4 命名冲突 */}
        <div className="console-card">
          <CardHead title="工具命名冲突" action="按服务器:工具" />
          <div className="console-card__body">
            <GapNote>{failureCopy("not_wired", { port: "服务器工具清单" }).headline}</GapNote>
            <p className="cap-para">
              员工侧按「服务器:工具」命名；控制台展示短名时需带来源，否则排查会串。
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}