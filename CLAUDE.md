# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 仓库现状（先看这里）

个人消费记账 Web 应用（中文界面），仓库里同时存在两条实现线：

| 目录 | 内容 | 状态 |
|---|---|---|
| `001.产品PRD/` | 原始 PRD（文档 V1.1、产品 V1.0），功能与规则的源头 | 参考 |
| `UI/` | 7 个新版视觉/交互原型（静态 HTML，Tailwind CDN，写死 2026-12-24 和示例数据） | `vue-bill` 的视觉与文案基线；不是运行时代码 |
| `vue-bill/` | Vue 3 + Vite + TypeScript 新版前端（独立 Git 仓库） | 当前主前端 |
| `backend/` | Express 5 后端（ESM JavaScript） | 保留的第二套后端，默认 3000；接口与 Java 版一致 |
| `005.数据库脚本/` | MySQL 8.0+ 建表脚本 `ledger_mysql.sql` 与设计说明 | 后端数据源 |
| `006.Java后端/` | Spring Boot 3.5 + MyBatis-Plus + Spring Security OAuth2 Resource Server（JWT） | 当前主后端，默认 8080：登录、首页、账单、统计、分类/设置读取 |
| `007.后台管理系统/` | 独立后台管理系统：功能规划、`ledger_admin` 库脚本、Express 5 API（`backend/`）、Vue 3 + TS 前端（`frontend/`） | 已实现用户与支出只读运营后台，默认 8090 / 5180 |
| `002.网站源码/` + `004.测试/` | 旧版纯静态实现（原 P0 功能）与 Node + 无头 Chrome 验收脚本 | 历史实现，仍可运行 |
| `003.生成艺术/` | 旧版装饰图（花瓣累加）的来源与 p5.js 查看器 | 仅供 `002` 使用 |

**最重要的现状：数据源处于分阶段迁移中。**

- **走后端 MySQL**：登录、首页（账单列表/概览/新增/编辑/删除）、统计页。`vue-bill/src/stores/ledgerRemote.ts` 是这些页面的唯一数据源，按登录账号隔离。
- **仍走浏览器 localStorage**：分类管理页、本机 JSON 备份与恢复、备份提醒、「我的」页的分类数量/上次备份，以及 `AppShell` 的本地损坏/存储不可用提示。它们仍使用 `ledger.v1.data`（`src/stores/ledger.ts`）。
- 所以在 `vue-bill` 里改分类**不会**同步到后端；记一笔弹层读的是后端分类；本机备份也不包含后端账单。触碰这些功能前先判断属于哪一侧。

其他需要知道的事实：

- 根目录 `README.md` 只覆盖 `002/003/004`，内容已落后；以本文件和各模块 README 为准。
- 只有 `vue-bill/` 是 Git 仓库（`main`、`feat/vue-bill`，origin 指向 `github.com/zhaodianlong/vibeCoding-bill`）；根目录、`backend/`、`006.Java后端/`、`007.后台管理系统/` 都不是 Git 仓库。
- `007.后台管理系统/` 是**独立**的运营后台：自己的 `ledger_admin` 库（4 张后台表 + 4 个只读视图）、自己的管理员账号与会话，不修改 `vue-bill` / `006.Java后端` 代码，运行时只通过 `v_ledger_*` 视图读取 `ledger` 库（不含 `users.password_hash`），不写入 C 端数据。范围只统计用户与支出，不含收入。后台本地联调管理员账号由 `backend/scripts/create-admin.mjs` 创建（本机已有，勿把密码写入仓库文档）；`backend/.env` 与 `frontend/.env` 均被忽略。
- 本机存在 `backend/.env`、`006.Java后端/.env` 与 `007.后台管理系统/backend/.env`（数据库连接、JWT 密钥或后台配置）；`vue-bill` 与 `007.后台管理系统/frontend` 如需覆盖接口地址可自行创建 `.env`（模板 `.env.example`）；这些文件都被 `.gitignore` 忽略，**不要提交**。
- 本地 `ledger` 库里只有一个手工插入的测试账号 `demo / demo123456`（bcrypt 哈希）及其 14 个分类和若干示例账单（原始 5 笔，之后可能被手工增删）。`005.数据库脚本/ledger_mysql.sql` 只建表，不包含这份测试数据；端到端测试依赖 `demo` 账号存在。
- `006.Java后端/`（目录名实际为 `006.Java后端`）是当前主后端，`vue-bill` 默认请求 `http://127.0.0.1:8080`；接口与 Node 版对齐（登录、`/me`、健康检查、首页聚合、账单 CRUD、统计、分类只读、设置读取），前端端到端测试会启动它的独立实例（3100）。技术栈为 Spring Boot 3.5.16 + MyBatis-Plus 3.5.19 + Spring Security OAuth2 Resource Server（HS256 JWT）；通过 `spring.config.import` 读取项目根 `.env`（由 `.env.example` 生成、已忽略）；`mvn test` 13 项，集成测试连真实 MySQL 自建并清理 `it_` / `ledger_` 临时用户。运行 Maven 前确保 `JAVA_HOME=D:\jdk-21` 且 `D:\apache-maven-3.10.3\bin` 在 PATH 中（旧终端需重启或手动设置）。Java 版尚无登录限流、分类 CRUD、备份接口。

