# 个人消费记账 · 数据库设计说明（MySQL）

对应脚本：[`ledger_mysql.sql`](./ledger_mysql.sql)

- **数据库**：MySQL 8.0.16+（CHECK 约束生效；已在 8.0.46 验证），InnoDB，`utf8mb4` / `utf8mb4_0900_ai_ci`
- **默认库名**：`ledger`
- **设计依据**：[PRD 第 5 节「数据设计」](../001.产品PRD/个人消费记账_PRD_v1.0.md)、[`vue-bill`](../vue-bill/) 的类型定义、常量与数据规则

## 1. 设计前提

PRD V1.0 原本是纯本地应用（数据存在浏览器 `ledger.v1.data`，没有后端）；当前 `vue-bill` 增加了登录页和「当前账号」。数据库脚本因此做了两点衔接：

1. **按用户隔离数据**：新增 `users`、`user_settings` 表，分类和账单都带 `user_id`。同一用户下 `c_food` 只属于自己，不同用户可以各自拥有 `c_food`，同名分类互不影响。
2. **保留前端的字符串业务 ID**：分类 ID（如 `c_food`、`c_other`、自定义 `c_xxx`）和账单 ID（`r_xxx`）直接作为业务主键的一部分，与 `ledger.v1.data` 和 JSON 备份格式一一对应，方便后续做导入/导出与本地数据迁移。

当前前端的登录仍是**本地演示登录**（不校验密码、不上传数据）。接入本数据库时，应由后端提供真实鉴权：`users.password_hash` 只保存 Argon2id / bcrypt 等慢哈希，不保存明文密码。会话表 / Token 存储没有包含在本脚本内，可按后端方案补充。

## 2. ER 关系

```mermaid
erDiagram
    users ||--|| user_settings : "一对一"
    users ||--o{ categories : "拥有（14 个预设起）"
    users ||--o{ records : "拥有"
    categories ||--o{ records : "被引用（同用户）"

    users {
        bigint id PK
        varchar account UK
        varchar password_hash
        datetime last_login_at
        datetime created_at
        datetime updated_at
    }
    user_settings {
        bigint user_id PK,FK
        varchar last_category_id "逻辑引用 categories.id"
        varchar last_payment "P1 预留"
        datetime last_backup_at
        datetime created_at
        datetime updated_at
    }
    categories {
        bigint user_id PK,FK
        varchar id PK "c_food / c_other / c_xxx"
        varchar name UK "同用户不重名"
        varchar icon
        char color
        tinyint sort_order
        boolean is_preset
        datetime created_at
        datetime updated_at
    }
    records {
        bigint user_id PK,FK
        varchar id PK "r_xxx"
        bigint amount "单位：分"
        varchar category_id FK
        date spend_date
        time record_time
        varchar note
        varchar payment "P1 预留"
        datetime created_at
        datetime updated_at
    }
```

## 3. 表与字段映射

| 表 | 作用 | 对应前端 / 备份 |
|---|---|---|
| `users` | 登录账号 | 登录页 `account`、`ledger.v1.session`（扩展） |
| `categories` | 消费分类 | `categories[]` |
| `records` | 账单明细 | `records[]` |
| `user_settings` | 上次分类、上次支付方式、上次备份时间 | `settings` |

前端 camelCase → 数据库 snake_case：

| 前端字段 | 数据库列 | 说明 |
|---|---|---|
| `categories.id` | `categories.id` | 原样保存，如 `c_food`、`c_other`、`c_xxx` |
| `categories.name` | `categories.name` | 1–6 个字，同一用户下不重名（不区分大小写） |
| `categories.icon` | `categories.icon` | emoji |
| `categories.color` | `categories.color` | 8 种内置色或 `#8A9099` |
| `categories.order` | `categories.sort_order` | 1..n，「其他」固定最大 |
| `categories.preset` | `categories.is_preset` | 是否预设分类 |
| `records.id` | `records.id` | `r_` 业务 ID |
| `records.amount` | `records.amount` | 分，1 ~ 99,999,999 |
| `records.categoryId` | `records.category_id` | 同用户分类外键 |
| `records.date` | `records.spend_date` | 本地日期 `DATE` |
| `records.time` | `records.record_time` | `TIME`；接口输出 `HH:mm` |
| `records.note` | `records.note` | 最多 100 字，空备注存空字符串 |
| `records.payment` | `records.payment` | P1 预留，可空 |
| `records.createdAt` / `updatedAt` | `records.created_at` / `updated_at` | UTC，`DATETIME(3)` |
| `settings.lastCategoryId` | `user_settings.last_category_id` | 逻辑引用，不建外键 |
| `settings.lastPayment` | `user_settings.last_payment` | P1 预留 |
| `settings.lastBackupAt` | `user_settings.last_backup_at` | UTC，用于备份提醒 |

