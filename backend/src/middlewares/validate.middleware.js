import { HttpError } from '../utils/httpError.js'

/** 用 zod schema 校验 req.body，通过后把清洗后的数据挂到 req.validated */
export function validateBody(schema, message = '请求参数不正确') {
  return function validate(req, _res, next) {
    const result = schema.safeParse(req.body)
    if (!result.success) {
      next(new HttpError(400, 'VALIDATION_ERROR', message))
      return
    }
    req.validated = result.data
    next()
  }
}