## 常用命令

需要 Node 22+、JDK 21（本机 `D:\jdk-21`）、Maven 3.10+（本机 `D:\apache-maven-3.10.3`）、MySQL 8.0.16+、本机 Google Chrome（Playwright 使用 `channel: 'chrome'`）。

### 当前主应用（`vue-bill` + `006.Java后端`）

```bash
# 数据库（全新环境）：先建库建表
mysql --default-character-set=utf8mb4 -u root -p < 005.数据库脚本/ledger_mysql.sql

# Java 后端（前端默认请求它，端口 8080）
cd 006.Java后端
mvn spring-boot:run        # http://127.0.0.1:8080，读取 006.Java后端/.env
mvn test                   # 13 项测试：2 单元 + 11 集成（真实 MySQL）

# 前端
cd ../vue-bill
npm install
npm run dev        # http://127.0.0.1:5173，默认请求 VITE_API_BASE_URL=http://127.0.0.1:8080
npm run typecheck  # vue-tsc --noEmit
npm run test       # Vitest，74 项单元测试，不依赖后端
npm run build      # vue-tsc --noEmit && vite build
npm run preview
npm run test:e2e   # Playwright，18 项真实前后端端到端测试（针对 Java 后端）
```

- Node 版后端仍保留：`cd backend && npm install && npm run dev`（3000）；在前端设置 `VITE_API_BASE_URL=http://127.0.0.1:3000` 即可切回。Node 测试：`npm test`（18 项）、单文件 `node --test tests/auth.test.js`、单用例 `node --test --test-name-pattern="统计" tests/ledger.test.js`。
- Java 单用例：`mvn -Dtest=LedgerIntegrationTest test` 或 `mvn -Dtest=LedgerIntegrationTest#homeAggregatesMonthRecordsCategoriesAndSettings test`。Maven 命令要求进程环境里有 `JAVA_HOME` 与 Maven `bin`，旧终端需重启或手动设置。
- 前端单文件：`npx vitest run tests/unit/ledger-remote.spec.ts`；单个端到端用例：`npx playwright test tests/e2e/app.spec.ts -g "统计口径"`。
- `npm run test:e2e` 自动启动**前端 5179** 与**独立 Java 测试后端 3100**（`mvn -q -DskipTests spring-boot:run`，`PORT=3100`，`VITE_API_BASE_URL=http://127.0.0.1:3100`），不干扰 8080/3000 上的服务；已有 5179 服务会被复用，注意其接口地址是否指向 3100。运行测试的终端需要能找到 JDK 21 与 Maven。
- 端到端测试前提：`006.Java后端/.env` 存在、MySQL 可连、`ledger` 库有 `demo` 账号及其分类。`tests/e2e/support.ts` 用 `mysql2` 读取 `.env`（不存在时回退 `backend/.env`），为每个用例从 `demo` 复制 `password_hash` 与 14 个分类创建临时账号，结束后按外键顺序删除。
- 新增/修改后端接口时要同时维护 Java 与 Node 两套实现（或明确只改哪一套），并同步对应 README 的接口表；改前端数据流后同步 `vue-bill/README.md`。

