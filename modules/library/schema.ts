import { index, primaryKey, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { quickTasks } from "../daily/schema";
import { users } from "../../core/db/schema";
import type { Kind, Status } from "./model";

export const libraryItems = sqliteTable(
  "library_items",
  {
    id: text("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").$type<Kind>().notNull(),
    externalId: text("external_id"),
    title: text("title").notNull(),
    year: integer("year"),
    description: text("description").notNull(),
    creator: text("creator").notNull(),
    cast: text("cast_names").notNull(),
    runtime: integer("runtime"),
    publisher: text("publisher").notNull(),
    isbn: text("isbn").notNull(),
    cover: text("cover"),
    status: text("status").$type<Status | "dropped">().notNull(),
    progress: integer("progress").notNull(),
    total: integer("total"),
    rating: integer("rating"),
    started: text("started").notNull(),
    finished: text("finished").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [uniqueIndex("library_source").on(t.userId, t.kind, t.externalId)],
);

export const libraryMentions = sqliteTable(
  "library_mentions",
  {
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    memoId: integer("memo_id").notNull(),
    position: integer("position").notNull(),
    itemId: text("item_id")
      .notNull()
      .references(() => libraryItems.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.memoId, t.position] }),
    index("library_mentions_item").on(t.userId, t.itemId, t.memoId),
  ],
);

export const noteMentions = sqliteTable(
  "notes_mentions",
  {
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    noteId: integer("note_id").notNull(),
    position: integer("position").notNull(),
    itemId: text("item_id")
      .notNull()
      .references(() => libraryItems.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.noteId, t.position] }),
    index("notes_mentions_item").on(t.userId, t.itemId, t.noteId),
  ],
);

export const libraryTaskMentions = sqliteTable(
  "library_task_mentions",
  {
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    taskId: integer("task_id").notNull(),
    position: integer("position").notNull(),
    itemId: text("item_id")
      .notNull()
      .references(() => libraryItems.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.taskId, t.position] }),
    index("library_task_mentions_item").on(t.userId, t.itemId, t.taskId),
  ],
);

export const libraryQuickMentions = sqliteTable(
  "library_quick_mentions",
  {
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    quickId: integer("quick_id").notNull().references(() => quickTasks.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    itemId: text("item_id").notNull().references(() => libraryItems.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
  },
  t => [
    primaryKey({ columns: [t.userId, t.quickId, t.position] }),
    index("library_quick_mentions_item").on(t.userId, t.itemId, t.quickId),
  ],
);
