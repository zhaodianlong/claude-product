# 后台管理系统 · 数据库设计说明

对应脚本：[`admin_mysql.sql`](./admin_mysql.sql)

- **数据库**：MySQL 8.0.16+（已在 8.0.46 验证），InnoDB，`utf8mb4` / `utf8mb4_0900_ai_ci`
- **后台库名**：`ledger_admin`（独立于业务库 `ledger`）
- **设计依据**：[`../功能规划.md`](../功能规划.md)（v0.2：只统计用户与支出，**不做收入**）、[`../../005.数据库脚本/ledger_mysql.sql`](../../005.数据库脚本/ledger_mysql.sql)

> 本脚本不修改 `ledger` 库的既有表结构和数据，也不需要修改 `vue-bill` 或 `006.Java后端` 的代码。后台通过 `ledger_admin` 库中的只读视图读取业务数据。

## 1. 设计前提与边界

1. **两库分离**：业务库 `ledger`（C 端账号、分类、账单、设置）保持原样；后台自己的管理员、角色、会话、审计日志放在 `ledger_admin`，与 C 端 `users` 完全隔离。
2. **只读业务数据**：后台业务视图（`v_ledger_*`）只暴露后台需要的字段，**不包含 `ledger.users.password_hash`**；后台运行时账号只需要 `SELECT` 这些视图，不需要直接访问 `ledger` 库。
3. **只统计支出**：不建收入表、收入字段或收入汇总表；金额单位仍是整数「分」，日期/时间口径与现有后端正交。
4. **汇总实时计算**：用户数、支出合计、分类占比、每日/月度趋势、排行等直接基于视图查询，不落汇总表或物化表，避免与 `ledger` 数据不一致。
5. **最小写入范围**：后台只写自己的 `admin_*` 表；不修改或删除 `ledger` 中的用户、分类、账单。

## 2. 表与视图总览

| 对象 | 类型 | 作用 |
|---|---|---|
| `admin_roles` | 表 | 后台角色：`SUPER_ADMIN`、`ANALYST`、`VIEWER`（脚本预置） |
| `admin_users` | 表 | 后台管理员账号：用户名、密码哈希、角色、状态、失败次数/锁定、最近登录信息 |
| `admin_sessions` | 表 | 服务端会话：令牌哈希、过期时间、撤销时间、IP/UA、最近访问时间 |
| `admin_audit_logs` | 表 | 审计日志（只追加）：管理员、动作、目标、结果、IP、结构化 detail |
| `v_ledger_users` | 只读视图 | 业务用户安全字段（不含 `password_hash`） |
| `v_ledger_categories` | 只读视图 | 业务分类（用户归属、名称、图标、颜色、排序、是否预设） |
| `v_ledger_record_detail` | 只读视图 | 支出账单 + 所属用户账号 + 分类展示字段（供账单列表/统计使用） |
| `v_ledger_user_settings` | 只读视图 | 用户设置中的安全字段（上次分类、上次支付方式、上次备份时间） |

关系：

```mermaid
erDiagram
    admin_roles ||--o{ admin_users : "role_id"
    admin_users ||--o{ admin_sessions : "admin_user_id"
    admin_users ||--o{ admin_audit_logs : "admin_user_id (SET NULL)"

    admin_roles {
        smallint id PK
        varchar code UK "SUPER_ADMIN / ANALYST / VIEWER"
        varchar name UK
        boolean is_system
    }
    admin_users {
        bigint id PK
        varchar username UK
        varchar password_hash
        varchar display_name
        smallint role_id FK
        varchar status "ACTIVE / DISABLED"
        smallint failed_login_count
        datetime locked_until
        datetime last_login_at
    }
    admin_sessions {
        bigint id PK
        bigint admin_user_id FK
        char token_hash UK "SHA-256 hex"
        datetime expires_at
        datetime revoked_at
    }
    admin_audit_logs {
        bigint id PK
        bigint admin_user_id FK
        varchar admin_username "快照"
        varchar action
        varchar target_type
        varchar target_id
        varchar result
        json detail
        datetime created_at
    }
```

