import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Database from "better-sqlite3";

test("单人登录直接备份，解压后能读取 WAL 的最新内容和附件", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "atrium-test-"));
  const file = join(root, "app.db");
  const history = join(root, "backups");
  process.env.DATABASE_PATH = file;
  process.env.ATRIUM_BACKUP_DIR = history;
  const user = { id: 1, username: "tester" };
  const { db } = await import("@/core/db/client");
  const source = db.$client;
  assert.equal(source.name, file);
  t.after(() => {
    source.close();
    rmSync(root, { recursive: true, force: true });
  });
  source.exec(
    "CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT); INSERT INTO users VALUES (1, 'tester'); CREATE TABLE notes(text TEXT)",
  );
  const { backupSummary, isPersonalInstance, prepareDownload } = await import("./backups");
  assert.equal(isPersonalInstance(user), true);
  assert.equal((await backupSummary()).uploadBytes, 0);
  assert.equal((await backupSummary()).status, "empty");

  mkdirSync(history);
  const name = "atrium-2025-01-01_03-00-00.db";
  await source.backup(join(history, name));
  writeFileSync(join(history, "backup.log"), "ignored");
  symlinkSync(file, join(history, "atrium-2025-01-02_03-00-00.db"));
  assert.deepEqual(
    (await backupSummary()).snapshots.map((s) => s.name),
    [name],
  );
  await assert.rejects(prepareDownload(user, "../app.db"), { status: 400 });
  await assert.rejects(prepareDownload(user, "atrium-2025-01-02_03-00-00.db"), { status: 404 });
  const save = async (target: string, snapshot?: string) => {
    const { body, bytes } = await prepareDownload(user, snapshot);
    const data = new Uint8Array(await new Response(body).arrayBuffer());
    assert.equal(data.byteLength, bytes);
    writeFileSync(target, data);
  };
  const check = (file: string, expected: number) => {
    const copy = new Database(file, { readonly: true, fileMustExist: true });
    try {
      assert.equal(copy.pragma("integrity_check", { simple: true }), "ok");
      assert.equal(copy.prepare("SELECT count(*) FROM notes").pluck().get(), expected);
    } finally {
      copy.close();
    }
  };
  source.exec("INSERT INTO notes VALUES ('新记录')");
  const old = join(root, "old.db");
  await save(old, name);
  check(old, 0);

  const uploads = join(root, "uploads", "moments");
  mkdirSync(uploads, { recursive: true });
  writeFileSync(join(uploads, "sample.txt"), "随手记");
  symlinkSync(file, join(uploads, "skip"));
  const zip = join(root, "backup.zip"),
    restored = join(root, "restored");
  await save(zip);
  execFileSync("unzip", ["-q", zip, "-d", restored]);
  check(join(restored, "app.db"), 1);
  assert.equal(readFileSync(join(restored, "uploads/moments/sample.txt"), "utf8"), "随手记");
  assert.deepEqual(JSON.parse(readFileSync(join(restored, "manifest.json"), "utf8")).uploads, [
    { path: "uploads/moments/sample.txt", bytes: 9 },
  ]);

  // 旧库的归属也必须核对，不能只看文件名。
  const copy = new Database(join(history, name));
  copy.exec("UPDATE users SET username = 'different'");
  copy.close();
  await assert.rejects(prepareDownload(user, name), { status: 403 });

  // 模拟开发进程仍持有旧 WAL 的情况。只在本测试的临时库里复现。
  if (process.platform !== "win32") {
    source.pragma("wal_checkpoint(TRUNCATE)");
    source.exec("INSERT INTO notes VALUES ('仅在活动连接的 WAL 中')");
    for (const suffix of ["-wal", "-shm"]) renameSync(file + suffix, file + suffix + ".old");
    assert.equal(isPersonalInstance(user), true);
    assert.ok((await backupSummary()).databaseBytes > 0);
    const live = join(root, "live.zip");
    await save(live);
    execFileSync("unzip", ["-q", live, "-d", join(root, "live")]);
    check(join(root, "live/app.db"), 2);
  }
  source.exec("INSERT INTO users VALUES (2, 'other')");
  assert.equal(isPersonalInstance(user), false);
  await assert.rejects(prepareDownload(user), { status: 403 });
});
