# 记账运营后台 · 后端服务

个人消费记账后台管理系统的独立 API 服务：Express 5 + MySQL 8 + 服务端会话，只读聚合 `ledger` 库的用户与支出数据，不修改 C 端账单，也不触碰用户密码。

- 默认端口：`8090`（HTTP，`127.0.0.1`）
- 数据源：`ledger_admin` 库中的 4 张后台表 + 4 个只读视图（`v_ledger_*`）
- 业务范围：只统计**用户与支出**，不含收入

## 目录结构

```
backend/
├─ .env.example            环境变量模板（复制为 .env 后填写数据库密码）
├─ scripts/create-admin.mjs 首个（或新增）超级管理员创建脚本
├─ src/
│  ├─ server.js            启动入口：读取 .env → 探测数据库 → 监听端口
│  ├─ app.js               Express 应用装配（helmet / cors / 路由 / 错误处理）
│  ├─ config/env.js        zod 校验环境变量
│  ├─ db/pool.js           mysql2 连接池（会话时区固定 UTC）
│  ├─ middlewares/         会话校验、角色校验、限流、统一错误处理
│  ├─ routes/admin.routes.js 全部 /api/admin/* 路由
│  ├─ schemas/             请求体校验
│  ├─ services/            业务与 SQL（auth / dashboard / users / records / categories / admins / audit）
│  └─ utils/               时间、序列化、加密、事务、错误
└─ tests/                  基于 node:test 的集成测试（真实 MySQL）
```

## 启动

前置条件：

1. Node.js 22+。
2. MySQL 8.0+，且已执行：
   - `005.数据库脚本/ledger_mysql.sql`（已有 `ledger` 库）
   - `007.后台管理系统/数据库脚本/admin_mysql.sql`（创建 `ledger_admin` 库、表、视图、角色）
3. 后台服务使用的数据库账号对 `ledger_admin` 的 `admin_*` 表有读写权限、对 `v_ledger_*` 视图只有 `SELECT` 权限（最小权限授权示例见 `../数据库脚本/README.md`）。

```bash
cd "007.后台管理系统/backend"
npm install
cp .env.example .env         # 填写 DB_PASSWORD 等；Windows 可手动复制
```

创建首个超级管理员（不要使用默认弱密码，密码长度至少 12 位）：

```bash
ADMIN_USERNAME=admin ADMIN_PASSWORD='请替换为强密码' ADMIN_DISPLAY_NAME='超级管理员' npm run create-admin
```

启动：

```bash
npm start        # 生产式启动
npm run dev      # node --watch 开发
curl http://127.0.0.1:8090/health
# {"status":"ok","database":"up"}
```

### 环境变量

| 变量 | 默认值 | 说明 |
|---|---|---|
| `HOST` / `PORT` | `127.0.0.1` / `8090` | 监听地址与端口 |
| `APP_TIMEZONE` | `Asia/Shanghai` | 业务时区：决定「今天」、默认最近 30 天范围、按日/月分组与审计日期筛选 |
| `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` | `127.0.0.1` / `3306` / `root` / — / `ledger_admin` | 后台数据库连接 |
| `DB_CONNECTION_LIMIT` | `5` | 连接池大小 |
| `SESSION_TTL_MINUTES` | `480` | 会话有效期（分钟，5–43200） |
| `LOGIN_MAX_FAILURES` / `LOGIN_LOCK_MINUTES` | `5` / `15` | 连续登录失败上限与临时锁定时长 |
| `LOGIN_RATE_LIMIT_WINDOW_MINUTES` / `LOGIN_RATE_LIMIT_MAX` | `15` / `20` | 登录接口按 IP 内存限流 |
| `CORS_ORIGINS` | 含 `5180`、`5181` | 允许跨域的后台前端来源，逗号分隔 |

> 数据库连接池会在每个新连接上执行 `SET time_zone = '+00:00'`，保证 `CURRENT_TIMESTAMP(3)` 默认值与 JS `Date` 参数都按 UTC 解释（`admin_sessions.expires_at` / `locked_until` 等）。

## 认证与权限