### 后台管理系统（`007.后台管理系统`，独立前后端）

```bash
cd 007.后台管理系统/backend
npm install
npm start                 # http://127.0.0.1:8090，读取 backend/.env
npm test                  # 41 项 node:test 集成测试（真实 MySQL，自建 t_* 管理员与 2001-03 临时账单并清理）
ADMIN_USERNAME=xxx ADMIN_PASSWORD='至少12位' npm run create-admin

cd ../frontend
npm install
npm run dev               # http://127.0.0.1:5180，默认请求 http://127.0.0.1:8090
npm run typecheck         # vue-tsc --noEmit
npm run build             # 类型检查 + vite build
npm test                  # 21 项 Vitest 单元测试
npm run test:e2e          # 11 项 Playwright E2E，自动启动 5181 前端 + 8091 测试后端
```

- E2E 使用本机 Chrome（`channel: 'chrome'`），`tests/e2e/support.ts` 用 `mysql2` 读取 `backend/.env` 直连 MySQL，创建 `e2e_` 临时管理员与临时 C 端用户/分类/账单，结束后清理；依赖 `ledger_admin` 已按 `数据库脚本/admin_mysql.sql` 建好（本机已执行，`ledger` 库只有 `demo`）。E2E 不复用已有服务（`reuseExistingServer: false`），运行前确保 5181 / 8091 空闲；测试后端会把 `CORS_ORIGINS` 覆盖为 5181。修改前端端口时需同步 `007.后台管理系统/backend/.env` 的 `CORS_ORIGINS`。
- 首次部署：先执行 `007.后台管理系统/数据库脚本/admin_mysql.sql`（依赖 `ledger` 库），再创建管理员；详见 `007.后台管理系统/README.md`、`backend/README.md`、`frontend/README.md`。
- 不要修改 `vue-bill/` 或 `006.Java后端/` 来适配后台；后台接口为独立 `/api/admin/*`，前端为独立工程。

### 旧版静态应用（`002`）

没有构建、lint、包管理器。

```bash
node 002.网站源码/serve.mjs                # http://localhost:5173，只监听本机
node 002.网站源码/serve.mjs 8080
HOST=0.0.0.0 node 002.网站源码/serve.mjs   # 允许局域网访问

# 先让服务器在 5173 跑着，然后在 004.测试/ 目录执行：
node e2e.mjs          # 176 项端到端验收
node layout.mjs       # 320/390/430/768/1280 布局，65 项
node misc.mjs         # 焦点、存储、损坏数据、容量、file://、微信环境，15 项
node render-art.mjs   # 从 003 查看器导出两张 webp 到 002.网站源码/assets（需联网加载 p5.js CDN）
```

- 旧测试脚本没有单用例过滤参数，一个文件就是一个整体；失败看 `FAIL` 行和 `004.测试/_output/shots/`。
- `e2e.mjs` 大量断言依赖运行当天日期（昨天、上月 15 号、前天等），每月 1–2 号部分检查可能不成立，不是回归。
- Chrome 不在默认路径时用环境变量 `CHROME` 指定。

## 架构

### 当前数据规则（跨模块）

