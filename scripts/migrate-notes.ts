import { splitNotes, needsSplit } from "../modules/notes/migration";
import Database from "better-sqlite3";
import { chmodSync, existsSync } from "node:fs";
import { resolve } from "node:path";

async function migrate() {
  const path = resolve(process.env.DATABASE_PATH ?? "data/app.db");
  const dev = process.argv.includes("--if-present");
  if (dev && !existsSync(path)) return;
  const db = new Database(path, { fileMustExist: true });
  try {
    const columns = (db.pragma("table_info(daily_memos)") as { name: string }[]).map(c => c.name);
    if (!columns.length) {
      if (dev) return;
      throw new Error("找不到 daily_memos，请核对数据库路径");
    }
    const fields = {
      title: "TEXT",
      folder_id: "INTEGER REFERENCES notes_folders(id) ON DELETE SET NULL",
      sort_order: "INTEGER NOT NULL DEFAULT 0",
    };
    const missing = Object.entries(fields).filter(([name]) => !columns.includes(name));
    if (!missing.length && db.pragma("table_info(notes_folders)", {simple: true}) !== undefined && !needsSplit(db)) return;
    const backup = path + ".before-notes-" + Date.now() + ".db";
    await db.backup(backup);
    chmodSync(backup, 0o600);
    const copy = new Database(backup, { readonly: true });
    try {
      if (copy.pragma("integrity_check", { simple: true }) !== "ok") throw new Error("备份校验失败");
    } finally {
      copy.close();
    }
    console.log("已备份到", backup);
    db.transaction(() => {
      db.exec(`CREATE TABLE IF NOT EXISTS notes_folders (
        id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        parent_id INTEGER REFERENCES notes_folders(id) ON DELETE CASCADE,
        name TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)`);
      for (const [name, type] of missing) db.exec(`ALTER TABLE daily_memos ADD COLUMN ${name} ${type}`);
      splitNotes(db);
    }).immediate();
    console.log("Notes 升级完成");
  } finally {
    db.close();
  }
}
void migrate();
