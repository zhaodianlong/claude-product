import { HttpError } from '../utils/httpError.js'

export function notFoundHandler(_req, _res, next) {
  next(new HttpError(404, 'NOT_FOUND', '接口不存在'))
}

// Express 依靠 4 个参数识别错误处理中间件，_next 不能省略
export function errorHandler(error, req, res, _next) {
  if (res.headersSent) {
    _next(error)
    return
  }

  if (error?.type === 'entity.parse.failed') {
    res.status(400).json({
      error: { code: 'INVALID_JSON', message: '请求体不是有效的 JSON' },
    })
    return
  }

  if (error?.type === 'entity.too.large') {
    res.status(413).json({
      error: { code: 'PAYLOAD_TOO_LARGE', message: '请求体过大' },
    })
    return
  }

  if (error instanceof HttpError) {
    if (error.headers) res.set(error.headers)
    res.status(error.status).json({
      error: { code: error.code, message: error.message },
    })
    return
  }

  // 未预期的异常只记录服务端日志，不把 SQL、堆栈等细节返回给客户端
  console.error('[ledger-backend] 未处理异常：', req.method, req.originalUrl, error)
  res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: '服务器内部错误，请稍后重试' },
  })
}
