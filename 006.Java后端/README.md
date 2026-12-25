# 个人消费记账 · Java 后端（Spring Boot 3）

Java 版后端，接口路径、请求体与响应结构与 Node 版 `backend/` 对齐；除登录外，已经补齐 `vue-bill` 首页、记一笔、统计页需要的全部接口。

## 技术选型

| 项 | 选择 |
|---|---|
| JDK / 构建 | Java 21 + Maven 3.10.3（Spring Boot 3.5.16） |
| Web 框架 | Spring Boot 3（Spring Web MVC） |
| 数据访问 | MyBatis-Plus 3.5.19（`mybatis-plus-spring-boot3-starter`）+ MySQL 8（`mysql-connector-j`） |
| 认证 | Spring Security 6 + OAuth2 Resource Server（Bearer JWT，HS256，Nimbus JOSE） |
| 密码校验 | `BCryptPasswordEncoder`，兼容库中 `$2a$` / `$2b$` / `$2y$` 的 bcrypt 哈希 |
| 校验 | Jakarta Bean Validation（登录 DTO）+ 手写 `RecordInputParser`（账单请求体，规则与 Node 版一致） |
| 测试 | JUnit 5（`spring-boot-starter-test`、`spring-security-test`、MockMvc） |

没有引入 Lombok、Flyway 或额外的 JWT 库。表结构继续由 `005.数据库脚本/ledger_mysql.sql` 管理，MyBatis-Plus 不做 DDL。

## 目录结构

```
006.Java后端/
├─ pom.xml
├─ .env.example / .env（本地生成，已忽略）
├─ src/main/java/com/example/ledger/
│  ├─ LedgerApplication.java          启动类，@MapperScan 注册 4 个 Mapper 包
│  ├─ config/
│  │  ├─ JwtProperties.java / JwtConfig.java       HS256 密钥、JwtEncoder/JwtDecoder、Clock
│  │  ├─ CorsProperties.java / SecurityConfig.java 无状态过滤器链、BCrypt、CORS
│  ├─ common/
│  │  ├─ ApiResponse / ErrorResponse / ApiException
│  │  ├─ GlobalExceptionHandler       校验、非法 JSON、404/405/415、500
│  │  ├─ RestAuthenticationEntryPoint / RestAccessDeniedHandler  401/403 JSON
│  │  ├─ JwtAudienceValidator         校验 aud
│  │  ├─ JwtUserId                    从 JWT sub 取当前用户 ID
│  │  ├─ CacheControlFilter           所有 /api/* 响应 Cache-Control: no-store
│  │  └─ TimeService                  业务时区（今天/当前月/记录时间）、月份参数校验
│  ├─ user/                           UserEntity、UserMapper
│  ├─ auth/                           AuthController、AuthService、TokenService、dto
│  ├─ category/                       CategoryEntity/Mapper/Service/Controller、SettingsController、dto
│  ├─ settings/                       UserSettingsEntity、UserSettingsMapper
│  ├─ record/                         RecordEntity/Mapper、RecordInputParser、RecordService、RecordController、dto
│  ├─ home/                           HomeController、HomeResponse
│  ├─ stats/                          StatsService、StatsController、StatsResponse
│  └─ health/HealthController.java    GET /health（SELECT 1）
├─ src/main/resources/application.yml
└─ src/test/java/com/example/ledger/
   ├─ auth/TokenServiceTest.java          2 项单元测试
   ├─ auth/AuthIntegrationTest.java       6 项登录 / 安全测试
   └─ LedgerIntegrationTest.java          5 项首页 / 账单 / 统计测试
```

## 配置

Spring Boot 属性来源（优先级：系统/启动环境变量 > 运行目录 `.env` > `application.yml` 默认值）：

- `application.yml` 通过 `spring.config.import: optional:file:./.env[.properties]` 读取**运行目录**下的 `.env`。在项目根目录执行 `mvn spring-boot:run` 能找到 `006.Java后端/.env`；在其他目录运行 jar 时请用系统环境变量。
- 本机已根据 `.env.example` 生成 `.env`（本地 MySQL 密码与随机 JWT 密钥）。`.env` 在 `.gitignore` 中，**不要提交**。

