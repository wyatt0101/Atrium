import { constants } from "node:fs";
import { lstat, mkdir, open, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import { db, dbPath } from "@/core/db/client";
import { hasImageTable } from "./image-schema";
import { imagePaths } from "./images";

const base = join(dirname(dbPath), "uploads");
export const processing = new Set<string>();
const day = 86400000;

export async function folderFor(relative: string, create = false) {
  if (!/^moments\/\d+\/\d{4}\/\d{2}\/([a-f0-9-]{36})([-.][a-z.]+)?$/.test(relative))
    throw new Error("无效的图片路径");
  let dir = dirname(base);
  for (const part of ["uploads", ...relative.split("/").slice(0, -1)]) {
    dir = join(dir, part);
    if (create)
      await mkdir(dir, { mode: 0o700 }).catch((e) => {
        if (e.code !== "EEXIST") throw e;
      });
    if (!(await lstat(dir)).isDirectory()) throw new Error("图片目录异常");
  }
  return join(base, relative);
}

export async function openImage(path: string) {
  const file = await open(await folderFor(path), constants.O_RDONLY | constants.O_NOFOLLOW);
  const info = await file.stat();
  if (!info.isFile() || info.nlink !== 1) {
    await file.close();
    throw new Error("图片文件异常");
  }
  return { file, bytes: info.size };
}

const expired = `memo_id IS NULL AND
 ((deleted_at IS NULL AND created_at <= ?) OR deleted_at <= ?)`;
export async function collectImages(now = Date.now()) {
  if (!hasImageTable(db.$client)) return;
  const cutoff = [now - day, now - 30 * day];
  const rows = db.$client.prepare("SELECT id,path FROM daily_memo_images WHERE " + expired).all(...cutoff) as {
    id: string;
    path: string;
  }[];
  for (const { id, path } of rows) {
    if (processing.has(id)) continue;
    // 先认领过期文件，关联操作同时拒绝所有已过期的临时图片。
    processing.add(id);
    try {
      const owned = db.$client
        .prepare("SELECT 1 FROM daily_memo_images WHERE id=? AND " + expired)
        .get(id, ...cutoff);
      if (!owned) continue;
      const paths = Object.values(imagePaths(path));
      if (path.endsWith(".part")) {
        const stem = path.slice(0, -5);
        paths.push(
          stem + "-preview.webp",
          ...["jpg", "png", "webp", "heic", "avif"].map((ext) => stem + "." + ext),
        );
      }
      for (const key of paths)
        if (key) {
          try {
            await unlink(await folderFor(key));
          } catch (e) {
            if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
          }
        }
      db.$client.prepare("DELETE FROM daily_memo_images WHERE id=? AND " + expired).run(id, ...cutoff);
    } finally {
      processing.delete(id);
    }
  }
}
const service = globalThis as typeof globalThis & { memoCleanup?: NodeJS.Timeout };
export function scheduleCleanup() {
  if (service.memoCleanup) return;
  const run = () => void collectImages().catch((e) => console.error("[memo cleanup]", e));
  service.memoCleanup = setInterval(run, 3600000).unref();
  run();
}
