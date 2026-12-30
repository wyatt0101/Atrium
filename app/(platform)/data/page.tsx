import { Suspense } from "react";
import {
  Archive,
  CalendarCheck,
  Clock3,
  Database,
  Download,
  Feather,
  FileClock,
  Files,
  FolderOpen,
  HardDrive,
  Library,
  LockKeyhole,
  NotebookText,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { hasFinancePin } from "@/core/finance/pin";
import { FinanceDownload } from "@/core/finance/pin-ui";
import { requireUser } from "@/core/auth/current-user";
import { imageUsage, backupSummary, isPersonalInstance } from "@/core/data/backups";
import { personalCounts } from "@/core/data/personal";
import { Card, cn, PageHeader } from "@/core/ui";
import { Refresh } from "./refresh";

type Summary = Awaited<ReturnType<typeof backupSummary>>;

const formatTime = (ms: number) =>
  new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).format(ms);

function size(bytes: number) {
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(Math.max(bytes, 1)) / Math.log(1024)));
  return Number((bytes / 1024 ** i).toFixed(1)) + " " + units[i];
}

function Personal({ counts, pin }: { counts: ReturnType<typeof personalCounts>; pin: boolean }) {
  const items = [
    {
      name: "Daily",
      Icon: CalendarCheck,
      color: "bg-primary/10 text-primary",
      href: "/api/data/daily",
      detail: `${counts.tasks} 项任务 · ${counts.reviews} 篇复盘`,
    },
    {
      name: "Moments",
      Icon: Feather,
      color: "bg-pink-500/10 text-pink-600 dark:text-pink-400",
      href: "/api/data/moments",
      detail: `${counts.moments} 条记录 · 含收藏标记`,
    },
    {
      name: "Notes",
      Icon: NotebookText,
      color: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
      href: "/api/data/notes",
      detail: `${counts.notes} 篇笔记 · ${counts.folders} 个目录 · 含正文和图片路径`,
    },
    {
      name: "Finance",
      Icon: Wallet,
      color: "bg-teal-500/10 text-teal-700 dark:text-teal-400",
      href: "/api/m/finance/export",
      detail: `${counts.finance} 笔流水 · 含账户与分类`,
    },
    {
      name: "Library",
      Icon: Library,
      color: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
      href: "/api/m/library/export",
      detail: `${counts.library} 部作品 · 含进度、评分和封面路径`,
    },
  ];
  return (
    <Card className="min-w-0 self-start">
      <h2 className="flex items-center gap-2 font-semibold">
        <Files className="size-[18px] text-primary" />
        个人导出
      </h2>
      <p className="mt-1.5 text-xs leading-relaxed text-muted">仅包含当前账号的记录，按模块下载 JSON 文件。</p>
      <div className="mt-3 divide-y divide-border/60">
        {items.map(({ name, Icon, color, detail, href }) => (
          <div key={name} className="flex items-center gap-3 py-4 last:pb-0">
            <span className={cn("grid size-10 shrink-0 place-items-center rounded-[14px]", color)}>
              <Icon size={19} />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-[15px] font-semibold">{name}</h3>
              <p className="mt-1 text-xs leading-relaxed text-muted">{detail}</p>
            </div>
            <FinanceDownload
              enabled={pin && name === "Finance"}
              href={href}
              label={`导出 ${name} JSON`}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-surface-2 px-3 text-xs font-medium transition hover:bg-primary/10 hover:text-primary active:scale-95"
            >
              <Download className="size-4" />
              <span className="max-[360px]:hidden">导出</span>
            </FinanceDownload>
          </div>
        ))}
      </div>
    </Card>
  );
}

