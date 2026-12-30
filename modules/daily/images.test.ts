import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createHash, randomBytes } from "node:crypto";
import Database from "better-sqlite3";
import sharp from "sharp";
import { CHUNK_BYTES, MAX_IMAGE_BYTES } from "./image-model";

test("Moments 原图分块上传、账号隔离、编辑、回收和 ZIP 恢复", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "moments-images-"));
  const path = join(dir, "app.db");
  process.env.DATABASE_PATH = path;
  const old = new Database(path);
  old.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT);
    INSERT INTO users VALUES(1,'甲');
    CREATE TABLE daily_memos(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL,content TEXT NOT NULL,
      favorite INTEGER NOT NULL DEFAULT 0,date TEXT NOT NULL,minute INTEGER,created_at INTEGER NOT NULL,updated_at INTEGER NOT NULL);
    INSERT INTO daily_memos VALUES(1,1,'旧文字',1,'2026-01-01',8,1,1);
    ALTER TABLE daily_memos ADD COLUMN category TEXT NOT NULL DEFAULT 'daily';
    ALTER TABLE daily_memos ADD COLUMN moods TEXT NOT NULL DEFAULT '[]';
    CREATE TABLE legacy(value INTEGER); INSERT INTO legacy VALUES(77);
  `);
  old.close();
  const migrate = () => execFileSync(process.execPath, ["--import", "tsx", "scripts/migrate-memo-images.ts"]);
  migrate();
  migrate();
  assert.equal(readdirSync(dir).filter((f) => f.endsWith(".db")).length, 2);
  execFileSync(process.execPath, ["--import","tsx","scripts/migrate-notes.ts"]);
  const { db } = await import("@/core/db/client");
  t.after(() => {
    db.$client.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const { api } = await import("./api");
  const { listMemos, listMemosOfDay } = await import("./data");
  const { photoArchive } = await import("./images");
  const { collectImages } = await import("./image-files");
  const { prepareDownload, imageUsage } = await import("@/core/data/backups");
  const { personalExport } = await import("@/core/data/personal");
  const user = { id: 1, username: "甲" };
  const call = async (
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    resource: string,
    data?: object,
    uid = 1,
  ) => {
    const binary = Buffer.isBuffer(data);
    const req = new Request("http://localhost/api/m/daily/" + resource, {
      method,
      body: binary ? new Uint8Array(data) : data ? JSON.stringify(data) : undefined,
      headers: binary
        ? { "content-type": "application/octet-stream", "content-length": String(data.length) }
        : { "content-type": "application/json" },
    });
    return api![method]!(req, {
      slug: resource.split("?")[0].split("/"),
      user: { id: uid, username: uid === 1 ? "甲" : "乙" },
    });
  };
  const start = async (name: string, bytes: number) =>
    (await (await call("POST", "memo-images", { name, bytes })).json()).id;
  const put = (id: string, data: Buffer, offset = 0, uid = 1) =>
    call("PUT", `memo-images/${id}?offset=${offset}`, data, uid);
  const list = listMemos(1);
  assert.deepEqual(list[0].images, []);
  assert.equal(list[0].favorite, true);
  assert.equal(db.$client.prepare("SELECT value FROM legacy").pluck().get(), 77);
  assert.equal((await call("POST", "memo-images", { name: "a.png", bytes: MAX_IMAGE_BYTES + 1 })).status, 413);
  assert.equal((await call("POST", "memo-images", { name: "../a.png", bytes: 3 })).status, 400);
  assert.equal((await put(await start("bad.png", 3), Buffer.from("bad"))).status, 400);
  const png = await sharp(randomBytes(1450 * 1200 * 3), { raw: { width: 1450, height: 1200, channels: 3 } })
    .png()
    .toBuffer();
  assert(png.length > CHUNK_BYTES);
  const id = await start("原始图片.png", png.length);
  const chunk = png.subarray(0, CHUNK_BYTES);
  assert.equal((await put(id, chunk, 0, 2)).status, 404);
  assert.equal((await put(id, chunk)).status, 200);
  assert.equal((await put(id, chunk)).status, 409);
  assert.equal((await call("POST", "memos", { imageIds: [id] })).status, 400);
  assert.equal((await put(id, png.subarray(CHUNK_BYTES), CHUNK_BYTES)).status, 200);
  const get = (id: string, variant = "download", uid = 1) =>
    call("GET", "memo-images/" + id + "/" + variant, undefined, uid);
  assert.equal((await get(id)).status, 404);
  assert.equal((await get(id, "original")).status, 404);
  const avif = await sharp({ create: { width: 520, height: 385, channels: 3, background: "#cc8522" } })
    .avif()
    .toBuffer();
  const avifId = await start("测试.avif", avif.length);
  assert.equal((await put(avifId, avif)).status, 200);
  const transparent = await sharp({ create: { width: 160, height: 250, channels: 4, background: "#00ff0012" } })
    .png()
    .toBuffer();
  const second = await start("other.png", transparent.length);
  assert.equal((await put(second, transparent)).status, 200);
  assert.equal((await call("POST", "memos", { imageIds: [id] }, 2)).status, 400);
  assert.equal((await call("POST", "memos", { imageIds: [id, id] })).status, 400);
  const posted = await call("POST", "memos", { imageIds: [id, second], date: "2026-01-02", minute: 70 });
  assert.equal(posted.status, 201);
  const entry = await posted.json();
  assert.equal(entry.content, "");
  assert.equal(listMemosOfDay(1, entry.date)[0].images.length, 2);
  assert.equal((await get(id, "thumb", 2)).status, 404);
  assert.equal((await get(id, "original", 2)).status, 404);
  assert.equal((await get(id, "download", 2)).status, 404);
  assert.equal((await call("POST", "memos", { imageIds: [id] })).status, 400);
  assert.deepEqual(Buffer.from(await (await get(id)).arrayBuffer()), png);
  for (const variant of ["view", "original"]) {
    const response = await get(id, variant);
    assert.equal(response.headers.get("content-disposition"), "inline");
    assert.equal(response.headers.get("content-type"), "image/png");
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), png);
  }
  assert.equal((await sharp(Buffer.from(await (await get(id, "thumb")).arrayBuffer())).metadata()).width, 512);
  const patch = (body: object) => call("PATCH", "memos/" + entry.id, body);
  assert.equal((await patch({ imageIds: [] })).status, 400);
  await patch({ favorite: true });
  await patch({ content: "图文", imageIds: [second, id] });
  assert.deepEqual(
    listMemos(1, { favorites: true, q: "图文" })[0].images.map((i) => i.id),
    [second, id],
  );
  const wall = photoArchive(1, "2026-01", 1);
  assert.deepEqual(wall.months, [{ key: "2026-01", count: 2 }]);
  assert.deepEqual(wall.photos.map((p) => p.id), [second, id]);
  assert.equal(wall.photos[0].favorite, true);
  assert.equal(photoArchive(1, "2026-02", 1).photos.length, 0);
  assert.equal(photoArchive(2, "all", 1).total, 0);
  await patch({ imageIds: [id] });
  assert.equal(photoArchive(1, "all", 1).total, 1);
  assert.equal((await get(second)).status, 404);
  assert.equal((await imageUsage(1)).original, png.length);
  assert(JSON.stringify(personalExport(1, "moments")).includes(createHash("sha256").update(png).digest("hex")));
  // 同一条带图的 Moment 归档后，Notes 导出只应包含归档内容和本账号的目录。
  const { manage } = await import("../notes/data");
  const root = manage(1, { action: "create", name: "课程", parentId: null })!;
  const section = manage(1, { action: "create", name: "第一章", parentId: root.id })!;
  db.$client.prepare("UPDATE daily_memos SET title=?, folder_id=? WHERE id=?").run("第一课",section.id,entry.id);
  for (let i=0;i<2;i++) execFileSync(process.execPath, ["--import","tsx","scripts/migrate-notes.ts"]);
  assert.equal(photoArchive(1,"all",1).total,0);
  assert.equal(listMemosOfDay(1,entry.date).length,0);
  assert.equal((await get(id,"original",2)).status,404);
  assert.deepEqual(Buffer.from(await (await get(id)).arrayBuffer()),png);
  assert(!JSON.stringify(personalExport(1,"moments")).includes("第一课"));
  const added = manage(1,{action:"saveNote",title:"图",folderId:section.id,content:"",imageIds:[avifId]})!;
  assert.equal((await get(avifId,"thumb")).status,200);
  assert.equal((await call("POST","memos",{imageIds:[avifId]})).status,400);
  manage(1,{action:"deleteNote",id:added.id});
  const exported = personalExport(1, "notes");
  assert("notes" in exported);
  assert.equal(exported.notes.length, 1);
  assert.equal(exported.notes[0].title, "第一课");
  assert.equal(exported.notes[0].content, "图文");
  assert.equal(exported.notes[0].folderId, section.id);
  assert.equal(exported.notes[0].images[0].sha256, createHash("sha256").update(png).digest("hex"));
  assert.equal(exported.folders.find(f => f.id === section.id)?.parentId, root.id);
  const other = personalExport(2, "notes");
  assert("notes" in other);
  assert.deepEqual(other.notes, []);
  assert.deepEqual(other.folders, []);
  const { body, bytes } = await prepareDownload(user);
  const zip = Buffer.from(await new Response(body).arrayBuffer());
  assert.equal(bytes, zip.length);
  writeFileSync(join(dir, "restore.zip"), zip);
  execFileSync("unzip", ["-q", join(dir, "restore.zip"), "-d", join(dir, "restore")]);
  const restored = new Database(join(dir, "restore/app.db"), { readonly: true });
  const originals = restored.prepare("SELECT path FROM notes_images").pluck().all() as string[];
  assert.equal(originals.length, 1);
  assert.deepEqual(readFileSync(join(dir, "restore/uploads", originals[0])), png);
  assert.deepEqual(restored.prepare(`SELECT m.title, m.content, f.name FROM notes_entries m
    JOIN notes_folders f ON f.id=m.folder_id WHERE m.id=?`).get(entry.id),
    { title: "第一课", content: "图文", name: "第一章" });
  restored.close();
  const cleanupPath = join(dir, "uploads", originals[0]);
  manage(1,{action:"deleteNote",id:entry.id});
  assert.equal(photoArchive(1, "all", 1).total, 0);
  assert.equal((await get(id)).status, 404);
  assert.equal((await get(id, "original")).status, 404);
  await collectImages(Date.now() + 2 * 86400000);
  assert(existsSync(cleanupPath));
  assert.equal(db.$client.prepare("SELECT count(*) FROM daily_memo_images").pluck().get(), 3);
  await collectImages(Date.now() + 31 * 86400000);
  assert(!existsSync(cleanupPath));
  assert.equal(db.$client.prepare("SELECT count(*) FROM daily_memo_images").pluck().get(), 0);
});
