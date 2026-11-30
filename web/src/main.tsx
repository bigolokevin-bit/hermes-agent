import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import "./index.css";
import App from "./App";
import LoginPage from "./pages/LoginPage";
import { ProfileProvider } from "./contexts/ProfileProvider";
import { SystemActionsProvider } from "./contexts/SystemActions";
import { I18nProvider } from "./i18n";
import { exposePluginSDK } from "./plugins";
import { ThemeProvider } from "./themes";
import { HERMES_BASE_PATH } from "./lib/api";
import { startChunkLoadRecovery } from "./lib/chunk-load-recovery";

// Before the first render, so the first lazy route is covered too. The dev
// server has no hashed build to go stale.
if (import.meta.env.PROD) startChunkLoadRecovery();

// Expose the plugin SDK before rendering so plugins loaded via <script>
// can access React, components, etc. immediately.
exposePluginSDK();

// 2026-11-30：登录页只渲染登录页。原先 /login 也会挂上整棵控制台外壳，
// 外壳里的 ProfileProvider/主题/状态轮询在匿名态全部 401，插件脚本又 404，
// 这些失败会把页面拖进自我重载（实测每秒十余次），验证码根本输不进去。
const onLoginRoute = /\/login\/?$/.test(window.location.pathname);

if (onLoginRoute) {
  createRoot(document.getElementById("root")!).render(
    <BrowserRouter basename={HERMES_BASE_PATH || undefined}>
      <I18nProvider>
        <LoginPage />
      </I18nProvider>
    </BrowserRouter>,
  );
} else {
createRoot(document.getElementById("root")!).render(
  <BrowserRouter basename={HERMES_BASE_PATH || undefined}>
    <I18nProvider>
      <ThemeProvider>
        <SystemActionsProvider>
          {/* Above App, so its plugin loader follows the selected profile. */}
          <ProfileProvider>
            <App />
          </ProfileProvider>
        </SystemActionsProvider>
      </ThemeProvider>
    </I18nProvider>
  </BrowserRouter>,
);
}
