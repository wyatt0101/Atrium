import Database from "better-sqlite3";
import { constants, createReadStream, createWriteStream } from "node:fs";
import { lstat, mkdtemp, open, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ZipFile } from "yazl";
import { db, dbPath } from "@/core/db/client";
import { publishedFiles, imagePaths } from "@/modules/daily/images";
import { hasImageTable } from "@/modules/daily/image-schema";
import { libraryFiles } from "@/modules/library/covers";
import { folderFor } from "@/modules/daily/image-files";
import type { User } from "@/core/module-types";

// 个人实例无需额外配置。对实际要下载的副本也做一次检查，防止旧备份包含其他账号。
function belongsTo(database: Database.Database, user: User) {
  const accounts = database.prepare("SELECT id, username FROM users LIMIT 2").all() as User[];
  return accounts.length === 1 && accounts[0].id === user.id && accounts[0].username === user.username;
}

export function isPersonalInstance(user: User) {
  return belongsTo(db.$client, user);
}

const uploads = join(dirname(dbPath), "uploads");
const historyDir = () => resolve(process.env.ATRIUM_BACKUP_DIR?.trim() || "/opt/atrium-backups");
const filePattern = /^atrium-(\d{4}-\d{2}-\d{2})_(\d{2})-(\d{2})-(\d{2})\.db$/;

type Attachment = { path: string; bytes: number; sha256?: string };
type Snapshot = { name: string; bytes: number; capturedAt: number };

async function momentFiles(source: Database.Database, uid: number) {
  const files: Attachment[] = [];
  for (const image of publishedFiles(source, uid)) {
    if (!image.path.startsWith("moments/" + uid + "/")) throw new Error("图片目录不匹配");
    for (const path of Object.values(imagePaths(image.path))) {
      if (!path) continue;
      const info = await lstat(await folderFor(path));
      const original = path === image.path;
      if (!info.isFile() || info.nlink !== 1 || !info.size || (original && info.size !== image.bytes))
        throw new Error("附件校验失败");
      files.push({ path, bytes: info.size, sha256: original ? image.sha256 : undefined });
    }
  }
  return files;
}

export async function imageUsage(uid: number) {
  const files = await momentFiles(db.$client, uid);
  const usage = { count: 0, original: 0, thumb: 0, preview: 0 };
  for (const file of files) {
    if (file.sha256) {
      usage.count++;
      usage.original += file.bytes;
    } else if (file.path.endsWith("-thumb.webp")) usage.thumb += file.bytes;
    else usage.preview += file.bytes;
  }
  return usage;
}

async function attachments(source: Database.Database, uid: number) {
  const files = await momentFiles(source, uid);
  files.push(...(await libraryFiles(source, uid)));
  async function walk(relative: string) {
    const folder = join(uploads, relative);
    const info = await lstat(folder);
    if (!info.isDirectory()) throw new Error("上传目录无效");
    for (const item of await readdir(folder, { withFileTypes: true })) {
      if (item.name.startsWith(".") || item.name.includes("\\") || item.isSymbolicLink()) continue;
      const path = join(relative, item.name);
      // 数字账号子目录只按 SQLite 快照白名单读取，保留旧版普通附件的兼容性。
      if ((relative === "library" || relative === "moments") && /^\d+$/.test(item.name)) continue;
      if (item.isDirectory()) await walk(path);
      if (item.isFile()) {
        const info = await lstat(join(uploads, path));
        if (info.nlink === 1 && info.isFile()) files.push({ path, bytes: info.size });
      }
    }
  }
  try {
    await walk("");
  } catch (error) {
    // 未启用图片功能时 uploads 可以不存在，遍历中缺文件则不能生成残缺的备份。
    if ((error as NodeJS.ErrnoException).code !== "ENOENT" || (error as NodeJS.ErrnoException).path !== uploads)
      throw error;
  }
  return files;
}