| 变量 | 说明 | 默认值 |
|---|---|---|
| `PORT` | HTTP 端口 | `8080` |
| `APP_TIMEZONE` | 业务日期、当前月、“今天”和账单记录时间使用的 IANA 时区 | `Asia/Shanghai` |
| `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` | MySQL 连接（库表见 `../005.数据库脚本/ledger_mysql.sql`） | `127.0.0.1` / `3306` / `root` / 空 / `ledger` |
| `JWT_SECRET` | HS256 密钥，至少 32 字节；用 `openssl rand -hex 32` 生成 | 必填（缺失无法启动） |
| `JWT_EXPIRES_IN` | 令牌有效期（Spring `Duration` 格式，如 `7d`、`12h`） | `7d` |
| `JWT_ISSUER` / `JWT_AUDIENCE` | 签发者与受众，解析令牌时强制匹配 | `ledger-api` / `ledger-web` |
| `CORS_ORIGINS` | 允许跨域的前端来源，逗号分隔；`*` 表示全部（仅调试） | `http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:5179,http://localhost:5179` |

JDBC URL 固定带 `connectionTimeZone=UTC`。`created_at` / `updated_at` / `last_login_at` 以 UTC 写入数据库（时间戳精确到毫秒，与 `DATETIME(3)` 一致）；业务日期与记录时间按 `APP_TIMEZONE` 计算。`users.password_hash` 使用 bcrypt，与 `005` 脚本、Node 版和 `demo` 测试账号通用。

## 常用命令

需要 JDK 21 与 Maven（本机已安装：`D:\jdk-21`、`D:\apache-maven-3.10.3`，当前用户环境变量已配置）。

```bash
cd 006.Java后端

mvn spring-boot:run          # 启动开发服务，http://127.0.0.1:8080
mvn test                     # 13 项测试：单元 2 + 集成 11（需要可连接的 MySQL 与 .env）
mvn -DskipTests package      # 打包：target/ledger-java-backend-0.0.1-SNAPSHOT.jar
java -jar target/ledger-java-backend-0.0.1-SNAPSHOT.jar
mvn clean
```

- 集成测试会在 `users` 表插入 `it_` / `ledger_` 开头的临时账号（及临时分类、设置、账单），每个用例结束后按 `records → user_settings → categories → users` 顺序清理，不依赖也不修改 `demo` 数据；要求 `ledger` 库已执行过 `005.数据库脚本/ledger_mysql.sql` 且 `.env` 中数据库账号可读写。
- 如果当前终端/IDE 是在配置 JDK、Maven 环境变量之前打开的，重启终端，或手动设置 `JAVA_HOME=D:\jdk-21` 并把 `D:\apache-maven-3.10.3\bin` 加入 `PATH`。

## API

统一约定（与 Node 版一致）：

- 成功：`{ "data": ... }`；失败：`{ "error": { "code": "...", "message": "..." } }`
- 所有 `/api/*` 响应带 `Cache-Control: no-store`
- 除 `/health`、`POST /api/auth/login` 外都需要 `Authorization: Bearer <JWT>`
- 金额字段均为整数「分」；用户主键以字符串返回；账单/统计中的月份参数 `month=YYYY-MM` 省略时取当前月，必须是 `2000-01` ~ 当前月，否则 `400 VALIDATION_ERROR`
- 非本人账单统一返回 `404 NOT_FOUND`，不泄露是否存在

### 认证与健康检查

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/health` | 数据库可用时 `200 {status:"ok",database:"up"}`；不可用 `503 {status:"error",database:"down"}`，无需登录 |
| POST | `/api/auth/login` | 请求 `{account,password}`；成功 `200` 返回 `token / tokenType:"Bearer" / expiresAt / user{id,account}`，并更新 `users.last_login_at` |
| GET | `/api/auth/me` | Bearer；成功 `200 {data:{user:{id,account,lastLoginAt}}}`；缺失/无效/过期/用户不存在 `401 UNAUTHORIZED` |

登录细节：账号去首尾空格、数据库排序规则不区分大小写，密码不 trim；账号不存在与密码错误统一返回 `401 INVALID_CREDENTIALS`（「账号或密码错误」），账号不存在时也对固定哑哈希执行一次 bcrypt 比较。

### 首页、账单与统计

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/home?month=YYYY-MM` | 首页聚合：`month / isCurrentMonth / summary / records[] / categories[] / settings` |
| GET | `/api/records?month=YYYY-MM` | 同上去掉 `categories`、`settings`（`records` 中仍带 `category` 对象） |
| GET | `/api/records/{id}` | 单条账单 `{data:{record}}`；不存在/非本人 `404` |
| POST | `/api/records` | 新增，`201 {data:{record}}` |
| PUT | `/api/records/{id}` | 整体替换金额、分类、日期、备注，`200 {data:{record}}` |
| DELETE | `/api/records/{id}` | 删除，`200 {data:{id}}` |
| GET | `/api/categories` | 当前用户分类，按 `sort_order` 升序：`{data:{categories:[{id,name,icon,color,order,preset}]}}`（只读） |
| GET | `/api/settings` | `{data:{settings:{lastCategoryId,lastPayment,lastBackupAt}}}` |
| GET | `/api/stats?month=YYYY-MM` | 月度统计：`summary`（`totalCents/count/avgCents/todayTotalCents/maxDay`）+ `categories[]`（`category/totalCents/percentage`）+ `dailyTrend[]` |

