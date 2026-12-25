import { z } from 'zod'

/** 登录请求体：账号去除首尾空格，密码原样校验（不 trim） */
export const loginSchema = z
  .object({
    account: z.string().trim().min(1).max(64),
    password: z.string().min(1).max(128),
  })
  .strict()
