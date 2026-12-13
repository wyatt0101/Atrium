// 数据访问层：页面（服务端组件）和接口（api.ts）共用这些函数。
// 规则：每个函数第一个参数都是 userId，所有查询都带上 user_id 条件。
import { and, asc, desc, eq, gte, isNull, lt, lte, or, sql } from "drizzle-orm";
import { db } from "@/core/db/client";
import { addDays, dayRange, monthGrid, POMODORO_MINUTES, toDateString, today } from "./date";
import { dailyMemos, dailyReviews, dailyTasks, dailyTimeEntries, type Memo, type Task } from "./schema";

const POMODORO_MS = POMODORO_MINUTES * 60 * 1000;

// ───────────────────────── 任务 ─────────────────────────

/** 任务池：还没排进任何一天的未完成任务 */
export function listInbox(userId: number) {
  return db
    .select()
    .from(dailyTasks)
    .where(and(eq(dailyTasks.userId, userId), isNull(dailyTasks.plannedDate), eq(dailyTasks.status, "todo")))
    .orderBy(desc(dailyTasks.id))
    .all();
}

/**
 * 某天的计划：排在这天的任务 + 这天完成的任务。
 * 如果是今天，还会带上以前没做完、还没处理的任务（顺延过来的）。
 */
export function listDayTasks(userId: number, date: string) {
  // 已完成的任务归到它计划的那天（从任务池直接完成的会记到完成当天）
  const planned =
    date === today()
      ? or(eq(dailyTasks.plannedDate, date), and(eq(dailyTasks.status, "todo"), lt(dailyTasks.plannedDate, date)))
      : eq(dailyTasks.plannedDate, date);
  return db
    .select()
    .from(dailyTasks)
    .where(and(eq(dailyTasks.userId, userId), planned))
    .orderBy(asc(dailyTasks.status), asc(dailyTasks.plannedDate), asc(dailyTasks.sortOrder), asc(dailyTasks.id))
    .all();
}

export function getTask(userId: number, id: number) {
  return db
    .select()
    .from(dailyTasks)
    .where(and(eq(dailyTasks.userId, userId), eq(dailyTasks.id, id)))
    .get();
}

export function createTask(userId: number, title: string, plannedDate: string | null) {
  return db.insert(dailyTasks).values({ userId, title, plannedDate }).returning().get();
}

export type TaskPatch = {
  title?: string;
  plannedDate?: string | null;
  status?: "todo" | "done";
  scheduledStart?: number | null;
  durationMin?: number;
};

export function updateTask(userId: number, id: number, patch: TaskPatch): Task | undefined {
  const task = getTask(userId, id);
  if (!task) return undefined;

  const values: Partial<Task> = {};
  if (patch.title !== undefined) values.title = patch.title;
  if (patch.plannedDate !== undefined) {
    values.plannedDate = patch.plannedDate;
    // 换了日期，原来的时刻表位置就不再有效（除非同时给了新位置）
    if (patch.plannedDate !== task.plannedDate && patch.scheduledStart === undefined) values.scheduledStart = null;
  }
  if (patch.scheduledStart !== undefined) values.scheduledStart = patch.scheduledStart;
  if (patch.durationMin !== undefined) values.durationMin = patch.durationMin;
  if (patch.status !== undefined && patch.status !== task.status) {
    values.status = patch.status;
    if (patch.status === "done") {
      values.doneAt = new Date();
      // 从任务池直接完成的任务，记到今天
      if (task.plannedDate === null && patch.plannedDate === undefined) values.plannedDate = today();
      // 完成时如果正在给它计时，顺便停掉
      const active = getActiveTimer(userId);
      if (active?.taskId === id) stopTimer(userId);
    } else {
      values.doneAt = null;
    }
  }
  if (Object.keys(values).length === 0) return task;
  return db
    .update(dailyTasks)
    .set(values)
    .where(and(eq(dailyTasks.userId, userId), eq(dailyTasks.id, id)))
    .returning()
    .get();
}