`ledger` 库与视图的关系（视图在 `ledger_admin` 中定义，底层引用 `ledger.*`）：

```mermaid
flowchart LR
    subgraph ledger["ledger（业务库，不改结构）"]
        U[users]
        C[categories]
        R[records]
        S[user_settings]
    end
    subgraph la["ledger_admin（后台库）"]
        VU[v_ledger_users]
        VC[v_ledger_categories]
        VR[v_ledger_record_detail]
        VS[v_ledger_user_settings]
        ADM[admin_users / admin_roles / admin_sessions / admin_audit_logs]
    end
    U --> VU
    C --> VC
    R --> VR
    U --> VR
    C --> VR
    S --> VS
```

## 3. 关键设计说明

### 3.1 管理员、角色与登录

- **独立账号体系**：`admin_users` 与 C 端 `ledger.users` 没有关联；后台登录不使用 C 端账号和 JWT。`password_hash` 只存 bcrypt（10–12）或 Argon2id 慢哈希，CHECK 约束保证长度至少 20。
- **一个管理员一个角色**：`admin_users.role_id` 外键指向 `admin_roles.id`，不建多角色关联表，权限边界清晰、不会因多角色并集扩大权限。角色权限由应用按 `code` 映射，不在数据库里存权限串：

| `code` | 名称 | 建议权限（应用层实现） |
|---|---|---|
| `SUPER_ADMIN` | 超级管理员 | 查看全部数据、管理后台账号与角色、查看审计日志 |
| `ANALYST` | 数据分析员 | 查看总览、用户、账单、统计报表，可按权限导出 |
| `VIEWER` | 查看者 | 只读查看总览、用户与账单；不可导出、不可进入系统管理 |

- **角色编码/状态/动作等代码列使用 `ascii_bin`**：`admin_roles.code`、`admin_users.status`、`admin_audit_logs.action/target_type/result` 都是区分大小写的 ASCII 列，避免 `utf8mb4_0900_ai_ci` 下 `active` / `login_success` 之类的小写值绕过 CHECK 或与代码约定不一致。
- **不物理删除管理员**：业务上只做 `ACTIVE → DISABLED` 禁用；「至少保留一个启用状态的 `SUPER_ADMIN`」「不能禁用最后一个超级管理员」是跨行规则，由应用层在事务中校验（数据库 CHECK 不能跨行）。
- **登录安全字段**：`failed_login_count`、`locked_until` 支持应用做连续失败锁定；`last_login_at`、`last_login_ip` 由登录成功时更新；`password_changed_at` 在改密/重置时更新。登录审计写 `admin_audit_logs`（成功与失败都写）。
- **首个超级管理员**：不写死默认弱密码。推荐后台初始化命令/首次启动引导创建；脚本末尾有手工插入模板（必须填真实 bcrypt/Argon2id 哈希）。

### 3.2 会话（`admin_sessions`）

- 采用**服务端会话**时，登录成功后生成随机令牌（建议 32 字节随机数），只把其 SHA-256 小写十六进制摘要写入 `token_hash`（`CHAR(64)` + CHECK 校验格式）；明文令牌只返回给管理员浏览器，数据库泄露也无法直接复用。
- 校验会话时检查：`token_hash` 匹配、`revoked_at IS NULL`、`expires_at > 当前 UTC`，并关联 `admin_users.status = 'ACTIVE'`；禁用管理员或重置密码时，把该管理员所有未撤销会话写入 `revoked_at`，立即失效。
- 退出登录写入 `revoked_at`；过期会话可由定时任务按 `expires_at` 清理（应用账号有 `DELETE` 权限，仅限会话表）。
- 若后续改用 **JWT**：可以不使用此表（但禁用账号无法立即生效于未过期 JWT）；也可以把 JWT 的 `jti` 哈希写入 `token_hash` 做黑名单。本脚本推荐服务端会话，注销/禁用立即生效。
- 管理员被物理删除时会话级联删除（正常业务不删管理员）。