- 后台管理员是独立账号体系（`admin_users`），不复用 C 端 `users` 表。
- 登录成功生成 32 字节随机令牌（64 位小写十六进制），数据库只保存 SHA-256 哈希（`admin_sessions.token_hash`）；客户端通过 `Authorization: Bearer <token>` 携带。
- 每次请求实时联查会话、管理员与角色：会话被撤销、已过期、管理员被禁用或角色被修改都会立即生效。
- 退出登录仅撤销当前会话；禁用管理员、重置密码会撤销该管理员全部未撤销会话。
- 连续输错密码达到 `LOGIN_MAX_FAILURES` 后锁定 `LOGIN_LOCK_MINUTES` 分钟（423 `ACCOUNT_LOCKED`）；账号不存在时同样执行一次 bcrypt 比较，错误文案与错误密码一致（`401 INVALID_CREDENTIALS`）。
- 登录、退出、管理员创建/修改/重置密码及登录失败都会写入 `admin_audit_logs`（不记录密码、令牌、`password_hash`）。
- 至少保留一名启用状态的 `SUPER_ADMIN`：修改最后一名启用的超级管理员角色或禁用会被拒绝（`409 LAST_SUPER_ADMIN`）。

| 角色 | 数据总览 / 分析报表 | 用户 / 账单 / 分类选项 | 分类统计 | 管理员 / 审计日志 |
|---|---|---|---|---|
| `SUPER_ADMIN` 超级管理员 | ✅ | ✅ | ✅ | ✅ |
| `ANALYST` 数据分析员 | ✅ | ✅ | ✅ | ❌ 403 |
| `VIEWER` 查看者 | 仅总览 | ✅ | ❌ 403 | ❌ 403 |

- 路由层用 `requireAdmin` 校验 Bearer 会话；`requireRole(...)` 做角色隔离。
- 前端会按角色隐藏导航，但**权限以后端校验为准**。

## 接口一览

所有接口返回统一信封：成功 `{ "data": ... }`，失败 `{ "error": { "code": "...", "message": "..." } }`。除 `/health` 与 `POST /api/admin/auth/login` 外都需要 Bearer 令牌。`/api/admin/*` 响应均带 `Cache-Control: no-store`。

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| `GET` | `/health` | 公开 | 健康检查与数据库探测 |
| `POST` | `/api/admin/auth/login` | 公开（限流） | 登录：`{ username, password }`，返回 `{ token, tokenType, expiresAt, admin }` |
| `POST` | `/api/admin/auth/logout` | 任意管理员 | 撤销当前会话，返回 `{ loggedOut: true }` |
| `GET` | `/api/admin/auth/me` | 任意管理员 | 当前管理员：`{ admin: { id, username, displayName, role } }` |
| `GET` | `/api/admin/dashboard` | 任意管理员 | 总览聚合；`from`、`to`（默认最近 30 天） |
| `GET` | `/api/admin/analytics` | ANALYST / SUPER_ADMIN | 支出分析，返回结构与 dashboard 相同；`from`、`to` |
| `GET` | `/api/admin/users` | 任意管理员 | 用户列表；`page`、`pageSize`(20/50/100)、`keyword`（账号模糊 / 完整 ID 精确）、`from`、`to`（注册日期，需成对）、`sort`（`createdAt` / `lastLoginAt` / `expense`） |
| `GET` | `/api/admin/users/:id` | 任意管理员 | 用户详情（资料、设置、支出汇总、分类构成、月度趋势、最近 10 笔账单）；可选 `from`、`to`（需成对）仅过滤汇总与分类，月度趋势始终为全部历史 |
| `GET` | `/api/admin/records` | 任意管理员 | 账单列表（只读）；`page`、`pageSize`、`userId`、`account`（模糊）、`categoryId`、`from`、`to`（消费日期，需成对）、`minAmountCents`、`maxAmountCents`、`keyword`（备注模糊） |
| `GET` | `/api/admin/records/:userId/:recordId` | 任意管理员 | 单笔账单详情（复合主键） |
| `GET` | `/api/admin/category-options` | 任意管理员 | 分类筛选下拉选项：按分类 ID 合并所有用户分类，供账单筛选使用 |
| `GET` | `/api/admin/categories` | ANALYST / SUPER_ADMIN | 分类使用统计；`from`、`to`（默认最近 30 天） |
| `GET` | `/api/admin/admins` | SUPER_ADMIN | 管理员列表与角色说明 |
| `POST` | `/api/admin/admins` | SUPER_ADMIN | 新增管理员：`{ username, password, displayName?, roleCode }`，返回 201 `{ admin }` |
| `PATCH` | `/api/admin/admins/:id` | SUPER_ADMIN | 修改显示名 / 角色 / 状态：`{ displayName?, roleCode?, status? }` |
| `POST` | `/api/admin/admins/:id/reset-password` | SUPER_ADMIN | 重置密码：`{ newPassword }`，撤销其全部会话，返回 `{ id }` |
| `GET` | `/api/admin/audit-logs` | SUPER_ADMIN | 审计日志；`page`、`pageSize`、`adminId`、`action`、`result`（`SUCCESS` / `FAILURE` / `DENIED`）、`from`、`to`（需成对） |

