import { shanghai } from "@/core/finance/model";
import { randomUUID } from "node:crypto";
import { and, desc, eq, count } from "drizzle-orm";
import { db } from "@/core/db/client";
import type { ModuleApiHandler } from "@/core/module-types";
import { hasLibrary, migrateLibrary } from "./migration";
import { libraryItems as items } from "./schema";
import { isKind, parseEntry, LibraryError, type Item } from "./model";
import { details, search } from "./sources";
import { remoteImage, normalize, storeCover, removeCover, readCover, maxBytes } from "./covers";

const owner = (uid: number) => eq(items.userId, uid);
const where = (uid: number, id: string) => and(owner(uid), eq(items.id, id));
function visible(row: typeof items.$inferSelect): Item {
  // 数据库每个整数单位表示半星，界面和接口使用五星制。已放弃的作品仍能在想看或想读中找到。
  const { userId, started, finished, status, rating, ...item } = row;
  void userId;
  void started;
  void finished;
  return {
    ...item,
    status: status === "dropped" ? "wish" : status,
    rating: rating === null ? null : rating / 2,
  };
}
export function libraryCount(uid: number) {
  return hasLibrary(db.$client) ? db.select({ n: count() }).from(items).where(owner(uid)).get()!.n : 0;
}
export function list(uid: number) {
  return hasLibrary(db.$client)
    ? db.select().from(items).where(owner(uid)).orderBy(desc(items.updatedAt)).all().map(visible)
    : [];
}
export function activePreview(uid: number) {
  if (!hasLibrary(db.$client)) return [];
  return db
    .select()
    .from(items)
    .where(and(owner(uid), eq(items.status, "active")))
    .orderBy(desc(items.updatedAt), desc(items.id))
    .limit(3)
    .all()
    .map(visible);
}
function find(uid: number, id: string) {
  const row = hasLibrary(db.$client) && db.select().from(items).where(where(uid, id)).get();
  if (!row) throw new LibraryError("找不到这部作品", 404);
  return row;
}
function json(value: unknown, headers: Record<string, string> = {}) {
  return Response.json(value, { headers: { "Cache-Control": "private, no-store", ...headers } });
}
function image(data: Buffer) {
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
function handle(handler: ModuleApiHandler): ModuleApiHandler {
  return async (req, ctx) => {
    try {
      return await handler(req, ctx);
    } catch (e) {
      if (e instanceof LibraryError) return Response.json({ error: e.message }, { status: e.status });
      throw e;
    }
  };
}
const get = handle(async (req, { user: { id: uid }, slug }) => {
  const path = slug.join("/");
  if (path === "choices")
    return json(
      hasLibrary(db.$client)
        ? db
            .select({
              id: items.id,
              title: items.title,
              kind: items.kind,
              year: items.year,
              creator: items.creator,
            })
            .from(items)
            .where(owner(uid))
            .orderBy(desc(items.updatedAt))
            .all()
        : [],
    );
  if (path === "items") return json(list(uid));
  if (path === "export")
    return json(
      {
        version: 2,
        module: "library",
        exportedAt: new Date().toISOString(),
        items: list(uid).map((row) => ({
          ...row,
          cover: row.cover ? "uploads/library/" + uid + "/" + row.cover : null,
        })),
      },
      { "Content-Disposition": 'attachment; filename="atrium-library.json"' },
    );
  if (slug[0] === "items" && slug.length === 2) return json(visible(find(uid, slug[1])));
  if (slug[0] === "covers" && slug.length === 2) {
    const row = find(uid, slug[1]);
    if (row.cover) {
      try {
        return image(await readCover(uid, row.cover));
      } catch {
        throw new LibraryError("找不到封面文件", 404);
      }
    }
    throw new LibraryError("没有封面", 404);
  }
  const p = new URL(req.url).searchParams;
  const kind = p.get("kind");
  if (!isKind(kind)) throw new LibraryError("无效的作品类型");
  if (path === "search") return json(await search(kind, p.get("q")?.trim() || ""));
  if (path === "details") return json(await details(kind, p.get("id") || "", p.get("edition") || ""));
  if (path === "preview")
    return image(await remoteImage(kind, p.get("poster") || "", p.get("alternate") || ""));
  throw new LibraryError("未知地址", 404);
});
async function payload(req: Request) {
  const type = req.headers.get("content-type") || "";
  if (!type.startsWith("application/json") && !type.startsWith("multipart/form-data"))
    throw new LibraryError("请求格式有误");
  const limit = (type.startsWith("multipart/") ? maxBytes : 0) + 128 * 1024;
  if (Number(req.headers.get("content-length")) > limit)
    throw new LibraryError("作品资料过大，封面不能超过 8 MB");
  if (!req.body) throw new LibraryError("缺少作品资料");
  // 分块请求也须限制总大小，避免在解析表单时无限制分配内存。
  let length = 0;
  const stream = req.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        length += chunk.length;
        if (length > limit) throw new LibraryError("作品资料过大，封面不能超过 8 MB");
        controller.enqueue(chunk);
      },
    }),
  );
  const payload = new Response(stream, { headers: { "Content-Type": type } });
  try {
    let file: FormDataEntryValue | null = null;
    let data;
    if (type.startsWith("application/json")) data = await payload.json();
    else {
      const form = await payload.formData();
      data = JSON.parse(String(form.get("entry")));
      file = form.get("cover");
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error();
    return { data, file };
  } catch (e) {
    if (e instanceof LibraryError) throw e;
    throw new LibraryError("无效的作品资料");
  }
}
const save = handle(async (req, { user: { id: uid }, slug }) => {
  const create = req.method === "POST";
  if (slug[0] !== "items" || slug.length !== (create ? 1 : 2)) throw new LibraryError("未知地址", 404);
  const { data, file } = await payload(req);
  const old = create ? null : find(uid, slug[1]);
  if (old && data.updatedAt !== old.updatedAt)
    throw new LibraryError("作品已在其他设备更新，请重新打开后再编辑", 409);
  const entry = parseEntry({ ...(old ? visible(old) : {}), ...data });
  if (old && (entry.kind !== old.kind || entry.externalId !== old.externalId))
    throw new LibraryError("作品来源和类型不可更改");
  let cover = old?.cover ?? null;
  let bytes: Buffer | undefined;
  if (file) {
    if (typeof file === "string" || file.size > maxBytes) throw new LibraryError("请选择不超过 8 MB 的封面");
    bytes = await normalize(Buffer.from(await file.arrayBuffer()));
  } else if (data.poster) {
    if (typeof data.poster !== "string") throw new LibraryError("无效的封面");
    bytes = await remoteImage(entry.kind, data.poster, data.alternatePoster);
  } else if (data.removeCover === true) cover = null;
  await migrateLibrary(db.$client);
  if (bytes) cover = await storeCover(uid, bytes);
  let row;
  try {
    const updatedAt = Math.max(Date.now(), (old?.updatedAt ?? 0) + 1);
    const rating = entry.rating === null ? null : entry.rating * 2;
    // 只记录进入已完成状态的日期，修改评分和旧作品资料不会改变完成日期。
    const finished = entry.status !== "done" ? "" : old?.status === "done" ? old.finished : shanghai().date;
    const values = { ...entry, rating, cover, updatedAt, finished };
    row = old
      ? db
          .update(items)
          .set(values)
          .where(and(where(uid, old.id), eq(items.updatedAt, old.updatedAt)))
          .returning()
          .get()
      : db
          .insert(items)
          .values({ ...values, started: "", id: randomUUID(), userId: uid, createdAt: updatedAt })
          .returning()
          .get();
    if (!row) throw new LibraryError("作品已更新，请刷新后重试", 409);
  } catch (e) {
    if (bytes && cover) await removeCover(uid, cover);
    if (e instanceof Error && /UNIQUE constraint failed: library_items/.test(e.message))
      throw new LibraryError("这部作品已在你的收藏中", 409);
    throw e;
  }
  if (old?.cover && old.cover !== cover) await removeCover(uid, old.cover);
  return json(visible(row));
});
const del = handle(async (req, { slug, user: { id: uid } }) => {
  if (slug[0] !== "items" || slug.length !== 2) throw new LibraryError("未知地址", 404);
  const old = find(uid, slug[1]);
  const version = new URL(req.url).searchParams.get("updatedAt");
  if (version !== String(old.updatedAt)) throw new LibraryError("作品已更新，请重新打开后删除", 409);
  db.delete(items).where(where(uid, old.id)).run();
  if (old.cover) await removeCover(uid, old.cover);
  return json({ id: old.id });
});
export const api = { GET: get, POST: save, PATCH: save, DELETE: del };
