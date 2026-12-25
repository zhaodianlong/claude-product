# 007 · 后台管理系统

个人消费记账的独立运营后台，只查看**注册用户与支出统计**（不含收入），不修改 `vue-bill` 和 `006.Java后端` 的任何代码，也不写入 `ledger` 库的 C 端数据。

## 模块

| 路径 | 内容 |
|---|---|
| `功能规划.md` | 功能规划 v0.2：P0 / P1 范围、角色权限、指标口径与只读边界 |
| `数据库脚本/admin_mysql.sql` | `ledger_admin` 库：管理员/角色/会话/审计日志 4 张表 + 4 个 `v_ledger_*` 只读视图 + 3 个预置角色 |
| `数据库脚本/README.md` | 表结构说明、最小权限授权示例、查询示例 |
| `backend/` | 独立后台 API：Express 5 + MySQL + 服务端会话，默认端口 **8090** |
| `frontend/` | 独立后台前端：Vue 3 + TypeScript + Vite + Tailwind，默认端口 **5180** |

## 本地启动顺序

1. 数据库（全新环境）：`mysql --default-character-set=utf8mb4 -u root -p < 数据库脚本/admin_mysql.sql`（依赖已有的 `ledger` 库与 4 个视图；本机已执行）。
2. 后台后端：
   ```bash
   cd backend
   npm install
   cp .env.example .env    # 填写 DB_PASSWORD 等
   ADMIN_USERNAME=admin ADMIN_PASSWORD='<至少12位强密码>' ADMIN_DISPLAY_NAME='超级管理员' npm run create-admin
   npm start               # http://127.0.0.1:8090
   ```
3. 后台前端：
   ```bash
   cd frontend
   npm install
   npm run dev             # http://127.0.0.1:5180，默认请求 http://127.0.0.1:8090
   ```

详细接口、权限矩阵与页面说明见 [backend/README.md](backend/README.md) 与 [frontend/README.md](frontend/README.md)。

## 关键设计

- **独立账号体系**：后台管理员存于 `ledger_admin.admin_users`，与 C 端 `users` 完全分离；C 端数据只通过 `v_ledger_*` 只读视图读取，视图中不含 `users.password_hash`。
- **服务端会话**：登录返回 64 位随机令牌，数据库仅保存 SHA-256 哈希；退出、禁用管理员、重置密码都会立即撤销会话；连续登录失败临时锁定，登录接口按 IP 限流。
- **三级角色**：`SUPER_ADMIN`（全部）、`ANALYST`（总览/分析/用户/账单/分类统计）、`VIEWER`（总览/用户/账单/分类选项）；后端强制校验，前端按角色隐藏导航。
- **审计留痕**：登录、退出、登录失败以及管理员新增/修改/重置密码写入只追加的 `admin_audit_logs`，超级管理员可在「审计日志」页筛选查看。
- **只读聚合**：总览、分析、分类统计均实时查询视图，不建汇总表；金额统一使用整数「分」，日期范围按 `Asia/Shanghai` 本地日期闭区间计算。

## 已实现范围

- P0：登录/退出/会话失效处理、数据概览、用户列表与详情、账单明细（多条件筛选 + 详情抽屉）、加载/空/错误状态。
- P1 已实现部分：支出分析、分类使用统计、管理员管理、审计日志、响应式布局；**未实现** CSV 导出与独立系统健康页（仅保留 `GET /health`），P2 的 C 端数据写操作不做。
