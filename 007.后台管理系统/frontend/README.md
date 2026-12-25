# 记账运营后台 · 前端

个人消费记账后台管理系统的桌面端运营界面：Vue 3 + TypeScript + Vite + Pinia + Vue Router + Tailwind CSS，视觉延续 `vue-bill` 的粉色品牌色与 `UI/` 原型的柔和卡片风格，采用深色侧栏 + 浅色工作区的后台布局。

- 默认开发端口：`5180`（`http://127.0.0.1:5180`）
- 默认请求后台：`http://127.0.0.1:8090`（`007.后台管理系统/backend`）
- 只读运营后台：只展示用户与支出统计，不含收入，也不修改 C 端账单
- 字体 `@fontsource-variable/inter`、图标 `lucide-vue-next` 均本地打包，**运行时不访问 CDN**

## 启动

前置条件：Node.js 22+，已启动后台服务（`007.后台管理系统/backend`，默认 8090）。

```bash
cd "007.后台管理系统/frontend"
npm install
npm run dev          # http://127.0.0.1:5180
```

如需修改后台地址，在 `frontend/` 下新建 `.env`（模板见 `.env.example`）：

```bash
VITE_API_BASE_URL=http://127.0.0.1:8090
```

常用脚本：

```bash
npm run typecheck    # vue-tsc --noEmit
npm run build        # 类型检查 + 生产构建（dist/）
npm run preview      # 预览构建产物
npm run test         # Vitest 单元测试（可选，不依赖后端）
npm run test:e2e     # Playwright 端到端测试（可选，见下文）
```

## 页面与路由

使用 hash 路由（`createWebHashHistory`）。除登录页外都要求已登录，路由守卫会先调用 `GET /api/admin/auth/me` 校验会话，再检查角色。

| 路由 | 页面 | 可访问角色 | 说明 |
|---|---|---|---|
| `#/login` | 登录 | 公开 | 左侧品牌区 + 右侧表单；空值校验、错误提示、密码显隐、登录后回跳 `redirect` |
| `#/dashboard` | 数据概览 | 全部 | 时间范围筛选、核心指标卡、次级指标、支出趋势与用户增长柱状图、分类环形图 TOP10、支出用户排行、最新账单、最近注册用户 |
| `#/analytics` | 支出分析 | `ANALYST` / `SUPER_ADMIN` | 区间洞察条、指标卡、每日支出趋势大图、分类支出结构（环形图 + 占比条）、用户支出贡献排行 |
| `#/users` | 用户管理 | 全部 | 关键词（账号 / 完整 ID）、注册日期、排序（注册时间 / 最近登录 / 支出最高）、分页；详情入口 |
| `#/users/:id` | 用户详情 | 全部 | 资料、记账偏好（只读）、可选支出日期范围、汇总、分类占比与明细、月度趋势、最近账单、跳转账单明细 |
| `#/records` | 账单明细 | 全部 | 按账号、分类、消费日期、金额区间（元）、备注筛选；分页；详情抽屉（Esc 关闭）；支持 `?userId=` 锁定用户 |
| `#/categories` | 分类统计 | `ANALYST` / `SUPER_ADMIN` | 时间范围筛选；预设 / 自定义标识、拥有用户数、区间使用人数、账单数、金额与占比条；支持「仅看区间内有支出」 |
| `#/system/admins` | 管理员 | `SUPER_ADMIN` | 角色说明、管理员列表、新增 / 编辑（显示名、角色、启用状态）/ 重置密码 |
| `#/system/audit-logs` | 审计日志 | `SUPER_ADMIN` | 按管理员、动作、结果、日期筛选；分页；JSON 详情弹窗 |

角色说明（与后端一致）：

- `SUPER_ADMIN` 超级管理员：全部页面与系统管理。
- `ANALYST` 数据分析员：总览、支出分析、用户、账单、分类统计；无系统管理。
- `VIEWER` 查看者：总览、用户、账单与分类筛选选项；不可进入支出分析、分类统计与系统管理。

前端只负责隐藏导航与拦截路由（受限页面会提示「当前账号无权访问该页面」并回到数据概览）；真正的权限校验由后端执行，直接调接口同样会被 `403 FORBIDDEN` 拒绝。

## 目录结构

