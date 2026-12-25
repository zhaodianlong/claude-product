import { fileURLToPath } from 'node:url'
import { defineConfig } from '@playwright/test'

const PORT = 5179
const BACKEND_PORT = 3100
const baseURL = `http://127.0.0.1:${PORT}`
const backendURL = `http://127.0.0.1:${BACKEND_PORT}`
// 端到端测试针对 006.Java后端（Spring Boot，默认 8080，这里用独立测试端口 3100）
const backendDir = fileURLToPath(new URL('../006.Java后端', import.meta.url))

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 7_000 },
  reporter: [['list']],
  use: {
    baseURL,
    channel: 'chrome',
    viewport: { width: 390, height: 844 },
    locale: 'zh-CN',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      // 前端开发服务器：把接口地址指向本套测试专用的 Java 后端端口，避免干扰本地 8080 服务
      command: `npm run dev -- --port ${PORT} --host 127.0.0.1`,
      url: baseURL,
      reuseExistingServer: true,
      timeout: 60_000,
      env: {
        ...(process.env as Record<string, string>),
        VITE_API_BASE_URL: backendURL,
      },
    },
    {
      // 启动 Java 后端；需要当前环境能找到 JDK 21（JAVA_HOME）与 Maven（PATH），
      // 并且 006.Java后端/.env 已配置可连接的 MySQL。
      command: 'mvn -q -DskipTests spring-boot:run',
      cwd: backendDir,
      url: `${backendURL}/health`,
      reuseExistingServer: true,
      timeout: 180_000,
      env: {
        ...(process.env as Record<string, string>),
        PORT: String(BACKEND_PORT),
        APP_TIMEZONE: 'Asia/Shanghai',
        CORS_ORIGINS:
          'http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:5179,http://localhost:5179',
      },
    },
  ],
})