- 金额一律整数「分」；单笔上限 `99999999`。日期是本地 `YYYY-MM-DD`，不早于 `2000-01-01`、不晚于今天；汇总实时计算不落库。
- 排序：`date → time → createdAt → id` 倒序。`time` 在新增时自动生成（后端按 `APP_TIMEZONE`，默认 `Asia/Shanghai`），编辑保持不变。
- 分类：「其他」`c_other` 固定灰色 `#8A9099`、固定末位、不可修改/删除；名称 1–6 字、同一用户不重名、最多 30 个；8 种内置色板顺序不能调整（含色弱校验）。分类图标只能用 40 个避开 Windows 10 缺字的 emoji 清单（例如不含 🪴）。
- 这些规则在前端和后端各有一份：`002.网站源码/js/data.js`、`vue-bill/src/constants/ledger.ts`、`005.数据库脚本/ledger_mysql.sql` 的 CHECK/注释，以及两套后端（`backend/tests/ledger.test.js`、`006.Java后端` 的 `RecordInputParser` / `TimeService` / `StatsService` / 集成测试）。改分类色、图标、上限或字段时，**前后端与两套后端一起核对**；项目没有共享包或代码生成。
- 统计口径：当前月日均 = 总支出 ÷ 已过天数（含今天），过去月 ÷ 当月天数；最高单日并列取较晚日期；日均四舍五入到分。后端返回 1 日到月末完整 `dailyTrend`；前端柱状图复用 `vue-bill/src/lib/stats.ts` 的纯函数算刻度/柱高。
- 备份文件格式仍是 `ledger.v1.data` 的数据结构 + `app: 'ledger'` + `exportedAt`，`schemaVersion: 1`；`payment`、`lastPayment` 为 P1 预留字段（可空）。

### `vue-bill` 前端

- 入口：`src/main.ts` → `App.vue`（全局 `ToastHost`、`ConfirmDialog`，并监听登录态）；路由 `src/router/index.ts` 使用 hash 路由，`#/login` 公开，其余在 `AppShell` 下。子页底栏高亮由 `route.meta.tab` 决定。
- `src/lib/api.ts`：`apiRequest` 统一加 `Authorization: Bearer`、10s 超时、解包 `{ data }`、把后端 `{ error }` 转为 `ApiError(status, code, message)`；`API_BASE_URL` 来自 `VITE_API_BASE_URL`，默认 `http://127.0.0.1:8080`（Java 后端）。`ledgerApi.ts` 封装业务端点。
- 认证 `src/stores/auth.ts`：token / expiresAt / user 存 `sessionStorage` 的 `ledger.v1.session`（不存密码）；路由守卫在页面加载后首次导航调用 `GET /api/auth/me`，401/403 清会话，网络异常保留未过期会话。退出仅清前端 token，无服务端吊销。
- 远程数据 `src/stores/ledgerRemote.ts`：
  - 按月份缓存 `homes[month]` 与 `statsByMonth[month]`；`loadHome` 同时刷新 `categories` 与 `settings`；从非首页打开记一笔时 `ensureReferenceData()` 按需拉 `/api/categories` + `/api/settings`。
  - 新增/编辑/删除后更新 `settings.lastCategoryId`、清空两层缓存并递增 `dataVersion`；`BillsView`、`StatsView` 同时监听月份与 `dataVersion` 重新拉取；`flashRecord` 只负责新行高亮 1.5s。
  - 任一接口 401/403 会调用 `auth.logout()`；`App.vue` 监听 `isLoggedIn` 变为 false，清空 remote store、关闭记一笔弹层并跳回登录页。`reset()` 递增 generation，丢弃旧用户仍在途的响应。
