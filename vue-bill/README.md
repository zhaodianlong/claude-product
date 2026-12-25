# 个人消费记账 · Vue 版

用 Vue 3 还原 `UI/` 目录里的个人消费记账界面与交互。当前数据来源处于分阶段迁移状态：

- **已接入后端**：登录、首页（账单列表 / 概览 / 新增 / 编辑 / 删除）、统计页。默认数据来自 [006.Java后端/](../006.Java后端/)（Spring Boot 3，http://127.0.0.1:8080）的 MySQL，按登录账号隔离；Node 版 [backend/](../backend/)（3000）仍保留，可通过 `VITE_API_BASE_URL` 切回。
- **仍使用本机数据**：分类管理、本机 JSON 备份与恢复、备份提醒、首页之外的本地分类数据仍存在浏览器 `ledger.v1.data`。

## 技术栈

- Vite + Vue 3 + TypeScript（`strict`）
- Vue Router（hash 路由 `#/bills` 等）
- Pinia（本地数据、远程数据、登录、界面状态）
- Tailwind CSS（把原型的内联配置迁移为项目配置，编译输出）
- 字体与图标本地打包：`@fontsource/nunito`（拉丁字符）、`material-symbols`（Outlined 可变字体），运行时不请求任何 CDN
- 后端接口：Bearer JWT 存在 `sessionStorage`；首页走 `GET /api/home?month=` 与 `/api/records` 增删改；统计走 `GET /api/stats?month=`
- 测试：Vitest + Playwright（使用本机 Chrome，不下载浏览器）

## 快速开始

需要 Node 22+、JDK 21、Maven 3.10+、可用的 MySQL 8（见 [005.数据库脚本](../005.数据库脚本/)）与已导入的测试数据（`demo / demo123456`）。

```bash
# 1. 启动 Java 后端（首次运行先配置 006.Java后端/.env；默认端口 8080）
cd ../006.Java后端
mvn spring-boot:run

# 2. 启动前端
cd ../vue-bill
npm install
npm run dev        # http://127.0.0.1:5173
```

前端默认请求 **`http://127.0.0.1:8080`**（Java 后端）。需要切换地址时（例如切回 Node 版 `backend/` 的 3000），复制 `.env.example` 为 `.env` 并设置 `VITE_API_BASE_URL`（可写同源 `/api` 或线上域名）。

其他脚本：

```bash
npm run typecheck  # vue-tsc --noEmit
npm run test       # Vitest 单元测试，不依赖后端
npm run build      # 类型检查 + 生产构建，输出到 dist/
npm run preview    # 预览构建产物
npm run test:e2e   # Playwright 端到端测试（真实前后端 + MySQL）
```

`npm run test:e2e` 的约定：

- 前端开发服务器使用 **5179**，后端使用 **3100**（通过 `VITE_API_BASE_URL` 指向测试后端）；测试后端是用 `mvn -q -DskipTests spring-boot:run` 启动的 **Java 后端**，需要运行测试的终端能找到 JDK 21 与 Maven（`JAVA_HOME`、`PATH`）。
- 需要 `006.Java后端/.env`、MySQL 8 与 `demo` 测试账号；测试用 `mysql2` 读取 `.env`（若不存在则回退 `backend/.env`），从 `demo` 复制密码哈希和 14 个预设分类，为每个用例创建独立账号，结束后按外键顺序清理，不污染 `demo` 数据。
- 如果本机 Chrome 不在 Playwright 能识别的路径，可先执行 `npx playwright install chromium`，再把 `playwright.config.ts` 里的 `channel: 'chrome'` 去掉。

## 页面与数据来源

| 路由 | 页面 | 数据来源 |
|---|---|---|
| `#/login` | 登录 | 后端 `POST /api/auth/login` |
| `#/bills` | 账单：月份切换、月度概览、按日分组、空状态 | 后端 `GET /api/home` |
| `#/stats` | 统计：月度汇总、分类占比、每日趋势、跳转到某日账单 | 后端 `GET /api/stats` |
| `#/me` | 我的：备份提醒、分类数量、上次备份、当前账号、退出登录 | 本机 store + 登录态 |
| `#/me/categories` | 分类管理：新增、编辑、上移/下移、删除 | 本机 store（尚未接入后端） |
| `#/me/backup` | 数据备份与恢复：导出 JSON、导入校验、预览、确认覆盖 | 本机 store（尚未接入后端） |
| `#/me/about` | 关于与帮助 | 静态内容 |

