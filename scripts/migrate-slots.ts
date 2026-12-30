import Database from "better-sqlite3";
import { chmodSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { migrateSlots } from "../modules/daily/slot-migration";

async function migrate() {
  const path = resolve(process.env.DATABASE_PATH ?? "data/app.db");
  const optional = process.argv.includes("--if-present");
  if (optional && !existsSync(path)) return;
  const db = new Database(path, { fileMustExist: true });
  try {
    const fields = db.pragma("table_info(daily_tasks)") as { name: string }[];
    if (!fields.length) {
      if (optional) return;
      throw new Error("找不到 daily_tasks，请核对数据库路径");
    }
    const quickFields = db.pragma("table_info(daily_quick_tasks)") as { name: string }[];
    const indexes = db.pragma("index_list(daily_tasks)") as { name:string; unique:number }[];
    if (fields.some(c => c.name === "quick_id") && fields.some(c => c.name === "remark") &&
        indexes.some(i => i.name === "daily_quick_day" && !i.unique) &&
        ["duration_min", "finished_at", "sort_order"].every(name => quickFields.some(c => c.name === name)) &&
        db.pragma("table_info(daily_task_slots)", { simple: true }) !== undefined) return;
    const backup = path + ".before-slots-" + Date.now() + ".db";
    await db.backup(backup);
    chmodSync(backup, 0o600);
    const copy = new Database(backup, { readonly: true });
    try {
      if (copy.pragma("integrity_check", { simple: true }) !== "ok") throw new Error("备份校验失败");
    } finally {
      copy.close();
    }
    console.log("已备份到", backup);
    migrateSlots(db);
    console.log("常用任务和多时间段升级完成");
  } finally {
    db.close();
  }
}
void migrate();