async function history() {
  const snapshots: Snapshot[] = [];
  const dir = historyDir();
  try {
    for (const file of await readdir(dir, { withFileTypes: true })) {
      const m = filePattern.exec(file.name);
      if (!file.isFile() || !m) continue;
      const capturedAt = Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}+08:00`);
      if (!Number.isFinite(capturedAt)) continue;
      const info = await lstat(join(dir, file.name));
      if (info.isFile() && info.size > 0) snapshots.push({ name: file.name, bytes: info.size, capturedAt });
    }
    return { snapshots: snapshots.sort((a, b) => b.capturedAt - a.capturedAt), unavailable: false };
  } catch (error) {
    return { snapshots: [], unavailable: (error as NodeJS.ErrnoException).code !== "ENOENT" };
  }
}

export async function backupSummary() {
  // 逻辑页数包含 WAL 中已提交但尚未写回主文件的内容。
  const source = db.$client;
  const databaseBytes =
    Number(source.pragma("page_count", { simple: true })) *
    Number(source.pragma("page_size", { simple: true }));
  const uid = source.prepare("SELECT id FROM users LIMIT 1").pluck().get() as number;
  const [files, saved] = await Promise.all([attachments(source, uid).catch(() => null), history()]);
  const latest = saved.snapshots[0];
  const age = latest ? Date.now() - latest.capturedAt : null;
  const status = saved.unavailable
    ? "unavailable"
    : age === null
    ? "empty"
    : age < 0
    ? "future"
    : age > 26 * 3600_000
    ? "stale"
    : "recent";
  return {
    databaseBytes,
    fileCount: files?.length ?? null,
    uploadBytes: files ? files.reduce((sum, item) => sum + item.bytes, 0) : null,
    snapshots: saved.snapshots,
    status,
  };
}

function verify(path: string, user: User) {
  const copy = new Database(path, { readonly: true, fileMustExist: true });
  try {
    if (copy.pragma("integrity_check", { simple: true }) !== "ok") {
      throw new Error("数据库校验失败");
    }
    if (!belongsTo(copy, user)) throw new BackupError("该备份不属于当前账号或包含其他账号", 403);
  } finally {
    copy.close();
  }
}

async function pack(snapshot: string, user: User) {
  const source = new Database(snapshot, { fileMustExist: true });
  let files: Attachment[];
  try {
    if (!belongsTo(source, user)) throw new BackupError("该备份包含其他账号", 403);
    if (hasImageTable(source))
      source.exec("DELETE FROM daily_memo_images WHERE memo_id IS NULL OR deleted_at IS NOT NULL");
    files = await attachments(source, user.id);
  } finally {
    source.close();
  }
  verify(snapshot, user);
  const manifest = {
    format: "atrium",
    version: 2,
    createdAt: new Date().toISOString(),
    database: { path: "app.db", bytes: (await stat(snapshot)).size, integrityCheck: "ok" },
    uploads: files.map(({ path, bytes, sha256 }) => ({ path: "uploads/" + path, bytes, sha256 })),
  };
  const zip = new ZipFile();
  const stream = zip.outputStream as Readable;
  let active: Readable | undefined;
  stream.once("close", () => active?.destroy());
  zip.on("error", (error) => stream.destroy(error));
  // 所有条目大小已知，ZIP 直接交给浏览器，避免在服务器上再落一份完整压缩包。
  function add(path: string, name: string, size: number) {
    zip.addReadStreamLazy(name, { mode: 0o100600, size, compress: false }, (next) => {
      open(path, constants.O_RDONLY | constants.O_NOFOLLOW).then(
        (handle) => {
          if (stream.destroyed) {
            void handle.close();
            return;
          }
          active = handle.createReadStream();
          active.on("error", (error) => stream.destroy(error));
          next(null, active);
        },
        (error) => stream.destroy(error),
      );
    });
  }
  add(snapshot, "app.db", manifest.database.bytes);
  zip.addBuffer(Buffer.from(JSON.stringify(manifest, null, 2)), "manifest.json", { compress: false });
  zip.addEmptyDirectory("uploads/");
  for (const file of files) add(join(uploads, file.path), "uploads/" + file.path, file.bytes);
  const bytes = await new Promise<number>((resolve) =>
    zip.end({ forceZip64Format: false, comment: "" }, (length = -1) => resolve(length)),
  );
  return { bytes, stream };
}

export class BackupError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

let preparing = false;

// 只下载临时副本，避免历史文件轮换时影响传输，也不让 SQLite 在备份目录创建附属文件。
export async function prepareDownload(user: User, name?: string) {
  if (!isPersonalInstance(user)) throw new BackupError("数据库包含其他账号，请按模块导出自己的数据", 403);
  if (name !== undefined && !filePattern.test(name)) throw new BackupError("备份名无效", 400);
  if (preparing) throw new BackupError("正在生成其他备份，请稍后再试", 409);
  preparing = true;
  let dir: string | undefined;
  try {
    dir = await mkdtemp(join(tmpdir(), "atrium-download-"));
    const snapshot = join(dir, "app.db");

    if (name) {
      const item = (await history()).snapshots.find((s) => s.name === name);
      if (!item) throw new BackupError("未找到该历史备份", 404);
      const file = await open(join(historyDir(), item.name), constants.O_RDONLY | constants.O_NOFOLLOW);
      await pipeline(file.createReadStream(), createWriteStream(snapshot, { mode: 0o600 }));
    } else {
      // 从应用正在使用的连接在线备份。重新按路径打开可能读到另一代 WAL 文件。
      await db.$client.backup(snapshot);
    }
    if (name) verify(snapshot, user);
    const { bytes, stream } = name
      ? { bytes: (await stat(snapshot)).size, stream: createReadStream(snapshot) }
      : await pack(snapshot, user);
    // Web 流被取消时也会关闭文件并清理私有临时目录。
    const folder = dir;
    stream.once("close", () => void rm(folder, { recursive: true, force: true }).catch(console.error));
    const body = Readable.toWeb(stream, { strategy: { highWaterMark: 4 } }) as ReadableStream<Uint8Array>;
    return { bytes, body };
  } catch (error) {
    if (dir) await rm(dir, { recursive: true, force: true });
    throw error;
  } finally {
    preparing = false;
  }
}