### 3.3 审计日志（`admin_audit_logs`）

- **只追加**：应用数据库账号只授予 `SELECT, INSERT`，不授予 `UPDATE, DELETE`；后台不提供修改/删除审计日志的接口。
- `admin_username` 是操作时的账号快照：未知用户名的失败登录或管理员被删除后仍能追溯；`admin_user_id` 可空，管理员被删除时外键 `ON DELETE SET NULL`。
- 建议的 `action` 取值（大写，应用常量维护）：`LOGIN_SUCCESS`、`LOGIN_FAILED`、`LOGOUT`、`SESSION_EXPIRED`、`VIEW_USER_DETAIL`、`VIEW_RECORD_DETAIL`、`EXPORT_USERS`、`EXPORT_RECORDS`、`EXPORT_ANALYTICS`、`CREATE_ADMIN`、`UPDATE_ADMIN_ROLE`、`UPDATE_ADMIN_STATUS`、`RESET_ADMIN_PASSWORD`、`CHANGE_OWN_PASSWORD`、`VIEW_AUDIT_LOGS`、`ACCESS_DENIED` 等。
- `result` 仅允许 `SUCCESS` / `FAILURE` / `DENIED`。
- `detail` 用于结构化上下文（筛选条件、导出条数、失败原因等），**禁止写入密码、会话令牌、`password_hash` 或其他敏感凭据**；备注全文也不建议放进日志。
- 常用索引：`(admin_user_id, created_at)`、`(action, created_at)`、`(target_type, target_id)`、`(created_at)`，支持按管理员/动作/目标/时间筛选。

### 3.4 只读视图与 `password_hash` 隔离

四个视图都在 `ledger_admin` 库中创建，使用 `SQL SECURITY DEFINER`（默认由执行脚本的账号作为 definer）：

- `v_ledger_users`：`id, account, created_at, updated_at, last_login_at`，**不包含 `password_hash`**。
- `v_ledger_categories`：`user_id, id, name, icon, color, sort_order, is_preset, created_at, updated_at`。
- `v_ledger_record_detail`：`user_id, account, id, amount, category_id, category_name, category_icon, category_color, spend_date, record_time, note, payment, created_at, updated_at`；由 `records` 关联 `users`（只取安全字段）与 `categories`。
- `v_ledger_user_settings`：`user_id, last_category_id, last_payment, last_backup_at`。

好处与注意：

1. 后台运行时数据库账号只需 `SELECT` 这些视图，**不需要也不能直接访问 `ledger` 库**；即使应用被攻破也查不到密码哈希。
2. 视图定义者（执行脚本的账号，通常是 root 或迁移账号）必须对 `ledger` 的 4 张表有 `SELECT` 权限；如果 definer 账号被删或改名，视图会失效，需要由 DBA 重新指向。
3. 视图不是物化视图，每次查询实时读取 `ledger`，不会产生数据同步延迟，也不额外占用存储。
4. 如果未来 `ledger` 库改名/多环境部署，需要同步调整视图中的库名，或在目标环境重新执行视图定义；不涉及修改 `ledger` 表本身。
5. 当前只有一个 `ledger` 库；如未来接入多数据源，应改为应用层适配而不是在数据库中跨库 UNION。

### 3.5 时间、金额与无收入

- 所有时间戳字段为 `DATETIME(3)` 并按 UTC 写入；统计展示、按日/月分组按 `Asia/Shanghai`（与业务后端 `APP_TIMEZONE` 默认值一致）转换；`spend_date` 为用户消费当地日期，不做时区换算。
- 金额保持整数「分」（`records.amount`），后台展示时除以 100；不做浮点存储。
- **没有收入表/字段/指标**；后续若业务范围变化需要另立设计评审，不能在本库中用支出数据拼收入。

### 3.6 索引与性能

