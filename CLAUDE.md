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

## 当前状态（2026-12-07）
- 外壳已完成，并在本地测试通过：登录拦截、登录和退出、模块的新增和删除接口、子页面、build 都正常。还没有启用任何业务模块
- 改动只放进了 git 暂存区，还没有提交过
- 用户还需要自己运行 `npm run create-user` 创建账号
- 下一步：等用户决定先做记账还是每日总结，并说明想要的功能
