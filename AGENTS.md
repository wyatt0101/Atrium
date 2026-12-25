<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Atrium 项目记忆（2026-12-25）

### 协作偏好

- 用中文，按步骤讲解。用户在学习开发和服务器运维，每给一条命令都要简短解释用途。涉及多台设备时说清楚在哪台设备、哪个目录执行。
- 兼顾手机触控与电脑操作，尽量减少额外跳转和不必要的软键盘弹出。用独立临时数据库和测试账号验证，避免写入用户日常使用的数据。提交或推送前等用户明确要求。

### 当前进度与优先级

- 用户决定先优化其他功能，暂停图书板块，等用户明确恢复后再处理书源和网络问题。下一项优化尚未指定。Trips 仍在 README 的候选清单中。近期用户希望节省每周额度，优先做与变更直接相关的检查。
- 2026-12-25 用户确认已完成本轮阿里云部署。部署目标为 `a274adb`（本地 `main` 与 `origin/main` 指向该提交），未直接核实服务器 HEAD。相较 `212099c` 无依赖或数据库结构变化。
- 侧边导航的首页显示为 Home。首页 Dashboard 保留 Daily 周视图入口和 Moments 照片墙，已去掉「一日小结」。Library 卡片标题为「在看、在读」，按更新时间倒序最多显示当前账号 3 部进行中的作品，点作品进入详情。不要增加「最近更新」或用其他状态填空。
- Library 已按用户要求移除实验书源和来源选择。后端固定用 TMDB 查影视、Open Library 查书，前端不显示来源。默认按评分降序，同分按发行年份降序，未评分排最后。

### Library 与暂缓的图书搜索

- Library 管理电影、电视剧和书籍，默认打开已看或已读。支持半星评分（0.5 至 5 星）、进度、封面、筛选和手动录入。Moments 可用 `@` 关联作品，详情可回看关联记录。
- 搜索结果需要显示封面时由服务端请求，公开封面在进程内缓存 5 分钟，缓存上限 12 MiB。保存作品时才将选中的远程封面或自传封面写入数据库旁的 `uploads/library/<账号 ID>/<UUID>.webp`。等比缩至最大 900 × 1350，不放大，WebP 质量 90。数据库只存文件名。更换封面、移除封面或删除作品后清理旧文件。
- 线上影视搜索使用 TMDB，令牌来自服务器 `.env.local` 的 `TMDB_READ_TOKEN`。用户在服务器 `/etc/hosts` 添加临时映射 `18.165.122.27 api.themoviedb.org # Atrium-TMDB` 后确认电影和电视剧可查询。CDN 地址可能变化，若再次失败先核对解析、连接和该映射，不把此 IP 写死在代码里。
- 线上书源为 Open Library。服务器可访问百度、GitHub、npm，但 Open Library 和 Bangumi 的 DNS 结果异常，临时指定其他 IP 后仍出现连接重置。具体原因未定。恢复时先验证服务器能否直连搜索、详情和封面，必要时再评估仅转发图书请求的服务（如 Cloudflare Workers）。尚未部署中转。
- 用户希望在服务器上用一个书源支持中文书名、版本和清晰封面，重视成本。恢复排查时可用《霍乱时期的爱情》验证中文检索。

### 私有部署

- Mac 用于开发。用户已将代码、依赖和 SQLite 数据迁到阿里云 Linux 服务器的 `/opt/atrium`，电脑和手机通过 Tailscale 访问同一实例。服务器用 Node.js v24.9.0，Next.js 16.5.0 生产构建已成功。按北京时间（`Asia/Shanghai`）运行。
- 服务器的 `data/app.db` 是日常使用的数据库。更新代码时保留服务器上的 `data/` 和 `.env.local`，不要用本地副本覆盖。数据库采用 WAL 模式，备份时使用 SQLite 在线备份或停服后复制整个数据目录。
- 启动方案为 PM2 管理名为 `atrium` 的应用，通过 npm 启动 Next.js，仅监听 `127.0.0.1:3000`。用户此前用 root 操作。排查时先用 `pm2 show atrium` 核对进程和启动参数，避免重复启动。
- Tailscale Serve 提供私有 HTTPS 入口，转发到 `http://127.0.0.1:3000`。生产登录 Cookie 需要 HTTPS。用 `tailscale serve status` 查看实际网址和转发目标。用户反馈已能访问，并在 `tailscale status` 中看到设备直连（`direct`）。
- 阿里云公网入站仅放行 TCP 22（SSH）和 UDP 41641（帮助 Tailscale 直连）。保持私有访问，无需开放公网 TCP 80、443、3000，也不启用 Funnel。
- 已确认 PM2 中 `atrium` 为 `online`，systemd 服务 `pm2-root` 已启用，进程列表已保存到 `/root/.pm2/dump.pm2`。用户选择不专门重启服务器做恢复测试。手机和电脑登录后的数据一致性尚未单独确认。

### SSH 与版本更新

