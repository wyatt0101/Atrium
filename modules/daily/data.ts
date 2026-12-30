import { applyTaskSchedule, ScheduleError, taskRemark, withSlots } from "./schedule";
import { DEFAULT_MINUTES } from "./slots";
import { NotesError } from "../notes/data";
import { hasMentions, saveMentions, withMentions, withTaskMentions, type Mention } from "@/core/data/mentions";
// 数据访问层：页面（服务端组件）和接口（api.ts）共用这些函数。
// 规则：每个函数第一个参数都是 userId，所有查询都带上 user_id 条件。
import { and, asc, desc, eq, getTableColumns, gte, isNull, lt, lte, or, sql } from "drizzle-orm";
import { db } from "@/core/db/client";
import { linkImages, withImages } from "./images";
import type { MemoImage } from "./image-model";
import type { MemoCategory, Mood } from "./memo-category";
import { monthGrid, today } from "./date";
import { dailyMemos, dailyReviews, dailyTasks, type Memo, type Task, type TaskSlot } from "./schema";

// ───────────────────────── 任务 ─────────────────────────

// 按安排日期编号，包含尚未完成的日任务。使用 daily_quick_day 索引跨月计数。
const occurrence = sql<number | null>`case when daily_tasks.quick_id is not null then (
  select count(*) from daily_tasks as previous
  where previous.user_id = daily_tasks.user_id and previous.quick_id = daily_tasks.quick_id
    and (previous.planned_date < daily_tasks.planned_date or
      (previous.planned_date = daily_tasks.planned_date and previous.id <= daily_tasks.id))
) end`;

/** 任务池：还没排进任何一天的未完成任务 */
export function listInbox(userId: number) {
  return withTaskMentions(db.$client, userId, db
    .select()
    .from(dailyTasks)
    .where(and(eq(dailyTasks.userId, userId), isNull(dailyTasks.plannedDate), eq(dailyTasks.status, "todo")))
    .orderBy(desc(dailyTasks.id))
    .all());
}

/**
 * 某天的计划：排在这天的任务 + 这天完成的任务。
 * 如果是今天，还会带上以前没做完、还没处理的任务（顺延过来的）。
 */
export function listDayTasks(userId: number, date: string) {
  // 已完成的任务归到它计划的那天（从任务池直接完成的会记到完成当天）
  const planned =
    date === today()
      ? or(
          eq(dailyTasks.plannedDate, date),
          // 常用任务每天独立，昨天的未完成段保留在昨天。
          and(isNull(dailyTasks.quickId), eq(dailyTasks.status, "todo"), lt(dailyTasks.plannedDate, date)),
        )
      : eq(dailyTasks.plannedDate, date);
  return withSlots(userId, withTaskMentions(db.$client, userId, db
    .select({ ...getTableColumns(dailyTasks), occurrence })
    .from(dailyTasks)
    .where(and(eq(dailyTasks.userId, userId), planned))
    .orderBy(asc(dailyTasks.status), asc(dailyTasks.plannedDate), asc(dailyTasks.sortOrder), asc(dailyTasks.id))
    .all()));
}

export function getTask(userId: number, id: number) {
  return db
    .select()
    .from(dailyTasks)
    .where(and(eq(dailyTasks.userId, userId), eq(dailyTasks.id, id)))
    .get();
}

export function createTask(userId: number, title: string, plannedDate: string | null, mentions?: unknown) {
  return db.transaction((tx) => {
    const task = tx.insert(dailyTasks).values({ userId, title, plannedDate, durationMin: DEFAULT_MINUTES }).returning().get();
    saveMentions(db.$client, userId, task.id, title, mentions ?? [], "task");
    return withTaskMentions(db.$client, userId, [task])[0];
  });
}

