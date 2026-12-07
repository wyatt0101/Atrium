# My Platform

个人工具平台。平台本身只提供**外壳**：登录、导航、统一样式、数据库。每个功能（记账、每日总结……）都做成独立的**模块**，可以随时插入或拔出。

技术栈：Next.js 16（App Router）· TypeScript · Tailwind CSS 4 · SQLite + Drizzle ORM · 自实现登录（bcrypt + JWT Cookie）

## 第一次运行

```bash
npm install
cp .env.example .env.local        # 然后把 SESSION_SECRET 填成 `openssl rand -hex 32` 的输出
npm run db:push                   # 建数据表（数据库文件在 data/app.db）
npm run create-user -- 你的用户名   # 创建账号，按提示输入密码（再次运行可重置密码）
npm run dev                       # 打开 http://localhost:3000
```

## 常用命令

| 命令 | 作用 |
|---|---|
| `npm run dev` | 启动开发服务器（改代码自动刷新） |
| `npm run new-module -- <id> [显示名]` | 新建模块并自动登记 |
| `npm run db:push` | 把数据表定义同步到数据库（改了 schema.ts 之后运行） |
| `npm run create-user -- <用户名>` | 创建账号 / 重置密码 |
| `npm run typecheck` / `npm run lint` | 类型检查 / 代码检查 |
| `npm run build` | 生产构建（部署前用） |

## 目录结构

```
app/                     外壳页面与路由（一般不需要改）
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
modules.config.ts        模块注册表
proxy.ts                 未登录拦截（页面跳转 /login，接口返回 401）
scripts/                 命令行脚本
data/                    SQLite 数据库文件（不进 git）
```

## 已有模块

| 模块 | 地址 | 功能 |
|---|---|---|
| 每日（`modules/daily`） | `/m/daily` | 月历总览、每天的任务方块与可拖放时刻表、秒表 / 番茄钟计时、任务池、随手记时间线与搜索、一句话复盘 |

## 新增一个模块

```bash
npm run new-module -- budget 记账
npm run db:push
```

打开 http://localhost:3000/m/budget 就能看到它，导航栏和首页也会自动出现这个模块。接下来修改 `modules/budget/` 下的文件：

| 文件 | 写什么 |
|---|---|
| `index.ts` | 模块名称、图标、简介 |
| `schema.ts` | 数据表（改完运行 `npm run db:push`） |
| `api.ts` | 接口：`/api/m/budget/...`，按 GET/POST/PUT/PATCH/DELETE 写处理函数 |
| `pages.tsx` | 页面：`/m/budget/...`，服务端组件，可直接查数据库 |
| `client.tsx` | 需要交互（输入、点击）的组件，开头写 `"use client"` |

**停用模块**：在 `modules.config.ts` 里删掉它的 import 和列表项（数据表和数据都会保留）。

### 模块规则

1. **只引用 `core/`，不引用其他模块。** 模块之间需要数据时，通过对方的 `/api/m/...` 接口获取。
2. **数据表名以 `模块id_` 开头，并带 `user_id` 字段。** 查询时要带上 `user_id = ctx.user.id`，这样以后支持多用户时就不用改代码。
3. **公共的东西放进 `core/`**，比如通用组件和工具函数。

## 以后扩展成多用户

`users` 表和 `user_id` 字段已经准备好，只需要再加一个注册页面和注册接口（`app/register` + `app/api/auth/register`）。
