import 'dotenv/config'
import { loadConfig } from './config/env.js'
import { createPool } from './db/pool.js'
import { createApp } from './app.js'

async function main() {
  const config = loadConfig(process.env)
  const pool = createPool(config.db)

  try {
    await pool.query('SELECT 1')
  } catch (error) {
    console.error(
      '[ledger-backend] 无法连接 MySQL：',
      error?.code || error?.message || 'unknown error',
    )
    await pool.end().catch(() => {})
    process.exitCode = 1
    return
  }

  const app = createApp({ config, pool })
  const server = app.listen(config.port, config.host, () => {
    console.log(
      `[ledger-backend] 已启动：http://${config.host}:${config.port}（${config.nodeEnv}）`,
    )
  })

  server.on('error', async (error) => {
    console.error('[ledger-backend] HTTP 服务错误：', error?.message || error)
    await pool.end().catch(() => {})
    process.exit(1)
  })

  let closing = false
  function shutdown(signal) {
    if (closing) return
    closing = true
    console.log(`[ledger-backend] 收到 ${signal}，正在关闭服务…`)

    const forceTimer = setTimeout(() => {
      console.error('[ledger-backend] 关闭超时，强制退出')
      process.exit(1)
    }, 10_000)
    forceTimer.unref()

    server.close(async (error) => {
      clearTimeout(forceTimer)
      await pool.end().catch(() => {})
      process.exit(error ? 1 : 0)
    })
    // 断开空闲的 keep-alive 连接，避免关闭时被挂住
    server.closeIdleConnections?.()
  }

  process.on('SIGINT', () => shutdown('SIGINT'))
  process.on('SIGTERM', () => shutdown('SIGTERM'))
}

main().catch((error) => {
  console.error('[ledger-backend] 启动失败：', error?.message || error)
  process.exit(1)
})