「记一笔 / 编辑账单」是全局底部弹层，可从任意主页面右下角的 FAB 打开；点击账单列表中的某一条进入编辑。弹层的分类、默认分类、保存与删除全部调用后端接口。

### 与 UI 原型、旧版的关系

- 视觉、文案、交互以 `UI/` 的 7 个 HTML 为准；原型里写死的日期全部改为运行时当天。
- 「其他」分类按 PRD 与旧版规则处理：固定灰色、固定末位、不可修改或删除。
- 分类图标沿用旧版整理过的 40 个 emoji（避开 Windows 10 缺字，例如 🪴）；色板顺序未变。
- `#/me/backup` 在 UI 目录里没有设计稿，是按现有视觉规范补齐的页面。
- 统计页的「每日趋势」和点选某日查看金额来自 UI 原型，属于 PRD 的 P1 内容，已实现；搜索、CSV 导出、支付方式、删除撤销等未在 UI 中出现的 P1 功能没有实现。

## 数据流说明

### 首页、记一笔与统计（后端）

- `src/lib/ledgerApi.ts` 封装 `/api/home`、`/api/records`、`/api/stats`、`/api/categories`、`/api/settings`。
- `src/stores/ledgerRemote.ts` 是首页 / 统计 / 记一笔的唯一数据源：
  - 按月份缓存 `homes[month]` 与 `statsByMonth[month]`；
  - `categories` / `settings` 随首页响应同步，若从其他页面直接点 FAB，会按需请求 `/api/categories` 与 `/api/settings`；
  - 新增 / 编辑 / 删除成功后清空缓存并递增 `dataVersion`，账单页与统计页据此重新拉取；同时把 `settings.lastCategoryId` 更新为本次使用的分类；
  - 任何接口返回 401/403 会清除登录态，`App.vue` 监听登录态变化，退出时清理缓存与弹层并跳回登录页；
  - 切换用户 / 退出登录会递增 generation，丢弃上一用户仍在途的请求结果。
- 账单页和统计页都有加载中占位、加载失败提示与「重试」按钮；月份切换优先使用缓存，命中缓存时不闪烁。
- 保存 / 删除失败时弹层保持打开并保留已填内容，错误信息来自后端。

### 分类管理与备份（本机，尚未迁移）

- 分类管理、备份与恢复、备份提醒继续使用 `src/stores/ledger.ts` 和 localStorage `ledger.v1.data`（schemaVersion 1，读取旧的本地数据与备份）。
- **注意**：在分类管理里新增 / 修改 / 删除分类不会同步到后端；记一笔弹层读取的是后端分类。本机备份导出的也是本地 `ledger.v1.data`，不包含后端账单。分类、备份与本地账单迁移到后端是下一步工作。
- 账本数据损坏、localStorage 不可用等本机兜底提示仍由本机 store 负责；首页与统计在后端可用时不受本机存储状态影响。

### 登录说明

- 登录页调用 `POST /api/auth/login`，只保存 token、过期时间和用户信息到 `sessionStorage` 的 `ledger.v1.session`，不保存密码。
- 路由守卫在页面加载后的首次导航调用 `GET /api/auth/me` 校验 token；401/403 清除会话，网络异常时保留未过期会话。
- 「我的」页的「退出登录」清除本地 token 并回到登录页；无状态 JWT 在过期前仍有效。
- 登录失败（账号或密码错误、请求过于频繁、无法连接服务器）在表单内显示后端返回的错误；忘记密码目前提示联系管理员。

## 数据规则

**后端数据（首页 / 统计）**

- 金额是整数「分」，单笔 1 ~ 99,999,999；接口排序 `date → time → createdAt → id` 倒序。
- `date` 为真实日历日期 `YYYY-MM-DD`，不早于 2000-01-01、不晚于今天（后端 `APP_TIMEZONE`，默认 `Asia/Shanghai`）；`time` 在新增时由后端按当前时间生成，编辑不变。
- 日均：当前月为总支出 ÷ 已过天数（含今天），过去月份 ÷ 当月总天数；最高单日并列取较晚日期。
- 单个用户最多 10,000 笔账单；月份的格式与范围由后端校验，未来月份返回 400。

