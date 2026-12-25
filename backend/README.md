# 个人消费记账 · 后端（登录、首页与统计接口）

基于 **Express 5 + MySQL 8 + Bearer JWT** 的纯 JavaScript（ESM）后端。当前已覆盖：

- 登录与登录态校验
- 首页：月度概览、账单列表、新增 / 编辑 / 删除账单，以及分类、设置读取
- 统计页：月度汇总、分类占比、每日趋势

- 运行环境：Node.js 22+、MySQL 8.0.16+
- 数据库：[`005.数据库脚本/ledger_mysql.sql`](../005.数据库脚本/ledger_mysql.sql) 创建的 `ledger` 库
- 默认地址：`http://127.0.0.1:3000`

> `vue-bill` 默认已切换到 Java 版 [`006.Java后端`](../006.Java后端/)（端口 8080，接口契约与本目录一致）；本目录仍可独立运行（端口 3000），在前端设置 `VITE_API_BASE_URL=http://127.0.0.1:3000` 即可切回。分类管理、本机备份与恢复仍使用浏览器 `ledger.v1.data`，两套后端都不涉及。

## 技术选型

| 依赖 | 用途 |
|---|---|
| `express` 5 | HTTP 框架；async 路由抛出的异常会自动交给错误中间件 |
| `mysql2` | MySQL 连接池与参数化查询（`execute` 预处理，防 SQL 注入） |
| `bcryptjs` | 校验 `users.password_hash`（bcrypt 哈希，支持 `$2a$` / `$2b$` / `$2y$`） |
| `jsonwebtoken` | 签发和校验 HS256 JWT |
| `zod` | 环境变量与登录请求体校验 |
| `helmet` / `cors` / `express-rate-limit` | 安全响应头、跨域白名单、登录限流 |
| `dotenv` | 读取 `.env` |

业务输入（账单、月份）在 `src/schemas/record.schema.js` 与 `src/utils/datetime.js` 中逐项校验，以便返回明确的中文错误信息。测试使用 Node 内置 `node:test` 和 `fetch`。

## 快速开始

```bash
cd backend
npm install
cp .env.example .env      # Windows 可复制后修改；本机已生成可直接运行的 .env
npm run dev               # 开发模式，node --watch
npm start                 # 普通启动
npm test                  # 集成测试（18 项，需要本机 MySQL）
```

`.env` 已加入 `.gitignore`，不要提交。关键配置：

| 变量 | 说明 | 默认值 |
|---|---|---|
| `HOST` / `PORT` | 监听地址与端口 | `127.0.0.1` / `3000` |
| `APP_TIMEZONE` | 业务日期、月份、“今天”和账单记录时间使用的 IANA 时区 | `Asia/Shanghai` |
| `CORS_ORIGINS` | 允许跨域的前端来源，逗号分隔 | `http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:5179,http://localhost:5179` |
| `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` | MySQL 连接信息 | `127.0.0.1` / `3306` / 必填 / 空 / `ledger` |
| `DB_CONNECTION_LIMIT` | 连接池大小 | `10` |
| `JWT_SECRET` | JWT 签名密钥，至少 32 个字符 | 必填 |
| `JWT_EXPIRES_IN` | 令牌有效期，如 `7d`、`12h`、`3600` | `7d` |
| `JWT_ISSUER` / `JWT_AUDIENCE` | 签发者与受众，校验时强制匹配 | `ledger-api` / `ledger-web` |
| `LOGIN_RATE_LIMIT_WINDOW_MINUTES` / `LOGIN_RATE_LIMIT_MAX` | 登录限流窗口（分钟）与次数 | `15` / `10` |

启动时会先校验环境变量（含时区）并 `SELECT 1` 探测数据库；配置错误或连不上数据库会直接退出。

> 本地测试数据包含账号 `demo` / `demo123456`。`users.password_hash` 保存 bcrypt 哈希；后续实现注册时请用 `bcryptjs.hash(password, 10~12)`。

