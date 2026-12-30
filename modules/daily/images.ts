import { noteImages } from "../notes/schema";
import type Database from "better-sqlite3";
import { and, asc, desc, eq, inArray, isNull, isNotNull, sql } from "drizzle-orm";
import { db } from "@/core/db/client";
import { dailyMemoImages as dailyImages, dailyMemos as memos } from "./schema";
import { hasImageTable } from "./image-schema";
import { MAX_IMAGES, type MemoImage, type ImageFormat } from "./image-model";

const images = dailyImages;
export type ImageRow = typeof images.$inferSelect;
export class ImageError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

export function imageInfo(row: ImageRow): MemoImage {
  const { id, name, width, height, bytes, path } = row;
  return { id, name, width: width!, height: height!, bytes, format: path.split(".").at(-1) as ImageFormat };
}

export function imagePaths(path: string) {
  const stem = path.replace(/\.[^.]+$/, "");
  return {
    original: path,
    thumb: stem + "-thumb.webp",
    preview: path.endsWith(".heic") ? stem + "-preview.webp" : undefined,
  };
}

export function withImages<T extends { id: number }>(uid: number, memos: T[], all = false, notes = false) {
  const images = notes ? noteImages : dailyImages;
  const grouped = new Map<number, MemoImage[]>();
  if (memos.length && (notes || hasImageTable(db.$client))) {
    const rows = db
      .select()
      .from(images)
      .where(
        and(
          eq(images.userId, uid),
          isNull(images.deletedAt),
          all
            ? isNotNull(images.memoId)
            : inArray(
                images.memoId,
                memos.map((m) => m.id),
              ),
        ),
      )
      .orderBy(asc(images.position))
      .all();
    for (const row of rows) {
      const list = grouped.get(row.memoId!) ?? [];
      list.push(imageInfo(row));
      grouped.set(row.memoId!, list);
    }
  }
  return memos.map((m) => ({ ...m, images: grouped.get(m.id) ?? [] }));
}

export function imageIds(value: unknown): string[] | undefined {
  if (value === undefined) return;
  if (
    !Array.isArray(value) ||
    value.length > MAX_IMAGES ||
    new Set(value).size !== value.length ||
    !value.every((id) => typeof id === "string" && /^[a-f0-9-]{36}$/.test(id))
  )
    throw new ImageError("每条记录最多 9 张图片，不能重复");
  return value;
}

// 在创建、编辑或删除 Moment 的同一个 SQLite 事务内调用。
export function linkImages(
  uid: number,
  memoId: number,
  ids: string[] | undefined,
  content: string,
  deleting = false,
) {
  const installed = hasImageTable(db.$client);
  const owns = and(eq(images.userId, uid), eq(images.memoId, memoId), isNull(images.deletedAt));
  const existing = installed ? db.select({ id: images.id }).from(images).where(owns).all() : [];
  if (!deleting && !content.trim() && !(ids?.length ?? existing.length))
    throw new ImageError("请添加文字或图片");
  if (ids === undefined) return;
  if (ids.length && !installed) throw new ImageError("请重新上传图片");
  const removed = existing.map((r) => r.id).filter((id) => !ids.includes(id));
  if (removed.length)
    db.update(images)
      .set({ memoId: null, deletedAt: Date.now() })
      .where(and(owns, inArray(images.id, removed)))
      .run();
  for (const [position, id] of ids.entries()) {
    const { changes } = db
      .update(images)
      .set({ memoId, position })
      .where(
        and(
          eq(images.userId, uid),
          eq(images.id, id),
          isNull(images.deletedAt),
          isNotNull(images.sha256),
          sql`(${images.memoId} = ${memoId} OR (${images.memoId} IS NULL AND ${images.createdAt} > ${
            Date.now() - 86400000
          }))`,
        ),
      )
      .run();
    if (!changes) throw new ImageError("图片已失效或不可用，请重新选择");
  }
}

// 备份从快照取清单，避免把暂存或已移除的文件加入 ZIP。
export function publishedFiles(source: Database.Database, uid: number) {
  const rows = (table: string, parent: string, key: string) => source.prepare(
    `SELECT i.id,i.path,i.bytes,i.sha256 FROM ${table} i
     JOIN ${parent} m ON m.id=i.${key} AND i.user_id=m.user_id
     WHERE i.user_id=? AND i.deleted_at IS NULL ORDER BY i.${key},i.position`
  ).all(uid) as { id: string; path: string; bytes: number; sha256: string }[];
  const files = hasImageTable(source) ? rows("daily_memo_images","daily_memos","memo_id") : [];
  if (source.prepare("SELECT 1 FROM sqlite_schema WHERE name='notes_images'").get())
    files.push(...rows("notes_images","notes_entries","note_id"));
  return files;
}

// 按记录日期（包括补记）排列，月份与分页都只统计当前账号已发布的图片。
function photosFor(uid: number) {
  return and(eq(images.userId, uid), eq(memos.userId, uid), isNull(images.deletedAt), isNotNull(images.sha256));
}
const recordedMonth = sql<string>`substr(${memos.date}, 1, 7)`;
export function listPhotos(uid: number, limit: number, month = "all", offset = 0) {
  if (!hasImageTable(db.$client)) return [];
  return db
    .select({ image: images, date: memos.date, minute: memos.minute, favorite: memos.favorite })
    .from(images)
    .innerJoin(memos, eq(memos.id, images.memoId))
    .where(and(photosFor(uid), month === "all" ? undefined : eq(recordedMonth, month)))
    .orderBy(desc(memos.date), desc(memos.minute), desc(memos.id), asc(images.position), asc(images.id))
    .limit(limit)
    .offset(offset)
    .all()
    .map(({ image, ...meta }) => ({ ...imageInfo(image), ...meta }));
}

export function photoArchive(uid: number, month: string, page: number) {
  const pageSize = 60;
  const months = hasImageTable(db.$client)
    ? db
        .select({ key: recordedMonth, count: sql<number>`count(*)` })
        .from(images)
        .innerJoin(memos, eq(memos.id, images.memoId))
        .where(photosFor(uid))
        .groupBy(recordedMonth)
        .orderBy(desc(recordedMonth))
        .all()
    : [];
  const total = months.reduce((sum, m) => sum + m.count, 0);
  const count = month === "all" ? total : months.find((m) => m.key === month)?.count ?? 0;
  return {
    total,
    months,
    pages: Math.ceil(count / pageSize),
    photos: listPhotos(uid, pageSize, month, (page - 1) * pageSize),
  };
}
