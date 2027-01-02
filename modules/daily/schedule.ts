import { and, asc, count, eq, getTableColumns, inArray, isNull, isNotNull, sql } from "drizzle-orm";
import { saveMentions, withTaskMentions } from "@/core/data/mentions";
import { db } from "@/core/db/client";
import { DAY_MINUTES, isDateString, nowMinute, today } from "./date";
import { dailyTasks as tasks, quickTasks as quick, taskSlots as slots, type TaskSlot, type Task } from "./schema";
import { BREAK_MINUTES, DEFAULT_MINUTES, nextSlot, progress, STEP } from "./slots";

export class ScheduleError extends Error {}
export type ScheduledTask = Task & { slots: TaskSlot[] };

export function withSlots<T extends { id: number }>(userId: number, rows: T[]) {
  const grouped = new Map<number, TaskSlot[]>();
  if (rows.length) {
    const result = db.select({ slot: slots }).from(slots).innerJoin(tasks, eq(tasks.id, slots.taskId))
      .where(and(eq(tasks.userId, userId), inArray(tasks.id, rows.map(t => t.id))))
      .orderBy(asc(slots.scheduledStart), asc(slots.id)).all();
    for (const { slot } of result) {
      if (!grouped.has(slot.taskId)) grouped.set(slot.taskId, []);
      grouped.get(slot.taskId)!.push(slot);
    }
  }
  return rows.map(row => ({ ...row, slots: grouped.get(row.id) ?? [] }));
}

// 未排序的任务以自增 ID 为位置。拖动只交换同组已有的位置，新建任务自然追加到末尾。
const quickPosition = sql<number>`coalesce(${quick.sortOrder}, ${quick.id})`;

export function templates(userId: number) {
  // 每个任务只计一次，时间段不单独计数。直接按完成状态统计，撤销或删除后也能同步更新。
  const rows = db.select({ ...getTableColumns(quick), completedCount: count(tasks.id) })
    .from(quick).leftJoin(tasks, and(eq(tasks.userId, userId), eq(tasks.quickId, quick.id), eq(tasks.status, "done")))
    .where(eq(quick.userId, userId)).groupBy(quick.id).orderBy(asc(quickPosition), asc(quick.id)).all();
  return withTaskMentions(db.$client, userId, rows, true, "quick");
}

function id(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) throw new ScheduleError("无效的编号");
  return value;
}

export function manageTemplate(userId: number, input: Record<string, unknown>) {
  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (input.action === "move") {
    const source = id(input.id);
    const target = id(input.targetId);
    return db.transaction(tx => {
      const scope = and(eq(quick.userId, userId), input.finished === true ? isNotNull(quick.finishedAt) : isNull(quick.finishedAt));
      const rows = tx.select({ id: quick.id, position: quickPosition }).from(quick)
        .where(scope).orderBy(asc(quickPosition), asc(quick.id)).all();
      const from = rows.findIndex(row => row.id === source);
      const to = rows.findIndex(row => row.id === target);
      if (from < 0 || to < 0) throw new ScheduleError("常用任务列表已变化，请刷新后重试");
      if (from === to) return 0;
      const ids = rows.map(row => row.id);
      ids.splice(from, 1);
      ids.splice(to, 0, source);
      for (let i = Math.min(from, to); i <= Math.max(from, to); i++) {
        tx.update(quick).set({ sortOrder: rows[i].position }).where(and(scope, eq(quick.id, ids[i]))).run();
      }
      return Math.abs(from - to) + 1;
    }, { behavior: "immediate" });
  }
  if (input.action === "finish" || input.action === "resume") {
    const row = db.update(quick).set({ finishedAt: input.action === "finish" ? new Date() : null })
      .where(and(eq(quick.userId, userId), eq(quick.id, id(input.id)))).returning().get();
    if (!row) throw new ScheduleError("找不到常用任务");
    return row;
  }
  if (input.action === "delete") {
    // 外键 SET NULL 保留已有任务及时间段。
    return db.delete(quick).where(and(eq(quick.userId, userId), eq(quick.id, id(input.id)))).run().changes;
  }
  if (!title || title.length > 120) throw new ScheduleError("请输入 1 至 120 字的任务名称");
  if (input.action !== "create" && input.action !== "rename") throw new ScheduleError("操作无效");
  const durationMin = input.durationMin;
  if (durationMin !== undefined && (typeof durationMin !== "number" || !Number.isInteger(durationMin) ||
      durationMin < DEFAULT_MINUTES || durationMin > DAY_MINUTES))
    throw new ScheduleError(`常用任务时长须为 ${DEFAULT_MINUTES} 至 ${DAY_MINUTES} 的整数分钟`);
  return db.transaction(tx => {
    const row = input.action === "create"
      ? tx.insert(quick).values({ userId, title, durationMin }).returning().get()
      : tx.update(quick).set({ title, durationMin }).where(and(eq(quick.userId, userId), eq(quick.id, id(input.id)))).returning().get();
    if (!row) throw new ScheduleError("找不到常用任务");
    saveMentions(db.$client, userId, row.id, title, input.mentions ?? [], "quick");
    return row;
  });
}