export function deleteTask(userId: number, id: number) {
  const res = db
    .delete(dailyTasks)
    .where(and(eq(dailyTasks.userId, userId), eq(dailyTasks.id, id)))
    .run();
  return res.changes > 0;
}

// ───────────────────────── 计时 ─────────────────────────

/** 番茄钟到点后，结束时间按 开始 + 25 分钟 记，即使页面当时没开着 */
function closeExpiredPomodoro(userId: number) {
  const cutoff = new Date(Date.now() - POMODORO_MS);
  db.update(dailyTimeEntries)
    .set({ endedAt: sql`${dailyTimeEntries.startedAt} + ${POMODORO_MS}` })
    .where(
      and(
        eq(dailyTimeEntries.userId, userId),
        isNull(dailyTimeEntries.endedAt),
        eq(dailyTimeEntries.mode, "pomodoro"),
        lte(dailyTimeEntries.startedAt, cutoff),
      ),
    )
    .run();
}

export type ActiveTimer = {
  id: number;
  taskId: number;
  taskTitle: string;
  mode: "stopwatch" | "pomodoro";
  startedAt: number; // 毫秒时间戳，方便传给客户端
};

export function getActiveTimer(userId: number): ActiveTimer | null {
  closeExpiredPomodoro(userId);
  const row = db
    .select({
      id: dailyTimeEntries.id,
      taskId: dailyTimeEntries.taskId,
      taskTitle: dailyTasks.title,
      mode: dailyTimeEntries.mode,
      startedAt: dailyTimeEntries.startedAt,
    })
    .from(dailyTimeEntries)
    .innerJoin(dailyTasks, eq(dailyTasks.id, dailyTimeEntries.taskId))
    .where(and(eq(dailyTimeEntries.userId, userId), isNull(dailyTimeEntries.endedAt)))
    .get();
  return row ? { ...row, startedAt: row.startedAt.getTime() } : null;
}

export function stopTimer(userId: number) {
  closeExpiredPomodoro(userId);
  db.update(dailyTimeEntries)
    .set({ endedAt: new Date() })
    .where(and(eq(dailyTimeEntries.userId, userId), isNull(dailyTimeEntries.endedAt)))
    .run();
}

/** 开始计时（会先停掉正在进行的计时，保证同一时间只有一个） */
export function startTimer(userId: number, taskId: number, mode: "stopwatch" | "pomodoro") {
  return db.transaction(() => {
    stopTimer(userId);
    db.insert(dailyTimeEntries).values({ userId, taskId, mode, startedAt: new Date() }).run();
    return getActiveTimer(userId);
  });
}

/** 某天每个任务花的时间（毫秒）。跨天的计时只算落在这天的部分。 */
export function timeSpentByTask(userId: number, date: string) {
  const [start, end] = dayRange(date);
  const now = Date.now();
  const rows = db
    .select()
    .from(dailyTimeEntries)
    .where(
      and(
        eq(dailyTimeEntries.userId, userId),
        lt(dailyTimeEntries.startedAt, new Date(end)),
        or(isNull(dailyTimeEntries.endedAt), gte(dailyTimeEntries.endedAt, new Date(start))),
      ),
    )
    .all();
  const byTask = new Map<number, number>();
  for (const r of rows) {
    let stopAt = r.endedAt?.getTime() ?? now;
    if (!r.endedAt && r.mode === "pomodoro") stopAt = Math.min(stopAt, r.startedAt.getTime() + POMODORO_MS);
    const ms = Math.min(stopAt, end) - Math.max(r.startedAt.getTime(), start);
    if (ms > 0) byTask.set(r.taskId, (byTask.get(r.taskId) ?? 0) + ms);
  }
  return byTask;
}

// ───────────────────────── 随手记 ─────────────────────────

export const MEMO_PAGE_SIZE = 30;
const MEMO_SEARCH_LIMIT = 100;

/** 读出来的随手记一定带时间点（minute 不为空） */
export type MemoEntry = Omit<Memo, "minute"> & { minute: number };

