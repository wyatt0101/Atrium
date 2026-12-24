import Database from "better-sqlite3";
import { resolve } from "node:path";
import { migrateImages } from "../modules/daily/image-schema";

async function run() {
  const source = new Database(resolve(process.env.DATABASE_PATH ?? "data/app.db"), { fileMustExist: true });
  try {
    const backup = await migrateImages(source);
    console.log(backup ? "已创建 Moments 图片表，原数据库已备份至 " + backup : "图片表已存在，无需升级");
  } finally {
    source.close();
  }
}
void run();