export type TaskPatch = {
  remark?: unknown;
  mentions?: unknown;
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
  if (patch.remark !== undefined) values.remark = taskRemark(patch.remark);
  if (patch.title !== undefined) {
    if (task.quickId != null) throw new ScheduleError("请在常用任务管理中修改名称");
    values.title = patch.title;
  }
  if (patch.plannedDate !== undefined) {
    values.plannedDate = patch.plannedDate;
    // 换了日期，原来的时刻表位置就不再有效（除非同时给了新位置）
    if (patch.plannedDate !== task.plannedDate && patch.scheduledStart === undefined)
      values.scheduledStart = null;
  }
  if (patch.scheduledStart !== undefined) values.scheduledStart = patch.scheduledStart;
  if (patch.durationMin !== undefined) values.durationMin = patch.durationMin;
  if (patch.status !== undefined && patch.status !== task.status) {
    values.status = patch.status;
    if (patch.status === "done") {
      values.doneAt = new Date();
      // 从任务池直接完成的任务，记到今天
      if (task.plannedDate === null && patch.plannedDate === undefined) values.plannedDate = today();
    } else {
      values.doneAt = null;
    }
  }
  if (Object.keys(values).length === 0) return task;
  return db.transaction((tx) => {
    applyTaskSchedule(task, values);
    const row = tx.update(dailyTasks)
      .set(values)
      .where(and(eq(dailyTasks.userId, userId), eq(dailyTasks.id, id)))
      .returning().get();
    if (!row) return;
    if (patch.title !== undefined)
      saveMentions(db.$client, userId, id, row.title, patch.mentions ?? [], "task");
    return withTaskMentions(db.$client, userId, [row])[0];
  });
}

export function deleteTask(userId: number, id: number) {
  return db.transaction((tx) => {
    const res = tx.delete(dailyTasks)
      .where(and(eq(dailyTasks.userId, userId), eq(dailyTasks.id, id)))
      .run();
    if (res.changes) saveMentions(db.$client, userId, id, "", [], "task");
    return res.changes > 0;
  });
}

// ───────────────────────── 随手记 ─────────────────────────

export const MEMO_PAGE_SIZE = 30;
const MEMO_SEARCH_LIMIT = 100;

/** 读出来的随手记一定带时间点（minute 不为空） */
export type MemoEntry = Omit<Memo, "minute"> & { minute: number; images: MemoImage[]; mentions: Mention[] };

/** 时间线翻页的位置：上一页最后一条的 日期 + 分钟 + id */
export type MemoCursor = { date: string; minute: number; id: number };

const minuteOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
const toEntry = (m: Memo) => ({ ...m, minute: m.minute ?? minuteOf(m.createdAt) });

/** 老数据没有 minute：按创建时间（本机时区）补上。只更新 minute 为空的行，重复执行没有影响 */
function backfillMemoMinutes(userId: number) {
  const local = (fmt: string) =>
    sql`CAST(strftime(${fmt}, ${dailyMemos.createdAt} / 1000, 'unixepoch', 'localtime') AS INTEGER)`;
  db.update(dailyMemos)
    .set({ minute: sql`${local("%H")} * 60 + ${local("%M")}` })
    .where(and(eq(dailyMemos.userId, userId), isNull(dailyMemos.minute)))
    .run();
}

function entries(uid: number, rows: ReturnType<typeof toEntry>[]) {
  return withMentions(db.$client, uid, withImages(uid, rows));
}
function mentioned(uid: number, item: string) {
  return hasMentions(db.$client)
    ? sql`${dailyMemos.id} IN (SELECT memo_id FROM library_mentions WHERE user_id=${uid} AND item_id=${item})`
    : sql`0`;
}
// EXISTS 让同一条记录即使命中多个分类，也只参与一次统计和分页。
function matchesCategory(categories: MemoCategory[]) {
  const column = dailyMemos.categories;
  const values = sql`CASE WHEN json_valid(${column}) THEN ${column} ELSE json_array(${column}) END`;
  return sql`EXISTS (SELECT 1 FROM json_each(${values}) WHERE value IN ${categories})`;
}

function matchesMood(mood: Mood) {
  return sql`EXISTS (SELECT 1 FROM json_each(${dailyMemos.moods}) WHERE value = ${mood})`;
}