- Mac 登录阿里云服务器时，用户目前通过公网 TCP 22 使用 root 密码。用户决定暂时保持现状，暂不切换为密钥登录或仅通过 Tailscale 管理服务器。
- 服务器从 GitHub 拉取代码使用独立的只读 Deploy Key，仓库地址已从 HTTPS 切换到 `git@github.com:wyatt0101/Atrium.git`。这把密钥只用于服务器访问仓库，与 Mac 登录服务器的凭证分开。
- 在 Mac 上开发并推送到 `main`。用户已确认完成首次 Finance 部署和数据库结构同步。更新前在服务器 `/opt/atrium` 核对分支、工作区、当前提交和数据库路径，做好备份，用 `git pull --ff-only origin main` 拉取代码，再用 `pm2 stop atrium` 暂停服务。依赖变化时用 `npm ci --include=dev` 安装锁定版本和构建工具。
- 升级已有库优先使用专项脚本。旧库缺收藏字段时用 `npm run db:memo-favorites` 补列，`npm run db:memo-images` 添加图片表和索引，`npm run db:library` 添加作品及关联表。脚本读取 `.env.local`，变更前备份并校验，已有结构会跳过。Finance 首次设置密码自动建表。其他结构变化如需 `db:push`，先核对目标库和 SQL，遇到可能丢失数据的操作先停下检查。
- 本次建议用 `npm run build -- --webpack` 生成生产构建，成功后用 `pm2 restart atrium` 复用原启动参数。检查 PM2 状态、本机登录页、Tailscale HTTPS、旧记录、上传及下载。单纯更新代码无需重新配置 SSH、PM2 自启或 Tailscale。

### Daily 与 Finance

- Daily 月历只显示任务，不显示金额。切月保持单套 42 格，拖放跨月时暂停滑动。返回时恢复月份和滚动位置，短暂高亮最后查看的日期。返回月历或调整窗口时已有任务不播放新增动画。单日时刻表保留消费标记、金额显隐和 Moments 图文查看。新增流水在 Finance 操作，随手记增删改在 Moments 操作。已移除专注和番茄钟。
- Finance 以综合 Dashboard 为首页。用户习惯消费后手动记账，关注收支和各账户余额。「记一笔」卡片内置数字键盘，默认记录当前时间。最近流水放在消费热力图上方，总资产与账户分布放在底部，默认隐藏。
- 新账户可填当前余额，按类型自动配图标。月末对账有差额时，确认后记一笔差额收支，余额一致则不记流水。子分类可长按拖动排序，删除后历史流水归入一级分类。
- Finance 设置里可选配每账号 6 位数字密码。资产与分布一起解锁，账户管理单独验证。离开页面、切后台或满 5 分钟重新锁定。启用后下载 Finance JSON、完整 ZIP 和历史库均需验证。密码只控制应用内访问，数据库和下载文件仍需妥善保管。

### Moments 原图

- Moments 是 Daily 的独立入口 `/m/daily/memos`。按日期、分钟、ID 倒序，支持收藏、搜索、纯图片或图文发布。点击图片按钮直接选图，支持拍照、粘贴、拖入、长按排序、单张失败重试、滑动缩放和下载原图。
- 每条最多 9 张，单张最多 50 MiB、6000 万像素，支持 JPEG、PNG、WebP、AVIF 和 HEIC。按 4 MiB 分块上传，原样保存浏览器提交的字节及元数据，另生成缩略图和 HEIC 兼容预览。手机选图时系统可能转换格式。
- `daily_memo_images` 存关联、顺序及 SHA-256 等信息。文件在数据库旁的 `uploads/moments/<账号 ID>/年/月/`，经登录和归属校验读取，不做静态公开。移除后立即停止访问，保留 30 天，未发布的上传保留 24 小时。启动及每小时清理，无网页回收站。

### 数据备份与下载

- 服务器脚本 `/opt/atrium-backup.sh` 使用 SQLite 在线备份，完整性检查通过后保存到 `/opt/atrium-backups/atrium-YYYY-MM-DD_HH-MM-SS.db`，再清理已满 30 天的旧备份。用户确认手动执行成功。
- 定时任务配置在服务器的 `/etc/cron.d/atrium-backup`，计划每天北京时间 03:00 运行。尚未确认 Cron 自动执行成功，可在计划时间过后核对 `/opt/atrium-backups/backup.log` 和对应的新备份文件。
- 「数据管理」已在 `/data` 实现，可查看图片占用和下载数据。单账号实例登录即可下载完整 ZIP 和归属匹配的历史库，无需另设管理员。多账号实例仅提供当前账号的分模块 JSON，用户决定暂缓每账号完整备份。Moments JSON 含图片路径与校验值，不含文件。
- Library 个人导出 `atrium-library.json` 含当前账号全部作品资料、状态、进度、评分、封面相对路径及创建与更新时间，不含图片文件。感想正文和作品关联随 Moments JSON 导出。完整 ZIP 含数据库和当前引用的封面文件，定时历史数据库不含封面文件。
- 定时备份和历史库只含 SQLite，无法单独恢复照片。完整 ZIP 流式打包数据库快照、有效原图与预览、其他附件和清单。用户选择手动下载完整 ZIP 到 Mac，暂不配置自动拉取。尚未确认已有异地副本。恢复照片需同时保留对应的数据库和 `uploads/`。