- 页面：`BillsView` 只消费 `/api/home`（带加载占位、加载失败 + 重试）；`StatsView` 只消费 `/api/stats`；统计页「查看当日账单」通过 `viewStore.requestBillsFocus` 设置账单月份与目标日期，由 `BillsView` 数据到达后滚动/高亮该日分组。
- `RecordSheet.vue` 是全局单例弹层：打开时异步 `fetchRecordById`（编辑）或 `ensureReferenceData`（新增），有 loading / loadError / formReady 三态；分类来自后端；校验、金额清洗、日期快捷项、备注计数、未保存确认、删除确认保留原交互；保存跨月提示与 `afterRecordSaved` 的文案规则一致。
- `src/stores/ledger.ts` 仍是本机版数据层（`ledger.v1.data`，`schemaVersion: 1`），当前只服务分类管理、备份/恢复、备份提醒、`AppShell` 提示条和「我的」页部分统计；`validateData` / `commit` / `checkBackup` 仍在其上运行。`BackupView`、`CategoriesView`、`MeView` 不要误改为远程 store，除非先把对应后端接口做出来。
- 样式：`tailwind.config.js` 从 `UI/` 内联配置迁移（颜色、圆角、间距、字号）；`styles/main.css` 放公共类与弹层动效。字体 `@fontsource/nunito`（仅 latin）与 `material-symbols` 本地打包，**不引 CDN**。弹层焦点陷阱/滚动锁定/焦点归还统一在 `src/composables/useModal.ts`，最高层弹层才响应键盘，支持叠加。
- 单元测试（`tests/unit/`）：本地 store、auth/remote store、金额、日期、统计、规则、备份校验、UI store。`tests/setup.ts` 给 happy-dom 补内存 `localStorage`/`sessionStorage`（Node 26 自带实验性存储会冲突）。
- 端到端测试（`tests/e2e/`）：`support.ts` 导出带 `testUser` / `session` fixture 的 `test`、`expect` 和 `login/tab/createBackendRecord` 等辅助；用例用独立临时用户，不依赖 `demo` 的账单数据。`layout.spec.ts` 等仍会种 `ledger.v1.data`，那是给本机分类/备份页用的，不是首页/统计的数据源。`misc.spec.ts` 里“保存接口失败”通过 `page.route` 拦截 `POST /api/records` 返回 500，不再模拟 localStorage 写入失败。

### `backend` 后端（Node 版，保留）

- Express 5 + ESM。`server.js` 加载 `.env`、校验配置、`SELECT 1` 探测数据库后启动，`createApp({ config, pool })` 负责依赖组装，便于测试替换配置；统一错误处理在 `middlewares/error.middleware.js`（`HttpError` → `{ error: { code, message } }`；未知异常只记日志）。
- 前端默认已切到 Java 版；Node 版与 Java 版接口契约一致（同一套路径、信封、字段名与核心业务规则；登录参数校验等少量文案可能有细微差异），可作为第二实现 / 回归对照。
- 配置 `config/env.js`（zod）：`APP_TIMEZONE`（默认 `Asia/Shanghai`，影响“今天/当前月/记录时间”）按 IANA 时区校验；`JWT_SECRET` 至少 32 位；`CORS_ORIGINS` 默认含 5173、5179；`LOGIN_RATE_LIMIT_*` 默认 15 分钟 10 次（内存限流，多实例需换共享存储）。
- 数据库 `db/pool.js`：`mysql2/promise`，`timezone: 'Z'`，`supportBigNumbers + bigNumberStrings`（BIGINT 以字符串返回），UTF8MB4。SQL 全用 `execute` 参数绑定。
- 认证：`bcryptjs.compare`（账号不存在也跑一次哑哈希）、HS256 JWT（issuer/audience 固定校验，`type: 'access'`，sub=用户 ID）。中间件 `createRequireAuth` 解析 `Authorization: Bearer`，只把 `{ userId, account }` 挂 `req.auth`。没有服务端退出/刷新令牌。
- 业务分层：`routes/` 只接路由，`controllers/` 转响应，`services/` 写 SQL/事务，`schemas/` 做输入校验。`recordService` 同时管分类、设置与账单；`statsService` 只读。
- 接口（除 `/health`、`/api/auth/login` 外都要 Bearer）：
  - `POST /api/auth/login`、`GET /api/auth/me`
  - `GET /api/categories`（只读）、`GET /api/settings`
  - `GET /api/home?month=YYYY-MM`：概览 + 账单（含 category 对象）+ 分类 + 设置，首页首屏用
  - `GET/POST /api/records`、`GET/PUT/DELETE /api/records/:id`
  - `GET /api/stats?month=YYYY-MM`：`summary`（totalCents/count/avgCents/todayTotalCents/maxDay）+ `categories[]`（含 percentage）+ `dailyTrend` 完整数组
  - 账单列表、首页聚合与统计按月过滤，`month` 省略取当前月；月份必须 `YYYY-MM`、不早于 `2000-01`、不晚于当前月；非本人账单统一 404。
