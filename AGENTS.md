<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Atrium 项目记忆（2026-12-21）

### 协作偏好

- 用中文，按步骤讲解。用户在学习开发和服务器运维，每给一条命令都要简短解释用途。涉及多台设备时说清楚在哪台设备、哪个目录执行。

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
- 在 Mac 上开发并推送到 `main`。更新前先在服务器的 `/opt/atrium` 核对分支、工作区和当前提交，再用 `git pull --ff-only origin main` 拉取代码。用户已确认完成首次 Finance 部署和数据库结构同步。后续提交 `cb02e47` 已推送，尚未确认服务器运行的版本。
- 日常更新先运行已有的在线备份脚本，再用 `pm2 stop atrium` 暂停服务。依赖变化时用 `npm ci` 安装锁定版本。表结构变化时才执行 `DATABASE_PATH=/opt/atrium/data/app.db npm run db:push -- --strict --verbose`，核对 SQL 后再确认，遇到可能丢失数据的操作先停下检查。
- 用 `npm run build` 生成生产构建，成功后用 `pm2 restart atrium` 复用原启动参数。检查 PM2 状态、本机登录页和 Tailscale HTTPS 访问。单纯更新代码无需重新配置 SSH、PM2 自启或 Tailscale。

### 界面偏好

- 新增流水统一在 Finance 中操作。Daily 单日页保留已有消费标记和金额显隐，不添加「记一笔」入口。
- Moments 按日期倒序，同一天内也按时间倒序。Daily 月历中已有任务在返回和调整窗口时不应播放新增动画。涉及这两个模块的布局或交互改动时，兼顾手机端触控和桌面端，并用独立测试数据验证。

### 数据备份与下载

- 服务器脚本 `/opt/atrium-backup.sh` 使用 SQLite 在线备份，完整性检查通过后保存到 `/opt/atrium-backups/atrium-YYYY-MM-DD_HH-MM-SS.db`，再清理已满 30 天的旧备份。用户确认手动执行成功。
- 定时任务配置在服务器的 `/etc/cron.d/atrium-backup`，计划每天北京时间 03:00 运行。尚未确认 Cron 自动执行成功，可在计划时间过后核对 `/opt/atrium-backups/backup.log` 和对应的新备份文件。
- 用户暂不配置 Mac 自动拉取，选择手动下载已完成的备份到 Mac。尚未确认已有异地副本。
- 以后考虑在平台设置中增加下载当前数据和历史备份的入口，尚未实现。完整数据库包含所有用户的数据和密码哈希，下载应限管理员。普通用户可考虑按账号导出个人数据。