function FullBackup({ summary, pin }: { summary: Summary; pin: boolean }) {
  const { databaseBytes, uploadBytes, fileCount } = summary;
  return (
    <section className="backup-panel relative isolate overflow-hidden rounded-3xl border border-primary/15 bg-surface p-5 shadow-card sm:p-7">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-br from-primary/10 via-primary/[.025] to-transparent"
      />
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3.5">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-surface text-primary shadow-card sm:size-14">
            <Archive size={26} />
          </span>
          <div>
            <h2 className="text-lg font-semibold tracking-tight">完整备份</h2>
            <p className="mt-1 text-[13px] leading-relaxed text-muted">ZIP 包含所有模块的数据（含 Notes）、上传文件和清单。</p>
          </div>
        </div>
        {uploadBytes !== null ? (
          <FinanceDownload
            enabled={pin}
            href="/api/data/backup"
            className="inline-flex min-h-12 w-full shrink-0 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-md shadow-primary/20 transition hover:brightness-110 active:scale-[.98] lg:w-auto"
          >
            <Download size={18} />
            下载完整备份
          </FinanceDownload>
        ) : (
          <p role="alert" className="text-sm text-danger">
            上传目录不可读，请检查权限后刷新。
          </p>
        )}
      </div>
      <div className="my-5 grid grid-cols-2 gap-y-4 rounded-2xl border border-border/50 bg-surface/80 py-4 sm:grid-cols-3">
        <div className="px-4 sm:px-6">
          <div className="flex items-center gap-1.5 text-xs text-muted">
            <Database size={15} />
            数据库
          </div>
          <p className="mt-2 text-lg font-semibold tracking-tight tabular-nums">{size(databaseBytes)}</p>
        </div>
        <div className="border-l border-border/70 px-4 sm:px-6">
          <div className="flex items-center gap-1.5 text-xs text-muted">
            <FolderOpen size={15} />
            上传文件
          </div>
          <p className="mt-2 text-lg font-semibold tracking-tight tabular-nums">
            {uploadBytes === null ? "无法读取" : size(uploadBytes)}
          </p>
        </div>
        <div className="col-span-2 flex items-center gap-2 px-4 sm:col-span-1 sm:block sm:border-l sm:border-border/70 sm:px-6">
          <div className="flex items-center gap-1.5 text-xs text-muted">
            <ShieldCheck size={15} />
            生成方式
          </div>
          <p className="text-xs font-medium sm:mt-2 sm:text-base sm:leading-7">在线备份并校验数据库</p>
        </div>
      </div>
      <div className="flex items-start gap-2 text-xs leading-relaxed text-muted">
        <LockKeyhole className="mt-0.5 size-3.5 shrink-0" />
        <p>含密码哈希，备份未加密，请妥善保管。{fileCount === 0 && "当前没有上传文件。"}</p>
      </div>
    </section>
  );
}

