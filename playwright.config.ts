import { defineConfig, devices } from "@playwright/test";
import { localStack } from "./tests/helpers.ts";

const stack = localStack();
const baseURL = "http://127.0.0.1:4173";

// Проверяется production-сборка, собранная отдельно от dist, чтобы не испортить готовую к выкладке.
export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "test-results",
  timeout: 45_000,
  expect: { timeout: 8_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: 3,
  reporter: [["list"]],
  globalSetup: "./tests/services.ts",
  use: { baseURL, locale: "ru-RU", timezoneId: "Europe/Moscow", trace: "retain-on-failure" },
  projects: [
    { name: "app", testIgnore: /outage/, use: { ...devices["Desktop Chrome"] } },
    // Сбой каталогов включается для всего тестового сервера сразу, поэтому этот файл идёт последним и один.
    { name: "outage", testMatch: /outage/, dependencies: ["app"], use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    command: "npx vite build --outDir .cache/e2e --logLevel warn && npx vite preview --outDir .cache/e2e",
    url: baseURL,
    reuseExistingServer: false,
    timeout: 60_000,
    env: { VITE_SUPABASE_URL: stack.url, VITE_SUPABASE_PUBLISHABLE_KEY: stack.publishableKey },
  },
});