> `BackupFile` 的 `app: "ledger"`、`schemaVersion: 1`、`exportedAt` 是备份文件外层字段，不入库。

## 4. 关键设计说明

### 4.1 主键与用户隔离

- `categories`：主键 `(user_id, id)`，唯一键 `(user_id, name)`。
- `records`：主键 `(user_id, id)`，复合外键 `(user_id, category_id) → categories(user_id, id)`，从数据库层保证**账单不能引用其他用户的分类**。
- 主键中的字符串 ID 使用 `utf8mb4_bin`，大小写敏感，避免 `c_abc` 与 `c_ABC` 被当作同一 ID；分类名称使用 `utf8mb4_0900_as_ci`，不区分大小写但保留重音差异，与前端 `nameKey = name.trim().toLowerCase()` 的判重语义接近。

### 4.2 金额、日期、时间

- **金额始终存整数「分」**（`BIGINT UNSIGNED`），禁止用 `DECIMAL` 存元或浮点数做计算；展示时再除以 100。
- `spend_date` 用 `DATE` 保存本地消费日期，不存时间戳，避免时区变化导致跨日错位。数据库只约束 `>= 2000-01-01`；**不能晚于今天**由服务层按用户本地日期校验（`CHECK` 不允许依赖当前时间）。
- `record_time` 用 `TIME`，写入时秒固定为 `00`，接口读取用 `TIME_FORMAT(record_time, '%H:%i')` 转回前端的 `HH:mm`；编辑账单时该字段保持不变。
- 所有 `created_at` / `updated_at` 用 `DATETIME(3)`，按 UTC 写入（脚本设置会话时区 `+00:00`）。数据库不使用 `TIMESTAMP`，避免 2038 年上限和隐式时区转换。

### 4.3 分类规则

- 颜色约束写在数据库中：`c_other` 只能配 `#8A9099`；其他分类只能从 8 种内置色中选（`#DB4241`、`#288DD4`、`#269E5F`、`#7D5EE0`、`#DC701C`、`#1397A3`、`#B38F12`、`#CA4BB5`）。
- `sort_order` 限制在 1–30；分类总数上限 30 个属于跨行规则，由服务层统计后拦截。
- 「其他」(`c_other`) 必须存在、固定最后一位、不可改名/改色/删除：这些是跨行与业务规则，由服务层负责；数据库已保证它的灰色和 ID 合法。
- 删除分类必须先归入「其他」。`fk_records_category` 使用 `ON DELETE RESTRICT`，如果服务层漏了改绑，数据库会直接拒绝删除，防止账单丢失。正确顺序见 4.5。
- 预设分类共 14 个，在新建用户时写入；初始化 SQL 模板见 `ledger_mysql.sql` 末尾。

### 4.4 为什么 `last_category_id` 不建外键

`user_settings.last_category_id` 指向 `categories.id`，但外键会带来两个问题：

1. 它是「当前用户 + 分类 ID」的复合引用；如果设置 `ON DELETE SET NULL`，复合外键会把 `user_id` 一并置空，破坏主键。
2. `ON DELETE RESTRICT` 虽然可行，但删除用户时会与 `records → categories` 的 RESTRICT 形成多路径约束，删除顺序稍有遗漏就失败。

因此这个字段由服务层维护：读取时若分类已不存在回退到 `c_other`，删除分类时在同一事务里改回 `c_other`。

### 4.5 删除操作（全部在事务中执行）

**删除分类**（不允许删「其他」）：

```sql
START TRANSACTION;
UPDATE records
   SET category_id = 'c_other'
 WHERE user_id = @user_id AND category_id = @category_id AND @category_id <> 'c_other';
UPDATE user_settings
   SET last_category_id = 'c_other'
 WHERE user_id = @user_id AND last_category_id = @category_id AND @category_id <> 'c_other';
DELETE FROM categories
 WHERE user_id = @user_id AND id = @category_id AND id <> 'c_other';
-- 之后由服务层按剩余分类重新写入 sort_order = 1..n，「其他」保持在最后
COMMIT;
```

**删除用户 / 注销清空**（所有用户外键均为 `RESTRICT`，必须先删子数据）：

