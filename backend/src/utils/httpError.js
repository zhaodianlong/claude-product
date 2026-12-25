/** 可预期的业务/HTTP 错误，由统一错误中间件转换为 { error: { code, message } } */
export class HttpError extends Error {
  constructor(status, code, message, options = {}) {
    super(message)
    this.name = 'HttpError'
    this.status = status
    this.code = code
    if (options.headers) this.headers = options.headers
  }
}