### 主要请求与响应约定

- 日期范围 `from`、`to` 都是业务时区（`APP_TIMEZONE`）下的本地 `YYYY-MM-DD`，两端闭区间；`from` 不能晚于 `to`。总览 / 分析 / 分类统计允许只传一端（另一端按今天或默认 30 天推算），用户注册、账单、审计日志与用户详情范围必须成对传入。
- 金额一律为整数「分」；`minAmountCents` / `maxAmountCents` 必须是非负整数。
- 分页：`page` 从 1 开始；`pageSize` 只允许 `20 / 50 / 100`，默认 20。
- 管理员账号规则：用户名 3–64 位不含空白、密码 12–128 位、显示名最多 64 位、用户名唯一（重复返回 `409 USERNAME_TAKEN`）。
- 未知或非本人路径统一按不存在处理；无权限返回 `403 FORBIDDEN`，登录态无效返回 `401 UNAUTHORIZED`。

### 聚合口径

- 所有统计实时查询 `v_ledger_*` 视图，不创建汇总表。
- `GET /api/admin/dashboard` 返回：
  - `metrics`：累计用户、区间新增用户、活跃用户（区间内有登录记录）、记账用户、区间支出总额、账单笔数、单笔均值、用户人均支出、记账用户人均、最高单日支出（并列取较晚日期）；
  - `userTrend`、`expenseTrend`：范围内**完整**逐日数组（无数据日期补 0）；
  - `topCategories`：范围支出前 10 分类（含图标、颜色、金额、笔数、占比）；
  - `topUsers`：范围支出前 10 用户；
  - `recentUsers`、`recentRecords`：全站最近注册用户与最近创建账单。
- `GET /api/admin/categories` 返回每个分类的拥有用户数（`ownerCount`）、区间使用人数（`usedByUsers`）、区间账单数（`recordCount`）与区间支出金额（`totalCents`）。
- 审计日志动作：`LOGIN_SUCCESS`、`LOGIN_FAILED`、`LOGOUT`、`CREATE_ADMIN`、`UPDATE_ADMIN`、`RESET_ADMIN_PASSWORD`。

## 只读与安全边界

- 后台服务只查询 `v_ledger_users`、`v_ledger_categories`、`v_ledger_record_detail`、`v_ledger_user_settings`，**不查询 `ledger.users.password_hash`**，也不向 `ledger` 库写入任何数据。
- `admin_audit_logs` 只追加，接口不提供修改/删除。
- 管理员不物理删除，只通过 `status = DISABLED` 禁用；禁用与重置密码会撤销其全部会话。
- 数据库账号最小权限授权示例见 `../数据库脚本/README.md`。

## 测试（可选）

```bash
npm test
```

`tests/admin.test.js` 使用 Node 内置测试运行器直连真实 MySQL：自建临时管理员（`t_*`）以及 2001-03 历史日期的 C 端测试用户/分类/账单，执行后按外键顺序清理，不影响现有 demo 数据。运行前需存在 `.env`、MySQL 可连、`ledger_admin` 已建表且视图可读。

## 尚未实现（与功能规划对应）

- CSV 导出接口（P1 中的导出未开放）
- 独立的系统健康检查页面（仅保留 `GET /health`）
- 管理员删除、注册 / 找回密码 / 自助修改密码
- 对 C 端数据的任何写操作（后台定位为只读运营分析）