function checked(start: unknown, duration: unknown) {
  if (typeof start !== "number" || !Number.isInteger(start) || start < 0 ||
      typeof duration !== "number" || !Number.isInteger(duration) || duration < STEP || start + duration > DAY_MINUTES)
    throw new ScheduleError(`每段至少 ${STEP} 分钟，且不能超过当天 24:00`);
  return { scheduledStart: start, durationMin: duration };
}

// 旧字段保留首段开始时间，便于月历排序。任务状态与全部时间段在同一事务内更新。
export function syncTask(task: Task) {
  const rows = db.select().from(slots).where(eq(slots.taskId, task.id)).orderBy(asc(slots.scheduledStart)).all();
  const { complete } = progress(rows);
  return db.update(tasks).set({
    scheduledStart: rows[0]?.scheduledStart ?? null,
    durationMin: rows[0]?.durationMin ?? DEFAULT_MINUTES,
    status: complete ? "done" : "todo",
    doneAt: complete ? task.doneAt ?? new Date() : null,
  }).where(and(eq(tasks.id, task.id), eq(tasks.userId, task.userId))).returning().get();
}

// 兼容原任务编辑、跨日移动和整项完成。多段任务必须用时间段 ID 修改具体安排。
export function applyTaskSchedule(task: Task, patch: Partial<Task>) {
  const scope = eq(slots.taskId, task.id);
  const changedDate = patch.plannedDate !== undefined && patch.plannedDate !== task.plannedDate;
  if (changedDate || patch.scheduledStart === null) {
    db.delete(slots).where(scope).run();
    patch.scheduledStart ??= null;
    if (changedDate) patch.quickId = null;
  }
  if (patch.scheduledStart != null || (patch.durationMin !== undefined && patch.scheduledStart !== null && task.scheduledStart !== null)) {
    if (!(patch.plannedDate === undefined ? task.plannedDate : patch.plannedDate)) throw new ScheduleError("请先选择日期");
    const existing = db.select().from(slots).where(scope).all();
    if (existing.length > 1) throw new ScheduleError("请指定需要调整的时间段");
    const block = checked(patch.scheduledStart ?? task.scheduledStart, patch.durationMin ?? existing[0]?.durationMin ?? task.durationMin);
    if (existing.length) db.update(slots).set(block).where(scope).run();
    else db.insert(slots).values({ ...block, taskId: task.id, done: task.status === "done" }).run();
  }
  if (patch.status) db.update(slots).set({ done: patch.status === "done" }).where(scope).run();
}

export function taskRemark(value: unknown) {
  if (value == null) return null;
  if (typeof value !== "string" || value.length > 120 || /[\r\n]/.test(value))
    throw new ScheduleError("备注限 120 字以内，不能换行");
  return value.trim() || null;
}

