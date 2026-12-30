import type Database from "better-sqlite3";
import { hasMentions, noteMentionsSchema } from "../../core/data/mentions";
import { hasImageTable } from "../daily/image-schema";

export function needsSplit(db: Database.Database) {
  return ["notes_entries", "notes_images"].some(name => !db.prepare(
    "SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(name))
    || !!db.prepare("SELECT 1 FROM daily_memos WHERE folder_id IS NOT NULL LIMIT 1").get();
}

// 只变更归属，不移动原图。调用方在备份后开启写事务。
export function splitNotes(db: Database.Database) {
  if (!db.inTransaction) throw new Error("迁移笔记需要事务");
  db.exec(`
    CREATE TABLE IF NOT EXISTS notes_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      folder_id INTEGER NOT NULL REFERENCES notes_folders(id), title TEXT NOT NULL, content TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0, date TEXT NOT NULL, minute INTEGER,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
      category TEXT NOT NULL DEFAULT '[]', moods TEXT NOT NULL DEFAULT '[]', favorite INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS notes_images (
      id TEXT PRIMARY KEY NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      note_id INTEGER NOT NULL REFERENCES notes_entries(id) ON DELETE CASCADE,
      position INTEGER NOT NULL DEFAULT 0, name TEXT NOT NULL, path TEXT NOT NULL,
      bytes INTEGER NOT NULL, width INTEGER, height INTEGER, sha256 TEXT, created_at INTEGER NOT NULL, deleted_at INTEGER
    );
  `);
  const total = db.prepare("SELECT count(*) FROM daily_memos WHERE folder_id IS NOT NULL").pluck().get();
  if (!total) return;
  const inserted = db.prepare(`INSERT INTO notes_entries
    (id,user_id,folder_id,title,content,sort_order,date,minute,created_at,updated_at,category,moods,favorite)
    SELECT m.id,m.user_id,m.folder_id,m.title,m.content,m.sort_order,m.date,m.minute,m.created_at,m.updated_at,
      CASE WHEN substr(m.category,1,1)='[' THEN m.category ELSE json_array(m.category) END,m.moods,m.favorite
    FROM daily_memos m JOIN notes_folders f ON f.id=m.folder_id AND f.user_id=m.user_id
    WHERE length(trim(m.title))>0`).run();
  if (inserted.changes !== total) throw new Error("笔记标题或目录归属异常，已中止迁移");
  function transfer(source: string, target: string, fields: string) {
    const copied = db.prepare(`INSERT INTO ${target}(note_id,user_id,${fields})
      SELECT memo_id,user_id,${fields} FROM ${source}
      WHERE (memo_id,user_id) IN (SELECT id,user_id FROM daily_memos WHERE folder_id IS NOT NULL)`).run();
    const removed = db.prepare(`DELETE FROM ${source} WHERE memo_id IN
      (SELECT id FROM daily_memos WHERE folder_id IS NOT NULL)`).run();
    if (copied.changes !== removed.changes) throw new Error("笔记附件或作品关联归属异常");
  }
  if (hasImageTable(db)) transfer("daily_memo_images","notes_images",
    "id,position,name,path,bytes,width,height,sha256,created_at,deleted_at");
  if (hasMentions(db)) {
    db.exec(noteMentionsSchema);
    transfer("library_mentions","notes_mentions","position,item_id,title");
  }
  if (db.prepare("DELETE FROM daily_memos WHERE folder_id IS NOT NULL").run().changes !== total)
    throw new Error("笔记迁移数量校验失败");
}
