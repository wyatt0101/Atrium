import { sql } from "drizzle-orm";
import { integer, sqliteTable, text, type AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import { users } from "../../core/db/schema";

export const folders = sqliteTable("notes_folders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  parentId: integer("parent_id").references((): AnySQLiteColumn => folders.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const entries = sqliteTable("notes_entries", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  folderId: integer("folder_id").notNull().references(() => folders.id),
  title: text("title").notNull(),
  content: text("content").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  date: text("date").notNull(),
  minute: integer("minute"),
  createdAt: integer("created_at", {mode:"timestamp_ms"}).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", {mode:"timestamp_ms"}).notNull().$defaultFn(() => new Date()),
  // 保留旧记录的标签、心情与收藏，供个人导出。
  categories: text("category", {mode:"json"}).$type<string[]>().notNull().default(sql`'[]'`),
  moods: text("moods", {mode:"json"}).$type<string[]>().notNull().default(sql`'[]'`),
  favorite: integer("favorite", {mode:"boolean"}).notNull().default(sql`'0'`),
});

export const noteImages = sqliteTable("notes_images", {
  id: text("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  memoId: integer("note_id").notNull().references(() => entries.id, {onDelete:"cascade"}),
  position: integer("position").notNull().default(0),
  name: text("name").notNull(),
  path: text("path").notNull(),
  bytes: integer("bytes").notNull(),
  width: integer("width"),
  height: integer("height"),
  sha256: text("sha256"),
  createdAt: integer("created_at").notNull(),
  deletedAt: integer("deleted_at"),
});
