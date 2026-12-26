"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  List,
  Columns3,
  Clock3,
  Feather,
  ChevronDown,
  ImageIcon,
} from "lucide-react";
import { cn } from "@/core/ui";
import { addDays, formatMinutes, shortDate, weekdays, monthOf } from "../date";
import { arrange, type WeekTask } from "../week-layout";
import { EditTaskButton, TaskEditor } from "./task-editor";
import { callApi } from "./api";
import { LinkedText, TaskTitle } from "./task-title";
import type { MemoEntry } from "../data";
import { MemoMarkers } from "./memo-marker";
import { MemoGallery } from "./memo-gallery";
import { MEMO_GRADIENT } from "./memo-editor";
import { QuickAdd } from "./quick-add";

type Day = { day: string; tasks: WeekTask[]; memos: MemoEntry[] };
const week = (date: string) => "/m/daily/week/" + date;
const daily = (date: string) => "/m/daily/day/" + date + "/week";
const control =
  "grid size-9 place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-foreground transition active:scale-95";
const endTime = (end: number) => (end >= 1440 ? "24:00" : formatMinutes(end));
const hourHeight = 68;

export function WeekCalendar({ date, today, days }: { date: string; today: string; days: Day[] }) {
  const router = useRouter();
  const [agenda, setAgenda] = useState(false);
  const first = days[0].day,
    last = days[6].day;
  const current = first <= today && today <= last;
  const all = days.flatMap((d) => d.tasks);
  const complete = all.filter((t) => t.status === "done").length;
  const times = all.flatMap((t) =>
    t.scheduledStart === null ? [] : [t.scheduledStart, t.scheduledStart + t.durationMin],
  );
  const moments = days.flatMap((d) => d.memos);
  // 给首尾标记留出空间，避免整点记录被吸顶日期栏遮挡。
  for (const m of moments) times.push(Math.max(0, m.minute - 10), m.minute + 10);
  const start = Math.floor(Math.min(480, ...times) / 60);
  const end = Math.min(24, Math.ceil(Math.max(1200, ...times) / 60));
  const range =
    first.slice(0, 4) +
    "年" +
    shortDate(first) +
    " – " +
    (first.slice(0, 4) === last.slice(0, 4) ? "" : last.slice(0, 4) + "年") +
    shortDate(last);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        document.querySelector(".pswp") ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        (e.target instanceof HTMLElement && e.target.closest("input,textarea,[contenteditable]"))
      )
        return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight")
        router.push(week(addDays(date, e.key === "ArrowLeft" ? -7 : 7)));
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [router, date]);
  const [pending, setPending] = useState<number>();
  async function toggle(task: WeekTask) {
    if (pending !== undefined) return;
    setPending(task.id);
    try {
      await callApi("/tasks/" + task.id, "PATCH", { status: task.status === "done" ? "todo" : "done" });
      router.refresh();
    } catch {
      /* callApi 已提示错误 */
    } finally {
      setPending(undefined);
    }
  }
  const row = "grid grid-cols-[54px_repeat(7,minmax(0,1fr))]";
  const hasUntimed = all.some((t) => t.scheduledStart === null);
  return (
    <TaskEditor>
    <div className="mx-auto max-w-[1520px] space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-semibold tracking-tight sm:text-2xl">{range}</h1>
        <div className="flex items-center gap-1 max-sm:w-full">
          <Link
            href={"/m/daily/month/" + monthOf(date)}
            className="mr-auto inline-flex items-center gap-1.5 rounded-xl bg-primary/10 px-3 py-2 text-sm font-medium text-primary hover:bg-primary/15 sm:mr-2"
          >
            <CalendarDays size={16} />
            月视图
          </Link>
          <Link aria-label="上一周" href={week(addDays(date, -7))} className={control}>
            <ChevronLeft size={19} />
          </Link>
          <Link
            href={week(today)}
            className={cn(
              "rounded-xl px-2 py-2 text-sm font-medium hover:bg-surface-2",
              current && "text-primary",
            )}
          >
            本周
          </Link>
          <Link aria-label="下一周" href={week(addDays(date, 7))} className={control}>
            <ChevronRight size={19} />
          </Link>
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 text-sm">
        <div className="flex items-center gap-3">
          <span className="text-muted">
            已完成 <b className="text-foreground">{complete}</b> / {all.length} 项
          </span>
          <div className="hidden h-1.5 w-20 min-[390px]:block overflow-hidden rounded-full bg-primary/10 sm:w-32">
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: (100 * complete) / (all.length || 1) + "%" }}
            />
          </div>
        </div>
        {moments.length > 0 && (
          <span className="mr-auto inline-flex items-center gap-1.5 text-xs font-medium text-primary">
            <span className={cn("size-2.5 rounded-full", MEMO_GRADIENT)} />
            {moments.length} 条 Moments
          </span>
        )}
        <button
          type="button"
          className="hidden items-center gap-2 rounded-xl px-3 py-2 text-muted transition hover:bg-surface-2 lg:flex"
          onClick={() => setAgenda(!agenda)}
        >
          {agenda ? <Columns3 size={16} /> : <List size={16} />}
          {agenda ? "时刻表" : "列表"}
        </button>
        <span className="hidden text-xs text-muted sm:block lg:hidden">周视图</span>
      </div>
      <div
        className={cn("rounded-[22px] border border-border/80 bg-surface shadow-card", !agenda && "lg:hidden")}
      >
        <nav
          aria-label="本周日期"
          className="sticky top-0 z-10 grid grid-cols-7 gap-1 rounded-t-[22px] border-b border-border bg-surface/95 p-2 backdrop-blur-md"
        >
          {days.map(({ day, tasks, memos }, i) => (
            <a
              key={day}
              href={"#agenda-" + day}
              className={cn(
                "flex flex-col items-center gap-1 rounded-2xl py-2 text-muted transition hover:bg-primary/10",
                day === today && "bg-primary text-white hover:bg-primary",
              )}
            >
              <span className="text-xs">{weekdays[i]}</span>
              <b className={cn("text-base", day !== today && "text-foreground")}>{Number(day.slice(8))}</b>
              <span
                className={cn(
                  "size-1 rounded-full",
                  (tasks.length > 0 || memos.length > 0) && (day === today ? "bg-white" : "bg-primary"),
                )}
              />
            </a>
          ))}
        </nav>
        {days.map(({ day, tasks, memos }, i) => (
          <section
            key={day}
            id={"agenda-" + day}
            className="scroll-mt-24 border-b border-border/80 px-4 py-4 last:border-0 sm:px-6"
          >
            <div className="mb-2 flex items-center justify-between">
              <Link
                href={daily(day)}
                className={cn(
                  "flex items-center gap-1.5 font-semibold hover:text-primary",
                  day === today && "text-primary",
                )}
              >
                {day === today ? "今天 · " : ""}
                {shortDate(day)} 周{weekdays[i]}
                <ArrowUpRight size={15} />
              </Link>
              <span className="text-xs text-muted">{tasks.length} 项{memos.length > 0 && ` · ${memos.length} 条 Moments`}</span>
            </div>
            {tasks.map((t) => (
              <div className="flex items-center gap-2" key={t.id}>
                <button
                  type="button"
                  aria-label={(t.status === "done" ? "取消完成" : "完成") + t.title}
                  disabled={pending !== undefined}
                  className="grid size-9 shrink-0 place-items-center -ml-2"
                  onClick={() => void toggle(t)}
                >
                  <span
                    className={cn(
                      "grid size-[18px] place-items-center rounded-md border",
                      t.status === "done" ? "border-success bg-success text-white" : "border-muted/50",
                    )}
                  >
                    {t.status === "done" && <Check size={14} />}
                  </span>
                </button>
                <div
                  className={cn(
                    "relative flex min-w-0 flex-1 items-center gap-2 py-2 text-sm",
                    t.status === "done" && "text-muted line-through",
                  )}
                >
                  <Link href={daily(day)} aria-label={t.title + "，查看当天"} className="absolute inset-0" />
                  <span className="flex-1 wrap-anywhere"><TaskTitle task={t} /></span>
                  <span className="shrink-0 text-xs text-muted tabular-nums">
                    {t.scheduledStart === null
                      ? "待安排"
                      : formatMinutes(t.scheduledStart) + " – " + endTime(t.scheduledStart + t.durationMin)}
                  </span>
                </div>
                <EditTaskButton task={t} className="size-9" />
              </div>
            ))}
            <QuickAdd
              className="mt-1 [&_button.group]:bg-transparent [&_button.group]:py-1 [&_button.group]:pl-0 [&_button.group]:text-primary [&_button.group]:shadow-none [&_button.group>span]:bg-primary/10"
              label="添加任务"
              onAdd={async (title, mentions) => {
                await callApi("/tasks", "POST", { title, mentions, plannedDate: day });
                router.refresh();
              }}
            />
            {memos.length > 0 && (
              <div className="mt-3 rounded-2xl bg-primary/[.045] px-3 py-2">
                <h3 className="flex items-center gap-1.5 py-1 text-xs font-medium text-primary">
                  <Feather size={14} /> Moments
                </h3>
                <ul className="divide-y divide-primary/10">
                  {memos.map((memo) => <WeekMoment key={memo.id} memo={memo} />)}
                </ul>
              </div>
            )}
          </section>
        ))}
      </div>
      {!agenda && (
        <div className="hidden rounded-[22px] border border-border bg-surface shadow-card lg:block">
          <div
            className={cn(
              row,
              "sticky top-0 z-10 rounded-t-[22px] border-b border-border bg-surface/95 backdrop-blur-md",
            )}
          >
            <div className="grid place-items-center text-muted">
              <Clock3 size={16} />
            </div>
            {days.map(({ day, tasks, memos }, i) => (
              <Link
                key={day}
                href={daily(day)}
                className="flex flex-col items-center gap-1 border-l border-border/70 py-3 transition hover:bg-primary/5"
              >
                <span className={cn("text-xs", i >= 5 ? "text-primary" : "text-muted")}>
                  周{weekdays[i]} · {tasks.length} 项
                  {memos.length > 0 && <span className="ml-1 inline-flex items-center gap-0.5 text-primary"><Feather size={11} />{memos.length}</span>}
                </span>
                <span
                  className={cn(
                    "grid size-9 place-items-center rounded-xl text-lg font-semibold",
                    today === day && "bg-primary text-white",
                  )}
                >
                  {Number(day.slice(8))}
                </span>
              </Link>
            ))}
          </div>
          {hasUntimed && (
            <div className={cn(row, "border-b border-border")}>
              <span className="py-3 text-center text-xs text-muted">待安排</span>
              {days.map(({ day, tasks }) => (
                <div key={day} className="space-y-1 border-l border-border p-1">
                  {tasks
                    .filter((t) => t.scheduledStart === null)
                    .map((t) => (
                      <div
                        key={t.id}
                        title={t.title}
                        className={cn(
                          "relative block truncate rounded-lg px-2 py-1.5 text-xs hover:brightness-95",
                          t.status === "done"
                            ? "bg-success/10 text-success line-through"
                            : "bg-amber-400/15 text-amber-700 dark:text-amber-300",
                        )}
                      >
                        <Link href={daily(day)} aria-label={t.title + "，查看当天"} className="absolute inset-0" />
                        <TaskTitle task={t} />
                      </div>
                    ))}
                </div>
              ))}
            </div>
          )}
          <div className={row}>
            <div>
              {Array.from({ length: end - start }, (_, i) => (
                <div
                  key={i}
                  style={{ height: hourHeight }}
                  className="pt-1 text-center text-[11px] text-muted tabular-nums"
                >
                  {formatMinutes((start + i) * 60)}
                </div>
              ))}
            </div>
            {days.map(({ day, tasks, memos }) => (
              <div
                key={day}
                className={cn("relative border-l border-border/80", day === today && "bg-primary/[.035]")}
              >
                <Link
                  href={daily(day)}
                  aria-label={"打开" + day + "的时刻表"}
                  className="absolute inset-0 transition hover:bg-primary/[.03]"
                  style={{
                    backgroundImage:
                      "linear-gradient(to bottom,transparent 49%,var(--border) 50%,transparent 51%,transparent calc(100% - 1px),var(--border) 0)",
                    backgroundSize: "100% " + hourHeight + "px",
                  }}
                />
                {memos.length > 0 && (
                  <MemoMarkers memos={memos} pxPerMin={hourHeight / 60} weekStart={start * 60} />
                )}
                <div className={cn("pointer-events-none absolute inset-0", memos.length > 0 && "left-5")}>
                  {arrange(tasks).map(({ task, start: at, end: until, lane, columns }) => {
                    const time = formatMinutes(at) + " – " + endTime(until);
                    return (
                      <div
                        key={task.id}
                        title={time + " · " + task.title}
                        style={{
                          top: (at / 60 - start) * hourHeight,
                          height: ((until - at) * hourHeight) / 60,
                          left: (100 * lane) / columns + "%",
                          width: 100 / columns + "%",
                        }}
                        className="pointer-events-auto absolute px-0.5 pb-px transition hover:brightness-95"
                      >
                        <Link href={daily(day)} aria-label={task.title + "，查看当天"} className="absolute inset-0" />
                        <div
                          className={cn(
                            "h-full overflow-hidden rounded-md border-l-[3px] px-1.5 text-xs font-medium",
                            until - at >= 30 && "pt-1",
                            task.status === "done"
                              ? "border-emerald-500 bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
                              : "border-primary bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200",
                          )}
                        >
                          <div className="flex items-center truncate">
                            {task.status === "done" ? "✓ " : ""}
                            <TaskTitle task={task} />
                          </div>
                          {until - at >= 40 && (
                            <div className="mt-1 truncate text-[11px] font-normal opacity-75">{time}</div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
    </TaskEditor>
  );
}

function WeekMoment({ memo }: { memo: MemoEntry }) {
  const [expanded, setExpanded] = useState(false);
  const expandable = memo.images.length > 0 || memo.content.length > 90 || memo.content.includes("\n");
  return (
    <li className="flex items-start gap-3 py-2 text-sm">
      <time className="mt-0.5 text-xs tabular-nums text-muted">{formatMinutes(memo.minute)}</time>
      <div className="min-w-0 flex-1">
        {memo.content && (
          <p className={cn("wrap-anywhere whitespace-pre-wrap", expandable && !expanded && "line-clamp-3")}>
            <LinkedText text={memo.content} mentions={memo.mentions} />
          </p>
        )}
        {expandable && (
          <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}
            className="inline-flex items-center gap-1 py-1 text-xs text-primary">
            {expanded ? "收起" : memo.images.length ? <><ImageIcon size={13} />查看 {memo.images.length} 张图片</> : "展开全文"}
            <ChevronDown size={13} className={cn("transition-transform", expanded && "rotate-180")} />
          </button>
        )}
        {expanded && <MemoGallery images={memo.images} compact />}
      </div>
    </li>
  );
}