- 账单输入规则（`schemas/record.schema.js`）：只允许 `amount/categoryId/date/note` 四个字段，拒绝 `time/payment` 等额外字段；amount 为 1..99999999 的整数分；分类必须属于当前用户；date 是真实日历日期且 `2000-01-01` ~ 今天（`APP_TIMEZONE`）；note 可选、trim、最多 100 个 Unicode 码点。新增时服务端生成 `r_` ID 和 `HH:mm` 记录时间，`payment` 为 NULL，单用户上限 10,000 笔（409 `RECORD_LIMIT_REACHED`）。编辑保留 `time/createdAt/payment`，`note` 不传会清空。新增/编辑与 `user_settings.last_category_id` 在同一事务；删除不改设置。
- 统计口径在 `services/stats.service.js`：当前月按 `now.day` 作分母，过去月按 `daysInMonth`；最高单日并列取日期较晚；分类按金额降序、同额按 `sort_order`；`percentage` 返回原始 0–100 数值（不做四舍五入，前端格式化）。
- 测试（`tests/auth.test.js` 8 项、`tests/ledger.test.js` 10 项）直接连真实 MySQL，自行插入临时用户/分类/设置并在结束后清理；**必须在已有 schema 的库上跑**。`ledger.test.js` 依赖 `APP_TIMEZONE` 下的当前/上个月日期，按顺序共享部分状态。
- 尚未实现：分类新增/编辑/排序/删除接口、备份导出/导入接口、注册/找回密码/修改密码/强制下线、8,000 笔备份提醒状态、本地旧数据迁移。

### `006.Java后端`（当前主后端）

- Spring Boot 3.5.16 + Java 21 + Maven；MyBatis-Plus 3.5.19（全部用 `BaseMapper` + `LambdaQueryWrapper` / `LambdaUpdateWrapper`，没有自定义 XML 或注解 SQL）；Spring Security 6 OAuth2 Resource Server 做 Bearer JWT 校验（HS256，`NimbusJwtEncoder` / `NimbusJwtDecoder` + `JwtAudienceValidator`），密码 `BCryptPasswordEncoder`，`SecurityConfig` 无状态、关闭 CSRF/formLogin/logout，`/health`、`/error`、`POST /api/auth/login` 放行，其余 `/api/**` 需认证。
- 包结构按业务分：`auth`、`category`（含 `SettingsController`）、`settings`、`record`、`home`、`stats`、`user`，公共在 `common`（`ApiResponse`/`ErrorResponse`/`ApiException`/`GlobalExceptionHandler`/`RestAuthenticationEntryPoint`/`RestAccessDeniedHandler`/`CacheControlFilter`/`JwtUserId`/`TimeService`）。接口与 Node 版逐一对齐。
- `TimeService` 是时间口径的唯一来源：`APP_TIMEZONE`（默认 `Asia/Shanghai`）决定今天/当前月/记录时间，时间戳统一写 UTC 且截断到毫秒（对应 `DATETIME(3)`，避免新建响应与重新查询精度不一致）；`resolveMonth` 做 `YYYY-MM`、2000-01~当前月校验。`JwtConfig` 校验 `JWT_SECRET` 至少 32 字节、issuer/audience 非空、expiresIn 为正；`application.yml` 用 `spring.config.import: optional:file:./.env[.properties]` 读取运行目录的 `.env`。
- `CategoryService` 管分类只读 + 设置读写，`RecordService` 用 Wrapper 按 `(user_id, id)` 过滤（不要用 `selectById/updateById/deleteById`，表是复合主键），在 Java 里汇总 summary / 分类统计 / 每日趋势（不写聚合 SQL）；`RecordInputParser` 直接校验 `JsonNode`，规则/中文错误文案对齐 Node；新增/编辑用 `@Transactional` 同时更新 `user_settings.last_category_id`，ID 为 `r_` + 毫秒时间戳 base36 + 6 位随机字符；`record_time` 由服务端按业务时区生成、编辑不变；单用户 10,000 笔上限返回 409 `RECORD_LIMIT_REACHED`。
- 测试 `src/test`：`TokenServiceTest`（2 项，无数据库）、`AuthIntegrationTest`（6 项，MockMvc + 真实 MySQL）、`LedgerIntegrationTest`（5 项，首页/校验/生命周期/统计）；集成测试创建 `it_` / `ledger_` 临时用户及分类后清理，依赖 `006.Java后端/.env` 与已建表的 MySQL；`@AuthenticationPrincipal Jwt jwt` 取当前用户，`JwtUserId.require(jwt)` 解析 `sub`。
- 尚未实现：登录限流（Node 版有，Java 版无）、分类 CRUD、备份接口、注册/找回密码等；`vue-bill` 的 Playwright 测试通过 `playwright.config.ts` 启动它的 `3100` 端口实例，因此测试前必须确保 `JAVA_HOME`、Maven 在 PATH 中。新增接口时要同步 Node 版、Java 版与前端 `ledgerApi`/`ledgerRemote`。