/** 时间线翻页的位置：上一页最后一条的 日期 + 分钟 + id */
export type MemoCursor = { date: string; minute: number; id: number };

const minuteOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
const toEntry = (m: Memo): MemoEntry => ({ ...m, minute: m.minute ?? minuteOf(m.createdAt) });

/** 老数据没有 minute：按创建时间（本机时区）补上。只更新 minute 为空的行，重复执行没有影响 */
function backfillMemoMinutes(userId: number) {
  const local = (fmt: string) => sql`CAST(strftime(${fmt}, ${dailyMemos.createdAt} / 1000, 'unixepoch', 'localtime') AS INTEGER)`;
  db.update(dailyMemos)
    .set({ minute: sql`${local("%H")} * 60 + ${local("%M")}` })
    .where(and(eq(dailyMemos.userId, userId), isNull(dailyMemos.minute)))
    .run();
}

/** 时间线：按记录时间倒序；before 是上一页最后一条的位置；q 为关键词搜索 */
export function listMemos(userId: number, opts: { q?: string; before?: MemoCursor; limit?: number } = {}): MemoEntry[] {
  backfillMemoMinutes(userId);
  const conds = [eq(dailyMemos.userId, userId)];
  const b = opts.before;
  if (b) {
    conds.push(
      or(
        lt(dailyMemos.date, b.date),
        and(eq(dailyMemos.date, b.date), lt(dailyMemos.minute, b.minute)),
        and(eq(dailyMemos.date, b.date), eq(dailyMemos.minute, b.minute), lt(dailyMemos.id, b.id)),
      )!,
    );
  }
  if (opts.q) {
    const escaped = opts.q.replace(/[\\%_]/g, (c) => `\\${c}`);
    conds.push(sql`${dailyMemos.content} LIKE ${`%${escaped}%`} ESCAPE '\\'`);
  }
  return db
    .select()
    .from(dailyMemos)
    .where(and(...conds))
    .orderBy(desc(dailyMemos.date), desc(dailyMemos.minute), desc(dailyMemos.id))
    .limit(opts.limit ?? (opts.q ? MEMO_SEARCH_LIMIT : MEMO_PAGE_SIZE))
    .all()
    .map(toEntry);
}

/** 某一天的随手记，按时间先后 */
export function listMemosOfDay(userId: number, date: string): MemoEntry[] {
  backfillMemoMinutes(userId);
  return db
    .select()
    .from(dailyMemos)
    .where(and(eq(dailyMemos.userId, userId), eq(dailyMemos.date, date)))
    .orderBy(asc(dailyMemos.minute), asc(dailyMemos.id))
    .all()
    .map(toEntry);
}

/** 总条数、记录过的天数（总览页顶部显示） */
export function memoStats(userId: number) {
  const row = db
    .select({ count: sql<number>`count(*)`, days: sql<number>`count(distinct ${dailyMemos.date})` })
    .from(dailyMemos)
    .where(eq(dailyMemos.userId, userId))
    .get();
  return { count: row?.count ?? 0, days: row?.days ?? 0 };
}

/** 新建随手记：不传日期/时间就是“此刻” */
export function createMemo(userId: number, input: { content: string; date?: string; minute?: number }): MemoEntry {
  const now = new Date();
  const row = db
    .insert(dailyMemos)
    .values({ userId, content: input.content, date: input.date ?? today(), minute: input.minute ?? minuteOf(now) })
    .returning()
    .get();
  return toEntry(row);
}

export function updateMemo(userId: number, id: number, patch: { content?: string; minute?: number }): MemoEntry | undefined {
  const row = db
    .update(dailyMemos)
    .set({ ...patch, updatedAt: new Date() })
    .where(and(eq(dailyMemos.userId, userId), eq(dailyMemos.id, id)))
    .returning()
    .get();
  return row && toEntry(row);
}

