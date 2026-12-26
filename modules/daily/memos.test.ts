import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Database from "better-sqlite3";

test("收藏升级保留旧记录，可重复执行，收藏与搜索按用户隔离", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "atrium-memos-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  process.env.DATABASE_PATH = join(dir, "test.db");
  const old = new Database(process.env.DATABASE_PATH);
  old.exec(`
    CREATE TABLE daily_memos (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, content TEXT NOT NULL,
      date TEXT NOT NULL, minute INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    INSERT INTO daily_memos VALUES (1, 1, '旧记录', '2025-02-02', 60, 1, 1);
    CREATE TABLE finance_reconciliations (id INTEGER PRIMARY KEY);
    INSERT INTO finance_reconciliations VALUES (1);
  `);
  const migrate = () =>
    execFileSync(process.execPath, ["--import", "tsx", "scripts/migrate-memo-favorites.ts"]);
  migrate();
  migrate();
  assert.equal(readdirSync(dir).filter((file) => file.endsWith(".db")).length, 2);
  assert.equal(old.prepare("SELECT id FROM finance_reconciliations").pluck().get(), 1);
  old.close();

  const { api } = await import("./api");
  const { listMemos, listMemosInRange, createMemo, updateMemo, memoStats, deleteMemo } = await import("./data");
  const first = listMemos(1)[0];
  assert.equal(first.content, "旧记录");
  assert.equal(first.favorite, false);
  const context = { user: { id: 1, username: "甲" }, slug: ["memos"] };
  const url = "http://localhost/api/m/daily/memos";
  const patch = (id: number, favorite: unknown) =>
    api!.PATCH!(new Request(url + "/" + id, { method: "PATCH", body: JSON.stringify({ favorite }) }), {
      ...context,
      slug: ["memos", String(id)],
    });
  assert.equal((await patch(1, "false")).status, 400);
  assert.equal((await patch(1, true)).status, 200);
  const data = { content: "新记录", date: first.date, minute: first.minute };
  const other = createMemo(2, data);
  updateMemo(2, other.id, { favorite: true });
  assert.equal((await patch(other.id, false)).status, 404);
  assert.equal(memoStats(2).favorites, 1);
  const second = createMemo(1, data);
  assert.deepEqual(listMemosInRange(1, first.date, first.date).map((m) => m.id), [second.id, first.id]);
  assert.deepEqual(listMemosInRange(1, "2025-02-03", "2025-02-09"), []);
  assert.equal(second.favorite, false);
  await patch(second.id, true);
  updateMemo(1, second.id, { content: "修改后的记录" });
  createMemo(1, data);
  assert.deepEqual(memoStats(1), { count: 3, days: 1, favorites: 2 });
  const top = listMemos(1, { favorites: true, limit: 1 })[0];
  assert.equal(top.id, second.id);
  const before = [top.date, top.minute, top.id].join("_");
  const page = await api!.GET!(new Request(url + "?favorites=1&q=记录&before=" + before), context);
  assert.deepEqual(
    (await page.json()).map((m: { id: number }) => m.id),
    [first.id],
  );
  await patch(first.id, false);
  assert.equal(listMemos(1, { favorites: true, q: "旧" }).length, 0);
  deleteMemo(1, second.id);
  assert.equal(memoStats(1).favorites, 0);
});
