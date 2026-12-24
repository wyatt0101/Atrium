import Database from "better-sqlite3";
import { resolve } from "node:path";
import { migrateLibrary } from "../modules/library/migration";

async function run() {
  const db = new Database(resolve(process.env.DATABASE_PATH ?? "data/app.db"), { fileMustExist: true });
  try {
    const file = await migrateLibrary(db);
    console.log(file ? "已创建 Library，原数据库已备份至 " + file : "Library 表已存在，无需升级");
  } finally {
    db.close();
  }
}
void run();
