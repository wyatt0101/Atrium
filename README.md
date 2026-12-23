# Atrium

> 一个可插拔的个人工具平台。

Atrium（中庭）是建筑中连通各个房间的中央大厅。这个项目也是这样：平台本身只提供一个**外壳**，包括登录、导航、统一的视觉风格和数据库；每个具体功能（每日计划、记账……）都做成独立的**模块**，像房间一样随时加进来或拿出去，互不干扰。

技术栈：Next.js 16（App Router）· React 19 · TypeScript · Tailwind CSS 4 · SQLite + Drizzle ORM · 自实现登录（bcrypt + JWT Cookie）

## 功能

### 平台外壳
- 账号登录，未登录时自动跳转到登录页
- 侧边栏导航，模块注册后自动出现在导航栏和首页
- 统一的配色和公共组件（卡片、按钮、输入框等）
- 一条命令新建模块，数据按账号隔离，预留多用户扩展

### 数据管理（`/data`）

登录后，在电脑侧栏下方或手机页面右上角点「数据管理」。单人使用时，点「下载完整备份」即可把 ZIP 保存到当前设备，不需要额外账号或权限配置。

- 完整备份通过 SQLite 在线备份生成并检查数据库，包含 `app.db`、数据库旁 `uploads/` 下的普通文件和 `manifest.json`。隐藏文件和符号链接跳过。备份不含代码、环境变量或历史备份。文件含私人数据和密码哈希，未加密，请保存在受保护的设备上。
- 历史备份读取 `/opt/atrium-backups` 下的 `atrium-YYYY-MM-DD_HH-MM-SS.db`，可通过 `ATRIUM_BACKUP_DIR` 指定其他目录。按文件名中的北京时间显示，超过 26 小时会提示检查。该状态反映目录中的文件时间，无法确认定时任务是否执行。历史数据库不含上传文件。手动下载 ZIP 不改变定时备份和保留周期。
- Daily、Moments 和 Finance 均支持按当前账号导出 JSON。若数据库中有多个账号，仅开放分项导出。历史库也须与当前账号匹配且只有该账号才能下载。

恢复时，先把 ZIP 解压到独立目录，检查清单、数据库和附件。用兼容版本的代码和独立测试环境试读，确认记录正常后再停服切换。保留原有数据库及其 `-wal`、`-shm` 文件和附件，切勿将原库的附属文件混入恢复目录。将 `DATABASE_PATH` 指向恢复出的 `app.db`，并确保 `uploads/` 与它位于同一目录。

### Daily 模块（`/m/daily`）
融合了任务规划（参考 Super Productivity）和随手记（参考 Memos）：

- **月历总览**：每个日期方块里列出当天任务，按状态着色（待安排 / 已安排 / 已完成），可以直接勾选完成、点 “+” 添加任务
- **拖动安排**：任务可以在日期之间拖动，拖到 ◀ ▶ 上停一下会自动翻月；← → 键切换月份
- **任务池**：浮在日历上方、可拖动、可收起的浮框（P 键开关），存放还没定日期的任务，拖到某一天就排进计划
- **某一天**：左侧是待安排 / 已安排 / 已完成三个分组，右侧是从早到晚的时刻表；把任务拖进时刻表即可排程，可拖动改时间、拖底边改时长；Esc 返回日历
- 手机月历下方是任务池。打开某一天，点任务右侧的「···」就能选时间或移动任务，点时钟图标可跳到时刻表。
- 在 Moments 中新增、搜索、编辑或删除随手记。Day 时刻表保留记录标记，点击即可查看全文。
- 点击 Moments 卡片上的星标即可收藏或取消收藏。「收藏」列表支持搜索和翻页，顺序仍按记录时间倒序。
- **页面过渡**：日历方块与当天页面之间的变形动画（建议使用 Chrome）