- 后台库的索引覆盖管理员用户名、角色、状态，会话令牌/用户+过期时间，审计日志的操作人/动作/目标/时间。
- 业务库 `ledger` 已有索引（`005` 脚本）：`records (user_id, spend_date DESC, record_time DESC, created_at DESC, id DESC)`、`records (user_id, category_id)`、`categories (user_id, name)`、`categories (user_id, sort_order)`；首页、用户维度和时间范围统计可直接利用。
- 跨用户统计（`SUM(amount)`、`GROUP BY spend_date/category_id`）会扫描目标日期范围内的记录；当前个人记账规模（单用户上限 10,000 笔）足够。数据量增长后再评估汇总表、只读副本或离线 ETL（不在当前脚本中）。

## 4. 执行方式

前置：`ledger` 库已按 `005.数据库脚本/ledger_mysql.sql` 建好（视图依赖其 `users/categories/records/user_settings`）。

```bash
mysql --default-character-set=utf8mb4 -u root -p < 007.后台管理系统/数据库脚本/admin_mysql.sql
```

- 脚本会创建并使用 `ledger_admin` 库，创建 4 张表、4 个只读视图，并幂等写入 3 个预置角色（`INSERT IGNORE`）。
- 连接编码请使用 `utf8mb4`，避免角色名称等中文内容乱码。
- 脚本是初始 schema，不含默认管理员；首个管理员按第 5 节创建。仅在全新开发库重来时才使用脚本开头的注释块清空重建，**不要在有审计日志的库上随意执行 DROP**。

## 5. 首个超级管理员

推荐由后台应用的初始化命令/首次启动引导创建（交互输入用户名和强密码；应用使用 bcrypt 10–12 或 Argon2id 生成哈希）。不允许写死默认弱密码。

确有需要手工插入时（脚本末尾也有模板），必须填入真实密码哈希，禁止明文：

```sql
INSERT INTO `ledger_admin`.`admin_users`
  (`username`, `password_hash`, `display_name`, `role_id`, `status`, `password_changed_at`)
VALUES
  ('admin', '<BCRYPT_OR_ARGON2_HASH>', '超级管理员',
   (SELECT `id` FROM `ledger_admin`.`admin_roles` WHERE `code` = 'SUPER_ADMIN'),
   'ACTIVE', UTC_TIMESTAMP(3));
```

## 6. 最小权限数据库账号（推荐）

主脚本不创建 MySQL 账号（避免把密码写进仓库）。由 DBA 手动创建后台运行时账号并授权，例如：

```sql
-- 仅示意：请替换主机、用户名与强密码
CREATE USER 'ledger_admin_app'@'127.0.0.1' IDENTIFIED BY '<STRONG_PASSWORD>';

-- 后台自有表：只授予业务需要的操作
GRANT SELECT ON `ledger_admin`.`admin_roles` TO 'ledger_admin_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE ON `ledger_admin`.`admin_users` TO 'ledger_admin_app'@'127.0.0.1';
GRANT SELECT, INSERT, UPDATE, DELETE ON `ledger_admin`.`admin_sessions` TO 'ledger_admin_app'@'127.0.0.1';
GRANT SELECT, INSERT ON `ledger_admin`.`admin_audit_logs` TO 'ledger_admin_app'@'127.0.0.1';

-- 业务数据：只允许读安全视图，不授予 ledger 库任何权限
GRANT SELECT ON `ledger_admin`.`v_ledger_users` TO 'ledger_admin_app'@'127.0.0.1';
GRANT SELECT ON `ledger_admin`.`v_ledger_categories` TO 'ledger_admin_app'@'127.0.0.1';
GRANT SELECT ON `ledger_admin`.`v_ledger_record_detail` TO 'ledger_admin_app'@'127.0.0.1';
GRANT SELECT ON `ledger_admin`.`v_ledger_user_settings` TO 'ledger_admin_app'@'127.0.0.1';
```

说明：

- `admin_users` 不授予 `DELETE`：管理员只能禁用，不能物理删除（保护最后一位超级管理员与审计追溯）。
- `admin_audit_logs` 不授予 `UPDATE, DELETE`：审计日志只追加。
- 运行时账号没有 `ledger.*` 的任何权限；视图 `SQL SECURITY DEFINER` 使查询以定义者权限读取 `ledger` 的安全字段。
- 若应用拆分为“迁移账号/初始化账号”和“运行时账号”，初始化账号只用于建表与创建首个管理员，运行时账号按上面的最小权限授予。

