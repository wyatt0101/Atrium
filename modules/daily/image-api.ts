import { noteImages } from "../notes/schema";
import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { open, rename, writeFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { and, eq } from "drizzle-orm";
import sharp from "sharp";
import { db } from "@/core/db/client";
import { dailyMemoImages as images } from "./schema";
import { imageTypes, CHUNK_BYTES, MAX_IMAGE_BYTES, type ImageFormat } from "./image-model";
import { ImageError, imageInfo, imagePaths, type ImageRow } from "./images";
import { hasImageTable, migrateImages } from "./image-schema";
import { folderFor, openImage, processing } from "./image-files";
import { today } from "./date";

const missing = () => new ImageError("图片不存在", 404);
let migration: Promise<string | undefined> | undefined;
const fileOpts = { mode: 0o600, flag: "wx" };
const validExt: Record<string, ImageFormat> = {
  jpg: "jpg",
  jpeg: "jpg",
  png: "png",
  avif: "avif",
  webp: "webp",
  heic: "heic",
  heif: "heic",
};
const limit = 60_000_000;

async function begin(req: Request, userId: number) {
  const { name, bytes } = (await req.json().catch(() => null)) ?? {};
  if (!Number.isSafeInteger(bytes) || bytes <= 0 || bytes > MAX_IMAGE_BYTES)
    throw new ImageError("每张图片须在 50 MB 以内", 413);
  if (
    typeof name !== "string" ||
    name.length > 240 ||
    /[\\/\x00-\x1f]/.test(name) ||
    !Object.hasOwn(validExt, name.split(".").pop()!.toLowerCase())
  )
    throw new ImageError("请选择 JPEG、PNG、WebP、AVIF 或 HEIC 图片");
  if (!hasImageTable(db.$client)) {
    migration ??= migrateImages(db.$client).finally(() => {
      migration = undefined;
    });
    await migration;
  }
  const id = randomUUID();
  const path = `moments/${userId}/${today().slice(0, 7).replace("-", "/")}/${id}.part`;
  db.insert(images).values({ userId, id, path, name, bytes, createdAt: Date.now() }).run();
  const file = await open(await folderFor(path, true), "wx", 0o600);
  await file.close();
  return Response.json({ id }, { status: 201 });
}

async function decode(path: string, format: ImageFormat) {
  if (format === "heic") {
    const { default: heic } = await import("heic-decode");
    const { file } = await openImage(path);
    const buffer = await file.readFile().finally(() => file.close());
    const frames = await heic.all({ buffer });
    try {
      const frame = frames[0];
      const { width, height } = frame;
      if (width <= 0 || height <= 0 || width * height > limit) throw new ImageError("照片像素过大");
      const { data } = await frame.decode();
      return {
        width,
        height,
        image: sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), {
          raw: { width, height, channels: 4 },
        }),
      };
    } finally {
      frames.dispose();
    }
  }
  const image = sharp(await folderFor(path), { limitInputPixels: limit, failOn: "error" });
  const meta = await image.metadata();
  const actual =
    meta.format === "jpeg"
      ? "jpg"
      : meta.format === "heif" && meta.compression === "av1"
      ? "avif"
      : meta.format;
  if (actual !== format || (meta.pages ?? 1) > 1) throw new ImageError("格式与文件内容不符，或图片含动画");
  return { image: image.autoOrient(), width: meta.autoOrient.width, height: meta.autoOrient.height };
}

async function finish(row: ImageRow) {
  const format = validExt[row.name.split(".").pop()!.toLowerCase()];
  const path = row.path.slice(0, -5) + "." + format;
  const paths = imagePaths(path);
  const source = await folderFor(row.path);
  const hash = createHash("sha256");
  const { file } = await openImage(row.path);
  for await (const chunk of file.createReadStream()) hash.update(chunk);
  try {
    const { image, width, height } = await decode(row.path, format);
    const resize = (n: number) =>
      image.clone().resize({ width: n, height: n, fit: "inside", withoutEnlargement: true });
    const thumb = await resize(512).webp({ quality: 78 }).toBuffer();
    await writeFile(await folderFor(paths.thumb), thumb, fileOpts);
    if (paths.preview) {
      const view = await resize(2560).webp({ quality: 90 }).toBuffer();
      await writeFile(await folderFor(paths.preview), view, fileOpts);
    }
    await rename(source, await folderFor(path));
    const saved = db
      .update(images)
      .set({ path, width, height, sha256: hash.digest("hex"), createdAt: Date.now() })
      .where(and(eq(images.id, row.id), eq(images.userId, row.userId)))
      .returning()
      .get();
    return Response.json({ image: imageInfo(saved) });
  } catch (error) {
    if (error instanceof ImageError || (error as NodeJS.ErrnoException).code) throw error;
    throw new ImageError("图片无法解码，请确认文件完整且不超过 6000 万像素");
  }
}

