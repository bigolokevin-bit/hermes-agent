import { defineConfig, type Plugin } from "vite";
import babel from "@rolldown/plugin-babel";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";

/** React Compiler preset scoped to modules that can actually contain
 *  components/hooks (JSX syntax or a react-ish import). The preset's default
 *  code filter matches any PascalCase/use* declaration — effectively every TS
 *  module — which made the babel pass parse the whole codebase. */
function compilerPreset() {
  const preset = reactCompilerPreset();
  return {
    ...preset,
    rolldown: {
      ...preset.rolldown,
      filter: { ...preset.rolldown.filter, code: /\/>|<\/|from\s*['"][^'"]*react/ },
    },
  };
}
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const configDir: string = fileURLToPath(new URL(".", import.meta.url));

/**
 * 构建标识：一次构建只算一组值。
 *
 * 短提交号 + 构建时间 + 运行代码引用写进 `import.meta.env.VITE_BUILD_*`，
 * 页脚、版本页「关于」与三处原「发布管线」占位都读这一份（见
 * `src/lib/build-identity.ts`）。取不到 git 时不编造：留空，页面会显示
 * 「未注入构建标识」。`SOURCE_DATE_EPOCH`（秒）可固定构建时间。
 */
function buildStamp(): Record<string, string> {
  const pick = (key: string) => (process.env[key] ?? "").trim();
  let commit = pick("VITE_BUILD_COMMIT");
  let ref = pick("VITE_BUILD_REF");
  if (!commit || !ref) {
    try {
      commit = commit || execFileSync("git", ["rev-parse", "--short=8", "HEAD"], {
        cwd: configDir, encoding: "utf8",
      }).trim();
      ref = ref || execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
        cwd: configDir, encoding: "utf8",
      }).trim();
    } catch {
      // 非 git 检出（打包产物）走注入失败路径，页面显式声明未注入。
    }
  }
  const epoch = Number(pick("SOURCE_DATE_EPOCH"));
  const time = pick("VITE_BUILD_TIME")
    || (Number.isFinite(epoch) && epoch > 0 ? new Date(epoch * 1000) : new Date()).toISOString();
  const identity = pick("VITE_BUILD_IDENTITY") || commit;
  return { commit, ref, time, identity };
}

const BUILD_STAMP = buildStamp();
// 双保险：Vite 的 env 管道从 process.env 读 VITE_*；define 兜住静态替换。
for (const [key, value] of Object.entries({
  VITE_BUILD_COMMIT: BUILD_STAMP.commit,
  VITE_BUILD_REF: BUILD_STAMP.ref,
  VITE_BUILD_TIME: BUILD_STAMP.time,
  VITE_BUILD_IDENTITY: BUILD_STAMP.identity,
})) {
  if (value) process.env[key] = value;
}

const BACKEND = process.env.HERMES_DASHBOARD_URL ?? "http://127.0.0.1:9119";

/**
 * In production the Python `hermes dashboard` server injects a one-shot
 * session token into `index.html` (see `hermes_cli/web_server.py`). The
 * Vite dev server serves its own `index.html`, so unless we forward that
 * token, every protected `/api/*` call 401s.
 *
 * This plugin fetches the running dashboard's `index.html` on each dev page
 * load and forwards its runtime bootstrap values into the dev HTML. No-op in
 * production builds.
 */
function hermesDevToken(): Plugin {
  const TOKEN_RE = /window\.__HERMES_SESSION_TOKEN__\s*=\s*"([^"]+)"/;
  const EMBEDDED_RE =
    /window\.__HERMES_DASHBOARD_EMBEDDED_CHAT__\s*=\s*(true|false)/;
  const INITIAL_PROFILE_RE =
    /window\.__HERMES_INITIAL_PROFILE__\s*=\s*("(?:\\.|[^"\\])*")/;

  return {
    name: "hermes:dev-session-token",
    apply: "serve",
    async transformIndexHtml() {
      try {
        const res = await fetch(BACKEND, { headers: { accept: "text/html" } });
        const html = await res.text();
        const match = html.match(TOKEN_RE);
        if (!match) {
          console.warn(
            `[hermes] Could not find session token in ${BACKEND} — ` +
              `is \`hermes dashboard\` running? /api calls will 401.`,
          );
          return;
        }
        const embeddedMatch = html.match(EMBEDDED_RE);
        const embeddedJs = embeddedMatch ? embeddedMatch[1] : "true";
        const initialProfileMatch = html.match(INITIAL_PROFILE_RE);
        const initialProfileJs = initialProfileMatch?.[1] ?? '""';
        return [
          {
            tag: "script",
            injectTo: "head",
            children:
              `window.__HERMES_SESSION_TOKEN__="${match[1]}";` +
              `window.__HERMES_DASHBOARD_EMBEDDED_CHAT__=${embeddedJs};` +
              `window.__HERMES_INITIAL_PROFILE__=${initialProfileJs};`,
          },
        ];
      } catch (err) {
        console.warn(
          `[hermes] Dashboard at ${BACKEND} unreachable — ` +
            `start it with \`hermes dashboard\` or set HERMES_DASHBOARD_URL. ` +
            `(${(err as Error).message})`,
        );
      }
    },
  };
}

