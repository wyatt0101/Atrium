# Atrium

Atrium 是一款适合在电脑和手机上使用的个人生活管理应用。你可以用它安排日程、管理收支、记录生活、整理学习笔记，也可以收藏电影、电视剧和书籍。

项目使用 Next.js、React、TypeScript 和 Tailwind CSS 构建，通过 Drizzle ORM 将数据保存在本地 SQLite 数据库中。

可在「外观」中切换经典、Linear 和杂志编辑主题，选择按账号同步，深浅色跟随系统。

## 主要功能

| 模块 | 功能 |
| --- | --- |
| Home | 查看今日待办和支出，按日期回顾带有分类和心情标签的 Moments，点击记录可定位到原文 |
| Daily | 在月历、周视图和单日时刻表中安排任务，查看对应时间的 Moments |
| Finance | 记录收支和转账，核对账户余额，查看消费趋势和资产分布 |
| Moments | 用 Markdown 写作，添加标题、照片和标签，搜索或收藏记录，按月份浏览照片墙 |
| Notes | 用多级目录整理已归档的 Moments，拖拽调整同级顺序，搜索标题和正文，按章节阅读 |
| Library | 收藏电影、电视剧和书籍，跟踪观看与阅读进度，记录个人评分 |

Daily 的一个任务可以分多个时间段完成。从任务列表重复拖入时刻表即可追加，手机上可点「···」安排。每段可以单独勾选，也可以在列表里一次完成整项任务。

在今天的 Daily 页面，点击未完成的任务卡片即可自动安排下一段。经常重复的事项可以保存为「常用任务」，每天按需点击安排。常用任务可分别设置每次时长，默认和最短均为 30 分钟。修改不影响已排好的时间段。自动排期从下一个 15 分钟刻度开始寻找能容纳整段的空档，与前后任务各间隔至少 10 分钟。空档不足时自动跳过，不跨天。今天再次点击会给同一任务追加时间段。选择过去或未来的日期时，点击常用任务会将它加入当天的「待安排」列表，方便补记或提前规划，同一天只添加一次。

在「常用任务 → 管理」里，拖动名称左侧的手柄可以调整顺序。手机上长按手柄再拖动，键盘可以使用上下方向键。进行中和已完结的任务可分别排序，顺序在同一账号下同步。

每天的任务按安排日期显示「第几次」，同一天的所有时间段都完成后，累计完成次数才会增加一次。读完一本书或学完一门课程后，可以在「常用任务 → 管理」中点「完结」。历史安排和累计次数会保留，之后也可以在「已完结」中恢复。

在 Daily 和 Moments 中输入 `@` 即可关联 Library 里的作品。点击作品名可以原地查看资料，也可以从 Library 详情页把阅读或观影计划加入 Daily。

在 Moments 编辑器中选择「归档」，选定或新建目录，填写标题并保存。打开 Notes 即可阅读笔记，点击「编辑」会跳回对应的 Moment，保存后自动返回阅读页。

在数据管理中可单独导出 Notes 的目录、笔记和图片路径，图片原件包含在完整 ZIP 备份中。

Notes 与 Moments 共用同一份内容。从 Notes 移出笔记或删除目录会保留原文。在 Moments 删除原文时，对应笔记也会一并删除。

## 本地运行

请先安装 [Node.js](https://nodejs.org/) 22 或更高版本、npm 和 Git。以下命令适用于 macOS 和 Linux。

### 1. 获取项目

```bash
git clone https://github.com/wyatt0101/Atrium.git  # 下载项目
cd Atrium                                        # 进入项目目录
npm ci                                           # 按锁定版本安装依赖
```

### 2. 配置环境变量

```bash
cp .env.example .env.local  # 首次运行时创建本地配置文件
openssl rand -hex 32        # 生成随机的登录会话密钥
```

打开 `.env.local`，将生成的密钥粘贴到 `SESSION_SECRET=` 后面并保存。也可以自行生成至少 32 个字符的随机密钥。

如需搜索电影和电视剧，在同一文件中设置 `TMDB_READ_TOKEN`，填入 [TMDB](https://developer.themoviedb.org/docs/getting-started) 的 API Read Access Token。书籍搜索使用 [Open Library](https://openlibrary.org/)，无需密钥。所有作品都支持手动添加。

### 3. 初始化数据库并创建账号

首次运行时，使用默认数据库路径执行以下命令。将 `alice` 换成自己的用户名。

```bash
npm run db:push               # 在 data/app.db 中创建数据表
npm run create-user -- alice  # 创建账号，按提示输入至少 8 位的密码
```

> 使用已有用户名再次运行创建账号的命令会重置该账号的密码。

### 4. 启动应用

```bash
npm run dev  # 启动本地开发服务器
```

已有数据库首次运行时会在升级前备份并校验。也可分别执行 `npm run db:notes` 升级笔记目录和 `npm run db:slots` 升级常用任务与时间段。后者会将已排程任务原有的安排导入为第一段。

在浏览器中打开 [http://localhost:3000](http://localhost:3000)，使用刚创建的账号登录。之后再次运行时，只需在项目目录中执行 `npm run dev`。

---

![TMDB](public/tmdb.svg)

This product uses the TMDB API but is not endorsed or certified by TMDB.