## 7. 常用查询示例

```sql
USE `ledger_admin`;
SET @start = '2026-12-01';
SET @end   = '2027-01-01';   -- 左闭右开：[start, end)
```

**总览：用户数、支出合计与笔数**

```sql
SELECT COUNT(*) AS user_count FROM v_ledger_users;

SELECT COUNT(*) AS record_count, COALESCE(SUM(amount), 0) AS total_cents
FROM v_ledger_record_detail
WHERE spend_date >= @start AND spend_date < @end;
```

**用户列表（含零账单用户；时间范围条件放在 LEFT JOIN 的 ON 中）**

```sql
SELECT u.id, u.account, u.created_at, u.last_login_at,
       COUNT(r.id) AS record_count,
       COALESCE(SUM(r.amount), 0) AS total_cents
FROM v_ledger_users u
LEFT JOIN v_ledger_record_detail r
  ON r.user_id = u.id AND r.spend_date >= @start AND r.spend_date < @end
GROUP BY u.id, u.account, u.created_at, u.last_login_at
ORDER BY u.created_at DESC
LIMIT 20 OFFSET 0;
```

**分类支出分布**

```sql
SELECT category_id, category_name, category_color,
       COUNT(*) AS record_count, SUM(amount) AS total_cents
FROM v_ledger_record_detail
WHERE spend_date >= @start AND spend_date < @end
GROUP BY category_id, category_name, category_color
ORDER BY total_cents DESC;
```

**每日支出趋势**

```sql
SELECT spend_date, COUNT(*) AS record_count, SUM(amount) AS total_cents
FROM v_ledger_record_detail
WHERE spend_date >= @start AND spend_date < @end
GROUP BY spend_date
ORDER BY spend_date;
```

**管理员登录查询与审计写入（示意）**

```sql
SELECT u.id, u.username, u.password_hash, u.status, u.failed_login_count, u.locked_until,
       u.role_id, r.code AS role_code
FROM admin_users u
JOIN admin_roles r ON r.id = u.role_id
WHERE u.username = 'admin';

INSERT INTO admin_audit_logs
  (admin_user_id, admin_username, action, target_type, target_id, result, ip_address, user_agent, detail)
VALUES
  (1, 'admin', 'EXPORT_RECORDS', 'REPORT', 'records_2026-12', 'SUCCESS', '127.0.0.1', 'UA', JSON_OBJECT('rows', 120));
```

## 8. 验证情况

脚本已在 MySQL 8.0.46 的临时数据库中实际验证：

- 建库建表成功：4 张表、4 个只读视图、3 个预置角色；
- 视图数据与 `ledger` 对应表行数一致，`v_ledger_users` 的列不含 `password_hash`；
- 管理员用户名重复、角色不存在、状态小写、密码哈希过短、用户名首尾空格均被拒绝；
- 会话令牌非 64 位小写十六进制、过期时间早于创建时间、令牌重复、管理员不存在均被拒绝；
- 审计动作/结果/目标类型小写被拒绝，审计账号快照首尾空格被拒绝；
- 被管理员引用的角色无法删除；删除管理员时会话级联删除、审计日志保留且 `admin_user_id` 置空；
- 脚本执行与重复执行角色预置（`INSERT IGNORE`）无报错。

验证用的临时数据库已删除，未改动现有 `ledger` 库中的数据。

## 9. 本期不包含

- 收入相关表/字段/指标。
- 对 `ledger` 库表的增删改、修改 C 端用户/账单/分类、后台直接编辑/删除用户数据。
- 管理员删除（只禁用）、内置默认密码、登录限流/验证码/二次验证的具体实现（字段已预留，逻辑由应用实现）。
- 汇总表/物化视图、定时任务结果表、导出文件存储或消息通知表（当前导出与统计均为实时查询/接口返回；如后续需要再单独设计）。
