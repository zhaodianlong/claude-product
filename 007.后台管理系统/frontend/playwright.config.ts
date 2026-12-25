import { fileURLToPath } from 'node:url'
import { defineConfig } from '@playwright/test'

const backendDir = fileURLToPath(new URL('../backend', import.meta.url))
const frontendDir = fileURLToPath(new URL('.', import.meta.url))

const baseEnv = Object.fromEntries(
  Object.entries(process.env).filter(([, value]) => value !== undefined),
) as Record<string, string>

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5181',
    channel: 'chrome',
    headless: true,
    viewport: { width: 1440, height: 900 },
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'npm start',
      cwd: backendDir,
      url: 'http://127.0.0.1:8091/health',
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        ...baseEnv,
        PORT: '8091',
        NODE_ENV: 'test',
        LOGIN_RATE_LIMIT_MAX: '10000',
        CORS_ORIGINS: 'http://127.0.0.1:5181,http://localhost:5181',
      },
    },
    {
      command: 'npm run dev -- --port 5181 --strictPort',
      cwd: frontendDir,
      url: 'http://127.0.0.1:5181',
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        ...baseEnv,
        VITE_API_BASE_URL: 'http://127.0.0.1:8091',
      },
    },
  ],
})
