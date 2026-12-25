import { HttpError } from '../common/httpError.js'

export function notFoundHandler(_req, _res, next) {
  next(new HttpError(404, 'NOT_FOUND', '接口不存在'))
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    next(error)
    return
  }

  if (error?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'INVALID_JSON', message: '请求体不是有效的 JSON' } })
    return
  }
  if (error?.type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: '请求体过大' } })
    return
  }
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: { code: error.code, message: error.message } })
    return
  }

  console.error('[admin-backend] 未处理异常：', req.method, req.originalUrl, error)
  res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: '服务器内部错误，请稍后重试' },
  })
}