**记录响应字段**：`id, amount, categoryId, date(YYYY-MM-DD), time(HH:mm|null), note, payment, createdAt, updatedAt, category{id,name,icon,color,order,preset}`。`createdAt/updatedAt` 按 UTC ISO 返回。

**账单列表排序**：`spendDate DESC → recordTime DESC → createdAt DESC → id DESC`。`summary` = `{totalCents, count, todayTotalCents}`，`todayTotalCents` 只统计当月内「今天」（`APP_TIMEZONE`）的支出，历史月份为 0。

**新增 / 编辑账单规则**（`RecordInputParser`）：

- 请求体只允许 `amount / categoryId / date / note` 四个字段，传 `time`、`payment` 等额外字段返回 `400 VALIDATION_ERROR`（`不支持的字段：xxx`）。
- `amount`：JSON 整数，`1 ~ 99999999`。
- `categoryId`：必须属于当前用户，否则 `400 分类不存在`。
- `date`：真实日历日期 `YYYY-MM-DD`，`2000-01-01` ~ 今天（`APP_TIMEZONE`）。
- `note`：可省略；存在时必须是文本，trim 后最多 100 个 Unicode 码点。
- 新增：服务端生成 `r_` + 时间戳 base36 + 6 位随机字符的 ID 与 `HH:mm` 记录时间（秒为 00），`payment` 为 NULL；单用户上限 10,000 笔（`409 RECORD_LIMIT_REACHED`）。
- 编辑：`time / createdAt / payment` 保持不变，`updatedAt` 更新；不传 `note` 会清空备注。
- 新增/编辑会与 `user_settings.last_category_id` 的更新放在同一 `@Transactional` 事务；删除不修改设置。

**统计口径**（`StatsService`）：

- 当前月 `avgCents` = 总支出 ÷ 已过天数（含今天，按 `APP_TIMEZONE`），过去月 ÷ 当月总天数，`Math.round` 到分；无记录为 0。
- `maxDay` 取金额最大的一天，并列取日期较晚者，无记录为 `null`。
- `categories` 只含有账单的分类，按金额降序、同额按分类 `order` 升序；`percentage` 为原始 0–100 数值（不四舍五入，由前端格式化）。
- `dailyTrend` 固定返回 1 日到月末完整序列（`day/date/totalCents`），无支出日期为 0；空月份返回全 0 结构与空分类。

### 错误码

| HTTP | `error.code` | 场景 |
|---|---|---|
| 400 | `VALIDATION_ERROR` | 请求体/字段/月份不合法、分类不存在、日期超范围等 |
| 400 | `INVALID_JSON` | 请求体不是合法 JSON |
| 401 | `INVALID_CREDENTIALS` | 登录账号或密码错误 |
| 401 | `UNAUTHORIZED` | 未登录、Bearer 令牌无效/过期、用户不存在 |
| 403 | `FORBIDDEN` | 已认证但无权访问 |
| 404 | `NOT_FOUND` | 接口或账单不存在（含访问他人账单） |
| 405 | `METHOD_NOT_ALLOWED` | 请求方法不支持 |
| 409 | `RECORD_LIMIT_REACHED` | 当前用户账单已达 10,000 笔 |
| 415 | `UNSUPPORTED_MEDIA_TYPE` | 请求体不是 JSON |
| 500 | `INTERNAL_ERROR` | 未预期异常（只记日志，不返回堆栈/SQL 细节） |

