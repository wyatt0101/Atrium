import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowUpRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  ChartNoAxesGantt,
  Repeat2,
  Feather,
  Images,
  Library,
  ListChecks,
  PencilLine,
  ReceiptText,
  Wallet,
  History,
  Clock3,
  Sunrise,
  Sunset,
  Sun,
  Moon,
  type LucideIcon,
} from "lucide-react";
import { requireUser } from "@/core/auth/current-user";
import { cn } from "@/core/ui";
import { money } from "@/core/finance/model";
import { getModule, modules } from "@/modules.config";
import { calendarRange, getDayActivity } from "@/modules/daily/data";
import {
  addDays,
  formatMinutes,
  isDateString,
  monthOf,
  shortDate,
  today,
  weekdays,
  weekDates,
  toDateString,
} from "@/modules/daily/date";
import { MemoMarkdown } from "@/modules/daily/client/memo-markdown";
import { MemoBadges } from "@/modules/daily/client/memo-badges";
import { MemoGallery } from "@/modules/daily/client/memo-gallery";
import { listPhotos } from "@/modules/daily/images";
import { imageURL } from "@/modules/daily/image-model";
import { financialRecap } from "@/modules/finance/recap";
import { activePreview } from "@/modules/library/api";
import { kinds, progressLabel, url, type Item } from "@/modules/library/model";
import { Poster } from "@/modules/library/ui";
import { Complete, RefreshHome, ReviewDate, ReviewList } from "./home-controls";
import { agendaMoods, recentSevenDays } from "@/modules/review/data";
import { duration } from "@/modules/review/period";
import { Hours, Feelings } from "@/modules/review/charts";
import { HabitGrid } from "@/modules/review/weekly";
import { Arches } from "./arches";
import { Landscape } from "./landscape";

const wall = "/m/daily/memos/photos",
  journal = "/m/daily/memos";
const dayHref = (date: string) => "/m/daily/day/" + date;
const ledgerHref = (date: string) => "/m/finance/transactions?month=" + monthOf(date) + "&date=" + date;
const panel = "home-panel min-w-0 rounded-[22px] border border-border/70 bg-surface shadow-card";
const heading = "home-heading flex items-center gap-2 text-[17px] font-semibold tracking-tight";
const smallLink = "inline-flex items-center gap-1 py-1 text-xs text-muted transition hover:text-primary";
const step =
  "grid size-8 place-items-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-foreground active:scale-95";
const amount = (value: number | null) => (value === null ? "••••" : money(value));
type Summary = ReturnType<typeof getDayActivity>;
type Finance = ReturnType<typeof financialRecap>;

