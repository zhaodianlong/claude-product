-- =============================================================================
-- 个人消费记账 · 后台管理系统 MySQL 数据库脚本
-- 适用版本：MySQL 8.0.16+（已在 8.0.46 验证）
-- 字符集：utf8mb4 / utf8mb4_0900_ai_ci；存储引擎：InnoDB
--
-- 设计依据：
--   1. 007.后台管理系统/功能规划.md（v0.2，只统计用户与支出，不做收入）
--   2. 现有 ledger 库（005.数据库脚本/ledger_mysql.sql）与 006.Java后端 的接口规则
--
-- 设计边界（重要）：
--   · 本脚本只创建独立的 ledger_admin 库，不修改 ledger 库已有表结构与数据，
--     也不要求修改 vue-bill 或 006.Java后端 的任何代码。
--   · 对 ledger 库的访问全部通过本库中的 4 个只读视图（v_ledger_*）；
--     视图中不含 users.password_hash，后台应用账号只需 SELECT 视图即可。
--   · 后台管理员是独立账号体系，不复用 C 端 users 表；角色固定为
--     SUPER_ADMIN / ANALYST / VIEWER，每个管理员一个角色。
--   · 不创建收入相关表/字段（功能规划已明确不做收入统计）。
--   · 汇总指标（新增用户、支出合计、分类占比、趋势等）实时从视图查询，不落汇总表。
--
-- 使用方式：
--   1) 先确保 ledger 库已按 005.数据库脚本/ledger_mysql.sql 建好（视图依赖 ledger 库）；
--   2) 执行：mysql --default-character-set=utf8mb4 -u root -p < admin_mysql.sql
--   3) 首个超级管理员由后台初始化命令/启动引导创建，不要使用默认弱密码；
--      手工插入模板见文件末尾注释。最小权限数据库账号授权示例见 README.md。
-- =============================================================================

SET NAMES utf8mb4;
SET time_zone = '+00:00';

CREATE DATABASE IF NOT EXISTS `ledger_admin`
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_0900_ai_ci;

USE `ledger_admin`;

-- 仅在全新开发/测试环境需要清空重来时手动执行（会删除后台管理员、会话与审计日志）：
-- SET FOREIGN_KEY_CHECKS = 0;
-- DROP VIEW IF EXISTS `v_ledger_user_settings`;
-- DROP VIEW IF EXISTS `v_ledger_record_detail`;
-- DROP VIEW IF EXISTS `v_ledger_categories`;
-- DROP VIEW IF EXISTS `v_ledger_users`;
-- DROP TABLE IF EXISTS `admin_audit_logs`;
-- DROP TABLE IF EXISTS `admin_sessions`;
-- DROP TABLE IF EXISTS `admin_users`;
-- DROP TABLE IF EXISTS `admin_roles`;
-- SET FOREIGN_KEY_CHECKS = 1;