```
frontend/
├─ index.html
├─ vite.config.ts / tsconfig.json / tailwind.config.js / postcss.config.js
├─ playwright.config.ts     E2E 配置：自动启动 8091 测试后端 + 5181 前端
├─ src/
│  ├─ main.ts               挂载应用、注册 401 全局处理
│  ├─ App.vue               RouterView + 全局 Toast / 确认框
│  ├─ router/index.ts       hash 路由、登录守卫、角色守卫、页面标题
│  ├─ types/api.ts          接口响应类型
│  ├─ lib/
│  │  ├─ api.ts             fetch 封装：Bearer、15s 超时、错误归一化、解包 { data }
│  │  ├─ adminApi.ts        按业务拆分的接口函数
│  │  ├─ format.ts          金额（分→元）、时间（Asia/Shanghai）、百分比等
│  │  └─ date.ts            上海时区「今天」、7天/30天/本月/上月预设、日期校验
│  ├─ stores/
│  │  ├─ auth.ts            会话（sessionStorage `ledger.admin.session`）
│  │  └─ ui.ts              Toast 与 Promise 式确认框
│  ├─ composables/useModal.ts 弹层栈（Esc 仅最上层响应、滚动锁定、焦点陷阱）
│  ├─ components/
│  │  ├─ layout/AdminLayout.vue  桌面侧栏 + 顶栏 + 移动端抽屉
│  │  ├─ charts/BarChart.vue、DonutChart.vue  纯 CSS/SVG 图表，不引图表库
│  │  └─ common/            RangeFilter、PaginationBar、BaseModal、ConfirmDialog、ToastHost、StatePanel、CategoryTag、PageHeader
│  ├─ views/                Login / Dashboard / Analytics / Users / UserDetail / Records / Categories / Admins / AuditLogs
│  └─ styles/main.css       Tailwind 入口、公共组件类与过渡动效
├─ tests/unit/              Vitest 单元测试（格式、日期、auth store）
└─ tests/e2e/               Playwright 端到端测试（真实前后端 + MySQL）
```

## 与后端的联调约定

- 所有业务接口前缀 `/api/admin`，成功响应统一为 `{ data }`，错误统一为 `{ error: { code, message } }`，由 `apiRequest` 转为 `ApiError(status, code, message)`。
- 登录态保存在 `sessionStorage` 的 `ledger.admin.session`（`token`、`expiresAt`、`admin`），**不保存密码**；关闭标签页即失效。
- 任何带令牌的请求返回 `401` 时，全局处理器会清理会话、提示「登录状态已失效，请重新登录」并带上 `redirect` 回到登录页；`403` 只作为业务错误展示，不退出登录。
- 日期筛选、默认范围与展示使用 `Asia/Shanghai`；金额输入按「元」填写，提交前转换为整数「分」。
- 页面加载均具备加载骨架 / 加载失败重试 / 空状态；按钮提交中禁用防重复提交。
- 新增 / 编辑管理员、重置密码成功后会重新拉取列表；当前登录账号修改自己的显示名会同步顶栏，降级角色或禁用自己会强制重新登录。

## 交互与视觉要点

- 视觉：暖白画布 `#F6F3F4`、白色圆角卡片、深梅色侧栏（`#2A1922` 渐变）、品牌粉 `#D3316A` / `#F75588`、Inter Variable 字体。
- 响应式：`lg` 及以上固定 248px 侧栏；窄屏折叠为抽屉导航，表格横向滚动。
- 无障碍：弹层 `role="dialog"` / 确认框 `role="alertdialog"`、Esc 仅关闭最上层、Tab 焦点循环、关闭后归还焦点、Toast `aria-live`、图表柱条可聚焦并带数值说明。
- 动效遵循 `prefers-reduced-motion`。

## 测试（可选）

```bash
npm test          # Vitest：21 项（格式、日期、auth store）
npm run test:e2e  # Playwright：11 项，自动启动独立端口
```

端到端测试说明：

- `playwright.config.ts` 会启动**独立测试后端 8091**（`PORT=8091`、`CORS_ORIGINS` 指向 5181、放宽限流）与**前端 5181**（`VITE_API_BASE_URL=http://127.0.0.1:8091`），不干扰 8090 / 5180 上的开发服务；使用本机 Chrome（`channel: 'chrome'`），不下载浏览器。
- 需要 `007.后台管理系统/backend/.env` 存在、MySQL 可连、`ledger_admin` 视图可读；`tests/e2e/support.ts` 使用 `mysql2` 直连数据库，创建 `e2e_` 前缀的临时管理员与一个临时 C 端用户/分类/账单，结束后按外键顺序清理（审计日志按 `e2e_` 前缀清理），不影响 `demo` 数据。
- 单个用例：`npx playwright test tests/e2e/app.spec.ts -g "数据概览"`；失败截图与 trace 保存在 `test-results/`。
- 测试覆盖：登录与回跳、总览与范围筛选、角色导航与越权拦截、用户列表/详情/范围过滤、账单组合筛选与详情抽屉、管理员新增/编辑/禁用/重置密码及即时生效、审计日志筛选与详情、退出确认、401 会话失效处理、窄屏抽屉导航。

## 尚未实现

- CSV 导出页面与按钮（后端也未提供导出接口）
- 独立的系统健康检查页面（仅后端 `GET /health`）
- 管理员删除（按设计只允许禁用）
- 收入相关统计（产品范围仅统计支出）