function History({ summary, pin }: { summary: Summary; pin: boolean }) {
  const { snapshots, status } = summary;
  const message = {
    recent: "近 26 小时内有备份",
    stale: "已超过 26 小时，请检查定时任务",
    empty: "未发现历史备份",
    unavailable: "无法读取备份目录",
    future: "备份时间异常，请核对时钟",
  }[status];
  return (
    <Card className="min-w-0 self-start">
      <div className="flex items-center justify-between gap-1">
        <h2 className="flex items-center gap-2 font-semibold">
          <FileClock className="size-[18px] text-primary" />
          历史备份
        </h2>
        <span className="text-xs text-muted">{snapshots.length} 份</span>
      </div>
      <p className="mt-1.5 text-xs leading-relaxed text-muted">仅含数据库，按北京时间显示。</p>
      <div
        className={cn(
          "mt-4 rounded-xl px-3.5 py-3 text-xs",
          status === "recent"
            ? "bg-success/10 text-success"
            : status === "empty"
            ? "bg-surface-2 text-muted"
            : "bg-amber-500/10 text-amber-700 dark:text-amber-400",
        )}
      >
        <div className="flex items-center gap-2 font-medium">
          <Clock3 size={15} />
          {message}
        </div>
        {snapshots.length > 0 && (
          <p className="mt-1.5 text-muted tabular-nums">最近一次 · {formatTime(snapshots[0].capturedAt)}</p>
        )}
      </div>
      {snapshots.length ? (
        <ul className="thin-scroll mt-2 max-h-64 divide-y divide-border/60 overflow-y-auto">
          {snapshots.map(({ name, bytes, capturedAt }) => (
            <li key={name} className="flex items-center gap-2 py-2">
              <Database className="size-4 shrink-0 text-muted max-[400px]:hidden" />
              <div className="flex-1">
                <p className="text-[13px] font-medium tabular-nums">{formatTime(capturedAt)}</p>
                <p className="mt-0.5 text-xs text-muted">SQLite · {size(bytes)}</p>
              </div>
              <FinanceDownload
                enabled={pin}
                href={`/api/data/history?name=${encodeURIComponent(name)}`}
                label={`下载 ${formatTime(capturedAt)} 的数据库`}
                title={name}
                className="grid size-10 shrink-0 place-items-center rounded-xl text-primary transition hover:bg-primary/10 active:scale-95"
              >
                <Download size={17} />
              </FinanceDownload>
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-4 flex gap-2 text-xs leading-relaxed text-muted">
          <HardDrive className="mt-0.5 size-4 shrink-0" />
          <p>这里只显示定时备份目录中的数据库文件。手动下载的 ZIP 保存在你的设备上。</p>
        </div>
      )}
    </Card>
  );
}

async function Content() {
  const user = await requireUser();
  const counts = personalCounts(user.id);
  const usage = await imageUsage(user.id).catch(() => null);
  const pin = hasFinancePin(user.id);
  const personal = isPersonalInstance(user);
  const summary = personal
    ? await backupSummary().catch((error) => {
        console.error("[backup summary]", error);
        return null;
      })
    : null;
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="数据管理"
        description={personal ? "备份到本机，或按模块导出。" : "下载并保存自己的记录。"}
        actions={<Refresh />}
      />
      <div className="data-sections grid gap-5">
        {personal &&
          (summary ? (
            <FullBackup summary={summary} pin={pin} />
          ) : (
            <Card>
              <p role="alert">无法读取备份信息，请检查数据目录后刷新。</p>
            </Card>
          ))}
        <Card className="space-y-3">
          <h2 className="flex items-center gap-2 font-semibold">
            <Feather size={18} className="text-primary" /> Moments 和 Notes 图片
          </h2>
          {usage ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["已发布", usage.count + " 张"],
                ["原图", size(usage.original)],
                ["缩略图", size(usage.thumb)],
                ["兼容预览", size(usage.preview)],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl bg-surface-2 px-4 py-3">
                  <div className="text-xs text-muted">{label}</div>
                  <div className="mt-1 font-semibold tabular-nums">{value}</div>
                </div>
              ))}
            </div>
          ) : (
            <p role="alert" className="text-sm text-danger">
              图片文件缺失或无法读取，请检查上传目录。
            </p>
          )}
          <p className="text-xs leading-relaxed text-muted">
            完整备份包含原图。历史数据库和 JSON 不含图片文件。移除的图片在服务器保留 30 天，不计入上方统计。
          </p>
        </Card>
        <div className={cn("grid min-w-0 gap-5", summary && "lg:grid-cols-2")}>
          <Personal counts={counts} pin={pin} />
          {summary && <History summary={summary} pin={pin} />}
        </div>
        {!personal && (
          <p className="flex items-center gap-2 text-xs text-muted">
            <LockKeyhole size={14} />
            此数据库包含多个账号，仅提供当前账号的分项导出。
          </p>
        )}
      </div>
    </div>
  );
}

export default function DataPage() {
  return (
    <Suspense
      fallback={
        <p role="status" className="p-4 text-sm text-muted">
          正在读取数据…
        </p>
      }
    >
      <Content />
    </Suspense>
  );
}
