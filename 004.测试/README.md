# 自动化验收（004.测试）

用 Node 内置的 WebSocket 直接驱动本机无头 Chrome（DevTools 协议），不需要安装 Playwright 等额外依赖。

环境：Node 22 及以上、Google Chrome。Chrome 不在默认路径时用环境变量 `CHROME` 指定可执行文件。

## 运行

先在项目根目录启动网站（或者用 webapp-testing 技能的 `with_server.py` 自动起停）：

```bash
node 002.网站源码/serve.mjs 5173
```

另开一个终端，在本目录执行：

```bash
node e2e.mjs          # 端到端验收：按 PRD 第 7 节逐项走一遍，176 项检查
node layout.mjs       # 布局检查：320 / 390 / 430 / 768 / 1280 五种宽度，65 项检查
node misc.mjs         # 杂项验收：焦点管理、存储不可用、数据损坏、容量提醒、file://、微信环境，15 项检查
node render-art.mjs   # 重新导出两张装饰图到 002.网站源码/assets（需联网加载 p5.js CDN）
```

配合技能自带脚本的等价写法：

```bash
py -3 <webapp-testing>/scripts/with_server.py --server "node e:/claude-product/002.网站源码/serve.mjs 5173" --port 5173 -- node e2e.mjs
```

## 各脚本覆盖什么

| 脚本 | 覆盖内容 |
|---|---|
| `e2e.mjs` | 首次打开空状态 → 记一笔（金额 / 分类 / 日期 / 备注校验、放弃确认、Esc、回车）→ 列表排序与分组 → 编辑、删除、跨月移动 → 月份切换 → 统计页数字与占比条 → 分类管理（增改删、重名、排序、删除后归入「其他」）→ 关于页 → 备份导出、坏文件、非法字段、超 10 MB、清空后恢复 → 备注 XSS 转义 → 路由与刷新持久化 → 控制台无报错 |
| `layout.mjs` | 五种屏幕宽度的横向溢出、内容区 ≤480px 居中、悬浮按钮与底部导航位置、超大金额自动缩小字号、弹层完整在视口内 |
| `misc.mjs` | 打开弹层后焦点进入金额框、关闭后回到触发按钮、Tab 焦点不跑出弹层；localStorage 不可用时顶部常驻提示；本地数据损坏时另存 `ledger.v1.corrupt.<时间戳>`；8,000 笔时的容量提醒；`file://` 打开的提示；微信内置浏览器的提示 |
| `render-art.mjs` | 打开 `003.生成艺术/花瓣累加.html`，把「花环」（900×675，透明底）和「风带」（1200×390，pink-100 底）导出为 WebP 写入 `002.网站源码/assets` |

## 输出

- `_output/shots/`：各步骤的截图（每次运行自动覆盖）
- `_output/downloads/`：e2e 运行时导出的备份文件

## 最近一次结果（2026-12-24）

- e2e：176 / 176 通过
- layout：65 / 65 通过
- misc：15 / 15 通过
