import { DAY_MINUTES } from "./date";
import type { TaskSlot } from "./schema";

export const DEFAULT_MINUTES = 30;
export const BREAK_MINUTES = 10;
export const STEP = 5;
export const snap = (minutes: number) => Math.round(minutes / STEP) * STEP;
const AUTO_STEP = 15;
type Interval = Pick<TaskSlot, "scheduledStart" | "durationMin">;

// 从下一个刻度开始找。遇到日程后只留规定的休息时间，不再次取整。
export function nextSlot(minute: number, occupied: Interval[], durationMin = DEFAULT_MINUTES) {
  let start = Math.ceil(minute / AUTO_STEP) * AUTO_STEP;
  for (const block of [...occupied].sort((a, b) => a.scheduledStart - b.scheduledStart)) {
    if (start + durationMin + BREAK_MINUTES <= block.scheduledStart) break;
    start = Math.max(start, block.scheduledStart + block.durationMin + BREAK_MINUTES);
  }
  return start + durationMin <= DAY_MINUTES
    ? { scheduledStart: start, durationMin }
    : null;
}

export function progress(slots: TaskSlot[]) {
  const count = slots.filter(s => s.done).length;
  const total = slots.reduce((n, s) => n + s.durationMin, 0);
  return { count, total, complete: !!slots.length && count === slots.length };
}

// 提示和提交共用一个规则。松手位置不明确时保留原安排。
export function slotDrop(target: string | number | undefined, done: boolean) {
  switch (target) {
    case "group-done":
      return done ? null : { action: "complete", hint: "松开：完成此时间段" } as const;
    case "group-scheduled":
      return done ? { action: "reopen", hint: "松开：恢复此段为未完成" } as const : null;
    case "group-todo":
      return { action: "remove", hint: "松开：移除此时间段" } as const;
    default:
      return null;
  }
}