## 通用约定

- 除 `/health` 与 `/api/auth/login` 外，所有接口都需要请求头 `Authorization: Bearer <token>`。
- 成功响应：`{ "data": ... }`；失败响应：`{ "error": { "code": "...", "message": "..." } }`。
- 所有 `/api/*` 响应都带 `Cache-Control: no-store`（令牌与财务数据不允许缓存）。
- 金额字段统一以**分**为单位的整数（如 `3200` 表示 32.00 元）；接口使用 camelCase，与前端 `vue-bill/src/types/ledger.ts` 一致。
- 用户主键 `BIGINT` 以字符串返回。
- 月份参数 `month=YYYY-MM` 省略时取当前月；早于 `2000-01`、晚于当前月或格式错误返回 `400 VALIDATION_ERROR`。
- 所有查询和修改都带 `user_id = 当前登录用户`，访问他人账单统一返回 `404 NOT_FOUND`，不泄露是否存在。
- 日期、月份与“今天”的判断以 `APP_TIMEZONE` 为准（默认 `Asia/Shanghai`）。

## API 说明

### 1. 健康检查

`GET /health`（无需登录）

```json
{ "status": "ok", "database": "up" }
```

数据库不可用时返回 `503` 与 `{ "status": "error", "database": "down" }`。

### 2. 登录

`POST /api/auth/login`

```json
{ "account": "demo", "password": "demo123456" }
```

成功 `200`：

```json
{
  "data": {
    "token": "eyJhbGciOiJIUzI1NiIs...",
    "tokenType": "Bearer",
    "expiresAt": "2027-01-01T03:31:40.000Z",
    "user": { "id": "1", "account": "demo" }
  }
}
```

- 账号去除首尾空格，按数据库排序规则不区分大小写；密码不 trim。
- 成功后将 `users.last_login_at` 更新为 UTC 当前时间。
- 账号不存在与密码错误统一返回 `401 INVALID_CREDENTIALS`（「账号或密码错误」），并对不存在的账号执行哑哈希比较，避免通过响应时间枚举账号。

### 3. 当前登录用户

`GET /api/auth/me`

成功 `200`：

```json
{
  "data": {
    "user": {
      "id": "1",
      "account": "demo",
      "lastLoginAt": "2026-12-25T03:31:40.562Z"
    }
  }
}
```

令牌缺失、格式错误、签名不符、过期或用户已删除时返回 `401 UNAUTHORIZED`。

### 4. 退出登录

无状态 Bearer JWT，**没有服务端退出接口**：前端删除本地 token 即可；已签发的 token 在 `expiresAt` 前仍有效。需要立即失效时改用数据库 Session 或令牌黑名单（未实现）。

### 5. 分类列表

`GET /api/categories`

返回当前用户的分类，按 `sort_order` 升序（「其他」固定最后）：

```json
{
  "data": {
    "categories": [
      { "id": "c_food", "name": "餐饮", "icon": "🍜", "color": "#DB4241", "order": 1, "preset": true },
      { "id": "c_other", "name": "其他", "icon": "📦", "color": "#8A9099", "order": 14, "preset": true }
    ]
  }
}
```

> 当前只提供读取，分类的新增 / 编辑 / 排序 / 删除接口不在本次范围内。

### 6. 用户设置

`GET /api/settings`

```json
{
  "data": {
    "settings": {
      "lastCategoryId": "c_food",
      "lastPayment": null,
      "lastBackupAt": null
    }
  }
}
```

`lastCategoryId` 会在新增、编辑账单时自动更新为该账单的分类（在同一事务内），无需前端单独 PATCH；`lastPayment` 为 P1 预留字段。

### 7. 首页聚合

`GET /api/home?month=YYYY-MM`

一次返回首页所需内容：月度概览、按日期倒序的账单、分类列表与设置。

