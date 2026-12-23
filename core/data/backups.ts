import Database from "better-sqlite3";
import { constants, createReadStream, createWriteStream } from "node:fs";
import { lstat, mkdtemp, open, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ZipFile } from "yazl";
import { db, dbPath } from "@/core/db/client";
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

type Attachment = { path: string; bytes: number };
type Snapshot = { name: string; bytes: number; capturedAt: number };

async function attachments() {
  const files: Attachment[] = [];
  async function walk(relative: string) {
    const folder = join(uploads, relative);
    const info = await lstat(folder);
    if (!info.isDirectory()) throw new Error("上传目录无效");
    for (const item of await readdir(folder, { withFileTypes: true })) {
      if (item.name.startsWith(".") || item.name.includes("\\") || item.isSymbolicLink()) continue;
      const path = join(relative, item.name);
      if (item.isDirectory()) await walk(path);
      if (item.isFile()) files.push({ path, bytes: (await lstat(join(uploads, path))).size });
    }
  }
  try {
    await walk("");
  } catch (error) {
    // 未启用图片功能时 uploads 可以不存在，遍历中缺文件则不能生成残缺的备份。
    if (
      (error as NodeJS.ErrnoException).code !== "ENOENT" ||
      (error as NodeJS.ErrnoException).path !== uploads
    )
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
  const [files, saved] = await Promise.all([attachments().catch(() => null), history()]);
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

async function pack(snapshot: string, output: string) {
  const files = await attachments();
  const manifest = {
    format: "atrium",
    version: 1,
    createdAt: new Date().toISOString(),
    database: { path: "app.db", bytes: (await stat(snapshot)).size, integrityCheck: "ok" },
    uploads: files.map(({ path, bytes }) => ({ path: "uploads/" + path, bytes })),
  };
  const zip = new ZipFile();
  const stream = zip.outputStream as Readable;
  zip.on("error", (error) => stream.destroy(error));
  zip.addFile(snapshot, "app.db", { mode: 0o100600 });
  zip.addBuffer(Buffer.from(JSON.stringify(manifest, null, 2)), "manifest.json");
  zip.addEmptyDirectory("uploads/");
  for (const file of files) {
    zip.addReadStreamLazy("uploads/" + file.path, { size: file.bytes, compress: false }, (next) => {
      open(join(uploads, file.path), constants.O_RDONLY | constants.O_NOFOLLOW).then(
        (handle) => {
          const reader = handle.createReadStream();
          reader.on("error", (error) => stream.destroy(error));
          next(null, reader);
        },
        (error) => stream.destroy(error),
      );
    });
  }
  zip.end();
  await pipeline(stream, createWriteStream(output, { mode: 0o600 }));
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
    const output = name ? snapshot : join(dir, "atrium.zip");
    if (name) {
      const item = (await history()).snapshots.find((s) => s.name === name);
      if (!item) throw new BackupError("未找到该历史备份", 404);
      const file = await open(join(historyDir(), item.name), constants.O_RDONLY | constants.O_NOFOLLOW);
      await pipeline(file.createReadStream(), createWriteStream(snapshot, { mode: 0o600 }));
    } else {
      // 从应用正在使用的连接在线备份。重新按路径打开可能读到另一代 WAL 文件。
      await db.$client.backup(snapshot);
    }
    verify(snapshot, user);
    if (!name) await pack(snapshot, output);
    const bytes = (await stat(output)).size;
    const stream = createReadStream(output);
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