-- -----------------------------------------------------------------------------
-- 1. admin_roles：后台角色表
--    角色编码在应用层映射权限；每个管理员通过 admin_users.role_id 只拥有一个角色，
--    避免多角色并集造成权限扩大、难以审计。
--    预置角色：SUPER_ADMIN（超级管理员）、ANALYST（数据分析员）、VIEWER（查看者）。
-- -----------------------------------------------------------------------------
CREATE TABLE `admin_roles` (
  `id`          SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '角色主键',
  `code`        VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT '角色编码：SUPER_ADMIN / ANALYST / VIEWER（区分大小写）',
  `name`        VARCHAR(64)       NOT NULL COMMENT '角色名称（中文）',
  `description` VARCHAR(255)      NULL     COMMENT '角色说明/权限备注',
  `is_system`   BOOLEAN           NOT NULL DEFAULT TRUE COMMENT '是否系统预置角色',
  `created_at`  DATETIME(3)       NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间（UTC）',
  `updated_at`  DATETIME(3)       NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间（UTC）',

  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_admin_roles_code` (`code`),
  UNIQUE KEY `uk_admin_roles_name` (`name`),
  CONSTRAINT `chk_admin_roles_code`
    CHECK (`code` REGEXP '^[A-Z][A-Z0-9_]{1,31}$'),
  CONSTRAINT `chk_admin_roles_name`
    CHECK (CHAR_LENGTH(`name`) BETWEEN 1 AND 64 AND `name` = TRIM(`name`))
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci
  COMMENT = '后台角色表（与 C 端用户无关）';


-- -----------------------------------------------------------------------------
-- 2. admin_users：后台管理员账号表
--    与 ledger.users 完全独立；密码只存 bcrypt / Argon2id 慢哈希，不存明文。
--    账号只做启用/禁用（status），不物理删除；不能删除最后一个超级管理员由应用层保证。
-- -----------------------------------------------------------------------------
CREATE TABLE `admin_users` (
  `id`                  BIGINT UNSIGNED   NOT NULL AUTO_INCREMENT COMMENT '管理员主键',
  `username`            VARCHAR(64)       NOT NULL COMMENT '登录用户名，不区分大小写唯一',
  `password_hash`       VARCHAR(255)      NOT NULL COMMENT '密码哈希（bcrypt / Argon2id），禁止明文',
  `display_name`        VARCHAR(64)       NULL     COMMENT '显示名称（可选）',
  `role_id`             SMALLINT UNSIGNED NOT NULL COMMENT '所属角色（一个管理员一个角色）',
  `status`              VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'ACTIVE' COMMENT '状态：ACTIVE 启用 / DISABLED 禁用（区分大小写）',
  `failed_login_count`  SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT '连续登录失败次数（成功后清零）',
  `locked_until`        DATETIME(3)       NULL     COMMENT '临时锁定截止时间（UTC），空表示未锁定',
  `last_login_at`       DATETIME(3)       NULL     COMMENT '最近登录成功时间（UTC）',
  `last_login_ip`       VARCHAR(45)       NULL     COMMENT '最近登录 IP（兼容 IPv4 / IPv6）',
  `password_changed_at` DATETIME(3)       NULL     COMMENT '最近修改密码时间（UTC）',
  `created_at`          DATETIME(3)       NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间（UTC）',
  `updated_at`          DATETIME(3)       NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间（UTC）',

  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_admin_users_username` (`username`),
  KEY `idx_admin_users_role` (`role_id`),
  KEY `idx_admin_users_status` (`status`),

  CONSTRAINT `fk_admin_users_role`
    FOREIGN KEY (`role_id`) REFERENCES `admin_roles` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,

  CONSTRAINT `chk_admin_users_username`
    CHECK (CHAR_LENGTH(`username`) BETWEEN 1 AND 64 AND `username` = TRIM(`username`)),
  CONSTRAINT `chk_admin_users_password_hash`
    CHECK (CHAR_LENGTH(`password_hash`) >= 20),
  CONSTRAINT `chk_admin_users_display_name`
    CHECK (`display_name` IS NULL
           OR (CHAR_LENGTH(`display_name`) BETWEEN 1 AND 64 AND `display_name` = TRIM(`display_name`))),
  CONSTRAINT `chk_admin_users_status`
    CHECK (`status` IN ('ACTIVE', 'DISABLED'))
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci
  COMMENT = '后台管理员账号表（独立于 C 端 users）';


-- -----------------------------------------------------------------------------
-- 3. admin_sessions：后台会话表（服务端会话方案）
--    · 只保存随机令牌的 SHA-256 十六进制摘要，不保存明文令牌；
--      也兼容“JWT + jti/黑名单”实现：把 jti 的哈希写入 token_hash 即可。
--    · expires_at 控制过期；revoked_at 非空表示已退出/被管理员强制下线；
--      禁用管理员账号时应同时撤销其全部会话。
--    · 管理员被删除时其会话级联删除（正常业务只禁用不删除）。
-- -----------------------------------------------------------------------------
CREATE TABLE `admin_sessions` (
  `id`            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '会话主键',
  `admin_user_id` BIGINT UNSIGNED NOT NULL COMMENT '所属管理员',
  `token_hash`    CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT '会话令牌 SHA-256 十六进制（小写 64 位）',
  `expires_at`    DATETIME(3)     NOT NULL COMMENT '过期时间（UTC）',
  `revoked_at`    DATETIME(3)     NULL     COMMENT '撤销/退出时间（UTC），空表示未撤销',
  `ip_address`    VARCHAR(45)     NULL     COMMENT '登录 IP（兼容 IPv4 / IPv6）',
  `user_agent`    VARCHAR(255)    NULL     COMMENT '登录 User-Agent（截断保存）',
  `created_at`    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间（UTC）',
  `last_seen_at`  DATETIME(3)     NULL     COMMENT '最近访问时间（UTC）',

  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_admin_sessions_token_hash` (`token_hash`),
  KEY `idx_admin_sessions_user_expiry` (`admin_user_id`, `expires_at`),
  KEY `idx_admin_sessions_expiry` (`expires_at`),

  CONSTRAINT `fk_admin_sessions_user`
    FOREIGN KEY (`admin_user_id`) REFERENCES `admin_users` (`id`)
    ON DELETE CASCADE ON UPDATE RESTRICT,

  CONSTRAINT `chk_admin_sessions_token_hash`
    CHECK (`token_hash` REGEXP '^[0-9a-f]{64}$'),
  CONSTRAINT `chk_admin_sessions_expiry`
    CHECK (`expires_at` > `created_at`)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci
  COMMENT = '后台管理员会话表（令牌只存哈希，支持过期与撤销）';


-- -----------------------------------------------------------------------------
-- 4. admin_audit_logs：后台审计日志表（只追加）
--    · 记录管理员登录/退出、查看用户详情、导出、管理员账号变更、越权拒绝等。
--    · admin_username 是操作时的账号快照：未知账号登录失败或管理员被删除后仍可追溯。
--    · admin_user_id 外键 ON DELETE SET NULL，保留日志；应用数据库账号只应授予
--      SELECT + INSERT，不授予 UPDATE / DELETE（见 README.md 的最小权限示例）。
--    · detail 为结构化详情（筛选条件、导出条数等），禁止写入密码、令牌、password_hash。
-- -----------------------------------------------------------------------------
CREATE TABLE `admin_audit_logs` (
  `id`             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '日志主键',
  `admin_user_id`  BIGINT UNSIGNED NULL     COMMENT '操作管理员 ID；未知账号登录失败时为 NULL',
  `admin_username` VARCHAR(64)     NULL     COMMENT '操作时的管理员账号快照',
  `action`         VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT '动作编码（大写，区分大小写），如 LOGIN_SUCCESS / VIEW_USER_DETAIL / EXPORT_RECORDS / CREATE_ADMIN',
  `target_type`    VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT '目标类型（大写）：USER / ADMIN_USER / RECORD / REPORT / SYSTEM 等',
  `target_id`      VARCHAR(64)     NULL     COMMENT '目标业务 ID（如用户 ID、账单 ID、被管理的管理员 ID）',
  `result`         VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT '结果：SUCCESS 成功 / FAILURE 失败 / DENIED 无权限（区分大小写）',
  `ip_address`     VARCHAR(45)     NULL     COMMENT '操作来源 IP（兼容 IPv4 / IPv6）',
  `user_agent`     VARCHAR(255)    NULL     COMMENT '操作来源 User-Agent（截断保存）',
  `detail`         JSON            NULL     COMMENT '结构化详情（筛选条件、条数等），禁止写入密码/令牌/password_hash',
  `created_at`     DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '发生时间（UTC）',

  PRIMARY KEY (`id`),
  KEY `idx_admin_audit_actor_time` (`admin_user_id`, `created_at`),
  KEY `idx_admin_audit_action_time` (`action`, `created_at`),
  KEY `idx_admin_audit_target` (`target_type`, `target_id`),
  KEY `idx_admin_audit_time` (`created_at`),

  CONSTRAINT `fk_admin_audit_admin`
    FOREIGN KEY (`admin_user_id`) REFERENCES `admin_users` (`id`)
    ON DELETE SET NULL ON UPDATE RESTRICT,

  CONSTRAINT `chk_admin_audit_action`
    CHECK (`action` REGEXP '^[A-Z][A-Z0-9_]{2,63}$'),
  CONSTRAINT `chk_admin_audit_result`
    CHECK (`result` IN ('SUCCESS', 'FAILURE', 'DENIED')),
  CONSTRAINT `chk_admin_audit_username`
    CHECK (`admin_username` IS NULL
           OR (CHAR_LENGTH(`admin_username`) BETWEEN 1 AND 64 AND `admin_username` = TRIM(`admin_username`))),
  CONSTRAINT `chk_admin_audit_target_type`
    CHECK (`target_type` IS NULL OR `target_type` REGEXP '^[A-Z][A-Z0-9_]{1,31}$'),
  CONSTRAINT `chk_admin_audit_target_id`
    CHECK (`target_id` IS NULL OR CHAR_LENGTH(`target_id`) BETWEEN 1 AND 64)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci
  COMMENT = '后台审计日志表（只追加，业务账号无 UPDATE/DELETE 权限）';


-- -----------------------------------------------------------------------------
-- 5. 只读视图：把现有 ledger 库的“后台可见字段”暴露给 ledger_admin
--    · 使用 SQL SECURITY DEFINER（默认），由视图定义者（执行本脚本的账号）读取
--      ledger 库；后台运行时账号只需被授予这些视图的 SELECT 权限，无需直接访问
--      ledger 库，也永远拿不到 users.password_hash。
--    · 依赖 ledger 库已存在；不得在本库中另存一份账单/用户数据。
--    · 视图本身不改变 ledger 库的表结构或数据，也不提供写入能力。
-- -----------------------------------------------------------------------------
CREATE OR REPLACE SQL SECURITY DEFINER VIEW `v_ledger_users` AS
SELECT
  `id`,
  `account`,
  `created_at`,
  `updated_at`,
  `last_login_at`
FROM `ledger`.`users`;

CREATE OR REPLACE SQL SECURITY DEFINER VIEW `v_ledger_categories` AS
SELECT
  `user_id`,
  `id`,
  `name`,
  `icon`,
  `color`,
  `sort_order`,
  `is_preset`,
  `created_at`,
  `updated_at`
FROM `ledger`.`categories`;

CREATE OR REPLACE SQL SECURITY DEFINER VIEW `v_ledger_record_detail` AS
SELECT
  r.`user_id`,
  u.`account`,
  r.`id`,
  r.`amount`,
  r.`category_id`,
  c.`name` AS `category_name`,
  c.`icon` AS `category_icon`,
  c.`color` AS `category_color`,
  r.`spend_date`,
  r.`record_time`,
  r.`note`,
  r.`payment`,
  r.`created_at`,
  r.`updated_at`
FROM `ledger`.`records` r
JOIN `ledger`.`users` u ON u.`id` = r.`user_id`
LEFT JOIN `ledger`.`categories` c
  ON c.`user_id` = r.`user_id` AND c.`id` = r.`category_id`;

CREATE OR REPLACE SQL SECURITY DEFINER VIEW `v_ledger_user_settings` AS
SELECT
  `user_id`,
  `last_category_id`,
  `last_payment`,
  `last_backup_at`
FROM `ledger`.`user_settings`;

-- 说明：
--   1. 以上 4 个视图只读；后台数据库账号只授予 SELECT，切勿授予 INSERT/UPDATE/DELETE。
--   2. 视图定义者为执行本脚本的数据库账号，它需要对 ledger.users / categories /
--      records / user_settings 拥有 SELECT 权限（通常为 root 或迁移账号）。
--   3. 若未来 ledger 库改表，需要同步排查这些视图（但不修改 ledger 表本身）。
--   4. 后台统计（用户数、支出合计、分类占比、每日趋势、用户排行等）直接查询这些
--      视图实时计算，不创建汇总表/物化表，避免与 ledger 数据不一致。


-- -----------------------------------------------------------------------------
-- 6. 预置角色（幂等）
--    权限由后台应用按 code 映射，不在数据库中存权限串：
--      SUPER_ADMIN：查看全部数据、管理后台账号/角色、查看审计日志；
--      ANALYST    ：查看总览、用户、账单、统计报表，导出（若开放）；
--      VIEWER     ：只读查看总览、用户与账单，不可导出、不可进系统管理。
-- -----------------------------------------------------------------------------
INSERT IGNORE INTO `admin_roles` (`code`, `name`, `description`, `is_system`) VALUES
  ('SUPER_ADMIN', '超级管理员', '查看全部数据，管理后台账号与角色，查看审计日志', TRUE),
  ('ANALYST',     '数据分析员', '查看总览、用户、账单与统计报表，可按权限导出', TRUE),
  ('VIEWER',      '查看者',     '只读查看总览、用户与账单，不可导出、不可进入系统管理', TRUE);


-- =============================================================================
-- 首个超级管理员：不要写死默认密码
-- -----------------------------------------------------------------------------
-- 推荐由后台初始化命令/首次启动引导创建：交互输入用户名和密码，
-- 由应用用 bcrypt（10~12）或 Argon2id 生成哈希后写入 admin_users。
--
-- 如需手工插入，请先把 <BCRYPT_OR_ARGON2_HASH> 换成真实的哈希（不要写明文）：
-- INSERT INTO `admin_users`
--   (`username`, `password_hash`, `display_name`, `role_id`, `status`, `password_changed_at`)
-- VALUES
--   ('admin', '<BCRYPT_OR_ARGON2_HASH>', '超级管理员',
--    (SELECT `id` FROM `admin_roles` WHERE `code` = 'SUPER_ADMIN'),
--    'ACTIVE', UTC_TIMESTAMP(3));
--
-- 应用层必须保证：
--   · 至少存在一个 status = 'ACTIVE' 的 SUPER_ADMIN，不能禁用/删除最后一个超级管理员；
--   · 禁用管理员或重置密码时撤销该管理员的全部有效会话（更新 admin_sessions.revoked_at）；
--   · 不物理删除管理员（管理员被删除时审计日志仍保留，但 admin_user_id 会被置空）；
--   · 审计日志只追加，不提供修改/删除接口。
-- =============================================================================