export function changeSlot(userId: number, input: Record<string, unknown>) {
  return db.transaction(tx => {
    const { action, date } = input;
    if (!isDateString(date)) throw new ScheduleError("日期无效");
    const auto = action === "auto";
    if (auto && date !== today()) throw new ScheduleError("自动安排仅用于今天");
    const where = and(eq(tasks.userId, userId), eq(tasks.plannedDate, date));
    let reused = false;
    let task: Task | undefined;
    let durationMin = DEFAULT_MINUTES;
    if (action === "plan" || (auto && input.quickId !== undefined)) {
      const quickId = id(input.quickId);
      const template = tx.select().from(quick).where(and(eq(quick.id, quickId), eq(quick.userId, userId))).get();
      if (!template) throw new ScheduleError("找不到常用任务");
      if (template.finishedAt) throw new ScheduleError("常用任务已完结，请先在管理中恢复");
      durationMin = template.durationMin;
      const remark = taskRemark(input.remark);
      if (!remark) {
        task = tx.select().from(tasks)
          .where(and(where, eq(tasks.quickId, quickId), isNull(tasks.remark)))
          .orderBy(asc(tasks.id)).get();
        reused = !!task;
      }
      if (!task) {
        const [linked] = withTaskMentions(db.$client, userId, [template], false, "quick");
        task = tx.insert(tasks).values({
          userId, quickId, plannedDate: date, title: linked.title, durationMin, remark,
        }).returning().get();
        saveMentions(db.$client, userId, task.id, task.title, linked.mentions, "task");
      }
      if (action === "plan") return { taskId: task.id, slot: undefined, reused };
    } else {
      const scope = and(eq(tasks.id, id(input.taskId)), eq(tasks.userId, userId));
      task = tx.select().from(tasks).where(scope).get();
      if (!task) throw new ScheduleError("找不到任务");
      if (task.plannedDate !== date) {
        if (!(action === "add" || auto) || date !== today() || (task.plannedDate !== null && task.plannedDate >= date) || task.status !== "todo")
          throw new ScheduleError("任务日期已变化，请刷新");
        applyTaskSchedule(task, { plannedDate: date });
        task = tx.update(tasks).set({ plannedDate: date, quickId: null }).where(scope).returning().get();
      }
      // 从当天任务卡片追加时，也使用常用任务最新的时长。
      if (auto && task.quickId !== null) {
        durationMin = tx.select({ minutes: quick.durationMin }).from(quick)
          .where(and(eq(quick.id, task.quickId), eq(quick.userId, userId))).get()?.minutes ?? DEFAULT_MINUTES;
      }
    }
    const siblings = tx.select().from(slots).where(eq(slots.taskId, task.id)).all();
    const current = siblings.find(s => s.id === input.slotId);
    let slot: TaskSlot | undefined;
    // 从成功提示补写备注时，只拆出这一次安排。普通卡片编辑仍作用于整项任务。
    if (action === "separate") {
      const remark = taskRemark(input.remark);
      if (!remark || task.quickId === null || task.remark !== null || task.quickId !== input.quickId)
        throw new ScheduleError("任务已变化，请刷新后重试");
      if (input.slotId !== undefined && !current) throw new ScheduleError("找不到本次时间段");
      const [linked] = withTaskMentions(db.$client, userId, [task]);
      const separate = tx.insert(tasks).values({
        userId, quickId: task.quickId, plannedDate: date, title: linked.title, remark,
        durationMin: current?.durationMin ?? task.durationMin,
      }).returning().get();
      saveMentions(db.$client, userId, separate.id, separate.title, linked.mentions, "task");
      if (current) {
        tx.update(slots).set({taskId:separate.id}).where(eq(slots.id,current.id)).run();
        syncTask(task);
        syncTask(separate);
      }
      return { taskId: separate.id, slot: undefined, reused: false };
    }
    if (action === "remove" || action === "toggle" || action === "complete" || action === "reopen") {
      if (!current) throw new ScheduleError("找不到时间段");
      if (action === "remove") tx.delete(slots).where(eq(slots.id, current.id)).run();
      else {
        const done = action === "toggle" ? !current.done : action === "complete";
        tx.update(slots).set({ done }).where(eq(slots.id, current.id)).run();
      }
    } else {
      if (action !== "add" && !auto && action !== "edit") throw new ScheduleError("操作无效");
      const editing = action === "edit";
      if (editing && !current) throw new ScheduleError("找不到时间段");
      const block = auto ? nextSlot(nowMinute(), tx.select({ scheduledStart: slots.scheduledStart, durationMin: slots.durationMin })
        .from(slots).innerJoin(tasks, eq(slots.taskId, tasks.id)).where(where).all(), durationMin)
        : checked(input.scheduledStart, input.durationMin);
      if (!block) throw new ScheduleError(`预留任务间隔 ${BREAK_MINUTES} 分钟后，今天没有足够的 ${durationMin} 分钟空档`);
      if (siblings.some(s => (!editing || s.id !== current?.id) &&
        s.scheduledStart < block.scheduledStart + block.durationMin && block.scheduledStart < s.scheduledStart + s.durationMin))
        throw new ScheduleError("同一个任务的时间段不能重叠");
      slot = editing
        ? tx.update(slots).set(block).where(eq(slots.id, current!.id)).returning().get()
        : tx.insert(slots).values({ taskId: task.id, ...block }).returning().get();
    }
    syncTask(task);
    return { taskId: task.id, slot, reused };
  }, { behavior: "immediate" });
}
