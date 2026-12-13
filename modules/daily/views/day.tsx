// 某一天：左边 2/3 是任务方块（待安排 / 已安排 / 已完成）；右边 1/3 是时刻表（随手记显示成时间轴上的小圆点）
// 右下角是随手记按钮（快捷键 M）
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { ViewTransition } from "react";
import { BackToCalendar } from "../client/back-to-calendar";
import { DayBoard } from "../client/day-board";
import { MemoDock } from "../client/memo-dock";
import { TimerPanel } from "../client/timer";
import { getActiveTimer, listDayTasks, listMemosOfDay, timeSpentByTask } from "../data";
import { addDays, formatDateLabel, today } from "../date";

export function DayView({ userId, date }: { userId: number; date: string }) {
  const isToday = date === today();
  const spent = timeSpentByTask(userId, date);
  const tasks = listDayTasks(userId, date).map((t) => ({ ...t, spentMs: spent.get(t.id) ?? 0 }));
  const timer = getActiveTimer(userId);
  const memos = listMemosOfDay(userId, date);

  const navBtn = "flex size-9 items-center justify-center rounded-xl text-muted transition hover:bg-surface-2 hover:text-foreground";

  return (
    <>
    <ViewTransition
      key={date}
      enter={{ "nav-forward": "rise-in", "day-next": "slide-from-right", "day-prev": "slide-from-left", default: "none" }}
      exit={{ "nav-back": "fade-out", "day-next": "slide-to-left", "day-prev": "slide-to-right", default: "none" }}
      default="none"
    >
    <div className="space-y-6">
      {/* 日期栏：和日历里被点击的方块是同一个“元素”，进出时互相变形 */}
      <ViewTransition name={`day-${date}`} share="morph" default="none">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-border/70 bg-surface px-3 py-2.5 shadow-card">
        <BackToCalendar date={date} />
        <Link href={`/m/daily/day/${addDays(date, -1)}`} transitionTypes={["day-prev"]} className={navBtn} aria-label="前一天">
          <ChevronLeft className="size-5" />
        </Link>
        <h2 className="min-w-40 text-center text-xl font-semibold tracking-tight">{formatDateLabel(date)}</h2>
        <Link href={`/m/daily/day/${addDays(date, 1)}`} transitionTypes={["day-next"]} className={navBtn} aria-label="后一天">
          <ChevronRight className="size-5" />
        </Link>
        {!isToday && (
          <Link href={`/m/daily/day/${today()}`} className="ml-1 rounded-xl bg-primary/10 px-3 py-1.5 text-sm font-medium text-primary transition hover:bg-primary/15">
            回到今天
          </Link>
        )}
      </div>
      </ViewTransition>

      {timer && (
        <div className="rounded-2xl bg-gradient-to-r from-primary to-[color-mix(in_oklab,var(--primary),#ec4899_45%)] p-[1.5px] shadow-pop">
          <div className="rounded-[calc(1rem-1.5px)] bg-surface px-5 py-4">
            <TimerPanel timer={timer} />
          </div>
        </div>
      )}

      <DayBoard key={date} date={date} tasks={tasks} memos={memos} activeTaskId={timer?.taskId ?? null} />
    </div>
    </ViewTransition>
    {/* 放在过渡外面：切换日期时按钮不跟着页面滑动 */}
    <MemoDock key={`memo-${date}`} date={date} isToday={isToday} />
    </>
  );
}
