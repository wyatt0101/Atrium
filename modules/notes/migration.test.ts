import assert from "node:assert/strict";
import { test } from "node:test";
import Database from "better-sqlite3";
import { mentionsSchema, withMentions } from "../../core/data/mentions";
import { needsSplit, splitNotes } from "./migration";

test("迁移拒绝跨账户目录，保留作品位置、单标签和同名普通 Moment", t => {
  const db = new Database(":memory:");
  t.after(() => db.close());
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY);
    INSERT INTO users VALUES(1),(2);
    CREATE TABLE notes_folders(id INTEGER PRIMARY KEY,user_id);
    INSERT INTO notes_folders VALUES(3,2);
    CREATE TABLE daily_memos(id,user_id,folder_id,title,content,sort_order,date,minute,created_at,updated_at,category,moods,favorite);
    INSERT INTO daily_memos VALUES
      (1,1,3,'第一课','读 @沙丘',4,'2026-12-28',17,12,13,'study','[]',1),
      (2,1,null,'第一课','读 @沙丘',0,'2026-12-28',18,12,13,'study','[]',0);
    CREATE TABLE library_items(id TEXT PRIMARY KEY,user_id,title);
    INSERT INTO library_items VALUES('book',1,'沙丘');
    ${mentionsSchema}
    INSERT INTO library_mentions VALUES(1,1,2,'book','沙丘'),(1,2,2,'book','沙丘');
  `);
  const run = db.transaction(() => splitNotes(db));
  assert.throws(() => run(), /归属/);
  assert.equal(db.prepare("SELECT count(*) FROM daily_memos").pluck().get(),2);
  db.exec("UPDATE notes_folders SET user_id=1");
  run();
  assert.equal(needsSplit(db),false);
  run();
  assert.deepEqual(db.prepare("SELECT id,sort_order,category,favorite FROM notes_entries").all(),
    [{id:1, sort_order:4, category:'["study"]', favorite:1}]);
  assert.deepEqual(db.prepare("SELECT id FROM daily_memos").pluck().all(),[2]);
  for (const [id,source] of [[1,"note"],[2,"memo"]] as const) {
    const [row] = withMentions(db,1,[{id,content:"读 @沙丘"}],false,source);
    assert.deepEqual(row.mentions,[{itemId:"book",start:2,title:"沙丘"}]);
  }
});
