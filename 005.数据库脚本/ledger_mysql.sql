-- =============================================================================
-- 个人消费记账 · MySQL 数据库脚本
-- 适用版本：MySQL 8.0.16+（CHECK 约束生效需要 8.0.16 及以上；建议 8.0.30+）
-- 字符集：utf8mb4 / utf8mb4_0900_ai_ci
-- 存储引擎：InnoDB
--
-- 设计依据：
--   1. 001.产品PRD/个人消费记账_PRD_v1.0.md 第 5 节「数据设计」
--   2. vue-bill/src/types/ledger.ts、constants/ledger.ts、stores/*、lib/ledgerRules.ts
--
-- 与前端/PRD 的对应关系：
--   · 前端目前用 localStorage 存单份数据；本脚本增加 users 表，按用户隔离数据，
--     对应登录页与「我的」页的当前账号。前端仍是本地演示登录，接入后端时请改为真实鉴权。
--   · 分类和账单保留前端的字符串业务 ID（如 c_food、r_xxx），主键为 (user_id, id)，
--     导出的 JSON 备份可以直接映射入库。
--   · 字段由 camelCase 映射为 snake_case：order → sort_order、date → spend_date、
--     time → record_time、preset → is_preset。
--   · 金额一律以「分」为单位的整数保存，不使用浮点数；月总额、日小计、分类占比实时查询，
--     不落冗余汇总字段。
--   · 时间戳统一按 UTC 保存（脚本把当前会话时区设为 +00:00），前端展示时再转本地时区。
--   · 所有外键使用 RESTRICT：删除用户必须先按顺序删账单、设置、分类、用户；
--     删除分类必须先由服务层把关联账单和 last_category_id 改到「其他」。
--     不在数据库层做级联删除，避免误删账单或与分类外键的 RESTRICT 规则冲突。
--
-- 使用方式：
--   mysql --default-character-set=utf8mb4 -u root -p < ledger_mysql.sql
--   （命令行、Navicat、DataGrip 等客户端连接编码请选择 utf8mb4，避免 emoji 图标乱码）
--   默认创建并使用名为 ledger 的数据库；如需改名，请同时修改下面的 CREATE DATABASE / USE。
--   脚本只负责建库建表，不含示例用户和示例账单；新增用户后的分类初始化模板见文件末尾。
-- =============================================================================

SET NAMES utf8mb4;
SET time_zone = '+00:00';

CREATE DATABASE IF NOT EXISTS `ledger`
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_0900_ai_ci;

USE `ledger`;

-- 仅在新建的开发/测试环境需要清空重建时，手动取消下面几行注释后再执行：
-- SET FOREIGN_KEY_CHECKS = 0;
-- DROP TABLE IF EXISTS `records`;
-- DROP TABLE IF EXISTS `user_settings`;
-- DROP TABLE IF EXISTS `categories`;
-- DROP TABLE IF EXISTS `users`;
-- SET FOREIGN_KEY_CHECKS = 1;


-- -----------------------------------------------------------------------------
-- 1. users：用户表
--    对应前端登录账号；是分类、账单、设置的归属主体。
-- -----------------------------------------------------------------------------
CREATE TABLE `users` (
  `id`            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT COMMENT '用户主键',
  `account`       VARCHAR(64)     NOT NULL COMMENT '登录账号（账号或手机号），大小写不敏感唯一',
  `password_hash` VARCHAR(255)    NOT NULL COMMENT '密码哈希（Argon2id / bcrypt 等），禁止保存明文密码',
  `last_login_at` DATETIME(3)     NULL     COMMENT '最近一次登录时间（UTC）',
  `created_at`    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间（UTC）',
  `updated_at`    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间（UTC）',

  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_users_account` (`account`),
  CONSTRAINT `chk_users_account`
    CHECK (CHAR_LENGTH(`account`) BETWEEN 1 AND 64 AND `account` = TRIM(`account`)),
  CONSTRAINT `chk_users_password_hash`
    CHECK (CHAR_LENGTH(`password_hash`) >= 20)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci
  COMMENT = '用户表';


-- -----------------------------------------------------------------------------
-- 2. categories：分类表
--    每个用户初始 14 个预设分类（含「其他」），最多 30 个。
--    · id 使用 utf8mb4_bin，保证业务 ID 大小写敏感，且与账单表外键列排序规则一致。
--    · name 使用 utf8mb4_0900_as_ci，唯一索引实现「同一用户下不重名且不区分大小写」，
--      同时保留重音/声调差异；中文分类名不受影响。
--    · color 只能取内置 8 种分类色；「其他」(c_other) 固定为中性灰 #8A9099。
--    · 「其他」固定排在最后、不可修改/删除，由服务层在事务中保证（见 README）。
-- -----------------------------------------------------------------------------
CREATE TABLE `categories` (
  `user_id`    BIGINT UNSIGNED NOT NULL COMMENT '所属用户',
  `id`         VARCHAR(40) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL COMMENT '分类业务 ID：预设 c_food 等，自定义 c_ 加随机字符',
  `name`       VARCHAR(20) COLLATE utf8mb4_0900_as_ci NOT NULL COMMENT '分类名称，1 到 6 个字',
  `icon`       VARCHAR(16)     NOT NULL COMMENT '分类图标（emoji，最多 8 个 Unicode 码点）',
  `color`      CHAR(7)         NOT NULL COMMENT '分类色 #RRGGBB，只能取内置 8 色或「其他」灰色',
  `sort_order` TINYINT UNSIGNED NOT NULL COMMENT '展示顺序，从 1 开始连续编号，「其他」最大',
  `is_preset`  BOOLEAN         NOT NULL DEFAULT FALSE COMMENT '是否为预设分类',
  `created_at` DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间（UTC）',
  `updated_at` DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间（UTC）',

  PRIMARY KEY (`user_id`, `id`),
  UNIQUE KEY `uk_categories_user_name` (`user_id`, `name`),
  KEY `idx_categories_user_order` (`user_id`, `sort_order`),

  CONSTRAINT `fk_categories_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,

  CONSTRAINT `chk_categories_id`
    CHECK (CHAR_LENGTH(`id`) BETWEEN 1 AND 40 AND `id` = TRIM(`id`)),
  CONSTRAINT `chk_categories_name`
    CHECK (CHAR_LENGTH(`name`) BETWEEN 1 AND 6 AND `name` = TRIM(`name`)),
  CONSTRAINT `chk_categories_icon`
    CHECK (CHAR_LENGTH(`icon`) BETWEEN 1 AND 8),
  CONSTRAINT `chk_categories_color`
    CHECK (
      (`id` = 'c_other' AND `color` = '#8A9099')
      OR (
        `id` <> 'c_other'
        AND `color` IN (
          '#DB4241', '#288DD4', '#269E5F', '#7D5EE0',
          '#DC701C', '#1397A3', '#B38F12', '#CA4BB5'
        )
      )
    ),
  CONSTRAINT `chk_categories_sort_order`
    CHECK (`sort_order` BETWEEN 1 AND 30)
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci
  COMMENT = '消费分类表（按用户隔离，字符串业务 ID 与前端一致）';


-- -----------------------------------------------------------------------------
-- 3. user_settings：用户设置表
--    对应前端的 settings：lastCategoryId / lastPayment / lastBackupAt。
--    · last_category_id 不建外键：它是指向 categories 的可空业务指针，且与 user_id
--      组成复合外键时 ON DELETE SET NULL 会把 user_id 也置空；删除分类时由服务层
--      在事务中先把本字段改回 c_other，再删除分类。
--    · last_payment 为 PRD 的 P1 预留字段，V1.0 不写入业务值。
-- -----------------------------------------------------------------------------
CREATE TABLE `user_settings` (
  `user_id`          BIGINT UNSIGNED NOT NULL COMMENT '所属用户（一对一）',
  `last_category_id` VARCHAR(40) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL DEFAULT 'c_other' COMMENT '上次使用的分类 ID，服务层保证存在于本用户分类中',
  `last_payment`     VARCHAR(16)     NULL     COMMENT '上次使用的支付方式（P1 预留）',
  `last_backup_at`   DATETIME(3)     NULL     COMMENT '上次导出备份的时间（UTC），用于备份提醒',
  `created_at`       DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间（UTC）',
  `updated_at`       DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '更新时间（UTC）',

  PRIMARY KEY (`user_id`),

  CONSTRAINT `fk_settings_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,

  CONSTRAINT `chk_settings_last_category`
    CHECK (`last_category_id` <> '' AND `last_category_id` = TRIM(`last_category_id`)),
  CONSTRAINT `chk_settings_last_payment`
    CHECK (`last_payment` IS NULL OR `last_payment` IN ('wechat', 'alipay', 'cash', 'card', 'other'))
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci
  COMMENT = '用户设置表（上次分类、上次支付方式、上次备份时间）';


-- -----------------------------------------------------------------------------
-- 4. records：账单表
--    · 金额 amount 为正整数，单位「分」，范围 1 ~ 99,999,999（即 0.01 ~ 999,999.99 元）。
--    · spend_date 是本地消费日期 DATE，不是时间戳，避免时区导致跨日错位。
--    · record_time 只保存时分（前端格式 HH:mm），按 TIME 存储，秒固定为 00。
--    · 同一用户内主键唯一；与分类的复合外键保证账单不能引用其他用户的分类。
--    · 分类删除采用 RESTRICT：服务层必须先把关联账单改到 c_other，再删除分类。
--    · 排序索引按 date → time → createdAt → id 倒序设计，与前端列表顺序一致。
-- -----------------------------------------------------------------------------
CREATE TABLE `records` (
  `user_id`     BIGINT UNSIGNED NOT NULL COMMENT '所属用户',
  `id`          VARCHAR(60) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL COMMENT '账单业务 ID：r_ 加时间戳 base36 加随机字符',
  `amount`      BIGINT UNSIGNED NOT NULL COMMENT '金额，单位：分，正整数',
  `category_id` VARCHAR(40) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL COMMENT '分类业务 ID',
  `spend_date`  DATE            NOT NULL COMMENT '消费日期（本地日期 YYYY-MM-DD）',
  `record_time` TIME            NULL     COMMENT '记录时间（HH:mm，秒为 00；V1.0 编辑时不变）',
  `note`        VARCHAR(100)    NOT NULL DEFAULT '' COMMENT '备注，最多 100 字',
  `payment`     VARCHAR(16)     NULL     COMMENT '支付方式（P1 预留）：wechat/alipay/cash/card/other',
  `created_at`  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '创建时间（UTC）',
  `updated_at`  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) COMMENT '最后修改时间（UTC）',

  PRIMARY KEY (`user_id`, `id`),
  KEY `idx_records_user_date` (`user_id`, `spend_date` DESC, `record_time` DESC, `created_at` DESC, `id` DESC),
  KEY `idx_records_user_category` (`user_id`, `category_id`),

  CONSTRAINT `fk_records_user`
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_records_category`
    FOREIGN KEY (`user_id`, `category_id`) REFERENCES `categories` (`user_id`, `id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,

  CONSTRAINT `chk_records_id`
    CHECK (CHAR_LENGTH(`id`) BETWEEN 1 AND 60 AND `id` = TRIM(`id`)),
  CONSTRAINT `chk_records_amount`
    CHECK (`amount` BETWEEN 1 AND 99999999),
  CONSTRAINT `chk_records_spend_date`
    CHECK (`spend_date` >= '2000-01-01'),
  CONSTRAINT `chk_records_time`
    CHECK (`record_time` IS NULL OR (`record_time` >= '00:00:00' AND `record_time` < '24:00:00')),
  CONSTRAINT `chk_records_note`
    CHECK (CHAR_LENGTH(`note`) <= 100),
  CONSTRAINT `chk_records_payment`
    CHECK (`payment` IS NULL OR `payment` IN ('wechat', 'alipay', 'cash', 'card', 'other'))
) ENGINE = InnoDB
  DEFAULT CHARSET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci
  COMMENT = '账单表（按用户隔离，金额单位为分）';


-- =============================================================================
-- 新建用户后的默认数据初始化模板
-- -----------------------------------------------------------------------------
-- 产品规则：每个新用户必须有 14 个预设分类（「其他」固定为 c_other、灰色、最后一位），
-- 并有一条 user_settings 记录。请在创建用户的同一事务中执行下面的语句（把 @new_user_id
-- 换成刚插入 users 得到的主键；14 个分类的顺序、图标、颜色与前端 PRESET_CATEGORIES 一致）：
--
-- INSERT INTO `categories`
--   (`user_id`, `id`, `name`, `icon`, `color`, `sort_order`, `is_preset`)
-- VALUES
--   (@new_user_id, 'c_food',          '餐饮',     '🍜', '#DB4241', 1,  TRUE),
--   (@new_user_id, 'c_grocery',       '买菜',     '🥬', '#269E5F', 2,  TRUE),
--   (@new_user_id, 'c_transport',     '交通',     '🚌', '#288DD4', 3,  TRUE),
--   (@new_user_id, 'c_shopping',      '购物',     '🛒', '#CA4BB5', 4,  TRUE),
--   (@new_user_id, 'c_housing',       '居住',     '🏠', '#7D5EE0', 5,  TRUE),
--   (@new_user_id, 'c_utilities',     '水电燃气', '💡', '#B38F12', 6,  TRUE),
--   (@new_user_id, 'c_telecom',       '通讯',     '📱', '#1397A3', 7,  TRUE),
--   (@new_user_id, 'c_medical',       '医疗',     '💊', '#DB4241', 8,  TRUE),
--   (@new_user_id, 'c_study',         '学习',     '📚', '#288DD4', 9,  TRUE),
--   (@new_user_id, 'c_entertainment', '娱乐',     '🎮', '#DC701C', 10, TRUE),
--   (@new_user_id, 'c_fashion',       '服饰美容', '👗', '#CA4BB5', 11, TRUE),
--   (@new_user_id, 'c_gifts',         '人情',     '🎁', '#DC701C', 12, TRUE),
--   (@new_user_id, 'c_pet',           '宠物',     '🐾', '#269E5F', 13, TRUE),
--   (@new_user_id, 'c_other',         '其他',     '📦', '#8A9099', 14, TRUE);
--
-- INSERT INTO `user_settings` (`user_id`, `last_category_id`)
-- VALUES (@new_user_id, 'c_food');
--
-- 说明：
--   1. 14 个分类和设置必须在同一事务里写入，避免出现没有「其他」分类的半初始化用户。
--   2. 分类上限 30 个、账单上限 10,000 笔（8,000 笔起触发备份提醒）属于业务规则，
--      CHECK 约束无法跨行计数，需由服务层在写入前校验；不要用触发器绕开业务校验。
--   3. 备份提醒条件：从未备份且账单数 >= 20，或 last_backup_at 距当前超过 30 天。
--   4. 分类改名不影响历史账单（账单只保存 category_id）；删除分类时按 README 的事务顺序处理。
-- =============================================================================
