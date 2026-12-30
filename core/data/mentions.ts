import type Database from "better-sqlite3";

export type Mention = { itemId: string; start: number; title: string };
export class MentionError extends Error {}
export const mentionsSchema = `
CREATE TABLE IF NOT EXISTS library_mentions(
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 memo_id INTEGER NOT NULL, position INTEGER NOT NULL,
 item_id TEXT NOT NULL REFERENCES library_items(id) ON DELETE CASCADE,
 title TEXT NOT NULL, PRIMARY KEY(user_id,memo_id,position)
);
CREATE INDEX IF NOT EXISTS library_mentions_item ON library_mentions(user_id,item_id,memo_id);
`;
export const taskMentionsSchema = `
CREATE TABLE IF NOT EXISTS library_task_mentions(
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 task_id INTEGER NOT NULL, position INTEGER NOT NULL,
 item_id TEXT NOT NULL REFERENCES library_items(id) ON DELETE CASCADE,
 title TEXT NOT NULL, PRIMARY KEY(user_id,task_id,position)
);
CREATE INDEX IF NOT EXISTS library_task_mentions_item ON library_task_mentions(user_id,item_id,task_id);
`;
const quickMentionsSchema = `
CREATE TABLE IF NOT EXISTS library_quick_mentions(
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 quick_id INTEGER NOT NULL REFERENCES daily_quick_tasks(id) ON DELETE CASCADE,
 position INTEGER NOT NULL,
 item_id TEXT NOT NULL REFERENCES library_items(id) ON DELETE CASCADE,
 title TEXT NOT NULL, PRIMARY KEY(user_id,quick_id,position)
);
CREATE INDEX IF NOT EXISTS library_quick_mentions_item ON library_quick_mentions(user_id,item_id,quick_id);
`;
export const noteMentionsSchema = mentionsSchema
  .replaceAll("library_mentions", "notes_mentions")
  .replaceAll("memo_id", "note_id");
const sources = {
  note: { table: "notes_mentions", schema: noteMentionsSchema },
  memo: { table: "library_mentions", schema: mentionsSchema },
  task: { table: "library_task_mentions", schema: taskMentionsSchema },
  quick: { table: "library_quick_mentions", schema: quickMentionsSchema },
};
type Source = keyof typeof sources;
function table(source: Source) {
  return sources[source].table;
}
export function hasMentions(db: Database.Database, source: Source = "memo") {
  return !!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table(source));
}
export function itemTitle(db: Database.Database, uid: number, id: string) {
  if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='library_items'").get()) return;
  return db.prepare("SELECT title FROM library_items WHERE user_id=? AND id=?").pluck().get(uid, id) as
    | string
    | undefined;
}

// 在写入任务或 Moment 的同一事务中调用。未选择候选项的 @ 与邮件地址保持普通文本。
export function saveMentions(
  db: Database.Database,
  uid: number,
  record: number,
  content: string,
  input: unknown,
  source: Source = "memo",
) {
  if (!Array.isArray(input) || input.length > 100) throw new MentionError("每条记录最多关联 100 次作品");
  if (hasMentions(db, source)) db.prepare(`DELETE FROM ${table(source)} WHERE user_id=? AND ${source}_id=?`).run(uid, record);
  if (!input.length) return;
  if (!hasMentions(db, source)) db.exec(sources[source].schema);
  let end = 0;
  const insert = db.prepare(
    `INSERT INTO ${table(source)}(user_id,${source}_id,position,item_id,title) VALUES (?,?,?,?,?)`,
  );
  for (const m of input) {
    if (!m || typeof m.itemId !== "string" || !Number.isSafeInteger(m.start) || m.start < end)
      throw new MentionError("作品标记位置有误");
    const title = itemTitle(db, uid, m.itemId);
    if (!title || !content.startsWith("@" + title, m.start))
      throw new MentionError("关联作品已变更，请重新选择");
    insert.run(uid, record, m.start, m.itemId, title);
    end = m.start + title.length + 1;
  }
}

// 按当前作品名展示，保留原文用于删除作品后的纯文本回退。位置沿用 textarea 的 UTF-16 偏移。
export function withMentions<T extends { id: number; content: string }>(
  db: Database.Database,
  uid: number,
  memos: T[],
  all = false,
  source: Source = "memo",
) {
  const links = new Map<number, (Mention & { saved: string })[]>();
  if (memos.length && hasMentions(db, source)) {
    const ids = all ? [] : memos.map((m) => m.id);
    const rows = db
      .prepare(
        `SELECT m.${source}_id AS recordId,m.position AS start,m.item_id AS itemId,m.title AS saved,i.title
 FROM ${table(source)} m JOIN library_items i ON i.id=m.item_id AND i.user_id=m.user_id
 WHERE m.user_id=? ${
   all ? "" : `AND m.${source}_id IN (` + ids.map(() => "?").join(",") + ")"
 } ORDER BY m.${source}_id,m.position`,
      )
      .all(uid, ...ids) as (Mention & { recordId: number; saved: string })[];
    for (const row of rows) {
      const group = links.get(row.recordId) ?? [];
      group.push(row);
      links.set(row.recordId, group);
    }
  }
  return memos.map((m) => {
    const mentions: Mention[] = [];
    let cursor = 0,
      content = "";
    for (const link of links.get(m.id) ?? []) {
      if (!m.content.startsWith("@" + link.saved, link.start)) continue;
      content += m.content.slice(cursor, link.start);
      mentions.push({ itemId: link.itemId, title: link.title, start: content.length });
      content += "@" + link.title;
      cursor = link.start + link.saved.length + 1;
    }
    return { ...m, content: content + m.content.slice(cursor), mentions };
  });
}

export function withTaskMentions<T extends { id: number; title: string }>(
  db: Database.Database, uid: number, tasks: T[], all = false, source: "task" | "quick" = "task",
) {
  const linked = withMentions(db, uid, tasks.map(({ id, title }) => ({ id, content: title })), all, source);
  return tasks.map((task, i) => ({ ...task, title: linked[i].content, mentions: linked[i].mentions }));
}