### `007.后台管理系统`（独立运营后台）

- **后端**（`backend/`，Node 22 ESM Express 5，默认 8090）：`src/app.js` 装配 `services`；`middlewares/auth.js` 每次请求联查 `admin_sessions + admin_users + admin_roles`（未撤销、未过期、ACTIVE），`requireRole` 做角色隔离；登录令牌 32 字节随机 hex，仅存 SHA-256（`admin_sessions.token_hash`），bcrypt 12 轮；连续失败锁定（`LOGIN_MAX_FAILURES=5` / `LOGIN_LOCK_MINUTES=15`）与登录 IP 限流；`db/pool.js` 在每个连接上固定会话 `time_zone='+00:00'`，避免 `CURRENT_TIMESTAMP(3)` 与 JS `Date` 时区错位。服务按模块拆分在 `src/services/`：`dashboard`（总览/分析共用）、`users`、`records`、`categories`（含 `options` 分类筛选选项）、`admins`、`audit`、`auth`。所有管理员关键操作写只追加的 `admin_audit_logs`；至少保留一名启用的 `SUPER_ADMIN`（`409 LAST_SUPER_ADMIN`），禁用/重置密码时撤销该管理员全部会话。
- **接口**（`/api/admin/*`，成功 `{data}`，失败 `{error:{code,message}}`，`Cache-Control: no-store`）：`auth` login/logout/me；`dashboard`；`analytics`（ANALYST+）；`users` 列表/详情；`records` 列表/详情；`category-options`（全部管理员）；`categories`（ANALYST+）；`admins` 列表/新增/修改/重置密码与 `audit-logs`（仅 SUPER_ADMIN）。日期范围 `from`/`to` 为 `APP_TIMEZONE`（默认 `Asia/Shanghai`）本地日期闭区间，默认最近 30 天；分页 `pageSize` 只允许 20/50/100；金额整数分。
- **前端**（`frontend/`，Vue 3 + TS + Pinia + hash 路由 + Tailwind，默认 5180）：`src/lib/api.ts` 封装 fetch（Bearer、15s 超时、`{data}` 解包、`ApiError`、401 全局回调）；`stores/auth.ts` 会话存 `sessionStorage` 的 `ledger.admin.session`（不存密码），路由守卫先 `/auth/me` 校验再按 `meta.roles` 拦截；`AdminLayout` 桌面侧栏 + 窄屏抽屉；纯 CSS/SVG 的 `BarChart` / `DonutChart`；`BaseModal`（居中/右侧抽屉）与 `ConfirmDialog` 通过 `composables/useModal.ts` 弹层栈管理 Esc/滚动锁定/焦点陷阱。页面：登录、数据概览、支出分析、用户列表/详情、账单明细（详情抽屉）、分类统计、管理员、审计日志。角色：`SUPER_ADMIN` 全部；`ANALYST` 无系统管理；`VIEWER` 仅总览/用户/账单/分类选项。样式延续 `vue-bill` 粉色品牌与 `UI/` 的卡片风格，本地打包 Inter 与 lucide 图标，不用 CDN。
- **尚未实现**：CSV 导出、独立系统健康页、管理员删除、自助改密/找回密码、对 C 端数据的写操作。`admin_mysql.sql` 已执行，`ledger` 库视图只读；改后台接口需同步更新 `backend/README.md`、`frontend/README.md` 与相应测试。