```json
{
  "data": {
    "month": "2026-12",
    "isCurrentMonth": true,
    "summary": { "totalCents": 23330, "count": 5, "todayTotalCents": 3600 },
    "records": [
      {
        "id": "r_test_002",
        "amount": 3200,
        "categoryId": "c_food",
        "date": "2026-12-25",
        "time": "12:30",
        "note": "午餐 牛肉面",
        "payment": null,
        "createdAt": "2026-12-25T03:14:33.231Z",
        "updatedAt": "2026-12-25T03:14:33.231Z",
        "category": { "id": "c_food", "name": "餐饮", "icon": "🍜", "color": "#DB4241", "order": 1, "preset": true }
      }
    ],
    "categories": [ "..." ],
    "settings": { "lastCategoryId": "c_food", "lastPayment": null, "lastBackupAt": null }
  }
}
```

- 排序：`date DESC → time DESC → createdAt DESC → id DESC`。
- `todayTotalCents` 是当月内今天（`APP_TIMEZONE`）的支出合计；查询历史月份时为 `0`。
- 查询无记录的月份返回空数组与全 0 概览。

### 8. 账单列表（按月）

`GET /api/records?month=YYYY-MM`

返回结构与 `/api/home` 去掉 `categories`、`settings` 后相同：

```json
{
  "data": {
    "month": "2026-12",
    "isCurrentMonth": true,
    "summary": { "totalCents": 23330, "count": 5, "todayTotalCents": 3600 },
    "records": [ "..." ]
  }
}
```

### 9. 单条账单

`GET /api/records/:id`

```json
{ "data": { "record": { "id": "r_test_002", "amount": 3200, "category": { "..." : "..." } } } }
```

账单不存在或属于其他用户时返回 `404 NOT_FOUND`。

### 10. 新增账单

`POST /api/records`

```json
{ "amount": 3200, "categoryId": "c_food", "date": "2026-12-25", "note": "午餐 牛肉面" }
```

成功 `201`：`{ "data": { "record": { ... } } }`。

- `amount`：整数，单位分，`1 ~ 99999999`。
- `categoryId`：必须是当前用户已有的分类。
- `date`：真实日历日期 `YYYY-MM-DD`，不早于 `2000-01-01`、不晚于今天（`APP_TIMEZONE`）。
- `note`：可选字符串，去除首尾空格，最多 100 个 Unicode 码点；不传按空字符串处理。
- 只接受以上四个字段，传 `time`、`payment` 等额外字段返回 `400`。
- 服务端生成账单 ID（`r_` + 时间戳 base36 + 6 位随机字符）与 `time`（当前 `APP_TIMEZONE` 的 `HH:mm`，秒为 00），`payment` 为 `NULL`。
- 与更新 `user_settings.last_category_id` 在同一事务内完成。
- 单用户账单上限 10,000 笔，超过返回 `409 RECORD_LIMIT_REACHED`。

### 11. 编辑账单

`PUT /api/records/:id`

请求体与新增完全相同（整体替换金额、分类、日期、备注；不传 `note` 会清空备注）：

```json
{ "amount": 4567, "categoryId": "c_medical", "date": "2026-12-25", "note": "修改后的备注" }
```

成功 `200`：`{ "data": { "record": { ... } } }`。

- `time`、`createdAt`、`payment` 保持不变，`updatedAt` 自动更新；传 `time` 字段会被拒绝。
- 同步更新 `user_settings.last_category_id`。
- 账单不存在或不属于当前用户返回 `404`。

### 12. 删除账单

`DELETE /api/records/:id`

成功 `200`：`{ "data": { "id": "r_xxx" } }`；不存在或非本人返回 `404`。删除不修改 `last_category_id`。

### 13. 月度统计

`GET /api/stats?month=YYYY-MM`

统计页所需的全部数据：

