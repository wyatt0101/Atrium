import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import sharp from "sharp";
import type Database from "better-sqlite3";
import { dbPath } from "@/core/db/client";
import { hasLibrary } from "./migration";
import { LibraryError, type Kind } from "./model";
import { posterURL } from "./sources";

export const maxBytes = 8 * 1024 * 1024;
async function filePath(uid: number, name: string, create = false) {
  if (!/^[a-f0-9-]{36}\.webp$/.test(name)) throw new Error("无效的封面路径");
  let dir = dirname(dbPath);
  for (const part of ["uploads", "library", String(uid)]) {
    dir = join(dir, part);
    if (create)
      await mkdir(dir, { mode: 0o700 }).catch((e) => {
        if (e.code !== "EEXIST") throw e;
      });
    if (!(await lstat(dir)).isDirectory()) throw new Error("封面目录异常");
  }
  return join(dir, name);
}
// 搜索预览、编辑弹窗和保存复用同一份公开封面。个人上传的文件不进入缓存。
const recent = new Map<string, { expires: number; bytes: Buffer }>();
const pending = new Map<string, Promise<Buffer>>();
const cacheLimit = 12 * 1024 * 1024;
let cacheBytes = 0;

function cachedImage(url: string) {
  const hit = recent.get(url);
  if (hit && hit.expires > Date.now()) return Promise.resolve(hit.bytes);
  const task = pending.get(url);
  if (task) return task;
  const load = download(url)
    .then((bytes) => {
      if (hit && recent.delete(url)) cacheBytes -= hit.bytes.length;
      recent.set(url, { bytes, expires: Date.now() + 300_000 });
      cacheBytes += bytes.length;
      for (const [key, value] of recent) {
        if (cacheBytes <= cacheLimit && value.expires > Date.now()) break;
        recent.delete(key);
        cacheBytes -= value.bytes.length;
      }
      return bytes;
    })
    .finally(() => pending.delete(url));
  pending.set(url, load);
  return load;
}
export async function remoteImage(kind: Kind, key: string, alternate = "") {
  const first = posterURL(kind, key);
  if (typeof alternate !== "string") throw new LibraryError("封面编号有误");
  if (kind !== "book") return cachedImage(first);
  // 首选当前版本原有的大封面。无效编号换作品封面，单个版本则尝试中等尺寸。
  const fallback = alternate && alternate !== key ? posterURL(kind, alternate) : posterURL(kind, key, "M");
  const cached = recent.get(fallback);
  if (cached && cached.expires > Date.now() && (recent.get(first)?.expires ?? 0) <= Date.now())
    return cached.bytes;
  return cachedImage(first).catch(() => cachedImage(fallback));
}
async function download(url: string) {
  try {
    const options = { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(10000) } as const;
    let response = await fetch(url, options);
    // Open Library 会将已有封面重定向至 Internet Archive。
    for (
      let i = 0;
      url.startsWith("https://covers.openlibrary.org/") &&
      i < 4 &&
      response.status >= 300 &&
      response.status < 400;
      i++
    ) {
      const location = response.headers.get("location");
      if (!location) throw new Error();
      const next = new URL(location, response.url || url);
      if (
        next.protocol !== "https:" ||
        next.port ||
        next.username ||
        next.password ||
        !(
          next.hostname === "covers.openlibrary.org" ||
          next.hostname === "archive.org" ||
          next.hostname.endsWith(".archive.org")
        )
      )
        throw new Error();
      await response.body?.cancel();
      response = await fetch(next, options);
    }
    if (!response.ok || !response.body) throw new Error();
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > maxBytes) {
        await reader.cancel();
        throw new Error();
      }
      chunks.push(value);
    }
    return await normalize(Buffer.concat(chunks));
  } catch {
    throw new LibraryError("未能下载封面，请更换封面或移除后保存", 502);
  }
}
export async function normalize(data: Buffer) {
  try {
    const img = sharp(data, { limitInputPixels: 40000000, failOn: "error" });
    const { format, pages } = await img.metadata();
    if (!["jpeg", "png", "webp", "heif"].includes(format ?? "") || (pages && pages !== 1)) throw new Error();
    return await img
      .rotate()
      .resize({ width: 900, height: 1350, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 90 })
      .toBuffer();
  } catch {
    throw new LibraryError("图片无效，请选择 4000 万像素以内的静态 JPG、PNG、WebP 或 AVIF");
  }
}
export async function storeCover(uid: number, data: Buffer) {
  const name = randomUUID() + ".webp";
  await writeFile(await filePath(uid, name, true), data, { flag: "wx", mode: 0o600 });
  return name;
}
export async function readCover(uid: number, name: string) {
  const file = await open(await filePath(uid, name), constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await file.stat();
    if (!info.isFile() || info.nlink !== 1) throw new Error("无效封面");
    return await file.readFile();
  } finally {
    await file.close();
  }
}
export async function removeCover(uid: number, name: string) {
  try {
    await unlink(await filePath(uid, name));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") console.error("[library] 封面清理失败", e);
  }
}
export async function libraryFiles(source: Database.Database, uid: number) {
  if (!hasLibrary(source)) return [];
  const names = source
    .prepare("SELECT cover FROM library_items WHERE user_id=? AND cover IS NOT NULL")
    .pluck()
    .all(uid) as string[];
  const files = [];
  for (const name of names) {
    const info = await lstat(await filePath(uid, name));
    if (!info.isFile() || !info.size || info.nlink !== 1) throw new Error("封面文件校验失败");
    files.push({ path: "library/" + uid + "/" + name, bytes: info.size });
  }
  return files;
}
