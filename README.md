# Atrium

Atrium 是一款适合在电脑和手机上使用的个人生活管理应用。你可以在同一个地方安排日程、记录生活、管理收支，整理看过的电影、电视剧和读过的书。

项目使用 Next.js、React、TypeScript 和 Tailwind CSS 构建，通过 Drizzle ORM 将数据保存在本地 SQLite 数据库中。

## 主要功能

| 模块 | 功能 |
| --- | --- |
| Home | 查看今日待办、支出和生活记录，按日期回顾过去的一天 |
| Daily | 在月历、周视图和单日时刻表中安排任务，查看对应时间的 Moments |
| Moments | 记录文字和照片，搜索或收藏记录，按月份浏览照片墙 |
| Finance | 记录收支和转账，核对账户余额，查看消费趋势和资产分布 |
| Library | 收藏电影、电视剧和书籍，跟踪观看与阅读进度，记录个人评分 |

在 Daily 和 Moments 中输入 `@` 即可关联 Library 里的作品。点击作品名可以原地查看资料，也可以从 Library 详情页把阅读或观影计划加入 Daily。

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

在浏览器中打开 [http://localhost:3000](http://localhost:3000)，使用刚创建的账号登录。之后再次运行时，只需在项目目录中执行 `npm run dev`。

---

![TMDB](public/tmdb.svg)

This product uses the TMDB API but is not endorsed or certified by TMDB.
