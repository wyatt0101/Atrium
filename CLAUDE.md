@AGENTS.md

# My Platform

用户的个人工具平台。平台本身只提供外壳（登录、导航、统一样式、数据库），每个功能做成可插拔的模块，计划中的模块有记账、每日总结等。

## 与用户协作
- 用中文交流。用户是前后端初学者：先说明要做什么、为什么这样做，少用术语。
- 目前只在本地运行，部署（计划用 Vercel 等平台）以后再做。不要擅自加入部署相关的改动。
- 现在只有用户自己使用，但设计上要保留扩展成多用户的余地。
- 动手写某个具体模块之前，先确认用户想要哪些功能。

## 技术栈
Next.js 16（App Router，`cacheComponents: true`）· React 19 · TypeScript · Tailwind CSS 4 · SQLite（better-sqlite3）+ Drizzle ORM · 自己实现的登录（bcryptjs + jose 生成 JWT，存在 httpOnly Cookie `session` 里）· npm

## 命令
- `npm run dev`：启动开发服务器，地址 http://localhost:3000
- `npm run typecheck`：先运行 `next typegen` 再运行 `tsc`；`npm run lint`；`npm run build`。改完代码后这三个都要通过
- `npm run db:push`：修改任何 `schema.ts` 后运行，把表结构同步到数据库
- `npm run new-module -- <id> [显示名]`：把 `modules/_template` 复制到 `modules/<id>`，并自动登记到 `modules.config.ts`
- `npm run create-user -- <用户名>`：创建用户或重置密码。设置环境变量 `NEW_PASSWORD` 可以跳过交互输入

## 架构
- `app/(platform)/`：外壳布局、首页，以及通用页面入口 `m/[moduleId]/[[...slug]]/page.tsx`
- `app/api/m/[moduleId]/[[...slug]]/route.ts`：通用接口入口，先校验登录，再把请求交给对应模块的 `api[METHOD]`
- `app/api/auth/{login,logout}`、`app/login`：登录相关
- `core/`：平台公共能力。`module-types.ts` 定义模块契约（`PlatformModule`、`defineModule`）；`db/` 是数据库连接和 `users` 表；`auth/` 中，`getCurrentUser` 和 `requireUser` 会查数据库做完整校验，`session.ts` 只校验 JWT；`ui/` 提供 `Card`、`Button`、`Input`、`PageHeader` 和 `cn`
- `modules.config.ts`：模块注册表。`// @modules:imports` 和 `// @modules:list` 这两行注释是 new-module 脚本插入代码的锚点，不要删
- `proxy.ts`：Next 16 里 middleware 改名为 proxy。它只做快速拦截：未登录时，页面请求跳转到 /login，接口请求返回 401
- 数据库文件是 `data/app.db`，密钥放在 `.env.local` 的 `SESSION_SECRET` 里。这两个都不进 git，模板见 `.env.example`

## 模块规则
- 每个模块是一个文件夹：`modules/<id>/{index.ts, schema.ts, api.ts, pages.tsx, client.tsx}`，结构参照 `_template`
- 模块只能引用 `core/`，不能引用其他模块。模块之间需要数据时，调用对方的 `/api/m/<id>/...` 接口
- 表名用 `<模块id>_` 作前缀，每张表都要有 `user_id` 外键关联 `users.id`。所有查询都必须带上 `user_id = ctx.user.id` 条件
- `schema.ts` 里引用 core 时要用相对路径（`../../core/db/schema`），因为 drizzle-kit 不认识 `@/` 别名。`drizzle.config.ts` 会自动匹配 `modules/[!_]*/schema.ts`，以 `_` 开头的文件夹不会被收录
- 页面是服务端组件，可以直接查数据库；需要交互的部分写在 `client.tsx` 里（开头加 `"use client"`），通过 fetch 调用模块接口，然后执行 `router.refresh()`

## Next 16 踩过的坑
- 开启 `cacheComponents` 后，`usePathname` 这类读取请求信息的 hook，以及 `cookies()` 这类请求期 API，都必须放在 `<Suspense>` 里面，否则 `build` 会失败。参考 `app/(platform)/sidebar-nav.tsx` 的写法
- better-sqlite3 是同步执行的。在调用 `cookies()` 或 `connection()` 这类请求期 API 之前查询的数据，会在预渲染时就被固定下来。模块页面是在 `requireUser()` 之后才渲染的，所以没有这个问题
- `PageProps<"/...">`、`LayoutProps`、`RouteContext<"/...">` 都是全局类型，由 `next typegen` 生成
- 写 Next 相关代码之前，先查 `node_modules/next/dist/docs/` 里的文档

## 测试注意
- 用户经常自己开着 `npm run dev`（端口 3000）。测试前先运行 `ps aux | grep "next dev"` 检查。如果已经在运行，就直接复用它，不要另起一个
- **用户的 dev server 在运行时，不要用 `node -e`、tsx 脚本或其他独立进程打开或写入 `data/app.db`**。这样会让服务器那边的 WAL 文件被删掉，服务器的视图和磁盘上的数据就不一致了（2026-12-07 发生过）。需要直接操作数据库时，先请用户停掉服务器
- 测试用临时账号：`NEW_PASSWORD=... npm run create-user -- e2e_tester`。测完删掉这个用户，它的模块数据会级联删除

## 已有模块
- **daily（每日）**：融合了 Super Productivity 和 Memos
  - 入口是月历（`/m/daily`、`/m/daily/month/<YYYY-MM>`）：日期方块显示完成进度、专注时长热度、随手记/复盘标记，月份切换有滑动动画，支持 ← → 键和左右拖动
  - 某一天（`/m/daily/day/<YYYY-MM-DD>`）：左 2/3 是任务方块（待安排 / 已安排 / 已完成）+ 随手记 + 一句话复盘；右 1/3 是时刻表（1 分钟 = 1px，15 分钟吸附）。任务方块拖进时刻表即排程，块可拖动换时间、拖底边改时长、拖回左侧取消排程
  - 另有任务池、随手记时间线 + 搜索两个标签页；旧的 `/m/daily/review/<date>` 重定向到当天页面
  - 任务表的 `scheduled_start`（当天分钟数，null = 未排程）和 `duration_min`（默认 30）用于时刻表；改 `plannedDate` 时会自动清空 `scheduledStart`
  - 交互库：`@dnd-kit/core`（拖放，MouseSensor + TouchSensor）、`motion`（动画，从 `motion/react` 导入）
  - 文件分工：`data.ts` 是数据层，页面和接口共用；`api.ts` 是接口分发；`views/` 是服务端视图；`client/` 是交互组件（`calendar.tsx`、`day-board.tsx`、`timeline.tsx` 等）；`date.ts` 是日期工具（客户端也能用）
  - 平台配色在 `app/globals.css`（含 `surface-2`、`accent`、`success`、`shadow-card`、`shadow-pop` 等 token），公共组件在 `core/ui`
  - 日期统一用本机时区的 `YYYY-MM-DD` 字符串。番茄钟到点后，服务端在下次读取计时时自动把结束时间记为 开始 + 25 分钟
  - 没做的（以后可以加）：标签、Markdown、项目分组、子任务、AI 总结、周报 / 月报、热力图

## 当前状态（2026-12-07）
- 外壳已完成，并已提交（`c8417ad`）。用户账号 `wyatt` 已创建
- daily 模块第二版（日历 + 时刻表拖放 + 新视觉）已完成：typecheck、lint、build 通过，接口端到端测试通过；拖放交互还需用户在浏览器里确认。daily 模块尚未提交
