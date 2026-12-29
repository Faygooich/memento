import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { readFileSync } from "node:fs";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

/** Те же заголовки, что на хостинге, чтобы строгую CSP проверяли сквозные тесты, а не первый посетитель. */
function hostingHeaders(): Record<string, string> {
  const everywhere = readFileSync(path("./public/_headers"), "utf8").split("\n\n")[0]!;
  const pairs = everywhere
    .split("\n")
    .slice(1)
    .map(
      (line) =>
        line
          .trim()
          .split(/:\s(.*)/s)
          .slice(0, 2) as [string, string],
    );
  const local = Object.fromEntries(pairs);
  local["Content-Security-Policy"] = local["Content-Security-Policy"]!.replace(
    "https://*.supabase.co",
    "http://127.0.0.1:54321",
  );
  return local;
}

/** GitHub Pages не даёт задать заголовки, поэтому там политика вписывается в саму страницу. */
const cspInPage: Plugin = {
  name: "csp-in-page",
  transformIndexHtml() {
    const policy = /Content-Security-Policy: (.*)/.exec(readFileSync(path("./public/_headers"), "utf8"))![1]!;
    // frame-ancestors браузеры понимают только в заголовке.
    const content = policy.replace(/; frame-ancestors [^;]*/, "");
    return [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content }, injectTo: "head-prepend" }];
  },
};

export default defineConfig(({ mode }) => ({
  // На GitHub Pages сайт живёт не в корне домена, а в папке с именем репозитория.
  base: mode === "pages" ? (process.env.BASE_PATH ?? "/memento/") : "/",
  plugins: [react(), tailwindcss(), mode === "pages" && cspInPage],
  resolve: { alias: { "@": path("./src"), "@shared": path("./supabase/functions/_shared") } },
  // Мелкие шрифты Vite по умолчанию вшивает как data:, а CSP разрешает шрифты только с нашего адреса.
  build: { assetsInlineLimit: 0 },
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  preview: { host: "127.0.0.1", port: 4173, strictPort: true, headers: hostingHeaders() },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["tests/unit/**/*.test.ts", "src/**/*.test.tsx"],
          environment: "jsdom",
          setupFiles: ["tests/setup.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          environment: "node",
          globalSetup: ["tests/services.ts"],
          testTimeout: 20000,
          hookTimeout: 30000,
        },
      },
    ],
  },
}));