function Banner({
  name,
  day,
  daily,
  finance,
}: {
  name: string;
  day: string;
  daily: boolean;
  finance: boolean;
}) {
  const hour = new Date().getHours();
  const [greeting, Icon] =
    hour < 6
      ? (["夜深了", Moon] as const)
      : hour < 11
      ? (["早上好", Sunrise] as const)
      : hour < 14
      ? (["中午好", Sun] as const)
      : hour < 18
      ? (["下午好", Sunset] as const)
      : (["晚上好", Moon] as const);
  const weekday = weekdays[weekDates(day).indexOf(day)];
  const action =
    "flex shrink-0 items-center gap-1.5 rounded-xl px-2.5 py-2.5 text-xs font-medium shadow-sm transition hover:-translate-y-0.5 active:scale-95 min-[380px]:px-3 sm:gap-2 sm:px-4 sm:text-sm";
  return (
    <header className="home-banner relative isolate overflow-hidden rounded-[26px] bg-[#ebeaff] px-4 py-5 text-[#292856] shadow-card min-[380px]:px-5 sm:px-8 sm:py-7 dark:bg-[#232445] dark:text-white">
      <div className="banner-arches"><Arches /></div>
      <div className="banner-lake">
        <Landscape />
        <div className="absolute inset-0 bg-linear-to-r from-[#ebeaff] from-12% via-[#ebeaff]/85 via-35% sm:from-25% sm:via-45% to-transparent to-80% dark:from-[#232445] dark:via-[#232445]/85 dark:to-[#232445]/20" />
      </div>
      <div className="relative">
        <div className="banner-date flex items-center gap-2 text-xs font-medium text-[#57579a] sm:text-sm dark:text-indigo-200">
          <Icon size={17} />
          {day.slice(0, 4)}年{shortDate(day)}
          <span className="size-1 rounded-full bg-current opacity-40" />
          星期{weekday}
        </div>
        <h1 className="my-3 max-w-[90%] truncate text-[25px] font-semibold tracking-tight sm:mb-5 sm:text-[34px]">
          {greeting}，{name}
        </h1>
        <div className="flex flex-wrap gap-1.5 sm:gap-3">
          {daily && (
            <>
              <Link className={cn(action, "bg-[#5654cc] text-white hover:bg-[#4846b9]")} href={dayHref(day)}>
                <CalendarDays size={15} />
                今日计划
              </Link>
              <Link
                className={cn(action, "bg-white/90 text-[#454575] hover:bg-white")}
                href={journal + "?compose=1"}
              >
                <Feather size={15} />
                写瞬间
              </Link>
            </>
          )}
          {finance && (
            <Link className={cn(action, "bg-white/90 text-[#454575] hover:bg-white")} href="/m/finance#quick-entry">
              <PencilLine size={15} />
              记一笔
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

function Metric({
  href,
  title,
  icon: Icon,
  tint,
  value,
  sub,
  children,
}: {
  href: string;
  title: string;
  icon: LucideIcon;
  tint: string;
  value: ReactNode;
  sub: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        panel,
        "group flex items-center justify-between gap-1 p-2.5 transition hover:-translate-y-0.5 hover:border-primary/35 active:scale-[.98] min-[380px]:p-3 sm:p-5",
      )}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-1 text-[11px] font-medium text-muted min-[380px]:text-xs sm:gap-2 sm:text-sm">
          <span className={cn("hidden rounded-lg min-[360px]:inline-flex sm:p-1.5", tint)}>
            <Icon className="size-3.5 sm:size-4" />
          </span>
          {title}
        </div>
        <div className="my-1.5 text-[clamp(14px,4vw,24px)] font-semibold tracking-tight wrap-anywhere tabular-nums sm:text-2xl">
          {value}
        </div>
        <div className="text-[10px] text-muted wrap-anywhere sm:text-xs">{sub}</div>
      </div>
      <div className="hidden shrink-0 transition-transform group-hover:scale-105 xl:block">{children}</div>
    </Link>
  );
}

function Metrics({ summary, finance, day }: { summary?: Summary; finance?: Finance; day: string }) {
  const done = summary?.done.length ?? 0,
    pending = summary?.unfinished.length ?? 0;
  const photos = summary?.memos.flatMap((m) => m.images) ?? [];
  return (
    <div
      className={cn(
        "grid gap-1.5 min-[380px]:gap-2 sm:gap-4",
        summary && finance ? "grid-cols-3" : summary ? "grid-cols-2" : "grid-cols-1",
      )}
    >
      {summary && (
        <Metric
          href={dayHref(day)}
          title="今日任务"
          icon={ListChecks}
          tint="text-primary sm:bg-primary/10"
          value={
            <>
              {done}
              <span className="text-sm font-normal text-muted sm:text-lg"> / {done + pending}</span>
            </>
          }
          sub={pending ? pending + " 项待完成" : done ? "已全部完成" : "暂无计划"}
        >
          <svg width="68" height="68" viewBox="0 0 68 68" className="text-primary" aria-hidden="true">
            <circle cx="34" cy="34" r="27" fill="none" stroke="currentColor" strokeWidth="7" opacity=".12" />
            <circle
              cx="34"
              cy="34"
              r="27"
              pathLength="100"
              strokeDasharray={(100 * done) / (done + pending || 1) + " 100"}
              transform="rotate(-90 34 34)"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="7"
              fill="none"
            />
            <path
              d="m25 34 6 6 12-12"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </Metric>
      )}
      {finance && (
        <Metric
          href={ledgerHref(day)}
          title="今日支出"
          icon={Wallet}
          tint="text-orange-600 sm:bg-orange-400/15 dark:text-orange-300"
          value={amount(finance.expense)}
          sub={"收入 " + amount(finance.income)}
        >
          {!!finance.trend.length && (
            <div title="近七日支出" className="flex h-14 items-end gap-1">
              {finance.trend.map((n, i) => (
                <i
                  key={i}
                  className={cn("w-1.5 rounded-full", i === 6 ? "bg-orange-400" : "bg-orange-300/60")}
                  style={{ height: Math.max(7, (100 * n) / Math.max(...finance.trend, 1)) + "%" }}
                />
              ))}
            </div>
          )}
        </Metric>
      )}
      {summary && (
        <Metric
          href={journal}
          title="今日瞬间"
          icon={Feather}
          tint="text-teal-600 sm:bg-teal-500/10 dark:text-teal-300"
          value={
            <>
              {summary.memos.length}
              <span className="text-xs font-normal text-muted sm:text-sm"> 条</span>
            </>
          }
          sub={photos.length + " 张照片"}
        >
          <div className="relative mr-2 grid size-14 rotate-6 place-items-center rounded-xl border-[3px] border-surface bg-teal-100 text-teal-600 shadow-md ring-1 ring-border before:absolute before:-inset-0.5 before:-z-10 before:-translate-x-2 before:-rotate-[18deg] before:rounded-xl before:bg-teal-500/20">
            <div className="absolute inset-0 grid place-items-center overflow-hidden rounded-lg bg-teal-100">
              {photos.length ? (
                <Image
                  src={imageURL(photos.at(-1)!.id, "thumb")}
                  fill
                  unoptimized
                  alt=""
                  className="object-cover"
                />
              ) : (
                <Images size={24} />
              )}
            </div>
          </div>
        </Metric>
      )}
    </div>
  );
}

function Recap({ summary, finance, day }: { summary: Summary; finance?: Finance; day: string }) {
  const { date, done, memos } = summary;
  const events = [
    ...done.map((t) => ({
      id: "task" + t.id,
      time:
        t.scheduledStart !== null
          ? formatMinutes(t.scheduledStart)
          : t.doneAt && toDateString(t.doneAt) === date
          ? formatMinutes(t.doneAt.getHours() * 60 + t.doneAt.getMinutes())
          : "",
      icon: CircleCheck,
      tint: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
      body: (
        <Link className="hover:text-primary" href={dayHref(date)}>
          {t.title}{t.remark && " · " + t.remark}
          {t.slots.length > 1 && <span className="ml-2 text-xs text-muted">{t.slots.length} 段 · {t.slots.reduce((sum, s) => sum + s.durationMin, 0)} 分</span>}
        </Link>
      ),
    })),
    ...memos.map((m) => ({
      id: "memo" + m.id,
      time: formatMinutes(m.minute),
      icon: Feather,
      tint: "bg-primary/10 text-primary",
      body: (
        <>
          <Link
            href={`${journal}?moment=${m.id}`}
            className="block hover:text-primary"
          >
            {m.categories.length > 0 && (
              <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                <MemoBadges memo={{ categories: m.categories, moods: m.moods }} />
              </div>
            )}
            {m.title && <strong className="mb-1 block wrap-anywhere">{m.title}</strong>}
            {m.content ? <MemoMarkdown content={m.content} mentions={m.mentions} passive /> : m.images.length + " 张照片"}
          </Link>
          <MemoGallery images={m.images} compact />
        </>
      ),
    })),
    ...(finance?.items ?? []).map((e) => ({
      id: "bill" + e.id,
      time: e.time,
      icon: ReceiptText,
      tint: "bg-orange-400/15 text-orange-600 dark:text-orange-300",
      body: (
        <Link
          className="flex flex-wrap items-baseline justify-between gap-2 hover:text-primary"
          href={ledgerHref(date)}
        >
          <span>{e.note || e.category || "收支"}</span>
          <span
            className={cn(
              "shrink-0 font-medium tabular-nums",
              e.kind === "income" ? "text-emerald-600 dark:text-emerald-400" : "text-muted",
            )}
          >
            {e.kind === "income" ? "+" : "−"}
            {amount(e.amount)}
          </span>
        </Link>
      ),
    })),
  ].sort((a, b) => (a.time || "24:00").localeCompare(b.time || "24:00"));
  const url = (offset: number) => (addDays(date, offset) === day ? "/" : "/?date=" + addDays(date, offset));
  return (
    <section className={cn(panel, "p-4 sm:p-6")}>
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h2 className={heading}>
          <History className="text-primary" size={19} />
          每日回顾
        </h2>
        <div className="flex items-center">
          {day !== date && (
            <Link className="mr-1 rounded-lg bg-primary/10 p-1.5 text-xs text-primary" href="/" scroll={false}>
              今天
            </Link>
          )}
          {date > "1900-01-01" && (
            <Link scroll={false} href={url(-1)} className={step} aria-label="回顾前一天">
              <ChevronLeft size={17} />
            </Link>
          )}
          <ReviewDate
            date={date}
            today={day}
            label={
              day === date
                ? "今天"
                : (day.slice(0, 4) === date.slice(0, 4) ? "" : date.slice(0, 4) + "年") + shortDate(date)
            }
          />
          {day === date ? (
            <span className={cn(step, "opacity-30")}>
              <ChevronRight size={17} />
            </span>
          ) : (
            <Link scroll={false} href={url(1)} className={step} aria-label="回顾后一天">
              <ChevronRight size={17} />
            </Link>
          )}
        </div>
      </div>
      <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
        <span>完成 {done.length} 项</span>
        <span>{memos.length} 条瞬间</span>
        {finance && (
          <>
            <span>支出 {amount(finance.expense)}</span>
            <span>收入 {amount(finance.income)}</span>
          </>
        )}
      </p>
      <div key={date} className="mt-5">
        {events.length ? (
          <ReviewList>
            {events.map(({ id, time, icon: Icon, tint, body }) => (
              <li
                key={id}
                className="group grid grid-cols-[38px_30px_minmax(0,1fr)] gap-2 sm:grid-cols-[46px_32px_minmax(0,1fr)] sm:gap-3"
              >
                <time className="pt-2 text-xs text-muted tabular-nums">{time || "全天"}</time>
                <div className="relative flex justify-center after:absolute after:top-9 after:bottom-1 after:left-1/2 after:border-l after:border-border group-last:after:hidden">
                  <span className={cn("grid size-[30px] place-items-center rounded-full", tint)}>
                    <Icon size={15} />
                  </span>
                </div>
                <div className="min-w-0 pt-1 pb-5 text-sm leading-[22px] wrap-anywhere group-last:pb-1">
                  {body}
                </div>
              </li>
            ))}
          </ReviewList>
        ) : (
          <div className="flex flex-col items-center justify-center gap-3 py-7 text-sm text-muted">
            <span className="grid size-12 place-items-center rounded-full bg-primary/10 text-primary">
              <History size={22} />
            </span>
            这一天还没有完成的任务、瞬间或收支
            <Link className="text-primary" href={dayHref(date)}>
              查看当日计划 →
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}

type Recent = ReturnType<typeof recentSevenDays>;

function Agenda({ uid, day, summary, recent }: { uid: number; day: string; summary: Summary; recent?: Recent }) {
  const week = weekDates(day),
    tasks = calendarRange(uid, week[0], week[6]);
  const feelings = recent && agendaMoods(recent);
  const pending = summary.unfinished
    .map(t => ({ ...t, scheduledStart: t.slots.find(s => !s.done)?.scheduledStart ?? t.scheduledStart }))
    .sort((a, b) => (a.scheduledStart ?? 1440) - (b.scheduledStart ?? 1440));
  return (
    <section className={cn(panel, "p-4 sm:p-5")}>
      <div className="flex items-center justify-between">
        <h2 className={heading}>
          <Clock3 className="text-primary" size={18} />
          今日安排
        </h2>
        <Link className={smallLink} href={"/m/daily/week/" + day}>
          周视图
          <ArrowUpRight size={14} />
        </Link>
      </div>
      <div className="mt-4 grid grid-cols-7 gap-1">
        {week.map((d, i) => (
          <Link
            key={d}
            href={dayHref(d)}
            className={cn(
              "flex flex-col items-center gap-1 rounded-xl py-2 transition active:scale-95",
              d === day ? "bg-primary text-white shadow-md shadow-primary/20" : "text-muted hover:bg-surface-2",
            )}
          >
            <span className="text-[11px]">{weekdays[i]}</span>
            <span className={cn("text-sm font-semibold", d !== day && "text-foreground")}>
              {Number(d.slice(8))}
            </span>
            <span className={cn("size-1 rounded-full", tasks[d] && (d === day ? "bg-white" : "bg-primary"))} />
          </Link>
        ))}
      </div>
      {!!feelings?.series.length && (
        <div className="mt-1" aria-label="本周心情" role="group">
          <Feelings key={week[0]} agenda {...feelings}/>
        </div>
      )}
      <div className="mt-4 border-t border-border/80 pt-3">
        {pending.length ? (
          pending.slice(0, 4).map((t) => (
            <div key={t.id} className="flex items-center gap-1">
              <Complete id={t.id} title={t.title} date={day} carried={!!t.plannedDate && t.plannedDate < day} />
              <Link
                href={dayHref(day)}
                className="flex min-w-0 flex-1 items-center justify-between gap-2 py-2 text-sm hover:text-primary"
              >
                <span className="truncate">{t.title}{t.remark && " · " + t.remark}</span>
                <span className="shrink-0 text-xs text-muted tabular-nums">
                  {t.plannedDate !== day || t.scheduledStart === null
                    ? "待安排"
                    : <>{t.slots.length > 1 && `${t.slots.filter(s => s.done).length}/${t.slots.length} 段 · `}{formatMinutes(t.scheduledStart)}</>}
                </span>
              </Link>
            </div>
          ))
        ) : (
          <p className="py-4 text-center text-sm text-muted">
            {summary.done.length ? "今天的任务已全部完成" : "今天还没有安排任务"}
          </p>
        )}
      </div>
      <Link
        className="mt-2 flex items-center justify-center gap-1 rounded-xl bg-primary/[.065] py-2.5 text-sm font-medium text-primary transition hover:bg-primary/10"
        href={dayHref(day)}
      >
        {pending.length > 4 ? "查看全部 " + pending.length + " 项待办" : "打开今日日程"}
        <ChevronRight size={14} />
      </Link>
    </section>
  );
}

function RecentPhotos({ uid }: { uid: number }) {
  const photos = listPhotos(uid, 6);
  return (
    <Link href={wall} className={cn(panel, "group @container block p-4 transition hover:border-primary/35 sm:p-5")}>
      <div className="flex items-center justify-between">
        <h2 className={heading}>
          <Images size={18} className="text-teal-600 dark:text-teal-400" />
          照片墙
        </h2>
        <span className={smallLink}>
          查看全部
          <ArrowUpRight size={14} />
        </span>
      </div>
      {photos.length ? (
        <div className="mt-4 grid grid-cols-3 gap-1.5 @min-[420px]:grid-cols-6">
          {photos.map((p) => (
            <div key={p.id} className="aspect-square overflow-hidden rounded-xl bg-surface-2">
              <Image
                unoptimized
                width={200}
                height={200}
                className="size-full object-cover transition duration-300 group-hover:scale-105"
                src={imageURL(p.id, "thumb")}
                alt={p.name}
              />
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-4 rounded-xl bg-surface-2 px-3 py-6 text-center text-sm text-muted">
          发布带图的瞬间后，照片会出现在这里
        </p>
      )}
    </Link>
  );
}

function ShelfItem({ item }: { item: Item }) {
  const { kind, title, progress, total } = item;
  return (
    <Link
      href={"/m/library?item=" + encodeURIComponent(item.id)}
      className="group flex min-w-0 items-center gap-3 rounded-2xl bg-surface-2/65 p-2.5 transition-colors hover:bg-primary/10 focus-visible:outline-primary"
    >
      <Poster
        kind={kind}
        title={title}
        src={url(item)}
        className="w-14 rounded-lg motion-safe:transition-transform motion-safe:group-hover:-translate-y-0.5"
      />
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted">
          {kinds[kind]}{item.year && ` · ${item.year}`}
        </p>
        <p className="my-1 truncate text-sm font-semibold group-hover:text-primary" title={title}>{title}</p>
        <p className="text-xs tabular-nums text-muted">
          {kind === "movie" && !item.runtime ? "在看" : progressLabel(item)}
        </p>
        {total !== null && (
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-foreground/10" aria-hidden>
            <div
              className={cn("h-full rounded-full", kind === "tv" ? "bg-teal-500" : "bg-amber-500")}
              style={{ width: (progress / total) * 100 + "%" }}
            />
          </div>
        )}
      </div>
    </Link>
  );
}

function HomeLibrary({ uid }: { uid: number }) {
  const active = activePreview(uid);
  return (
    <section className={cn(panel, "@container p-4 sm:p-5")} aria-label="Library">
      <div className="flex items-center justify-between">
        <h2 className={heading}>
          <Library size={18} className="text-primary" />
          在看、在读
        </h2>
        <Link href="/m/library" className={smallLink}>
          Library
          <ArrowUpRight size={14} />
        </Link>
      </div>
      {active.length ? (
        <div className="mt-4 grid gap-3 @2xl:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))]">
          {active.map((item) => <ShelfItem key={item.id} item={item} />)}
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted">在 Library 将作品标为「在看」或「在读」，就能在这里查看进度。</p>
      )}
    </section>
  );
}

function RecentWeek({ recent, day }: { recent: Recent; day: string }) {
  const { daily, groups, minutes } = recent;
  const habits = groups.filter(group => group.id !== null);
  const start = daily[0].date;
  const label = (date: string) => date.slice(5).replace("-", "/");
  const card = cn(panel, "flex flex-col p-4 sm:p-5");
  const header = "mb-4 flex items-center justify-between gap-2";
  const meta = "text-xs tabular-nums text-muted";
  return (
    <section aria-labelledby="recent-week" className="@container space-y-3 pt-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-3">
          <h2 id="recent-week" className="module-title text-base! font-semibold tracking-tight sm:text-lg!">最近七天</h2>
          <span className={meta}><time dateTime={start}>{label(start)}</time> – <time dateTime={day}>{label(day)}</time></span>
        </div>
        <Link className={smallLink} href="/m/review?period=week">周回顾 <ArrowUpRight size={14}/></Link>
      </div>
      <div className="grid min-w-0 gap-4 sm:gap-5 @min-[680px]:grid-cols-[1.2fr_1fr]">
        <section className={card}>
          <div className={header}>
            <h3 className={heading}><ChartNoAxesGantt size={18} className="text-primary"/>时间全景</h3>
            <span className={meta}>{duration(minutes)}</span>
          </div>
          <Hours stretch groups={groups} days={daily.map(({date, slots, minutes}) => ({date, slots, minutes}))}/>
        </section>
        <section className={card}>
          <div className={header}>
            <h3 className={heading}><Repeat2 size={18} className="text-primary"/>坚持的事</h3>
            <span className={meta}>{habits.length} 项</span>
          </div>
          {habits.length ? <HabitGrid daily={daily} groups={habits}/> :
            <p className="py-4 text-center text-sm text-muted">最近七天还没有安排常用任务</p>}
        </section>
      </div>
    </section>
  );
}

async function Dashboard({ searchParams }: PageProps<"/">) {
  const user = await requireUser();
  const raw = (await searchParams).date,
    day = today();
  const date = isDateString(raw) && raw >= "1900-01-01" && raw <= day ? raw : day;
  const daily = !!getModule("daily"),
    finance = !!getModule("finance");
  const current = daily ? getDayActivity(user.id, day) : undefined;
  const recent = daily && getModule("review") ? recentSevenDays(user.id, day) : undefined;
  const flows = finance ? financialRecap(user.id, day) : undefined;
  const extra = modules
    .flatMap((m) => [
      { ...m, href: "/m/" + m.id },
      ...(m.entries ?? []).map((e) => ({ ...e, href: "/m/" + m.id + "/" + e.path })),
    ])
    .filter((m) => !["/m/daily", journal, "/m/finance", "/m/library"].includes(m.href));
  return (
    <div className="home-dashboard mx-auto max-w-[1200px] space-y-4 sm:space-y-5">
      <RefreshHome />
      <Banner day={day} name={user.username} daily={daily} finance={finance} />
      <Metrics day={day} summary={current} finance={flows} />
      {current && (
        <div className="grid items-start gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(290px,1fr)]">
          <Recap
            summary={date === day ? current : getDayActivity(user.id, date)}
            finance={date === day || !finance ? flows : financialRecap(user.id, date)}
            day={day}
          />
          <Agenda day={day} uid={user.id} summary={current} recent={recent} />
        </div>
      )}
      {recent && <RecentWeek key={day} recent={recent} day={day} />}
      {(daily || getModule("library")) && (
        <div className={cn("grid items-start gap-4 sm:gap-5", daily && getModule("library") && "md:grid-cols-[1.2fr_1fr]")}>
          {daily && <RecentPhotos uid={user.id}/>}
          {getModule("library") && <HomeLibrary uid={user.id}/>}
        </div>
      )}
      {extra.length > 0 && <div className="grid gap-4 sm:grid-cols-2 sm:gap-5">
      {extra.map((m) => (
        <Link
          key={m.href}
          href={m.href}
          className={cn(panel, "flex items-center gap-3 p-4 hover:text-primary")}
        >
          <m.icon size={18} />
          {m.name}
        </Link>
      ))}
      </div>}
      {!modules.length && <p className="text-muted">还没有启用任何模块</p>}
    </div>
  );
}

export default function HomePage(props: PageProps<"/">) {
  return (
    <Suspense fallback={<div role="status" className="h-44 animate-pulse rounded-3xl bg-primary/10" />}>
      <Dashboard {...props} />
    </Suspense>
  );
}
