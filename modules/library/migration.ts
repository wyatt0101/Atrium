import { hasMentions, mentionsSchema, taskMentionsSchema } from "../../core/data/mentions";
import type Database from "better-sqlite3";
import { chmodSync } from "node:fs";
import SQLite from "better-sqlite3";

export function hasLibrary(db: Database.Database) {
  return !!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='library_items'").get();
}
const upgrades = new WeakMap<Database.Database, Promise<string>>();
export async function migrateLibrary(db: Database.Database) {
  if (hasLibrary(db) && hasMentions(db) && hasMentions(db, "task")) return;
  let current = upgrades.get(db);
  if (!current) {
    current = upgrade(db).finally(() => upgrades.delete(db));
    upgrades.set(db, current);
  }
  return current;
}
async function upgrade(db: Database.Database) {
  if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='users'").get())
    throw new Error("未找到 users，请核对数据库路径");
  const backup = db.name + ".before-library-" + Date.now() + ".db";
  await db.backup(backup);
  chmodSync(backup, 0o600);
  const snapshot = new SQLite(backup, { readonly: true });
  try {
    if (snapshot.pragma("integrity_check", { simple: true }) !== "ok") throw new Error("备份校验失败");
  } finally {
    snapshot.close();
  }
  db.transaction(() =>
    db.exec(`
CREATE TABLE IF NOT EXISTS library_items (
id TEXT PRIMARY KEY NOT NULL,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
kind TEXT NOT NULL,external_id TEXT,title TEXT NOT NULL,year INTEGER,
description TEXT NOT NULL,creator TEXT NOT NULL,cast_names TEXT NOT NULL,runtime INTEGER,
publisher TEXT NOT NULL,isbn TEXT NOT NULL,cover TEXT,status TEXT NOT NULL,
progress INTEGER NOT NULL,total INTEGER,rating INTEGER,started TEXT NOT NULL,finished TEXT NOT NULL,
created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS library_source ON library_items(user_id,kind,external_id);
${mentionsSchema}
${taskMentionsSchema}
`),
  )();
  return backup;
}