### MySQL 设计（`005`）

- 四张表：`users`、`categories`（`(user_id, id)` 主键、`(user_id, name)` 唯一）、`user_settings`（`user_id` 主键）、`records`（`(user_id, id)` 主键，复合外键 `(user_id, category_id) → categories`）。`order` 映射为 `sort_order`，`date` → `spend_date`，`time` → `record_time`，`preset` → `is_preset`；接口层再映射回前端 camelCase。
- 所有外键 `RESTRICT`，不做级联删除。删分类必须先由服务层把关联 `records.category_id` 和 `user_settings.last_category_id` 改为 `c_other` 再删（事务）；删用户必须按 `records → user_settings → categories → users` 顺序在事务里删。`last_category_id` 故意不建外键（复合外键 `SET NULL` 会把 `user_id` 置空），读取时失效回退 `c_other`。
- CHECK 约束覆盖金额、日期下界、时间、备注长度、支付方式与分类颜色（「其他」只能 `#8A9099`，其他只能用 8 色）；分类名唯一用 `utf8mb4_0900_as_ci`，业务 ID 用 `utf8mb4_bin`。日期不得晚于今天、单用户 30 分类 / 10,000 账单等跨行规则只能在服务层校验。
- 汇总与备份提醒不落库：`user_settings.last_backup_at` + `COUNT(records)` 推导提醒。当前没有迁移框架，脚本是初始 schema；改表要同时更新 `ledger_mysql.sql`、`005/README.md`、后端 SQL 与测试。

### 旧版 `002`、`UI` 原型与 `003`

- `002` 是纯静态 IIFE，全部挂在 `window.Ledger`，`index.html` 按 `util → data → store → ui → sheet → view-bills → view-stats → view-me → app` 顺序加载；新增脚本要改 `index.html`，后面模块加载时就会引用前面模块（`app.js` 加载即 `S.init()` + 首次 `render()`）。
- `002/store.js` 是旧版本地唯一读写方：`commit(mutator)` 先改内存再整份 `save()`，失败回滚并返回 `saveError`；成功后 `util.bus.emit('change')` → `app.refresh()` 重绘当前路由并保持滚动。视图每次整体重建 `innerHTML`，不要跨渲染持 DOM 引用；页面月份存模块变量，`app.viewedMonth()` 取当前路由月份。
- 旧版分类规则同样包含「其他」固定末位、`reindex()` 重排 `order`、删分类归 `c_other` 并回退 `lastCategoryId`；启动数据损坏另存 `ledger.v1.corrupt.<时间戳>`、空数据启动并提示；localStorage 不可用进纯内存模式。备份/导入共用 `validateData()` / `checkBackup()`，任何不合法整体拒绝。用户输入拼 `innerHTML` 前必须 `util.esc()`。
- 旧版视觉源在 `002/css/app.css` 的 `:root`（来自 PRD 3.5）；`002/js/data.js` 的 `PALETTE` 顺序、40 个 `EMOJIS` 与 `vue-bill/src/constants/ledger.ts` 同源。`002/assets/overview-bg.webp`、`empty-bills.webp` 由 `004/render-art.mjs` 从 `003/花瓣累加.html` 导出，不要手改。旧版测试依赖 `004/cdp.mjs`（自写 CDP 客户端），`click` 会等坐标连续两次一致以避开弹层动画。
- `UI/` 的 7 个 HTML 仅作视觉/文案参考：原型里记一笔的「编辑态」开关、允许编辑「其他」分类、演示登录等都没有沿用到 `vue-bill`；实际实现以 `vue-bill` 和 PRD 规则为准。原型里的硬编码日期和示例账单在 `vue-bill` 中分别改为运行时日期与后端数据。
- PRD 的 P1（搜索筛选、CSV 导出、支付方式、删除撤销、离线等）在旧版刻意未做；`vue-bill` 实现了 UI 原型里已有的「每日趋势 / 点选某日」统计。
