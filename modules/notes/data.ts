import { and, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "@/core/db/client";
import { dailyMemoImages as staging } from "../daily/schema";
import { imageIds, withImages } from "../daily/images";
import { saveMentions, withMentions } from "@/core/data/mentions";
import { today } from "../daily/date";
import { folders, entries, noteImages } from "./schema";
import { byOrder, trail, type Note } from "./model";

export class NotesError extends Error {}

export function directories(uid: number) {
  return db.select().from(folders).where(eq(folders.userId, uid)).all().sort(byOrder);
}

export function recentFolders(uid: number) {
  const m = entries;
  return db.select({ id: m.folderId }).from(m)
    .where(eq(m.userId, uid))
    .groupBy(m.folderId).orderBy(sql`max(${m.updatedAt}) desc`).limit(3)
    .all().map(row => row.id);
}

export function noteIndex(uid: number): Note[] {
  const m = entries;
  return db.select({ id: m.id, title: m.title, folderId: m.folderId, sortOrder: m.sortOrder, updatedAt: m.updatedAt })
    .from(m).where(eq(m.userId, uid)).all()
    .map(row => ({...row, updatedAt:row.updatedAt.getTime()}))
    .sort(byOrder);
}

function validFolder(uid: number, id: unknown) {
  if (id === null) return null;
  if (typeof id !== "number" || !Number.isSafeInteger(id) || !directories(uid).some(f => f.id === id))
    throw new NotesError("目录不存在，请重新选择");
  return id;
}

function noteFields(uid: number, input: { title?: unknown; folderId?: unknown },
  previous?: { title: string | null; folderId: number | null }) {
  const raw = input.title === undefined ? previous?.title ?? null : input.title;
  if (raw !== null && (typeof raw !== "string" || raw.length > 160 || /[\r\n]/.test(raw)))
    throw new NotesError("标题须在 160 字以内，不能换行");
  const title = raw?.trim() || null;
  const folderId = validFolder(uid, input.folderId === undefined ? previous?.folderId ?? null : input.folderId);
  if (!folderId || !title) throw new NotesError("请选择目录并填写笔记标题");
  if (folderId === previous?.folderId) return { title, folderId };
  const sortOrder = db.select({ n: sql<number>`coalesce(max(sort_order), -1) + 1` })
    .from(entries).where(and(eq(entries.userId, uid), eq(entries.folderId, folderId))).get()!.n;
  return { title, folderId, sortOrder };
}

export function manage(uid: number, body: Record<string, unknown>) {
  return db.transaction(() => {
    const { action, id, kind, order } = body;
    if (action === "saveNote" || action === "deleteNote") return writeNote(uid, body);
    const all = directories(uid);
    const now = Date.now();
    const folder = all.find(f => f.id === id);
    const target = () => validFolder(uid, body.parentId);
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const whereFolder = (key: number) => and(eq(folders.userId, uid), eq(folders.id, key));
    const whereNote = (key: number) => and(eq(entries.userId, uid), eq(entries.id, key));
    if (action === "create" || action === "rename") {
      if (!name || name.length > 100) throw new NotesError("请输入 1 至 100 字的目录名称");
      if (action === "create") {
        const parentId = target();
        const sortOrder = (all.filter(f => f.parentId === parentId).at(-1)?.sortOrder ?? -1) + 1;
        return db.insert(folders).values({ userId: uid, parentId, name, sortOrder, createdAt: now, updatedAt: now }).returning().get();
      }
      if (!folder) throw new NotesError("找不到目录");
      db.update(folders).set({ name, updatedAt: now }).where(whereFolder(folder.id)).run();
    } else if (action === "remove") {
      if (!folder) throw new NotesError("找不到目录");
      if (all.some(f => f.parentId === folder.id) || noteIndex(uid).some(n => n.folderId === folder.id))
        throw new NotesError("请先移走目录中的笔记和子目录");
      db.delete(folders).where(whereFolder(folder.id)).run();
    } else if (action === "move" && kind === "note") {
      const note = noteIndex(uid).find(n => n.id === id);
      if (!note) throw new NotesError("找不到笔记");
      const fields = noteFields(uid, { folderId: target() }, note);
      db.update(entries).set(fields).where(whereNote(note.id)).run();
    } else if (action === "move" && kind === "folder" && folder) {
      const parentId = target();
      if (trail(all, parentId).some(f => f.id === folder.id)) throw new NotesError("不能移入自身或子目录");
      const sortOrder = (all.filter(f => f.parentId === parentId).at(-1)?.sortOrder ?? -1) + 1;
      db.update(folders).set({ parentId, sortOrder, updatedAt: now }).where(whereFolder(folder.id)).run();
    } else if (action === "sort" && (kind === "folder" || kind === "note")) {
      const parent = target();
      const siblings = kind === "folder" ? all.filter(f => f.parentId === parent) : noteIndex(uid).filter(n => n.folderId === parent);
      const keys = new Set(siblings.map(s => s.id));
      if (!Array.isArray(order) || order.length !== keys.size || !order.every(k => keys.delete(k)))
        throw new NotesError("目录已变化，请刷新后重试");
      order.forEach((key, sortOrder) => {
        if (kind === "folder") db.update(folders).set({ sortOrder }).where(whereFolder(key)).run();
        else db.update(entries).set({ sortOrder }).where(whereNote(key)).run();
      });
    } else throw new NotesError("无效的操作");
    return null;
  });
}

export function searchNotes(uid: number, query: string) {
  const m = entries;
  return db.select({ id: m.id }).from(m).where(and(eq(m.userId, uid),
    sql`(instr(lower(${m.title}), lower(${query})) OR instr(lower(${m.content}), lower(${query})))`))
    .all().map(row => row.id);
}

export function readNote(uid: number, id: number) {
  const row = db.select().from(entries).where(and(eq(entries.userId, uid), eq(entries.id, id))).get();
  if (!row) return;
  const minute = row.minute ?? row.createdAt.getHours()*60 + row.createdAt.getMinutes();
  const { title, content, folderId, date, updatedAt } = row;
  const note = { id, title, content, folderId, date, minute, updatedAt: updatedAt.getTime() };
  return withMentions(db.$client, uid, withImages(uid, [note], false, true), false, "note")[0];
}

// 文件上传完成后才在同一事务中转移归属。删除的附件回到统一的延迟清理队列。
function attach(uid: number, id: number, ids: string[]) {
  const owns = and(eq(noteImages.userId, uid), eq(noteImages.memoId, id));
  const current = db.select().from(noteImages).where(owns).all();
  for (const row of current) {
    const position = ids.indexOf(row.id);
    if (position < 0) {
      db.insert(staging).values({ ...row, memoId: null, deletedAt: Date.now() }).run();
      db.delete(noteImages).where(and(owns, eq(noteImages.id, row.id))).run();
    } else {
      db.update(noteImages).set({position}).where(and(owns, eq(noteImages.id, row.id))).run();
    }
  }
  for (const [position, key] of ids.entries()) {
    if (current.some(row => row.id === key)) continue;
    const file = db.delete(staging).where(and(eq(staging.userId, uid), eq(staging.id, key),
      sql`${staging.memoId} IS NULL AND ${staging.deletedAt} IS NULL AND ${staging.createdAt} > ${Date.now()-86400000}`,
      isNotNull(staging.sha256))).returning().get();
    if (!file) throw new NotesError("图片已失效，请重新选择");
    db.insert(noteImages).values({...file, memoId: id, position}).run();
  }
}

function writeNote(uid: number, body: Record<string, unknown>) {
  const {id, content} = body;
  const where = and(eq(entries.userId, uid), eq(entries.id, typeof id === "number" ? id : -1));
  const previous = id === undefined ? undefined : db.select().from(entries).where(where).get();
  if (id !== undefined && !previous) throw new NotesError("找不到笔记");
  if (body.action === "deleteNote") {
    if (!previous) throw new NotesError("找不到笔记");
    attach(uid, previous.id, []);
    saveMentions(db.$client, uid, previous.id, "", [], "note");
    db.delete(entries).where(where).run();
    return null;
  }
  const fields = noteFields(uid, body, previous);
  const ids = imageIds(body.imageIds);
  if (typeof content !== "string" || (!content.trim() && !(ids ?? (previous && readNote(uid,previous.id)?.images))?.length))
    throw new NotesError("请添加文字或图片");
  const now = new Date();
  const values = {...fields, content, updatedAt: now};
  const row = previous
    ? db.update(entries).set(values).where(where).returning().get()
    : db.insert(entries).values({...values, userId: uid, date: today(), minute: now.getHours()*60+now.getMinutes()}).returning().get();
  if (ids) attach(uid, row.id, ids);
  saveMentions(db.$client, uid, row.id, content, body.mentions ?? [], "note");
  return readNote(uid, row.id)!;
}
