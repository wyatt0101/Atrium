import type { CalendarTask } from "./data";
export type WeekTask = CalendarTask & { durationMin: number };

// 相交的日程并排展示。每组结束后重新分配宽度，避免独立的任务也被挤窄。
export function arrange(tasks: WeekTask[]) {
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
    .sort((a, b) => a.start - b.start || b.end - a.end);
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