```sql
START TRANSACTION;
DELETE FROM records       WHERE user_id = @user_id;
DELETE FROM user_settings WHERE user_id = @user_id;
DELETE FROM categories    WHERE user_id = @user_id;
DELETE FROM users         WHERE id = @user_id;
COMMIT;
```

> 不在数据库层使用 `ON DELETE CASCADE`：一是财务数据不适合级联误删，二是 `records → categories` 的 RESTRICT 会让级联删除在顺序上产生冲突（已在 MySQL 8.0.46 实测）。

### 4.6 汇总与备份

- 月总额、日小计、分类金额、日均、最高单日全部由 `records` 实时查询/计算，不建汇总表，避免与明细不一致。
- 备份提醒不存状态，由 `user_settings.last_backup_at` 与 `COUNT(records)` 推导：从未备份且 ≥ 20 笔，或距上次备份超过 30 天。
- 账单上限 10,000 笔、8,000 笔起提示备份，由服务层在新增前 `COUNT` 校验。
- 备份文件导出/导入仍然可以沿用前端的 JSON 结构；导入时按 `user_id` 在一个事务里替换 `categories`、`records`、`user_settings`，校验规则与 `vue-bill/src/lib/ledgerRules.ts` 一致。

## 5. 常用查询示例

以下均假设每月范围是 `[当月 1 日, 下月 1 日)`，并只查当前用户。

```sql
SET @user_id = 1;
SET @month_start = '2026-12-01';
SET @month_end = DATE_ADD(@month_start, INTERVAL 1 MONTH);
```

**账单列表（与前端排序一致：日期 → 时间 → 创建时间 → ID 倒序）**

```sql
SELECT id, amount, category_id,
       DATE_FORMAT(spend_date, '%Y-%m-%d') AS date,
       TIME_FORMAT(record_time, '%H:%i')  AS time,
       note, payment, created_at, updated_at
FROM records
WHERE user_id = @user_id
  AND spend_date >= @month_start
  AND spend_date < @month_end
ORDER BY spend_date DESC, record_time DESC, created_at DESC, id DESC;
```

**月度总支出与笔数**

```sql
SELECT COALESCE(SUM(amount), 0) AS total_cents, COUNT(*) AS record_count
FROM records
WHERE user_id = @user_id AND spend_date >= @month_start AND spend_date < @month_end;
```

**分类占比（金额倒序，金额相同按分类顺序）**

```sql
SELECT c.id AS category_id, c.name, c.icon, c.color, SUM(r.amount) AS total_cents
FROM records r
JOIN categories c ON c.user_id = r.user_id AND c.id = r.category_id
WHERE r.user_id = @user_id
  AND r.spend_date >= @month_start
  AND r.spend_date < @month_end
GROUP BY c.id, c.name, c.icon, c.color, c.sort_order
ORDER BY total_cents DESC, c.sort_order ASC;
```

**每日小计（每日趋势柱状图）**

```sql
SELECT spend_date, SUM(amount) AS total_cents
FROM records
WHERE user_id = @user_id AND spend_date >= @month_start AND spend_date < @month_end
GROUP BY spend_date
ORDER BY spend_date;
```

**某一天的账单（统计页点选日期后跳转）**

```sql
SELECT id, amount, category_id, TIME_FORMAT(record_time, '%H:%i') AS time, note
FROM records
WHERE user_id = @user_id AND spend_date = '2026-12-24'
ORDER BY record_time DESC, created_at DESC, id DESC;
```

**上次分类回退检查（读取设置时）**

```sql
SELECT IF(EXISTS(
         SELECT 1 FROM categories WHERE user_id = @user_id AND id = @last_category_id
       ), @last_category_id, 'c_other') AS last_category_id;
```

## 6. 执行与验证

```bash
mysql --default-character-set=utf8mb4 -u root -p < ledger_mysql.sql
```

- 连接编码务必使用 `utf8mb4`，否则分类图标里的 emoji 可能乱码。
- 脚本只建库建表，不含示例账号和账单。新用户初始化 14 个预设分类和设置的模板在 SQL 文件末尾。
- 已在 MySQL 8.0.46 临时实例中实际验证：
  - 四张表、4 个外键、15 个 CHECK 约束、2 个二级唯一索引创建成功；
  - 金额上限/下限、日期下界、时间范围、备注长度、支付方式枚举、分类颜色与重名均被正确拦截；
  - 跨用户引用分类被复合外键拒绝；被账单引用的分类无法直接删除；
  - 按事务顺序删除分类（先归入 `c_other`）和删除用户可正常执行，其他用户数据不受影响。