export default defineConfig({
  define: {
    "import.meta.env.VITE_BUILD_COMMIT": JSON.stringify(BUILD_STAMP.commit),
    "import.meta.env.VITE_BUILD_REF": JSON.stringify(BUILD_STAMP.ref),
    "import.meta.env.VITE_BUILD_TIME": JSON.stringify(BUILD_STAMP.time),
    "import.meta.env.VITE_BUILD_IDENTITY": JSON.stringify(BUILD_STAMP.identity),
  },
  css: {
    // Tailwind runs through its Vite plugin. Keep unrelated ancestor PostCSS
    // configs (including BOM-marked JSON) out of this build.
    postcss: { plugins: [] },
  },
  plugins: [
    react(),
    // Babel resolves the compiler preset's plugin from its cwd; builders run Vite from the
    // checkout root, where only this workspace's node_modules has it.
    babel({ cwd: configDir, presets: [compilerPreset()] }),
    tailwindcss(),
    hermesDevToken(),
  ],
  resolve: {
    alias: {
      "@": path.resolve(configDir, "./src"),
      "@hermes/shared": path.resolve(configDir, "../apps/shared/src"),
    },
    // When @nous-research/ui is symlinked via `file:../../design-language`,
    // Node's module resolution would pick up shared deps from
    // design-language/node_modules/*, giving us two copies + breaking
    // hooks (useRef-of-null), webgl contexts, etc. Force everything that
    // exists in BOTH places to use the dashboard's copy.
    //
    // Don't list packages here that only exist in the DS (nanostores,
    // @nanostores/react) — Vite dedupe errors out when it can't find
    // them at the project root.
    dedupe: [
      "react",
      "react-dom",
      "@react-three/fiber",
      "@observablehq/plot",
      "three",
      "leva",
      "gsap",
    ],
  },
  build: {
    outDir: "../hermes_cli/web_dist",
    emptyOutDir: true,
    // Shell stays a bit over Vite's 500 kB default after vendor splits;
    // page/xterm chunks load on demand. Keep a modest ceiling so a true
    // regression still warns.
    chunkSizeWarningLimit: 600,
    // Split heavy vendors so the first dashboard paint does not download
    // xterm/three/plot/etc. until a route actually needs them. Lazy page
    // imports in App.tsx create the route boundaries; these groups keep
    // shared node_modules out of every page chunk.
    rolldownOptions: {
      output: {
        codeSplitting: {
          minSize: 20_000,
          groups: [
            {
              name: "react-vendor",
              test: /node_modules[\\/](react|react-dom|scheduler|react-router|react-router)([\\/]|$)/,
            },
            {
              name: "xterm",
              test: /node_modules[\\/]@xterm[\\/]/,
            },
            {
              name: "three",
              test: /node_modules[\\/](three|@react-three)([\\/]|$)/,
            },
            {
              name: "plot",
              test: /node_modules[\\/]@observablehq[\\/]plot([\\/]|$)/,
            },
            {
              name: "motion",
              test: /node_modules[\\/](motion|framer-motion)([\\/]|$)/,
            },
            {
              name: "ui",
              test: /node_modules[\\/]@nous-research[\\/]ui([\\/]|$)/,
            },
            {
              name: "vendor",
              test: /node_modules[\\/]/,
            },
          ],
        },
      },
    },
  },
  server: {
    // Everything the dev page loads is same-origin. Vite's default CORS
    // grants every localhost port, which would let another local page read
    // the session token hermesDevToken() injects into index.html.
    cors: false,
    proxy: {
      "/api": {
        target: BACKEND,
        ws: true,
        // No changeOrigin or Origin rewrite: the backend admits a WebSocket
        // whose Origin names the Host it was sent to, and the dev page's own
        // upgrades arrive that way however BACKEND is reached (port forwards
        // included). The backend trusts no fixed dev port.
      },
      // Same host as `hermes dashboard` must serve these; Vite has no
      // dashboard-plugins/* files, so without this, plugin scripts 404
      // or receive index.html in dev.
      "/dashboard-plugins": BACKEND,
    },
  },
});
