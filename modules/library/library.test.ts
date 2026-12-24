import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync, readFileSync, rmSync, mkdirSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import sharp from "sharp";
import { blank, parseEntry, transition, type Item } from "./model";
import { details, posterURL, search } from "./sources";

test("状态、半星评分和进度校验", () => {
  const row = { ...blank("book"), title: "书", total: 300 };
  const done = transition(transition(row, "active"), "done");
  assert.equal(done.progress, 300);
  for (let step = 1; step <= 10; step++) {
    assert.equal(parseEntry({ ...done, rating: step / 2 }).rating, step / 2);
  }
  assert.equal(parseEntry({ ...done, rating: null }).rating, null);
  for (const change of [
    { status: "dropped" },
    { rating: 6 },
    { rating: 1.25 },
    { progress: 301 },
    { total: -3 },
    { rating: 11 },
    { rating: 0 },
    { rating: "4.5" },
    { rating: 5.5 },
    { title: " " },
  ]) {
    assert.throws(() => parseEntry({ ...done, ...change }));
  }
  assert.equal(parseEntry({ ...row, kind: "movie" }).total, null);
});
test("在线搜索、影视详情、书籍版本和失败提示", async (t) => {
  const previous = process.env.TMDB_READ_TOKEN;
  t.after(() => {
    if (previous === undefined) delete process.env.TMDB_READ_TOKEN;
    else process.env.TMDB_READ_TOKEN = previous;
  });
  delete process.env.TMDB_READ_TOKEN;
  await assert.rejects(search("movie", "片名"), /令牌/);
  process.env.TMDB_READ_TOKEN = "example";
  const mock = t.mock.method(globalThis, "fetch", async (input: string, options: RequestInit) => {
    const url = new URL(input);
    if (url.hostname === "api.themoviedb.org") {
      assert.equal(new Headers(options.headers).get("Authorization"), "Bearer example");
      const series = { id: 10, name: "剧集", first_air_date: "2020-01-01", poster_path: "/a.jpg" };
      if (url.pathname.includes("/search/")) return Response.json({ results: [series] });
      return Response.json({
        ...series,
        number_of_episodes: 32,
        credits: { crew: [{ name: "导演甲", job: "Director" }], cast: [{ name: "演员乙" }] },
      });
    }
    assert.equal(new Headers(options.headers).has("Authorization"), false);
    if (url.pathname === "/search.json") {
      assert.equal(url.searchParams.get("q"), 'title:"三体"');
      return Response.json({
        docs: [
          {
            title: "三体",
            key: "/works/OL1W",
            cover_i: 4,
            editions: { docs: [{ key: "/books/OL2M", cover_i: 3 }] },
          },
          { title: "无图", key: "/works/OL5W", cover_i: -1 },
        ],
      });
    }
    if (url.pathname === "/books/OL2M.json")
      return Response.json({ number_of_pages: 152, isbn_13: ["9781234567890"], publishers: ["出版方"] });
    return Response.json({ description: { value: "简介" } });
  });
  const tv = (await search("tv", "剧集"))[0];
  assert.equal(tv.year, 2020);
  const show = await details("tv", tv.externalId!, "");
  assert.equal(show.creator, "导演甲");
  assert.equal(show.cast, "演员乙");
  assert.equal(show.total, 32);
  const [result, missing] = await search("book", "三体");
  assert.equal(result.poster, "3");
  assert.equal(result.alternatePoster, "4");
  assert.equal(missing.poster, "");
  const book = await details("book", result.externalId!, result.edition!);
  assert.equal(book.description, "简介");
  assert.equal(book.total, 152);
  assert.equal(book.publisher, "出版方");
  assert.throws(() => posterURL("book", "https://localhost/example"));
  assert.throws(() => posterURL("movie", "/../other.jpg"));
  mock.mock.mockImplementation(async () => new Response(null, { status: 503 }));
  await assert.rejects(search("book", "书"), /暂时不可用/);
});
test("旧库升级、按账号读写、并发更新、完整 ZIP、替换和移除封面", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "atrium-library-"));
  process.env.DATABASE_PATH = join(dir, "app.db");
  const { db } = await import("@/core/db/client");
  const sql = db.$client;
  assert.equal(sql.name, process.env.DATABASE_PATH);
  t.after(() => {
    sql.close();
    rmSync(dir, { recursive: true, force: true });
  });
  sql.exec("CREATE TABLE users (id INTEGER PRIMARY KEY,username TEXT); INSERT INTO users VALUES (1,'test')");
  const { api, list, libraryCount } = await import("./api");
  const { migrateLibrary, hasLibrary } = await import("./migration");
  const user = { id: 1, username: "test" };
  async function call(method: keyof typeof api, path: string, body?: unknown, id = 1) {
    const url = new URL("https://example.test/" + path);
    const req = new Request(url, {
      method,
      ...(body instanceof FormData
        ? { body }
        : body
        ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
        : {}),
    });
    return api[method](req, { slug: url.pathname.slice(1).split("/"), user: { ...user, id } });
  }
  assert.equal(libraryCount(1), 0);
  const png = await sharp({ create: { width: 50, height: 70, channels: 3, background: "#ff4433" } })
    .png()
    .toBuffer();
  await t.test("封面加载复用、版本缺图及尺寸回退", async (sub) => {
    const { remoteImage } = await import("./covers");
    const requests: string[] = [];
    sub.mock.method(globalThis, "fetch", async (input: string) => {
      const { pathname } = new URL(input);
      requests.push(pathname);
      if (pathname.includes("/10-L") || pathname.includes("/12-L")) return new Response(null, { status: 404 });
      return new Response(new Uint8Array(png));
    });
    const [left, right] = await Promise.all([remoteImage("book", "10", "11"), remoteImage("book", "10", "11")]);
    assert.deepEqual(left, right);
    assert.equal((await sharp(left).metadata()).format, "webp");
    await remoteImage("book", "10", "11");
    await remoteImage("book", "12");
    assert.deepEqual(requests, ["/b/id/10-L.jpg", "/b/id/11-L.jpg", "/b/id/12-L.jpg", "/b/id/12-M.jpg"]);
    await assert.rejects(remoteImage("book", "10", "https://example.com"), /编号/);
  });
  function upload(row: unknown) {
    const form = new FormData();
    form.set("entry", JSON.stringify(row));
    form.set("cover", new Blob([new Uint8Array(png)]), "cover.png");
    return form;
  }
  const data = { ...blank("movie"), title: "光", externalId: "42", userId: 2, rating: 3.5 };
  const res = await call("POST", "items", upload(data));
  assert.equal(res.status, 200);
  const item: Item = await res.json();
  assert.ok(item.cover);
  assert.equal(item.rating, 3.5);
  assert.equal(sql.prepare("SELECT rating FROM library_items").pluck().get(), 7);
  assert.equal("started" in item, false);
  sql
    .prepare("UPDATE library_items SET status='dropped', rating=9,started='2025-01-01' WHERE id=?")
    .run(item.id);
  assert.equal(list(1)[0].status, "wish");
  assert.equal(list(1)[0].rating, 4.5);
  assert.equal(await migrateLibrary(sql), undefined);
  const backup = readdirSync(dir).find((f) => f.includes(".before-library-") && f.endsWith(".db"))!;
  const prior = new Database(join(dir, backup), { readonly: true });
  assert.equal(hasLibrary(prior), false);
  prior.close();
  assert.equal(libraryCount(1), 1);
  assert.equal((await call("POST", "items", data)).status, 409);
  const path = "items/" + item.id;
  assert.equal((await call("GET", path, undefined, 2)).status, 404);
  assert.equal((await call("PATCH", path, item, 2)).status, 404);
  assert.equal((await call("DELETE", path, undefined, 2)).status, 404);
  assert.equal((await call("GET", "covers/" + item.id, undefined, 2)).status, 404);
  assert.deepEqual((await (await call("GET", "export", undefined, 2)).json()).items, []);
  await t.test("Moments 按作品 ID 双向关联，能区分同名作品和纯文本，隔离其他账号", async () => {
    const { createMemo, updateMemo, deleteMemo, listMemos, memoStats } = await import("../daily/data");
    const { moveMentions } = await import("../daily/client/mentions");
    sql.exec(`CREATE TABLE daily_memos(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL,content TEXT NOT NULL,
  date TEXT NOT NULL,minute INTEGER,favorite INTEGER DEFAULT 0,created_at INTEGER,updated_at INTEGER);
  INSERT INTO users VALUES(2,'other');`);
    const book: Item = await (await call("POST", "items", { ...blank("book"), title: "光" })).json();
    const content = "🌙@光 和 @光";
    const mentions = [
      { itemId: item.id, title: "光", start: 2 },
      { itemId: book.id, title: "光", start: 7 },
    ];
    const memo = createMemo(1, { content, mentions });
    createMemo(1, { content: "普通文本 @光" });
    assert.throws(() => createMemo(2, { content, mentions }), /关联作品/);
    assert.equal(memoStats(2).count, 0);
    assert.deepEqual(await (await call("GET", "choices", undefined, 2)).json(), []);
    assert.deepEqual(memo.mentions, mentions);
    assert.equal(listMemos(1, { item: item.id }).length, 1);
    assert.equal(listMemos(2, { item: item.id }).length, 0);
    assert.equal(updateMemo(1, memo.id, { favorite: true })?.mentions.length, 2);
    const first = moveMentions(content, "今天" + content, mentions);
    assert.deepEqual(
      first.map((m) => m.start),
      [4, 9],
    );
    assert.equal(moveMentions(content, "🌙@月 和 @光", mentions).length, 1);
    const rename = await (
      await call("PATCH", "items/" + book.id, { updatedAt: book.updatedAt, title: "新书名" })
    ).json();
    assert.equal(listMemos(1, { item: book.id, q: "新书名" })[0].content, "🌙@光 和 @新书名");
    assert.equal(memoStats(1, book.id).favorites, 1);
    assert.equal((await call("DELETE", "items/" + book.id + "?updatedAt=" + rename.updatedAt)).status, 200);
    assert.equal(listMemos(1, { item: book.id }).length, 0);
    const remaining = listMemos(1, { item: item.id })[0];
    assert.equal(remaining.content, content);
    assert.equal(remaining.mentions.length, 1);
    updateMemo(1, memo.id, { content: "修改感想", mentions: [] });
    assert.equal(listMemos(1, { item: item.id }).length, 0);
    updateMemo(1, memo.id, { content, mentions: [mentions[0]] });
    deleteMemo(1, memo.id);
    assert.equal(sql.prepare("SELECT count(*) FROM library_mentions").pluck().get(), 0);
    sql.exec("DELETE FROM users WHERE id=2");
  });
  const exported = await (await call("GET", "export")).json();
  assert.equal(exported.items[0].rating, 4.5);
  const file = exported.items[0].cover;
  assert.deepEqual(
    readFileSync(join(dir, file)),
    Buffer.from(await (await call("GET", "covers/" + item.id)).arrayBuffer()),
  );
  const updated: Item = await (await call("PATCH", path, { title: "改名", updatedAt: item.updatedAt })).json();
  assert.equal(updated.id, item.id);
  assert.equal(updated.rating, 4.5);
  assert.equal((await call("PATCH", path, item)).status, 409);
  assert.equal((await call("DELETE", path + "?updatedAt=" + item.updatedAt)).status, 409);
  mkdirSync(join(dir, "uploads/library/2"));
  writeFileSync(join(dir, "uploads/library/2", "other.webp"), "private");
  const { prepareDownload } = await import("@/core/data/backups");
  const { body } = await prepareDownload(user);
  const zip = join(dir, "full.zip");
  writeFileSync(zip, new Uint8Array(await new Response(body).arrayBuffer()));
  const restored = join(dir, "restored");
  execFileSync("unzip", ["-q", zip, "-d", restored]);
  const copy = new Database(join(restored, "app.db"), { readonly: true });
  assert.equal(copy.prepare("SELECT title FROM library_items").pluck().get(), "改名");
  copy.close();
  assert.deepEqual(readFileSync(join(dir, file)), readFileSync(join(restored, file)));
  assert.equal(existsSync(join(restored, "uploads/library/2/other.webp")), false);
  const replaced = await (await call("PATCH", path, upload(updated))).json();
  assert.notEqual(replaced.cover, item.cover);
  assert.equal(existsSync(join(dir, file)), false);
  const deleted = await call("DELETE", path + "?updatedAt=" + replaced.updatedAt);
  assert.equal(deleted.status, 200);
  assert.deepEqual(list(1), []);
  assert.equal(existsSync(join(dir, "uploads/library/1", replaced.cover)), false);
});