已有数据库首次升级 Moments 收藏时，在项目根目录运行 `npm run db:memo-favorites`。它会备份并校验当前 SQLite 文件，只为 `daily_memos` 新增收藏字段，保留旧记录。再次执行时会跳过已有字段。请核对 `DATABASE_PATH` 指向当前环境的数据库，默认是 `data/app.db`。

### Finance 模块（`/m/finance`）

- 首次使用时打开「账户」，选择币种并输入当前余额，默认从今天开始记账。若要补记此前的流水，请修改开始日期，填写首笔流水之前的余额。账户卡片上点「编辑」可更名、换色、修正起点或归档。没有流水和估值时，还可更改类型、币种或删除账户。归档后保留历史和余额。
- 在银行卡、钱包等账户点「对账」，填写今天或上月末的实际余额。确认后，实际余额低于账面余额会生成一笔支出，高于账面余额会生成一笔收入，余额一致则不生成流水。差额归到「对账差额」分类，计入对应月份收支。上月末对账保留本月流水对余额的影响。
- 之后想起漏记的消费时，直接修改这笔「对账差额」的分类和备注。若只想起一部分，先把差额流水减去这部分金额，再单独补记，避免重复计算。删除差额流水会相应恢复余额。
- 在 Dashboard 的「记一笔」卡片中选择账户和分类，用卡片内的数字键输入金额并保存。转账时选择转入账户，跨币种时可分别输入转出和到账金额。点日期可以修改时间或填写备注。
- Dashboard 合并月度总览和年度分析。点击资产曲线查看不同月份的账户占比，流水支持快捷和自定义金额范围。在「设置」中管理两级分类或下载个人 Finance JSON。
- 在「设置」中拖动一级分类的手柄，或长按子分类在同组内排序。点开子分类可编辑、归档或删除。确认删除后，历史流水归入原一级分类。如果需要保留原分类名称，请选择归档。
- 账户间转账同时影响两边余额，统计收支时排除。跨币种转账需填写实际到账金额。每笔收支保留当时填写的汇率，资产按统计日有效汇率折算成人民币。
- 投资账户按日末总市值手动估值。新估值覆盖截至当日的余额，之后的资金变动继续累加。估值变动单独展示。
- Daily 月历不显示金额。单日页的时刻表保留消费标记和金额显隐按钮，新增流水请在 Finance 中操作。

首次安装 Finance 前，先备份 SQLite 数据库并确认目标路径。运行 `npm run db:push` 同步表结构，新增六张 `finance_` 表及相关索引。对账直接使用流水表，无需额外建表。旧开发版的 `finance_reconciliations` 表已停用，若其中有数据，升级前需核实差额并转换为流水。若出现删除既有表或字段的提示，请先停止并检查差异。Drizzle 配置使用进程环境中的 `DATABASE_PATH`，默认路径为 `data/app.db`。

## 快速开始