```json
{
  "data": {
    "month": "2026-12",
    "isCurrentMonth": true,
    "daysInMonth": 31,
    "summary": {
      "totalCents": 23330,
      "count": 5,
      "avgCents": 933,
      "todayTotalCents": 3600,
      "maxDay": { "date": "2026-12-24", "totalCents": 8900 }
    },
    "categories": [
      { "category": { "id": "c_shopping", "name": "购物", "icon": "🛒", "color": "#CA4BB5", "order": 4, "preset": true }, "totalCents": 8900, "percentage": 38.1483 },
      { "category": { "id": "c_medical", "name": "医疗", "icon": "💊", "color": "#DB4241", "order": 8, "preset": true }, "totalCents": 6330, "percentage": 27.1324 }
    ],
    "dailyTrend": [
      { "day": 1, "date": "2026-12-01", "totalCents": 0 },
      { "day": 24, "date": "2026-12-24", "totalCents": 8900 },
      { "day": 25, "date": "2026-12-25", "totalCents": 3600 }
    ]
  }
}
```

- `avgCents`：当前月 = 总支出 ÷ 已过天数（含今天，按 `APP_TIMEZONE`），过去月份 = 总支出 ÷ 当月总天数，四舍五入到分；无记录时为 `0`。
- `maxDay`：金额最大的一天；并列时取日期较晚的一天；无记录时为 `null`。
- `categories`：只包含有账单的分类，按金额降序排列，金额相同按分类 `order` 升序；`percentage` 为 0–100 的原始数值（前端保留 1 位小数展示），合计可能因浮点略有误差。
- `dailyTrend`：固定返回 1 日到月末的完整数组，没有支出的日期 `totalCents` 为 0。
- 没有账单的月份返回全 0 概览、`maxDay: null`、`categories: []` 与全 0 的 `dailyTrend`。

### 错误码汇总

| HTTP | `error.code` | 场景 |
|---|---|---|
| 400 | `VALIDATION_ERROR` | 请求体、字段、月份不合法；分类不存在；日期超范围等 |
| 400 | `INVALID_JSON` | 请求体不是合法 JSON |
| 401 | `INVALID_CREDENTIALS` | 登录账号或密码错误 |
| 401 | `UNAUTHORIZED` | 未登录、令牌无效 / 过期、用户已不存在 |
| 404 | `NOT_FOUND` | 接口不存在、账单不存在或不属于当前用户 |
| 409 | `RECORD_LIMIT_REACHED` | 当前用户账单已达 10,000 笔 |
| 413 | `PAYLOAD_TOO_LARGE` | 请求体超过 10 KB |
| 429 | `TOO_MANY_REQUESTS` | 同一 IP 登录尝试过于频繁 |
| 500 | `INTERNAL_ERROR` | 未预期异常（不返回堆栈和 SQL 细节） |

## 前端接入

### 已接入：登录、首页、统计

- 登录：`vue-bill/src/lib/api.ts` 调用 `POST /api/auth/login` 与 `GET /api/auth/me`，token 存在 `sessionStorage`；路由守卫首次导航调用 `/api/auth/me`，401/403 清除会话并跳回登录页，网络异常保留未过期的本地会话。
- 首页：`vue-bill/src/lib/ledgerApi.ts` + `src/stores/ledgerRemote.ts` 调用 `GET /api/home?month=`；新增 / 编辑 / 删除调用 `POST /api/records`、`PUT /api/records/:id`、`DELETE /api/records/:id`，成功后清空缓存并重新拉取首页与统计。
- 统计：调用 `GET /api/stats?month=`；记一笔弹层的分类与默认分类来自首页响应，若从其他页面直接打开则按需请求 `/api/categories`、`/api/settings`。
- 任意接口返回 401/403 时前端清除登录态并跳回登录页；后端地址由 `VITE_API_BASE_URL` 配置（默认 `http://127.0.0.1:3000`）。
- 端到端测试会启动本后端的独立实例（端口 3100、调高登录限流），前端以 5179 运行；测试账号通过 `mysql2` 从 `demo` 复制密码哈希与分类创建，结束后清理。

