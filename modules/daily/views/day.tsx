// 某一天：左边 2/3 是任务方块、随手记、复盘；右边 1/3 是时刻表
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { Card } from "@/core/ui";
import { DayBoard } from "../client/day-board";
import { MemoComposer, MemoList } from "../client/memos";
import { ReflectionForm } from "../client/review";
import { TimerPanel } from "../client/timer";
import { getActiveTimer, getReflection, listDayTasks, listMemosOfDay, timeSpentByTask } from "../data";
import { addDays, formatDateLabel, monthOf, today } from "../date";

export function DayView({ userId, date }: { userId: number; date: string }) {
  const isToday = date === today();
  const spent = timeSpentByTask(userId, date);
  const tasks = listDayTasks(userId, date).map((t) => ({ ...t, spentMs: spent.get(t.id) ?? 0 }));
  const timer = getActiveTimer(userId);
  const memos = listMemosOfDay(userId, date);

  const navBtn = "flex size-9 items-center justify-center rounded-xl text-muted transition hover:bg-surface-2 hover:text-foreground";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/m/daily/month/${monthOf(date)}`} className="mr-1 flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-sm text-muted transition hover:bg-surface-2 hover:text-foreground">
          <CalendarDays className="size-4" />
          日历
        </Link>
        <Link href={`/m/daily/day/${addDays(date, -1)}`} className={navBtn} aria-label="前一天">
          <ChevronLeft className="size-5" />
        </Link>
        <h2 className="min-w-40 text-center text-xl font-semibold tracking-tight">{formatDateLabel(date)}</h2>
        <Link href={`/m/daily/day/${addDays(date, 1)}`} className={navBtn} aria-label="后一天">
          <ChevronRight className="size-5" />
        </Link>
        {!isToday && (
          <Link href={`/m/daily/day/${today()}`} className="ml-1 rounded-xl bg-primary/10 px-3 py-1.5 text-sm font-medium text-primary transition hover:bg-primary/15">
            回到今天
          </Link>
        )}
      </div>

      {timer && (
        <div className="rounded-2xl bg-gradient-to-r from-primary to-[color-mix(in_oklab,var(--primary),#ec4899_45%)] p-[1.5px] shadow-pop">
          <div className="rounded-[calc(1rem-1.5px)] bg-surface px-5 py-4">
            <TimerPanel timer={timer} />
          </div>
        </div>
      )}

      <DayBoard key={date} date={date} tasks={tasks} activeTaskId={timer?.taskId ?? null}>
        <div className="grid gap-6 md:grid-cols-2">
          <Card className="space-y-3">
            <h3 className="font-medium">📝 随手记</h3>
            {isToday && <MemoComposer />}
            <MemoList memos={memos} empty={isToday ? "今天还没有记录" : "这天没有记录"} />
          </Card>
          <Card className="space-y-3 self-start">
            <h3 className="font-medium">💭 一句话复盘</h3>
            <ReflectionForm key={date} date={date} initial={getReflection(userId, date)} />
          </Card>
        </div>
      </DayBoard>
    </div>
  );
}
