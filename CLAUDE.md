@AGENTS.md

# Atrium

用户的个人工具平台。平台本身只提供外壳（登录、导航、统一样式、数据库），每个功能做成可插拔的模块，计划中的模块有记账、每日总结等。

## 与用户协作
- 用中文交流。用户是前后端初学者：先说明要做什么、为什么这样做，少用术语。
- 目前只在本地运行，部署（计划用 Vercel 等平台）以后再做。不要擅自加入部署相关的改动。
- 现在只有用户自己使用，但设计上要保留扩展成多用户的余地。
- 动手写某个具体模块之前，先确认用户想要哪些功能。
- 用户只用 Chrome 浏览器测试，不需要兼容 Safari。
- 本机没有可用的浏览器自动化（无头浏览器需要伪造登录 Cookie，会被权限拦截）。界面问题请用户在浏览器里确认；需要数据时加临时调试代码让用户贴控制台输出，查完删掉。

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
- `core/`：平台公共能力。`module-types.ts` 定义模块契约（`PlatformModule`、`defineModule`；可选 `entries` 让一个模块在侧边栏和首页多显示几个入口，例如 daily 的 Moments，侧边栏用 `NavLink` 的 `exclude` 避免模块本身和入口同时高亮）；`db/` 是数据库连接和 `users` 表；`auth/` 中，`getCurrentUser` 和 `requireUser` 会查数据库做完整校验，`session.ts` 只校验 JWT；`ui/` 提供 `Card`、`Button`、`Input`、`PageHeader` 和 `cn`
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
- dnd-kit 测量放置区位置时会忽略 CSS transform。所以作为放置区的浮动元素（例如任务池浮框）不能用 transform（motion 的 `x`/`y`、`drag`）来移动，要改 `right`/`bottom` 定位，否则拖不进去
- 同名 `<ViewTransition name>` 不能同时挂载。日历翻月时新旧两个网格会同时存在（AnimatePresence 退场动画期间），且有重叠日期，所以 `DayCell` 只给本月日期（`inMonth`）起名 `day-<date>`，前后月补位的格子不起名（点它们进入没有变形动画，可接受）。不要用 `useIsPresent()` 按退场状态切换名字或 key：试过，会导致从某天返回日历时抖动
- 从某天返回日历时，Safari 下动画结束后日历会往下“抖”几帧（Safari 的 View Transition 问题，Chrome 正常）。用户只用 Chrome，决定不处理。日历列表项的 `layoutDependency={index}` 是排查时加的，无害，保留
- 名字相同的 `<ViewTransition>`，如果另一个在 Next 藏起来的旧页面里（页面被隐藏但没有卸载），React 仍会把它当成配对，结果只有单边快照（例如 15 号 → 下一天 ×2 → Esc 返回，15 号格子不跟日历一起淡入）。所以变形样式不写死在 `globals.css` 的 `.morph` 上，而是由 `client/morph.ts` 的 `armMorph(date)` 只为“这次要变形的日期”生成（点日历格子、返回日历前调用，进入当天页时也调用以覆盖浏览器后退），并排除 `day-next/day-prev` 过渡；意外配对只剩一边快照的，由 `globals.css` 里 `:active-view-transition-type(...)::view-transition-new(.morph):only-child` 这组规则让它和周围页面播一样的动画。注意 Chrome 不接受伪元素后面跟 `:not(:only-child)`（整条规则失效），只能用正向的 `:only-child`。排查方法：在 Chrome 控制台包一层 `document.startViewTransition`，在 `ready` 后打印 `document.getAnimations()` 的 `pseudoElement`
- 每个 `<DndContext>` 都要传固定的 `id={useId()}`，否则 dnd-kit 用全局计数生成的 `aria-describedby` 在服务端和浏览器不一致，会报 hydration 错误

## 测试注意
- 用户经常自己开着 `npm run dev`（端口 3000）。测试前先运行 `ps aux | grep "next dev"` 检查。如果已经在运行，就直接复用它，不要另起一个
- **用户的 dev server 在运行时，不要用 `node -e`、tsx 脚本或其他独立进程打开或写入 `data/app.db`**。这样会让服务器那边的 WAL 文件被删掉，服务器的视图和磁盘上的数据就不一致了（2026-12-07 发生过）。需要直接操作数据库时，先请用户停掉服务器
- 测试用临时账号：`NEW_PASSWORD=... npm run create-user -- e2e_tester`。测完删掉这个用户，它的模块数据会级联删除

