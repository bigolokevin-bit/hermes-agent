# web/ + hermes_cli/web_routers/ — the dashboard (`hermes dashboard` → `/chat`)

Applies on top of the root `AGENTS.md`. Backend routers: `hermes_cli/web_routers/*.py`, one file per
dashboard surface, mounted by `hermes_cli/web_server.py` (+ `web_server_*.py` siblings). Frontend:
`web/src/`. Shared JSON-RPC/WS client: `apps/shared` (`@hermes/shared`), also used by the desktop.

## The dashboard embeds the REAL `hermes --tui` — not a rewrite

`hermes_cli/pty_bridge.py` + the `@app.websocket("/api/pty")` endpoint in `web_server.py`:

- `web/src/pages/ChatPage.tsx` mounts xterm.js `Terminal` with the WebGL renderer, `@xterm/addon-fit`
  (container-driven resize) and `@xterm/addon-unicode11` (wide-character widths).
- `/api/pty?token=…` upgrades to a WebSocket; auth uses the same ephemeral `_SESSION_TOKEN` as REST,
  passed as a query param because browsers cannot set `Authorization` on a WS upgrade.
- The server spawns exactly what `hermes --tui` would spawn, through `ptyprocess` (POSIX PTY — WSL
  works, native Windows does not).
- Frames are raw PTY bytes each way; resize travels as `\x1b[RESIZE:<cols>;<rows>]`, intercepted
  on the server and applied with `TIOCSWINSZ`.

**Do not re-implement the primary chat experience in React.** Transcript, composer/input flow
(including slash-command behaviour), and the PTY-backed terminal belong to the embedded TUI; anything
added to Ink shows up here automatically. If you are rebuilding the transcript or composer for the
dashboard, stop and extend Ink (`tui_gateway/AGENTS.md`).

**Structured React UI around the TUI is fine when it is not a second chat surface.** Sidebar
widgets, inspectors, summaries, status panels (`ChatSidebar`, `ModelPickerDialog`, `ToolCall`)
complement the embedded TUI. Keep their state independent of the PTY child's session and surface
their failures non-destructively so the terminal pane keeps working.

## `dashboard` vs `serve`

`dashboard` and `serve` share `cmd_dashboard` / `start_server` but are independent surfaces — neither
launches the other. `serve` is the headless backend the desktop app spawns (`headless_backend=True`:
`cmd_dashboard` skips `_build_web_ui` and exports `HERMES_SERVE_HEADLESS=1` so `mount_spa()`
disables the SPA even if a stray `web_dist/` exists — only JSON-RPC/WS/API is reachable). The
desktop has no build/runtime dependency on this frontend. Details: `apps/desktop/src/AGENTS.md`.
What each surface (`serve`, `dashboard`, `webapp`) may do is one table,
`hermes_cli/web_server_surface.py`; read it instead of comparing `ui_surface` strings.

## Rules

- Auth: every new REST route and WS endpoint uses the same session token; never a second scheme.
- Routers are one-file-per-surface; a new surface is a new `web_routers/<surface>.py`, not a growing
  `web_server.py`.
- Tests: Python in `tests/hermes_cli/` (routers, pty bridge); JS in the `web/` vitest suite. Python
  tests must not assert about `package.json` / `.tsx` sources (root testing rules). Root TypeScript
  style rules apply.

## Console read façades (`/agent-api/*` BFF): per-route limits

Each façade has its **own** parameter bounds; do not copy a number from a sibling route. Read the
bound from the server's 422 message, then pin it with a test that asserts the literal query string.

- `/agent-api/api/runs` — `limit` is **1..100** (larger → HTTP 422
  `{"code":"request.invalid_query","message":"limit must be between 1 and 100"}`), and `since` must
  be an ISO-8601 **UTC** timestamp (`…Z`; an offset like `+08:00` is rejected with
  "since must be an ISO-8601 UTC timestamp"). To read more rows, page through `nextCursor` with a
  page cap — never raise `limit` (2026-12-01: the overview 24-hour heatmap sent `limit=200` and every
  read failed, so the card showed 读取失败 forever; `web/src/modules/overview/api.ts`
  `TODAY_RUNS_LIMIT` is pinned at 100 by `overview.todayRuns.test.ts`).
- `/agent-api/api/audit` — `limit` 50 / 200 are both accepted; a request without any filter key still
  400s (`console.missing_filter`).
## Failure-state copy goes through one table
`src/components/console/failureCopy.ts` owns the seven failure keys (`not_wired`, `bad_shape`,
`timeout`, `forbidden`, `detail_gone`, `read_failed`, `label`); each key also decides whether a
request id and a retry control belong there. Do not write a new Chinese sentence for a failed read.

- `pnpm --filter web check:failure-copy` (`web/scripts/check-failure-copy.mjs`) is a ratchet over the
  remaining hand-written phrases: the count may go down, never up. When a site legitimately adds
  wording, lower `RATCHET` and say why in the commit message.
- The ratchet exists because a "unified" sentence re-worded per module is worse than an obvious
  duplicate: `metrics` reads `这次没能读取运行活动，请稍后重试。` where the shared key says
  `这项数据` — a ninth dialect that no test can pin.
- Sites whose exact wording is pinned by an existing test stay as they are until the test is changed
  first; never edit product copy to make a green run come back.