/** 时间线：按记录时间倒序；before 是上一页最后一条的位置；q 为关键词搜索 */
export function listMemos(
  userId: number,
  opts: { id?: number; q?: string; before?: MemoCursor; limit?: number; favorites?: boolean; categories?: MemoCategory[]; mood?: Mood; item?: string } = {},
): MemoEntry[] {
  backfillMemoMinutes(userId);
  const conds = [eq(dailyMemos.userId, userId)];
  if (opts.id !== undefined) conds.push(eq(dailyMemos.id, opts.id));
  if (opts.categories?.length) conds.push(matchesCategory(opts.categories));
  if (opts.mood) conds.push(matchesMood(opts.mood));
  if (opts.favorites) conds.push(eq(dailyMemos.favorite, true));
  if (opts.item) conds.push(mentioned(userId, opts.item));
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
    const original = sql`(${dailyMemos.title} LIKE ${`%${escaped}%`} ESCAPE '\\' OR ${dailyMemos.content} LIKE ${`%${escaped}%`} ESCAPE '\\')`;
    conds.push(
      hasMentions(db.$client)
        ? or(
            original,
            sql`${dailyMemos.id} IN (
      SELECT m.memo_id FROM library_mentions m JOIN library_items i ON i.user_id=m.user_id AND i.id=m.item_id
      WHERE m.user_id=${userId} AND ('@'||i.title) LIKE ${`%${escaped}%`} ESCAPE '\\')`,
          )!
        : original,
    );
  }
  return entries(
    userId,
    db
      .select()
      .from(dailyMemos)
      .where(and(...conds))
      .orderBy(desc(dailyMemos.date), desc(dailyMemos.minute), desc(dailyMemos.id))
      .limit(opts.limit ?? (opts.q ? MEMO_SEARCH_LIMIT : MEMO_PAGE_SIZE))
      .all()
      .map(toEntry),
  );
}

/** 某一天的随手记，按时间先后 */
export function listMemosOfDay(userId: number, date: string): MemoEntry[] {
  return listMemosInRange(userId, date, date).reverse();
}

/** 一次读取整个日期范围，按时间倒序批量装配图片和作品链接。 */
export function listMemosInRange(userId: number, first: string, last: string): MemoEntry[] {
  backfillMemoMinutes(userId);
  const rows = db.select().from(dailyMemos)
    .where(and(eq(dailyMemos.userId, userId), gte(dailyMemos.date, first), lte(dailyMemos.date, last)))
    .orderBy(desc(dailyMemos.date), desc(dailyMemos.minute), desc(dailyMemos.id))
    .all();
  return entries(userId, rows.map(toEntry));
}

/** 总条数、记录过的天数（总览页顶部显示） */
export function memoStats(userId: number, item?: string, categories?: MemoCategory[], mood?: Mood) {
  const row = db
    .select({
      count: sql<number>`count(*)`,
      days: sql<number>`count(distinct ${dailyMemos.date})`,
      favorites: sql<number>`count(*) filter (where ${dailyMemos.favorite} = 1)`,
    })
    .from(dailyMemos)
    .where(and(
      eq(dailyMemos.userId, userId),
      item ? mentioned(userId, item) : undefined,
      categories?.length ? matchesCategory(categories) : undefined,
      mood ? matchesMood(mood) : undefined,
    ))
    .get();
  return row ?? { count: 0, days: 0, favorites: 0 };
}

export function categoryCounts(userId: number, item?: string) {
  const groups = db.select({
    categories: dailyMemos.categories,
    count: sql<number>`count(*)`,
    favorites: sql<number>`count(*) filter (where ${dailyMemos.favorite} = 1)`,
  }).from(dailyMemos)
    .where(and(eq(dailyMemos.userId, userId), item ? mentioned(userId, item) : undefined))
    .groupBy(dailyMemos.categories).all();
  const counts = new Map<MemoCategory, { category: MemoCategory; count: number; favorites: number }>();
  for (const group of groups) {
    for (const category of group.categories) {
      const row = counts.get(category) ?? { category, count: 0, favorites: 0 };
      row.count += group.count;
      row.favorites += group.favorites;
      counts.set(category, row);
    }
  }
  return [...counts.values()];
}

/** 新建随手记：不传日期/时间就是“此刻” */
function momentTitle({title, folderId}: {title?: unknown; folderId?: unknown}) {
  if (folderId != null) throw new NotesError("请在 Notes 中创建笔记");
  if (title != null && (typeof title !== "string" || title.length > 160 || /[\r\n]/.test(title)))
    throw new NotesError("标题须在 160 字以内，不能换行");
  return { title: title?.trim() || null };
}

export function createMemo(
  userId: number,
  input: { title?: unknown; folderId?: unknown; content: string; categories?: MemoCategory[]; moods?: Mood[]; date?: string; minute?: number; imageIds?: string[]; mentions?: unknown },
): MemoEntry {
  return db.transaction((tx) => {
    const now = new Date();
    const row = tx
      .insert(dailyMemos)
      .values({
        userId,
        ...momentTitle(input),
        content: input.content,
        categories: input.categories ?? [],
        moods: input.categories?.includes("mood") ? input.moods : [],
        date: input.date ?? today(),
        minute: input.minute ?? minuteOf(now),
      })
      .returning()
      .get();
    linkImages(userId, row.id, input.imageIds, row.content);
    saveMentions(db.$client, userId, row.id, row.content, input.mentions ?? []);
    return entries(userId, [toEntry(row)])[0];
  });
}

