import Database from "better-sqlite3";
import { chmodSync } from "node:fs";

export function hasImageTable(db: Database.Database) {
  return !!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='daily_memo_images'").get();
}

// 手动升级和旧账本首次使用共用，直接使用活跃连接，保留 WAL 中的提交。
export async function migrateImages(db: Database.Database) {
  if (hasImageTable(db)) return;
  if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='daily_memos'").get())
    throw new Error("请核对数据库路径，未找到 daily_memos");
  const backup = db.name + ".before-memo-images-" + Date.now() + ".db";
  await db.backup(backup);
  chmodSync(backup, 0o600);
  const check = new Database(backup, { readonly: true });
  try {
    if (check.pragma("integrity_check", { simple: true }) !== "ok") throw new Error("备份校验失败");
  } finally {
    check.close();
  }
  db.transaction(() =>
    db.exec(`
    CREATE TABLE IF NOT EXISTS daily_memo_images (
      id TEXT PRIMARY KEY NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      memo_id INTEGER REFERENCES daily_memos(id) ON DELETE SET NULL,
      position INTEGER NOT NULL DEFAULT 0, name TEXT NOT NULL, path TEXT NOT NULL,
      bytes INTEGER NOT NULL, width INTEGER, height INTEGER, sha256 TEXT,
      created_at INTEGER NOT NULL, deleted_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS daily_images_owner_memo ON daily_memo_images(user_id,memo_id,position);
  `),
  )();
  return backup;
}