// 单进程内只允许一个高内存解码任务，排队的请求只持有文件路径。
let queue = Promise.resolve();
async function append(req: Request, row: ImageRow) {
  const offset = new URL(req.url).searchParams.get("offset");
  const start = Number(offset),
    size = Math.min(CHUNK_BYTES, row.bytes - start);
  if (
    !offset ||
    !Number.isSafeInteger(start) ||
    start < 0 ||
    start % CHUNK_BYTES ||
    size <= 0 ||
    Number(req.headers.get("content-length")) !== size ||
    !req.body
  )
    throw new ImageError("分块大小或位置不正确");
  if (row.sha256 || row.memoId || row.deletedAt || row.createdAt <= Date.now() - 86400000) throw missing();
  if (processing.has(row.id)) throw new ImageError("图片正在处理", 409);
  processing.add(row.id);
  try {
    const data = Buffer.from(await req.arrayBuffer());
    if (data.length !== size) throw new ImageError("分块不完整");
    const file = await open(
      await folderFor(row.path),
      constants.O_WRONLY | constants.O_APPEND | constants.O_NOFOLLOW,
    );
    try {
      if ((await file.stat()).size !== start) throw new ImageError("上传进度不一致，请重试", 409);
      await file.writeFile(data);
    } finally {
      await file.close();
    }
    if (start + size !== row.bytes) return Response.json({ offset: start + size });
    const result = queue.then(() => finish(row));
    queue = result.then(
      () => {},
      () => {},
    );
    return await result;
  } finally {
    processing.delete(row.id);
  }
}

async function serve(row: ImageRow, variant: string) {
  if (!row.memoId || row.deletedAt || !row.sha256 || !["thumb", "view", "original", "download"].includes(variant))
    throw missing();
  const { thumb, preview } = imagePaths(row.path);
  const path = variant === "thumb" ? thumb : variant === "view" && preview ? preview : row.path;
  const { file, bytes } = await openImage(path);
  const type = path === row.path ? imageTypes[imageInfo(row).format] : "image/webp";
  const disposition =
    variant === "download"
      ? "attachment; filename*=UTF-8''" + encodeURIComponent(row.name).replace(/'/g, "%27")
      : "inline";
  return new Response(Readable.toWeb(file.createReadStream()) as ReadableStream<Uint8Array>, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": disposition,
      "Content-Length": String(bytes),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}

export async function imageApi(req: Request, uid: number, slug: string[]) {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") throw new ImageError("请在 Atrium 内操作", 403);
  if (
    req.method === "POST" &&
    slug.length === 1 &&
    req.headers.get("content-type")?.startsWith("application/json")
  )
    return begin(req, uid);
  if (!slug[1] || !hasImageTable(db.$client)) throw missing();
  const row = db
    .select()
    .from(images)
    .where(and(eq(images.id, slug[1]), eq(images.userId, uid)))
    .get();
  if (!row && req.method === "GET" && slug.length === 3 &&
      db.$client.prepare("SELECT 1 FROM sqlite_schema WHERE name='notes_images'").get()) {
    const note = db.select().from(noteImages)
      .where(and(eq(noteImages.id, slug[1]), eq(noteImages.userId, uid))).get();
    if (note) return serve(note, slug[2]);
  }
  if (!row) throw missing();
  if (req.method === "PUT" && slug.length === 2) return append(req, row);
  if (req.method === "GET" && slug.length === 3) return serve(row, slug[2]);
  throw missing();
}
