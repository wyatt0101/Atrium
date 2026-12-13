// 「Daily」模块的数据表。修改后运行 npm run db:push。
import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { users } from "../../core/db/schema"; // drizzle-kit 不认识 @/ 别名，用相对路径

const userId = () =>
  integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" });

const timestamp = (name: string) => integer(name, { mode: "timestamp_ms" });

/** 任务：plannedDate 为 null 表示在任务池里，有日期表示排进了那天的计划 */
export const dailyTasks = sqliteTable("daily_tasks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: userId(),
  title: text("title").notNull(),
  status: text("status", { enum: ["todo", "done"] }).notNull().default("todo"),
  plannedDate: text("planned_date"), // YYYY-MM-DD
  /** 在时刻表上的开始时间：当天 00:00 起的分钟数；null 表示还没排进时刻表 */
  scheduledStart: integer("scheduled_start"),
  /** 时长（分钟），排进时刻表时使用 */
  durationMin: integer("duration_min").notNull().default(30),
  doneAt: timestamp("done_at"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").notNull().$defaultFn(() => new Date()),
});

/** 计时记录：endedAt 为 null 表示正在计时 */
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

/** 随手记 */
export const dailyMemos = sqliteTable("daily_memos", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: userId(),
  content: text("content").notNull(),
  date: text("date").notNull(), // YYYY-MM-DD
  /** 记录的时间点：当天 00:00 起的分钟数。可以补记，所以不一定等于 createdAt；老数据为 null，读取时按 createdAt 自动补上 */
  minute: integer("minute"),
  createdAt: timestamp("created_at").notNull().$defaultFn(() => new Date()),
  updatedAt: timestamp("updated_at").notNull().$defaultFn(() => new Date()),
});

/** 每日复盘：每人每天一条 */
export const dailyReviews = sqliteTable(
  "daily_reviews",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: userId(),
    date: text("date").notNull(),
    reflection: text("reflection").notNull().default(""),
    updatedAt: timestamp("updated_at").notNull().$defaultFn(() => new Date()),
  },
  (t) => [uniqueIndex("daily_reviews_user_date").on(t.userId, t.date)],
);

export type Task = typeof dailyTasks.$inferSelect;
export type TimeEntry = typeof dailyTimeEntries.$inferSelect;
export type Memo = typeof dailyMemos.$inferSelect;
