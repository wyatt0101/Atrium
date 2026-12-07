// 数据库连接（SQLite 单文件）。整个应用共用这一个 db 对象。
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";

const dbPath = process.env.DATABASE_PATH ?? path.join(process.cwd(), "data", "app.db");

function createDb() {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const sqlite = new Database(dbPath);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  return drizzle(sqlite);
}

// 开发模式下代码热更新会重复执行本文件，缓存到 globalThis 避免反复打开连接
const globalForDb = globalThis as unknown as { __db?: BetterSQLite3Database };

export const db = globalForDb.__db ?? createDb();

if (process.env.NODE_ENV !== "production") globalForDb.__db = db;