### 环境要求
- [Node.js](https://nodejs.org/) 22 或更高版本（自带 npm）
- Git

### 第一次运行

```bash
# 1. 下载代码并安装依赖
git clone https://github.com/wyatt0101/Atrium.git
cd Atrium
npm install

# 2. 创建配置文件，并生成登录密钥
cp .env.example .env.local
openssl rand -hex 32              # 把输出填到 .env.local 的 SESSION_SECRET= 后面

# 3. 建立数据库表（数据库文件会生成在 data/app.db）
npm run db:push

# 4. 创建账号，按提示输入密码（再次运行同一用户名可重置密码）
npm run create-user -- 你的用户名

# 5. 启动
npm run dev
```

打开 http://localhost:3000 ，用刚创建的账号登录即可。

### 之后每次启动

```bash
npm run dev
```

> 数据库文件 `data/app.db` 和配置文件 `.env.local` 都不会提交到 Git。如需备份数据，先停掉服务器，再复制整个 `data/` 文件夹。

## 常用命令

| 命令 | 作用 |
|---|---|
| `npm run dev` | 启动开发服务器（改代码自动刷新） |
| `npm run build` / `npm run start` | 生产构建 / 运行构建结果 |
| `npm run typecheck` / `npm run lint` | 类型检查 / 代码检查 |
| `node --import tsx --test modules/finance/finance.test.ts` | 在全新临时库运行 Finance 测试 |
| `npm run db:push` | 把数据表定义同步到数据库（改了 `schema.ts` 之后运行） |
| `npm run create-user -- <用户名>` | 创建账号 / 重置密码 |
| `npm run new-module -- <id> [显示名]` | 新建模块并自动登记 |

## 目录结构

```
app/                     外壳页面与路由
  login/                 登录页
  (platform)/            登录后的外壳：侧边栏布局、首页、/m/<模块id>/... 页面入口
  api/auth/              登录、退出接口
  api/m/                 /api/m/<模块id>/... 接口入口
core/                    平台公共能力，模块只能引用这里
  module-types.ts        模块契约 PlatformModule
  db/                    数据库连接 + 平台表（users）
  auth/                  密码、会话、获取当前用户
  ui/                    公共组件：Card、Button、Input、PageHeader
modules/                 功能模块，每个一个文件夹
  _template/             模块模板（不启用，用于复制）
  daily/                 Daily 模块
  finance/               Finance 模块
modules.config.ts        模块注册表
proxy.ts                 未登录拦截（页面跳转 /login，接口返回 401）
scripts/                 命令行脚本（创建用户、新建模块）
data/                    SQLite 数据库文件（不进 Git）
```

## 数据存储

所有数据存在本地 SQLite 文件 `data/app.db` 中。每张表都带 `user_id`，所有查询都按当前登录用户过滤，删除用户时其数据会一并删除。

| 表 | 内容 |
|---|---|
| `users` | 账号（密码以 bcrypt 哈希保存） |
| `daily_tasks` | 任务：标题、状态、计划日期（为空表示在任务池）、时刻表开始时间与时长 |
| `daily_time_entries` | 旧版计时记录，仅保留历史数据 |
| `daily_memos` | 随手记 |
| `daily_reviews` | 每日复盘（目前没有界面入口，数据保留） |
| `finance_accounts`、`finance_categories` | 账户与两级分类 |
| `finance_transactions` | 收入、支出与账户间转账 |
| `finance_exchange_rates`、`finance_valuations` | 人民币汇率与投资账户日末估值 |
| `finance_settings` | 用户的 Daily 金额显示偏好 |

## 新增一个模块

```bash
npm run new-module -- budget 记账
npm run db:push
```

打开 http://localhost:3000/m/budget 就能看到它，导航栏和首页也会自动出现。接下来修改 `modules/budget/` 下的文件：

| 文件 | 写什么 |
|---|---|
| `index.ts` | 模块名称、图标、简介 |
| `schema.ts` | 数据表（改完运行 `npm run db:push`） |
| `api.ts` | 接口：`/api/m/budget/...`，按 GET/POST/PUT/PATCH/DELETE 写处理函数 |
| `pages.tsx` | 页面：`/m/budget/...`，服务端组件，可直接查数据库 |
| `client.tsx` | 需要交互的组件，开头写 `"use client"` |

**停用模块**：在 `modules.config.ts` 里删掉它的 import 和列表项（数据表和数据都会保留）。

### 模块规则

1. **只引用 `core/`，不引用其他模块。** 模块之间需要数据时，通过对方的 `/api/m/...` 接口获取。
2. **数据表名以 `模块id_` 开头，并带 `user_id` 字段。** 查询时带上 `user_id = ctx.user.id`。
3. **公共的东西放进 `core/`**，比如通用组件和工具函数。

## 路线图

- [ ] 部署上线（Vercel 等）
- [ ] 注册页面，支持多用户
- [x] Finance 记账模块
- [ ] Daily：标签、Markdown、子任务、周报 / 月报、AI 总结