export function deleteMemo(userId: number, id: number) {
  const res = db
    .delete(dailyMemos)
    .where(and(eq(dailyMemos.userId, userId), eq(dailyMemos.id, id)))
    .run();
  return res.changes > 0;
}

// ───────────────────────── 复盘与总结 ─────────────────────────

export function getReflection(userId: number, date: string) {
  const row = db
    .select({ reflection: dailyReviews.reflection })
    .from(dailyReviews)
    .where(and(eq(dailyReviews.userId, userId), eq(dailyReviews.date, date)))
    .get();
  return row?.reflection ?? "";
}

export function saveReflection(userId: number, date: string, reflection: string) {
  db.insert(dailyReviews)
    .values({ userId, date, reflection })
    .onConflictDoUpdate({
      target: [dailyReviews.userId, dailyReviews.date],
      set: { reflection, updatedAt: new Date() },
    })
    .run();
}

/** 一天的汇总：完成的任务（含用时）、未完成任务、专注总时长、随手记、复盘 */
export function getDaySummary(userId: number, date: string) {
  const tasks = listDayTasks(userId, date);
  const spent = timeSpentByTask(userId, date);
  const withTime = tasks.map((t) => ({ ...t, spentMs: spent.get(t.id) ?? 0 }));
  return {
    date,
    done: withTime.filter((t) => t.status === "done"),
    unfinished: withTime.filter((t) => t.status === "todo"),
    focusMs: [...spent.values()].reduce((a, b) => a + b, 0),
    memos: listMemosOfDay(userId, date),
    reflection: getReflection(userId, date),
  };
}

// ───────────────────────── 日历（月视图） ─────────────────────────

export type CalendarTask = { id: number; title: string; status: "todo" | "done"; scheduledStart: number | null };
export type DayStat = { focusMs: number; tasks: CalendarTask[] };

/** 日历网格（含前后月份补齐的日期）里每一天的任务和专注时长 */
export function getMonthSummary(userId: number, month: string): Record<string, DayStat> {
  const grid = monthGrid(month);
  const first = grid[0];
  const last = grid[grid.length - 1];
  const [rangeStart] = dayRange(first);
  const [, rangeEnd] = dayRange(last);
  const stats: Record<string, DayStat> = {};
  const stat = (d: string) => (stats[d] ??= { focusMs: 0, tasks: [] });

  const tasks = db
    .select({ id: dailyTasks.id, title: dailyTasks.title, status: dailyTasks.status, scheduledStart: dailyTasks.scheduledStart, plannedDate: dailyTasks.plannedDate })
    .from(dailyTasks)
    .where(and(eq(dailyTasks.userId, userId), gte(dailyTasks.plannedDate, first), lte(dailyTasks.plannedDate, last)))
    .orderBy(asc(sql`coalesce(${dailyTasks.scheduledStart}, 100000)`), asc(dailyTasks.id))
    .all();
  for (const { plannedDate, ...t } of tasks) stat(plannedDate!).tasks.push(t);

  // 专注时长：跨天的计时拆到各自那天
  const now = Date.now();
  const entries = db
    .select()
    .from(dailyTimeEntries)
    .where(
      and(
        eq(dailyTimeEntries.userId, userId),
        lt(dailyTimeEntries.startedAt, new Date(rangeEnd)),
        or(isNull(dailyTimeEntries.endedAt), gte(dailyTimeEntries.endedAt, new Date(rangeStart))),
      ),
    )
    .all();
  for (const e of entries) {
    let end = e.endedAt?.getTime() ?? now;
    if (!e.endedAt && e.mode === "pomodoro") end = Math.min(end, e.startedAt.getTime() + POMODORO_MS);
    let day = toDateString(e.startedAt);
    while (day <= last) {
      const [ds, de] = dayRange(day);
      if (ds >= end) break;
      const ms = Math.min(end, de) - Math.max(e.startedAt.getTime(), ds);
      if (ms > 0 && day >= first) stat(day).focusMs += ms;
      day = addDays(day, 1);
    }
  }

  return stats;
}