### 仍在本机（尚未接入）

1. **分类管理页**：新增 / 编辑 / 排序 / 删除仍读写浏览器 `ledger.v1.data`，不会同步到后端分类；后端的 `/api/categories` 当前只读。
2. **备份导出 / 恢复**：仍是本机 JSON 备份，不包含后端账单；后端没有备份导入导出接口。
3. **旧数据迁移**：已有的本机 `ledger.v1.data` 账单还没有导入 MySQL 的迁移工具或接口。

## 目录结构

```
backend/
├─ .env.example                 环境变量模板（.env 不提交）
├─ .gitignore
├─ package.json
├─ src/
│  ├─ server.js                 进程入口：配置、探测数据库、HTTP、优雅退出
│  ├─ app.js                    组装 Express：安全头、CORS、JSON、路由、错误处理
│  ├─ config/env.js             环境变量校验（含 APP_TIMEZONE）
│  ├─ db/pool.js                mysql2 连接池（UTC、BIGINT 字符串）
│  ├─ routes/                   auth / categories / settings / home / records / stats
│  ├─ controllers/              各资源的请求处理
│  ├─ services/
│  │  ├─ auth.service.js        登录校验、令牌签发、当前用户
│  │  ├─ record.service.js      分类、设置、账单 CRUD、首页月度列表
│  │  └─ stats.service.js       月度汇总、分类占比、每日趋势
│  ├─ schemas/                  auth（zod）、record（业务字段校验）
│  ├─ middlewares/              JWT、限流、请求体校验、统一错误
│  └─ utils/                    HttpError、JWT、日期时区、ID、事务
└─ tests/
   ├─ auth.test.js              登录与 /me（8 项）
   └─ ledger.test.js            首页、账单与统计（10 项）
```

## 测试覆盖

`npm test` 共 18 项集成测试，连接本机 MySQL 运行；测试会自建临时用户并在结束后清理（按 RESTRICT 外键顺序删除），不依赖也不改动 `demo` 的数据。

- `auth.test.js`（8 项）：配置校验、健康检查、请求体校验、错误凭据统一响应、登录成功与 JWT 校验、/me 各类无效令牌、登录限流、CORS 预检。
- `ledger.test.js`（10 项）：
  1. 首页与统计接口全部要求登录，响应带 `no-store`
  2. 分类与设置按用户返回、字段与前端一致
  3. 新增账单：ID / 时间自动生成、分类设置同步、金额/日期/备注/额外字段等校验
  4. 首页列表：用户与月份隔离、排序、概览、默认月份、非法月份
  5. 首页聚合接口：一次返回概览、账单、分类与设置
  6. 单条查询与编辑：仅本人可访问、保留 `time` / `createdAt`、同步设置、非法输入
  7. 删除：仅本人可删、重复删除 404、概览更新
  8. 统计：上个月 fixture 的总计、日均、最高单日并列取较晚日期、分类占比、每日趋势
  9. 统计：当前月按已过天数算日均、空月份结构、跨用户隔离、非法月份
  10. CORS 预检允许 `PUT` / `DELETE` 与 `Authorization`

## 当前范围与后续

已实现：登录、登录态校验、分类与设置读取、首页聚合、账单按月查询与增删改、月度统计、限流、CORS、时区处理、统一错误与测试。

未实现：

- 分类的新增 / 编辑 / 排序 / 删除（分类管理页）
- 数据备份导出 / 导入接口（当前仍是前端本地 JSON 备份）
- 注册、找回密码、修改密码、服务端强制下线
- 账单 8,000 笔备份提醒的显式状态（可由前端根据总数推导）
- 旧版本机账单数据（`ledger.v1.data`）迁移到后端数据库