## 已有模块
- **daily（Daily）**：融合了 Super Productivity 和 Memos
  - 所有 Daily 页面都不显示模块标题和标签页：日历的吸顶“YYYY年M月”就是标题。随手记的界面名是 **Moments**（代码、表名、网址仍叫 memo / `/m/daily/memos`），入口在侧边栏和首页（`index.ts` 的 `entries`），总览页顶部标题是 “Moments”；当天页的按钮和输入卡仍用中文“随手记”，和“添加任务”一致
  - 入口是月历（`/m/daily`、`/m/daily/month/<YYYY-MM>`）：日期方块里列出当天任务，能放几行由 ResizeObserver 按方块实际高度计算（每行 20px），超出时最后一行是“剩下 N 项…”；可勾选完成、悬停点 “+” 添加；任务可在日期之间拖动，拖着停在 ◀ ▶ 上会自动翻月。背景深浅表示专注时长。月份切换用按钮或 ← → 键（没有滑动手势，避免和拖任务冲突）
  - 日历的月份标题、汇总和星期行吸顶。点进某天时把滚动位置存进 sessionStorage（`daily.calendar.scrollY`），返回日历时用 useLayoutEffect 恢复后删除（不要改回持续监听 scroll：Next 跳页时的滚动会把它覆盖成 0）。当天页面按 Esc（不在输入框、不在拖动时）或点「日历」返回，用 `scroll: false`。返回地址由 `client/back-to-calendar.tsx` 决定：优先回到进来时的原地址（sessionStorage `daily.calendar.origin`，地址一致 Next 才能复用保留的页面，否则会先显示加载中再出内容，表现为“抖一下”），并在进入当天页面时预加载
  - 当天页面的三个分组面板都是放置区：拖到「已完成」= 标记完成；拖到「待安排」= 移出时刻表（已完成的会恢复未完成）；已完成且在时刻表上的任务拖到「已安排」= 恢复未完成。规则见 `dropRule`；已完成的方块也能拖
  - 页面过渡用 React `<ViewTransition>`（Next 16 自带，样式在 `app/globals.css`）：日历方块与当天日期栏同名 `day-<date>` 做变形；导航带 `transitionTypes`（`nav-forward` / `nav-back` / `day-prev` / `day-next`）。根节点默认动画已关闭，避免 `router.refresh()` 时闪烁。变形只动卡片外框（快照 `object-fit: none` 不拉伸文字，样式在 `client/morph.ts`），过渡里不要用 `filter: blur`（大快照会掉帧）
  - 日历里任务按状态着色：待安排 = 琥珀色空心圈，已安排 = 紫色空心圈 + 浅紫底（不显示时间，避免挡住文字），已完成 = 绿色实心勾（`statusOf`、`STATUS_DOT`）
  - 任务池是浮在日历上方的浮框（`FloatingPool`）：拖标题栏移动、可收起成胶囊（P 键切换），位置和收起状态存在 localStorage（`daily.pool.pos`、`daily.pool.collapsed`，只是个人偏好）。可添加任务、拖到某天；日历任务可拖回任务池（碰撞检测优先命中任务池）；从任务池拖出时浮框变半透明且不接收放置
  - 某一天（`/m/daily/day/<YYYY-MM-DD>`）：日期栏在页面最上方；左 2/3 是三个分色面板（待安排 / 已安排 / 已完成，已完成可折叠），上方 “+ 添加任务” 按钮展开成输入框（快捷键 N，可连续添加）；右 1/3 是时刻表（1 分钟 = 1px，15 分钟吸附）。任务方块拖进时刻表即排程，块可拖动换时间、拖底边改时长、拖回左侧取消排程。复盘不在这里显示
  - 随手记（`daily_memos`）：`date` + `minute`（当天分钟数，可补记，所以不等于 `createdAt`；老数据 minute 为空，`backfillMemoMinutes` 在读取时按 createdAt 本地时间补上）。读出来的类型是 `MemoEntry`（minute 必有）。排序 = 日期、分钟、id 倒序；翻页用游标 `?before=YYYY-MM-DD_分钟_id`（不能按 id 翻页：补记的条目 id 大但时间早）
    - 当天页：「添加任务」后面的渐变按钮 `MemoDock`（在 `DayBoard` 里，快捷键 M，任何一天都能写，时间默认当前钟点、可改），点开后输入卡在按钮下方弹出；保存后广播 `daily:memo-saved`，时刻表滚到新标记并闪一下。时刻表上的标记在 `client/memo-marker.tsx`：刻度栏右边缘的小圆点，相距 <14 分钟的合并成带数字的点；悬停预览、点击固定弹出卡（portal 到 body，因为时刻表会裁剪溢出），可编辑 / 删除
    - 弹出卡、标记卡的 Esc 用捕获阶段的 window 监听并 `preventDefault`，当天页的“Esc 返回日历”会检查 `defaultPrevented` 跳过
    - 「随手记」标签页是总览时间线（`client/memos.tsx` 的 `MemoJournal`）：按月吸顶 → 每天一个节点（点击进入那天）→ 每条一个圆点；顶部可直接写（M）、搜索（停顿 300ms 自动查，关键词高亮，最多 100 条）；滚到底自动加载。输入区通用组件 `client/memo-editor.tsx`（⌘/Ctrl+Enter 保存）
  - 旧的 `/m/daily/review/<date>` 重定向到当天页面，`/m/daily/inbox` 重定向到日历。复盘（`daily_reviews`）目前没有界面入口，数据和接口保留
  - 任务归属规则：已完成的任务归到它的 `plannedDate` 那天（不是完成当天）；在今天页面完成顺延过来的任务时，会把 `plannedDate` 改成今天
  - 通用组件 `client/quick-add.tsx`（“+” 打开输入框）：默认原地变形（日历任务池面板用）；`popover` 模式下按钮不动、输入卡在下方弹出（当天页面的 `AddTaskForm` 用，和随手记按钮一致，不挤压旁边内容）。打开时 Esc 用捕获阶段 window 监听关闭并 `preventDefault`，不依赖输入框是否有焦点（否则焦点丢失时 Esc 会触发“返回日历”）
  - 任务表的 `scheduled_start`（当天分钟数，null = 未排程）和 `duration_min`（默认 30）用于时刻表；改 `plannedDate` 时会自动清空 `scheduledStart`
  - 交互库：`@dnd-kit/core`（拖放，MouseSensor + TouchSensor）、`motion`（动画，从 `motion/react` 导入）
  - 文件分工：`data.ts` 是数据层，页面和接口共用；`api.ts` 是接口分发；`views/` 是服务端视图；`client/` 是交互组件（`calendar.tsx`、`day-board.tsx`、`timeline.tsx` 等）；`date.ts` 是日期工具（客户端也能用）
  - 平台配色在 `app/globals.css`（含 `surface-2`、`accent`、`success`、`shadow-card`、`shadow-pop` 等 token），公共组件在 `core/ui`
  - 日期统一用本机时区的 `YYYY-MM-DD` 字符串。番茄钟到点后，服务端在下次读取计时时自动把结束时间记为 开始 + 25 分钟
  - 没做的（以后可以加）：标签、Markdown、项目分组、子任务、AI 总结、周报 / 月报、热力图

## Git 与 GitHub
- 仓库：https://github.com/wyatt0101/Atrium ，分支 `main`，远程 `origin` 用 SSH（`git@github.com:wyatt0101/Atrium.git`）。本机没有 HTTPS 凭据，也没有 `gh` 命令，HTTPS 推送会失败
- 提交、推送都要等用户明确要求。提交信息用英文
- `data/`（数据库）和 `.env*`（除 `.env.example`）在 `.gitignore` 里，不能提交

## 当前状态（2026-12-08）
- 项目已改名为 Atrium（文件夹 `/Users/wyatt/Desktop/Codes/atrium`，原名 my-platform），daily 模块显示名改为 Daily（id、网址、表名、存储键名不变）
- 所有改动均已提交并推送到 GitHub（最新 `f99d78b`，README 已重写：介绍、功能、启动步骤、数据存储）。用户账号 `wyatt` 已创建
- 下一步还没定；路线图见 README（部署、注册多用户、记账模块、Daily 的标签 / Markdown / 周报等）