## JWT 与安全实现

- 签发 `TokenService`：HS256，claims 为 `sub`（用户主键字符串）、`account`、`iss`、`aud`、`iat`、`exp`。
- 校验由 Spring Security OAuth2 Resource Server 完成：`NimbusJwtDecoder` 校验签名、时间戳、`iss`，再通过 `JwtAudienceValidator` 校验 `aud`。
- 过滤器链无状态：关闭 CSRF、表单登录、HTTP Basic、默认 `/logout`；`/health`、`/error`、`POST /api/auth/login` 放行，其余 `/api/**` 需要认证，其他路径拒绝（`denyAll`）。
- 401/403 通过 `RestAuthenticationEntryPoint` / `RestAccessDeniedHandler` 输出统一 JSON；`CacheControlFilter` 以最高优先级给 `/api/*` 加 `no-store`。
- 所有业务查询都带 `user_id = JWT sub` 条件；`categories` / `records` 是复合主键，Mapper 只通过带 `user_id` 的 Wrapper 读写，不调用 `selectById/updateById/deleteById`。
- 密码编码器 `BCryptPasswordEncoder` 用于校验现有哈希与测试临时账号。
- 退出登录无服务端接口：与 Node 版一致，前端删除 token 即可，令牌过期前仍有效。

## 与前端、Node 后端的关系

- `vue-bill` 现在默认请求 **`http://127.0.0.1:8080`**（`VITE_API_BASE_URL`），登录、首页、记一笔、统计、分类与设置接口全部由本服务提供。Node 版 `backend/` 仍保留，默认端口 3000，可在前端设置 `VITE_API_BASE_URL=http://127.0.0.1:3000` 切回。
- 两套后端共用同一个 `ledger` 库、`005` 表结构和 `demo` 测试数据；JWT 密钥各自配置，切换后端后旧 token 失效，需要重新登录。
- `vue-bill` 的 Playwright 端到端测试会自动启动本项目的独立实例（端口 3100，复用 `006.Java后端/.env`），前端运行在 5179；运行测试的终端需要能找到 JDK 21 与 Maven。
- 分类管理页、本机 JSON 备份/恢复仍走浏览器 `ledger.v1.data`，不经过本后端；后端只有分类只读接口。

## 测试覆盖

`mvn test` 当前 13 项：

- `TokenServiceTest`（2 项，无数据库）：签发 HS256 令牌的 `sub/account/iss/aud/iat/exp`；错误受众与过期令牌被 `JwtDecoder` 拒绝。
- `AuthIntegrationTest`（6 项，`@SpringBootTest` + MockMvc + 真实 MySQL）：`/health`；登录 → token → `/me` 与 `last_login_at`；错误密码/未知账号相同的 401；请求体校验与非法 JSON；`/me` 拒绝缺失/错误 scheme/无效 token；已认证未知接口 404。
- `LedgerIntegrationTest`（5 项，真实 MySQL）：
  1. 首页/账单/统计/分类/设置接口未登录全部 401
  2. 首页聚合：新增账单字段与分类对象、备注 trim、上月/本月隔离、分类排序、设置、默认月份、非法/未来月份
  3. 账单输入校验：金额、分类、日期、备注、额外字段、非法 JSON、100 个 emoji 备注
  4. 账单生命周期：单条查询、编辑保留 `time/createdAt`、设置同步、跨用户 404、非法编辑不改数据、删除与重复删除
  5. 月度统计：上月 fixture 的总计、日均、并列最高单日、分类占比与每日趋势；当前月空结构；当前月已过天数日均；非法月份

## 当前范围与后续

已实现：登录、`/me`、健康检查、首页聚合、账单 CRUD、分类只读、设置读取、月度统计、统一响应/异常、CORS、`no-store`、测试。

尚未实现：

- 登录限流（Node 版已有；可在 Spring Security 过滤器链中加入按 IP 的限流）
- 分类新增/编辑/排序/删除、备份导出/恢复、注册/找回密码/修改密码、服务端强制下线
- Flyway/Liquibase 数据库迁移（当前沿用 `005` 初始化脚本）
- 单用户 8,000 笔备份提醒状态（可由账单总数推导）
