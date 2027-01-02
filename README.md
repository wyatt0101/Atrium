# Atrium

Atrium 是一款个人生活管理应用。你可以在电脑、平板和手机上安排日程、记录收支与生活片段，并按周、月、年回顾自己的时间和精力花在了哪里。

项目使用 Next.js、React、TypeScript 和 Tailwind CSS 构建，通过 Drizzle ORM 读写 SQLite 数据库。

## 主要功能

| 模块 | 功能 |
| --- | --- |
| Home | 查看今日概览、最近七天的时间投入和常用任务完成情况 |
| Daily | 按月、周、日规划任务，将同一任务安排在多个时间段 |
| Finance | 记录收支和转账，核对账户余额，分析消费和资产分布 |
| Moments | 用 Markdown 和照片记录生活，按日期、标签或心情浏览 |
| Notes | 编写 Markdown 笔记，用多级目录整理和检索内容 |
| Library | 管理书籍、电影和电视剧，记录进度与评分 |
| Review | 按周、月、年回顾任务、心情、照片、书影音和收支 |

## 本地运行

需要 Git、[Node.js](https://nodejs.org/) 22 或更高版本和 npm。以下命令适用于 macOS 和 Linux。

### 1. 获取项目并安装依赖

```bash
git clone https://github.com/wyatt0101/Atrium.git
cd Atrium
npm ci
```

### 2. 配置环境变量

复制配置模板并生成随机会话密钥。

```bash
cp .env.example .env.local
openssl rand -hex 32
```

将生成的密钥填入 `.env.local` 的 `SESSION_SECRET`。如需搜索电影和电视剧，取消 `TMDB_READ_TOKEN` 所在行的注释，填入 [TMDB API Read Access Token](https://developer.themoviedb.org/docs/getting-started)。

### 3. 初始化数据库并创建账号

首次运行时，在默认数据库 `data/app.db` 中创建数据表。将 `alice` 换成自己的用户名，按提示设置至少 8 位的密码。

```bash
npm run db:push
npm run create-user -- alice
```

如果用户名已存在，`create-user` 会重置该账号的密码。

### 4. 启动开发服务器

```bash
npm run dev
```

打开 [http://localhost:3000](http://localhost:3000)，使用刚创建的账号登录。以后启动时只需在项目目录运行 `npm run dev`。

## 数据来源

图书搜索使用 [Open Library](https://openlibrary.org/)，影视搜索使用 [TMDB](https://www.themoviedb.org/)。

![TMDB](public/tmdb.svg)

This product uses the TMDB API but is not endorsed or certified by TMDB.
