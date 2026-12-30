// 「Daily」模块的数据表。修改后运行 npm run db:push。
import { folders } from "../notes/schema";
import type { MemoCategory, Mood } from "./memo-category";
import { sql } from "drizzle-orm";
import { customType, index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { users } from "../../core/db/schema"; // drizzle-kit 不认识 @/ 别名，用相对路径

const userId = () =>
  integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" });

const timestamp = (name: string) => integer(name, { mode: "timestamp_ms" });

export const quickTasks = sqliteTable("daily_quick_tasks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: userId(),
  title: text("title").notNull(),
  finishedAt: timestamp("finished_at"),
  sortOrder: integer("sort_order"),
  durationMin: integer("duration_min").notNull().default(30),
});

/** 任务：plannedDate 为 null 表示在任务池里，有日期表示排进了那天的计划 */
export const dailyTasks = sqliteTable("daily_tasks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: userId(),
  title: text("title").notNull(),
  status: text("status", { enum: ["todo", "done"] })
    .notNull()
    .default("todo"),
  remark: text("remark"),
  quickId: integer("quick_id").references(() => quickTasks.id, { onDelete: "set null" }),
  plannedDate: text("planned_date"), // YYYY-MM-DD
  /** 在时刻表上的开始时间：当天 00:00 起的分钟数；null 表示还没排进时刻表 */
  scheduledStart: integer("scheduled_start"),
  /** 时长（分钟），排进时刻表时使用 */
  durationMin: integer("duration_min").notNull().default(30),
  doneAt: timestamp("done_at"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at")
    .notNull()
    .$defaultFn(() => new Date()),
}, t => [index("daily_quick_day").on(t.userId, t.quickId, t.plannedDate)]);

export const taskSlots = sqliteTable("daily_task_slots", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  taskId: integer("task_id").notNull().references(() => dailyTasks.id, { onDelete: "cascade" }),
  scheduledStart: integer("scheduled_start").notNull(),
  durationMin: integer("duration_min").notNull(),
  done: integer("done", { mode: "boolean" }).notNull().default(false),
}, t => [index("daily_slot_task").on(t.taskId, t.scheduledStart)]);

export type TaskSlot = typeof taskSlots.$inferSelect;
export type QuickTask = typeof quickTasks.$inferSelect & { completedCount: number; mentions: import("@/core/data/mentions").Mention[] };

/** 仅为兼容旧数据库保留历史表，避免同步结构时删除已有记录。 */
export const dailyTimeEntries = sqliteTable("daily_time_entries", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: userId(),
  taskId: integer("task_id")
    .notNull()
    .references(() => dailyTasks.id, { onDelete: "cascade" }),
  mode: text("mode", { enum: ["stopwatch", "pomodoro"] }).notNull(),
  startedAt: timestamp("started_at").notNull(),
  endedAt: timestamp("ended_at"),
});

// 兼容原有单分类文本和默认值，多分类存为 JSON 数组。
const memoCategoryList = customType<{ data: MemoCategory[]; driverData: string }>({
  dataType: () => "text",
  fromDriver: (raw) => raw.startsWith("[") ? JSON.parse(raw) : [raw],
  toDriver: (values) => JSON.stringify([...new Set(values)]),
});

/** 随手记 */
export const dailyMemos = sqliteTable("daily_memos", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: userId(),
  content: text("content").notNull(),
  title: text("title"),
  folderId: integer("folder_id").references(() => folders.id, { onDelete: "set null" }),
  sortOrder: integer("sort_order").notNull().default(0),
  categories: memoCategoryList("category").notNull().default(sql`'[]'`),
  moods: text("moods", { mode: "json" }).$type<Mood[]>().notNull().default(sql`'[]'`),
  // Drizzle Kit 会把布尔 false 误判为没有默认值，旧库加列需显式使用 SQL 默认值。
  favorite: integer("favorite", { mode: "boolean" })
    .notNull()
    .default(sql`'0'`),
  date: text("date").notNull(), // YYYY-MM-DD
  /** 记录的时间点：当天 00:00 起的分钟数。可以补记，所以不一定等于 createdAt；老数据为 null，读取时按 createdAt 自动补上 */
  minute: integer("minute"),
  createdAt: timestamp("created_at")
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: timestamp("updated_at")
    .notNull()
    .$defaultFn(() => new Date()),
});

/** 每日复盘：每人每天一条 */
export const dailyReviews = sqliteTable(
  "daily_reviews",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: userId(),
    date: text("date").notNull(),
    reflection: text("reflection").notNull().default(""),
    updatedAt: timestamp("updated_at")
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [uniqueIndex("daily_reviews_user_date").on(t.userId, t.date)],
);

export type Task = typeof dailyTasks.$inferSelect & { mentions?: import("@/core/data/mentions").Mention[] };
export type Memo = typeof dailyMemos.$inferSelect;

// memoId 为空时为待发布文件，或由 deletedAt 标记的保留文件。
export const dailyMemoImages = sqliteTable(
  "daily_memo_images",
  {
    id: text("id").primaryKey(),
    userId: userId(),
    memoId: integer("memo_id").references(() => dailyMemos.id, { onDelete: "set null" }),
    position: integer("position").notNull().default(0),
    name: text("name").notNull(),
    path: text("path").notNull(),
    bytes: integer("bytes").notNull(),
    width: integer("width"),
    height: integer("height"),
    sha256: text("sha256"),
    createdAt: integer("created_at").notNull(),
    deletedAt: integer("deleted_at"),
  },
  (t) => [index("daily_images_owner_memo").on(t.userId, t.memoId, t.position)],
);