**本机数据（分类 / 备份 / 旧版本地账单）**

- 分类名称 1–6 个字、不重名，最多 30 个；删除分类后关联的本地账单与 `lastCategoryId` 回退到「其他」。
- 本地写操作走 `stores/ledger.ts` 的 `commit`：副本校验后整份写入 localStorage，失败时数据不变。
- 本地数据损坏时另存为 `ledger.v1.corrupt.<时间戳>` 并以空数据启动；备份导入限制 10 MB，完整校验后覆盖；备份提醒条件：从未备份且 ≥20 笔，或距上次备份超过 30 天。

## 目录结构

```
vue-bill/
├─ src/
│  ├─ main.ts、App.vue              登录态变化时清理缓存并跳转登录
│  ├─ router/index.ts              hash 路由与登录守卫
│  ├─ types/                       ledger（本机数据）、api（后端响应）
│  ├─ constants/ledger.ts          色板、预设分类、图标、上限
│  ├─ lib/
│  │  ├─ api.ts                    通用请求封装（Bearer、超时、ApiError）
│  │  ├─ ledgerApi.ts              /api/home、/api/records、/api/stats 等
│  │  └─ …                         金额、日期、统计、校验、备份、下载
│  ├─ stores/
│  │  ├─ ledger.ts                 本机数据（分类管理 / 备份 / 旧数据）
│  │  ├─ ledgerRemote.ts           后端数据（首页 / 统计 / 记一笔）
│  │  ├─ auth.ts / ui.ts / view.ts
│  ├─ composables/useModal.ts      焦点陷阱、Esc、滚动锁定、焦点归还
│  ├─ components/                  layout、common、record、categories
│  ├─ views/                       各页面
│  └─ styles/main.css              Tailwind 入口、动效与少量公共类
├─ tests/
│  ├─ unit/                        Vitest：本机 store、远程 store、登录、金额/日期/规则
│  ├─ e2e/                         Playwright：主流程、多宽度布局、异常与可访问性
│  │  └─ support.ts                测试用户、会话与接口辅助 fixture
│  └─ setup.ts                     Node 26 环境下给 happy-dom 补充内存 Storage
├─ .env.example                    前端环境变量模板（VITE_API_BASE_URL）
├─ tailwind.config.js              从 UI 原型迁移的设计变量
└─ playwright.config.ts            启动前端 5179 + 测试后端 3100
```

## 测试覆盖

- **单元测试（74 项）**：金额解析/清洗/格式化、日期与月份边界、闰年、日均与最高单日、分类占比、趋势刻度；本机数据与备份校验、本机 store 的增删改 / 分类操作 / 写入失败 / 损坏恢复；auth store 的登录请求、sessionStorage 持久化、`/me` 校验与 401 清理；remote store 的首页/统计缓存、并发去重、写操作失效刷新、401 清登录态、切换用户丢弃过期响应；Toast/确认框状态。
- **端到端测试（18 项）**：真实后端登录与错误提示、失效令牌清理、退出登录；首页新增 / 丢弃确认 / 编辑 / 跨月 / 删除 / 刷新持久化；统计口径、月份切换、柱状图点选与跳转某日；本机分类管理的增删改排序；本机备份导出、坏文件拒绝、预览覆盖恢复、备份提醒；320–1280 宽度布局、FAB 不遮挡底部内容、320px 弹层；焦点陷阱与 Esc；本机数据损坏与存储不可用；模拟保存接口失败后重试；微信环境；运行时零外部 CDN 请求。

## 设计约定

- 颜色、圆角、阴影、字号变量集中在 `tailwind.config.js` 与 `src/styles/main.css`；分类浅底色由 `color` 查表得到，不单独存储。
- 只做浅色模式；`prefers-reduced-motion` 下关闭动画；输入框字号不小于 16px；弹层带焦点陷阱、Esc 关闭与焦点归还。
- 图标使用本地 `material-symbols` 字体（woff2 约 4 MB），换来完全不依赖外部网络；如需减小体积可在构建时做图标子集化。
