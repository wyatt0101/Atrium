import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Database from "better-sqlite3";

test("收藏与分类升级保留旧记录，分类、收藏、分页和搜索按用户隔离", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "atrium-memos-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  process.env.DATABASE_PATH = join(dir, "test.db");
  const old = new Database(process.env.DATABASE_PATH);
  old.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY); INSERT INTO users VALUES(1),(2);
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
  const addCategories = () => execFileSync(process.execPath, [
    "--import", "tsx", "scripts/migrate-memo-categories.ts",
  ]);
  addCategories();
  addCategories();
  assert.equal(readdirSync(dir).filter((file) => file.includes("before-memo-categories")).length, 1);

  for (let i = 0; i < 2; i++) execFileSync(process.execPath, ["--import", "tsx", "scripts/migrate-notes.ts"]);
  assert.equal(readdirSync(dir).filter(file => file.includes("before-notes")).length, 1);
  const { api } = await import("./api");
  const { categoryCounts, listMemos, listMemosInRange, createMemo, updateMemo, memoStats, deleteMemo } = await import("./data");
  const first = listMemos(1)[0];
  assert.equal(first.content, "旧记录");
  assert.equal(first.favorite, false);
  assert.deepEqual(first.categories, []);
  assert.deepEqual(first.moods, []);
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
  assert.deepEqual(second.categories, []);
  await patch(second.id, true);
  updateMemo(1, second.id, { content: "修改后的记录" });
  const tagged = createMemo(1, { ...data, categories: ["daily"] });
  assert.deepEqual(memoStats(1), { count: 3, days: 1, favorites: 2 });
  const top = listMemos(1, { favorites: true, limit: 1 })[0];
  assert.equal(top.id, second.id);
  const before = [top.date, top.minute, top.id].join("_");
  const page = await api!.GET!(new Request(url + "?favorites=1&q=记录&before=" + before), context);
  assert.deepEqual(
    (await page.json()).map((m: { id: number }) => m.id),
    [first.id],
  );
  const change = (category: unknown, method: "POST" | "PATCH") =>
    api![method]!(new Request(url, { method, body: JSON.stringify({ ...data, category }) }),
      { ...context, slug: method === "POST" ? ["memos"] : ["memos", String(second.id)] });
  assert.equal((await change(["quote", "invalid"], "POST")).status, 400);
  assert.equal((await change("invalid", "PATCH")).status, 400);
  assert.equal((await api!.GET!(new Request(url + "?category=invalid"), context)).status, 400);
  assert.equal((await change("quote", "PATCH")).status, 200);
  const quote = await (await change("quote", "POST")).json();
  assert.deepEqual(quote.categories, ["quote"]);
  updateMemo(2, other.id, { categories: ["quote"] });
  const filtered = await api!.GET!(new Request(url + "?category=quote&favorites=1&q=记录"), context);
  assert.deepEqual((await filtered.json()).map((m: { id: number }) => m.id), [second.id]);
  assert.deepEqual(categoryCounts(1).find((x) => x.category === "quote"), { category: "quote", count: 2, favorites: 1 });
  const older = await api!.GET!(new Request(url + "?category=quote&before=" + before), context);
  assert.deepEqual(await older.json(), []);
  assert.deepEqual(listMemos(1, { categories: ["daily"] }).map((m) => m.id), [tagged.id]);
  const multi = await api!.PATCH!(new Request(url, {
    method: "PATCH", body: JSON.stringify({ categories: ["quote", "food", "food"] }),
  }), { ...context, slug: ["memos", String(second.id)] });
  assert.deepEqual((await multi.json()).categories, ["quote", "food"]);
  const either = await api!.GET!(new Request(url + "?category=quote&category=food"), context);
  assert.deepEqual((await either.json()).map((m: { id: number }) => m.id), [quote.id, second.id]);
  assert.deepEqual(memoStats(1, undefined, ["quote", "food"]), { count: 2, days: 1, favorites: 1 });
  assert.deepEqual(categoryCounts(1).find((x) => x.category === "food"), { category: "food", count: 1, favorites: 1 });
  assert.equal(listMemos(1, { categories: ["food"], favorites: true, q: "记录" }).length, 1);
  const untagged = await api!.POST!(new Request(url, { method: "POST", body: JSON.stringify(data) }), context);
  assert.deepEqual((await untagged.json()).categories, []);
  const setMood = (moods: string[], categories = ["mood", "food"]) =>
    api!.PATCH!(new Request(url, { method: "PATCH", body: JSON.stringify({ categories, moods }) }),
      { ...context, slug: ["memos", String(second.id)] });
  assert.equal((await setMood(["happy", "calm", "tired", "loved"])).status, 400);
  assert.equal((await setMood(["happy", "happy"])).status, 400);
  assert.equal((await setMood(["unknown"])).status, 400);
  assert.equal((await setMood(["happy"], ["daily"])).status, 400);
  assert.equal((await setMood(["happy", "calm", "tired"])).status, 200);
  assert.deepEqual(listMemosInRange(1, first.date, first.date).find((m) => m.id === second.id)?.moods,
    ["happy", "calm", "tired"]);
  const result = await api!.GET!(new Request(url + "?category=mood&mood=happy&favorites=1&q=记录"), context);
  assert.deepEqual((await result.json()).map((m: { id: number }) => m.id), [second.id]);
  assert.equal(memoStats(1, undefined, ["mood"], "sad").count, 0);
  assert.equal(memoStats(1, undefined, ["mood"], "calm").count, 1);
  assert.equal(memoStats(2, undefined, ["mood"], "calm").count, 0);
  assert.deepEqual(updateMemo(1, second.id, { categories: ["food"] })?.moods, []);
  assert.equal((await setMood([])).status, 200);
  assert.equal(memoStats(1, undefined, ["mood"]).count, 1);
  assert.equal(memoStats(1, undefined, ["mood"], "happy").count, 0);
  const clear = await api!.PATCH!(new Request(url, { method: "PATCH", body: JSON.stringify({ categories: [] }) }),
    { ...context, slug: ["memos", String(second.id)] });
  assert.deepEqual((await clear.json()).categories, []);
  assert.equal(memoStats(1, undefined, ["mood"]).count, 0);
  await patch(first.id, false);
  assert.equal(listMemos(1, { favorites: true, q: "旧" }).length, 0);
  await t.test("Notes 按账号隔离，校验标题、目录和排序，保护非空目录", async () => {
    const { manage, directories, noteIndex, searchNotes, readNote } = await import("../notes/data");
    const root = manage(1, { action: "create", name: "经济与金融", parentId: null })!;
    const child = manage(1, { action: "create", name: "基础", parentId: root.id })!;
    const other = manage(2, { action: "create", name: "私有", parentId: null })!;
    const folderId = child.id;
    const title = "财富的本质";
    assert.equal(first.title, null);
    assert.throws(() => updateMemo(1, first.id, { folderId }), /Notes/);
    const draft = { action: "saveNote", title, folderId, content: "笔记正文" };
    assert.throws(() => manage(1, { ...draft, folderId: other.id }), /目录/);
    assert.throws(() => manage(1, { action: "move", kind: "folder", id: root.id, parentId: folderId }), /子目录/);
    assert.throws(() => manage(2, { action: "remove", id: root.id }), /目录/);
    const note = manage(1, draft)!;
    assert.equal(readNote(2,note.id),undefined);
    assert.throws(() => manage(1, { ...draft, id:note.id, title:" " }), /标题/);
    const extra = manage(1, { ...draft, title: "补充", content: "正文关键词" })!;
    assert.deepEqual(searchNotes(1, "关键词"), [extra.id]);
    assert.deepEqual(searchNotes(2, "关键词"), []);
    assert.equal(listMemos(1, { q: title }).length,0);
    assert.deepEqual(noteIndex(2), []);
    const sort = { action: "sort", kind: "note", parentId: folderId };
    assert.throws(() => manage(1, { ...sort, order: [note.id, note.id] }), /刷新/);
    manage(1, { ...sort, order: [extra.id, note.id] });
    assert.deepEqual(noteIndex(1).map(n => n.id), [extra.id, note.id]);
    manage(1, { action: "move", kind: "note", id: extra.id, parentId: root.id });
    assert.equal(readNote(1,extra.id)?.folderId,root.id);
    assert.throws(() => manage(1, { action: "remove", id: root.id }), /移走/);
    const updated = manage(1,{ ...draft, id:note.id, content:"编辑后" });
    assert.deepEqual(updated, readNote(1, note.id));
    assert.equal(readNote(1,note.id)?.content,"编辑后");
    for (const id of [note.id,extra.id]) manage(1,{action:"deleteNote",id});
    for (const id of [folderId,root.id]) manage(1,{action:"remove",id});
    assert.deepEqual(directories(1), []);
    assert.equal(listMemos(1, { id:first.id })[0].content,first.content);
  });
  deleteMemo(1, second.id);
  assert.equal(memoStats(1).favorites, 0);
});
