"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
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
import { DAY_MINUTES, addDays, formatMinutes, shortDate, weekdays, monthOf } from "../date";
import { arrange, blocks, type WeekTask } from "../week-layout";
import { EditTaskButton, TaskEditor } from "./task-editor";
import { callApi } from "./api";
import { MemoMarkdown } from "./memo-markdown";
import { TaskTitle } from "./task-title";
import type { MemoEntry } from "../data";
import { MemoMarkers } from "./memo-marker";
import { MemoBadges } from "./memo-badges";
import { MemoGallery } from "./memo-gallery";
import { MEMO_GRADIENT } from "./memo-editor";
import { QuickAdd } from "./quick-add";

type Day = { day: string; tasks: WeekTask[]; memos: MemoEntry[] };
const week = (date: string) => "/m/daily/week/" + date;
const daily = (date: string) => "/m/daily/day/" + date + "/week";
const control =
  "grid size-9 place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-foreground transition active:scale-95";
const hours = DAY_MINUTES / 60;
const endTime = (end: number) => (end >= DAY_MINUTES ? "24:00" : formatMinutes(end));


export function WeekCalendar({ date, today, days }: { date: string; today: string; days: Day[] }) {
  const router = useRouter();
  const [agenda, setAgenda] = useState(false);
  const first = days[0].day,
    last = days[6].day;
  const current = first <= today && today <= last;
  const all = days.flatMap((d) => d.tasks).filter(t => agenda || t.scheduledStart !== null || t.slots?.length);
  const complete = all.filter((t) => t.status === "done").length;
  const moments = days.flatMap((d) => d.memos);
  // 可用高度由导航和工具栏共同决定，任务与刻度始终共用同一比例。
  const grid = useRef<HTMLDivElement>(null);
  const [gridHeight, setGridHeight] = useState(480);
  useLayoutEffect(() => {
    const el = grid.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setGridHeight(entry.contentRect.height));
    observer.observe(el);
    return () => observer.disconnect();
  }, [agenda]);
  const hourHeight = gridHeight / hours;
  const markerGap = 10 * 60 / hourHeight; // 标记中心上下各 10px，换算成分钟。
  const tickStep = hourHeight >= 16 ? 1 : hourHeight >= 8 ? 2 : 3;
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
  async function toggle(task: WeekTask, date: string) {
    if (pending !== undefined) return;
    setPending(task.id);
    try {
      if (task.slotId) await callApi("/slots", "POST", { action: "toggle", taskId: task.id, slotId: task.slotId, date });
      else await callApi("/tasks/" + task.id, "PATCH", { status: task.status === "done" ? "todo" : "done" });
      router.refresh();
    } catch {
      /* callApi 已提示错误 */
    } finally {
      setPending(undefined);
    }
  }
  const row = "grid grid-cols-[34px_repeat(7,minmax(0,1fr))] sm:grid-cols-[48px_repeat(7,minmax(0,1fr))]";
  return (
    <TaskEditor>
    <div className={cn("mx-auto", agenda ? "max-w-[1520px] space-y-4" : "week-overview max-w-[1760px] flex h-full flex-col gap-2 [&>*]:shrink-0")}>
      <div className="module-toolbar week-toolbar flex flex-wrap items-center justify-between gap-2">
        <h1 className="module-title text-lg font-semibold tracking-tight sm:text-2xl">{range}</h1>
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
      <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
        <div className="flex items-center gap-3">
          <span className="text-muted">
            已完成 <b className="text-foreground">{complete}</b> / {all.length} 项
          </span>
          <div className="hidden h-1.5 w-20 sm:block overflow-hidden rounded-full bg-primary/10 sm:w-32">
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
          className="flex shrink-0 items-center gap-1 rounded-xl px-1 py-1.5 text-muted transition hover:bg-surface-2 sm:gap-2 sm:px-3"
          onClick={() => setAgenda(!agenda)}
        >
          {agenda ? <Columns3 size={16} /> : <List size={16} />}
          {agenda ? "时刻表" : "列表"}
        </button>
      </div>
      <div
        className={cn("ui-card rounded-[22px] border border-border/80 bg-surface shadow-card", !agenda && "hidden")}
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
            {blocks(tasks).sort((a,b) => (a.scheduledStart ?? 1440) - (b.scheduledStart ?? 1440)).map((t) => (
              <div className="flex items-center gap-2" key={t.slotId ? "s" + t.slotId : t.id}>
                <button
                  type="button"
                  aria-label={(t.status === "done" ? "取消完成" : "完成") + t.title}
                  disabled={pending !== undefined}
                  className="grid size-9 shrink-0 place-items-center -ml-2"
                  onClick={() => void toggle(t, day)}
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
        <div className="ui-card flex min-h-0 flex-1 flex-col rounded-[22px] border border-border bg-surface pb-2 shadow-card">
          <div
            className={cn(
              row,
              "sticky top-0 z-10 rounded-t-[22px] border-b border-border bg-surface/95 backdrop-blur-md",
            )}
          >
            <div className="grid place-items-center text-muted">
              <Clock3 size={16} />
            </div>
            {days.map(({ day }, i) => (
              <Link
                key={day}
                href={daily(day)}
                aria-current={today === day ? "date" : undefined}
                className={cn(
                  "flex flex-col items-center justify-center gap-0.5 py-1 transition-colors hover:bg-primary/5 sm:flex-row sm:gap-2 sm:py-2",
                  today === day && "bg-primary/5",
                )}
              >
                <span className={cn("text-[11px] sm:text-xs", today === day || i >= 5 ? "text-primary" : "text-muted")}>
                  周{weekdays[i]}
                </span>
                <span className={cn(
                  "grid size-6 place-items-center rounded-full text-sm font-semibold tabular-nums sm:size-7 sm:text-base",
                  today === day && "bg-primary text-primary-foreground",
                )}>
                  {Number(day.slice(8))}
                </span>
              </Link>
            ))}
          </div>
          <div ref={grid} className={cn(row, "mt-3 min-h-48 flex-1")} aria-label="本周时间轴">
            <div className="relative text-center text-[10px] text-muted tabular-nums sm:text-[11px]">
              {Array.from({ length: hours / tickStep + 1 }, (_, i) => (
                <span key={i} style={{ top: (100 * i * tickStep) / hours + "%" }}
                  className="absolute inset-x-0 -translate-y-1/2">
                  {endTime(i * tickStep * 60)}
                </span>
              ))}
            </div>
            {days.map(({ day, tasks, memos }, dayIndex) => (
              <div
                key={day}
                className={cn("relative border-l border-border/55", day === today && "bg-primary/[.04]")}
              >
                <Link
                  href={daily(day)}
                  aria-label={"打开" + day + "的时刻表"}
                  className="absolute inset-0 transition hover:bg-primary/[.03]"
                  style={{
                    backgroundImage:
                      "linear-gradient(to bottom, transparent calc(100% - 1px), color-mix(in srgb, var(--border) 55%, transparent) 0)",
                    backgroundSize: "100% " + 100 / hours + "%",
                  }}
                />
                {memos.length > 0 && (
                  <MemoMarkers memos={memos} pxPerMin={hourHeight / 60} weekStart={0} />
                )}
                <div className="pointer-events-none absolute inset-0">
                  {arrange(tasks).map(({ task, start: at, end: until, lane, columns }) => {
                    const pixels = (until - at) * hourHeight / 60;
                    // 只为碰到卡片的 Moments 圆点留白，其他时段可以用满整列。
                    const nearMemo = lane === 0 && memos.some(m =>
                      m.minute >= at - markerGap && m.minute <= until + markerGap);
                    const time = formatMinutes(at) + " – " + endTime(until);
                    return (
                      <div
                        key={task.slotId ? "s" + task.slotId : task.id}
                        style={{
                          top: (at * 100) / DAY_MINUTES + "%",
                          height: ((until - at) * 100) / DAY_MINUTES + "%",
                          left: (100 * lane) / columns + "%",
                          width: 100 / columns + "%",
                          paddingLeft: nearMemo ? `min(19px, ${40 / columns}%)` : undefined,
                        }}
                        className="group/slot pointer-events-auto absolute min-h-[2px] px-px pb-px sm:px-0.5 hover:z-[6] focus-within:z-[6]"
                      >
                        <Link href={daily(day)} aria-label={time + " " + task.title + "，查看当天"} className="absolute inset-0" />
                        <div aria-hidden="true" className={cn(
                          "pointer-events-none absolute hidden w-max max-w-52 rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-pop group-hover/slot:block group-focus-within/slot:block",
                          dayIndex < 4 ? "left-0" : "right-0",
                          at < 180 ? "top-full mt-1" : "bottom-full mb-1",
                        )}>
                          <div className="font-medium wrap-anywhere">{task.title}{task.remark && " · " + task.remark}</div>
                          <div className="mt-0.5 text-muted tabular-nums">{time}</div>
                        </div>
                        <div
                          className={cn(
                            "flex h-full flex-col justify-center overflow-hidden rounded-[3px] border-l-2 text-[11px] leading-3 font-medium transition-colors sm:px-1.5",
                            pixels >= 20 && "text-xs leading-4",
                            pixels < 14 && "text-[10px] leading-[10px]",
                            task.status === "done"
                              ? "border-success/75 bg-success/12 text-[color:color-mix(in_srgb,var(--success)_55%,var(--foreground))] group-hover/slot:bg-success/20"
                              : "border-primary/80 bg-primary/12 text-[color:color-mix(in_srgb,var(--primary)_70%,var(--foreground))] group-hover/slot:bg-primary/20",
                          )}
                        >
                          {pixels >= 11 && <div className="hidden shrink-0 items-center truncate sm:flex">
                            {task.status === "done" ? "✓ " : ""}
                            <TaskTitle task={task} hideOccurrence />
                          </div>}
                          {pixels >= 36 && columns === 1 && (
                            <div className="mt-0.5 hidden shrink-0 truncate text-[10px] leading-3 font-normal tabular-nums opacity-75 sm:block">{time}</div>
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
        <div className="mb-1 flex flex-wrap gap-1"><MemoBadges memo={memo} /></div>
        {memo.title && <strong className="mb-1 block wrap-anywhere">{memo.title}</strong>}
        {memo.content && (
          <MemoMarkdown content={memo.content} mentions={memo.mentions}
            className={cn(expandable && !expanded && "max-h-16 overflow-hidden")} />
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
