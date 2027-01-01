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

// 日、周视图共用。用时间段的自增 ID 判断安排顺序，任务创建时间和开始时间不决定左右。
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
  // 先按时间划分相交组，再按安排顺序排列。新时间段必须在所有与它重叠的旧段右侧。
  let group = 0;
  while (group < sorted.length) {
    let until = group + 1;
    let end = sorted[group].end;
    while (until < sorted.length && sorted[until].start < end) {
      end = Math.max(end, sorted[until].end);
      until++;
    }

    const items = sorted.slice(group, until).sort((a, b) =>
      (a.task.slotId ?? a.task.id) - (b.task.slotId ?? b.task.id));
    let columns = 1;
    for (const [i, item] of items.entries()) {
      for (let j = 0; j < i; j++) {
        const earlier = items[j];
        if (earlier.start < item.end && item.start < earlier.end) {
          item.lane = Math.max(item.lane, earlier.lane + 1);
        }
      }
      columns = Math.max(columns, item.lane + 1);
    }
    for (const item of items) item.columns = columns;
    group = until;
  }
  return sorted;
}
