import type { CalendarTask } from "./data";
export type WeekTask = CalendarTask & { durationMin: number; slotId?: number };

export function blocks(tasks: WeekTask[]): WeekTask[] {
  return tasks.flatMap(task => task.slots?.length ? task.slots.map(slot => ({
    ...task, slotId: slot.id, scheduledStart: slot.scheduledStart, durationMin: slot.durationMin,
    status: slot.done ? "done" as const : "todo" as const,
  })) : [task]);
}

// 相交的日程并排展示。每组结束后重新分配宽度，避免独立的任务也被挤窄。
export function arrange(tasks: WeekTask[]) {
  return arrangeSlots(blocks(tasks));
}

// 日、周视图共用。同一开始时间按时间段 ID 排列，调整时长、切换完成状态都不会交换左右位置。
export function arrangeSlots<T extends { id: number; slotId?: number; scheduledStart: number | null; durationMin: number }>(tasks: T[]) {
  const sorted = tasks
    .flatMap((task) =>
      task.scheduledStart === null
        ? []
        : [
            {
              task,
              start: task.scheduledStart,
              end: Math.min(1440, task.scheduledStart + task.durationMin),
              lane: 0,
              columns: 1,
            },
          ],
    )
    .sort((a, b) => a.start - b.start || (a.task.slotId ?? a.task.id) - (b.task.slotId ?? b.task.id));
  let lanes: number[] = [],
    group = 0;
  function finish(until: number) {
    for (let j = group; j < until; j++) sorted[j].columns = lanes.length;
    group = until;
    lanes = [];
  }
  sorted.forEach((item, i) => {
    if (lanes.every((end) => end <= item.start)) finish(i);
    const free = lanes.findIndex((end) => end <= item.start);
    item.lane = free < 0 ? lanes.length : free;
    lanes[item.lane] = item.end;
  });
  finish(sorted.length);
  return sorted;
}
