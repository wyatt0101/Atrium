// 已有账本只给 Moments 加列，避免同步无关的历史表。
import Database from "better-sqlite3";
import { chmodSync } from "node:fs";
import { resolve } from "node:path";

async function migrate() {
  const path = resolve(process.env.DATABASE_PATH ?? "data/app.db");
  const db = new Database(path, { fileMustExist: true });
  try {
    const columns = db.pragma("table_info(daily_memos)") as { name: string }[];
    if (!columns.length) throw new Error("找不到 daily_memos，请核对数据库路径");
    if (columns.some((col) => col.name === "favorite")) {
      console.log("收藏字段已存在，未修改数据库");
      return;
    }

    const backup = path + ".before-memo-favorites-" + Date.now() + ".db";
    await db.backup(backup);
    chmodSync(backup, 0o600);
    const copy = new Database(backup, { readonly: true });
    try {
      if (copy.pragma("integrity_check", { simple: true }) !== "ok") throw new Error("备份校验失败");
    } finally {
      copy.close();
    }
    console.log("已备份至", backup);
    db.exec("ALTER TABLE daily_memos ADD COLUMN favorite INTEGER DEFAULT '0' NOT NULL");
    console.log("已添加 Moments 收藏字段");
  } finally {
    db.close();
  }
}

void migrate();