export type MemoPatch = Partial<Pick<MemoEntry, "content" | "minute" | "favorite" | "categories" | "moods">> & {
  title?: unknown;
  folderId?: unknown;
  imageIds?: string[];
  mentions?: unknown;
};

export function updateMemo(userId: number, id: number, patch: MemoPatch): MemoEntry | undefined {
  return db.transaction((tx) => {
    const { imageIds, mentions, title, folderId, ...changes } = patch;
    const where = and(eq(dailyMemos.userId, userId), eq(dailyMemos.id, id));
    if (title !== undefined || folderId !== undefined) {
      const previous = tx.select().from(dailyMemos).where(where).get();
      if (!previous) return;
      Object.assign(changes, momentTitle({ title: title === undefined ? previous.title : title, folderId }));
    }
    if (changes.categories && !changes.categories.includes("mood")) changes.moods = [];
    const row = tx
      .update(dailyMemos)
      .set({ ...changes, updatedAt: new Date() })
      .where(and(eq(dailyMemos.userId, userId), eq(dailyMemos.id, id)))
      .returning()
      .get();
    if (!row) return;
    linkImages(userId, id, imageIds, row.content);
    if (changes.content !== undefined) saveMentions(db.$client, userId, id, row.content, mentions ?? []);
    return entries(userId, [toEntry(row)])[0];
  });
}

export function deleteMemo(userId: number, id: number) {
  return db.transaction((tx) => {
    linkImages(userId, id, [], "", true);
    saveMentions(db.$client, userId, id, "", []);
    return (
      tx
        .delete(dailyMemos)
        .where(and(eq(dailyMemos.userId, userId), eq(dailyMemos.id, id)))
        .run().changes > 0
    );
  });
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

/** 一天的汇总：完成的任务、未完成任务、随手记、复盘 */
export function getDaySummary(userId: number, date: string) {
  return { ...getDayActivity(userId, date), reflection: getReflection(userId, date) };
}

export function getDayActivity(userId: number, date: string) {
  const tasks = listDayTasks(userId, date);
  return {
    date,
    done: tasks.filter((t) => t.status === "done"),
    unfinished: tasks.filter((t) => t.status === "todo"),
    memos: listMemosOfDay(userId, date),
  };
}

// ───────────────────────── 日历（月视图） ─────────────────────────

export type CalendarTask = {
  remark?: string | null;
  quickId?: number | null;
  occurrence?: number | null;
  slots?: TaskSlot[];
  mentions?: Mention[];
  id: number;
  title: string;
  status: "todo" | "done";
  scheduledStart: number | null;
};
export type DayStat = { tasks: CalendarTask[] };

/** 日历网格（含前后月份补齐的日期）里每一天的任务 */
export function getMonthSummary(userId: number, month: string): Record<string, DayStat> {
  const grid = monthGrid(month);
  return calendarRange(userId, grid[0], grid[grid.length - 1]);
}

export function calendarRange(userId: number, first: string, last: string) {
  const stats: Record<string, { tasks: (CalendarTask & { durationMin: number })[] }> = {};
  const stat = (d: string) => (stats[d] ??= { tasks: [] });

  const tasks = db
    .select({
      occurrence,
      id: dailyTasks.id,
      title: dailyTasks.title,
      remark: dailyTasks.remark,
      quickId: dailyTasks.quickId,
      status: dailyTasks.status,
      scheduledStart: dailyTasks.scheduledStart,
      durationMin: dailyTasks.durationMin,
      plannedDate: dailyTasks.plannedDate,
    })
    .from(dailyTasks)
    .where(
      and(eq(dailyTasks.userId, userId), gte(dailyTasks.plannedDate, first), lte(dailyTasks.plannedDate, last)),
    )
    .orderBy(asc(sql`coalesce(${dailyTasks.scheduledStart}, 100000)`), asc(dailyTasks.id))
    .all();
  for (const { plannedDate, ...t } of withSlots(userId, withTaskMentions(db.$client, userId, tasks))) stat(plannedDate!).tasks.push(t);

  return stats;
}
