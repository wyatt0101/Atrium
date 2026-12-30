import type Database from "better-sqlite3";

// 旧任务的首段只在首次建表时导入。重复执行不会重新生成已移除的时间段。
export function migrateSlots(db: Database.Database) {
  db.transaction(() => {
    const columns = db.pragma("table_info(daily_tasks)") as { name: string }[];
    const first = db.pragma("table_info(daily_task_slots)", { simple: true }) === undefined;
    db.exec(`CREATE TABLE IF NOT EXISTS daily_quick_tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, title TEXT NOT NULL)`);
    const quickColumns = db.pragma("table_info(daily_quick_tasks)") as { name: string }[];
    if (!quickColumns.some(c => c.name === "duration_min"))
      db.exec("ALTER TABLE daily_quick_tasks ADD COLUMN duration_min INTEGER NOT NULL DEFAULT 30");
    if (!quickColumns.some(c => c.name === "finished_at"))
      db.exec("ALTER TABLE daily_quick_tasks ADD COLUMN finished_at INTEGER");
    if (!quickColumns.some(c => c.name === "sort_order"))
      db.exec("ALTER TABLE daily_quick_tasks ADD COLUMN sort_order INTEGER");
    if (!columns.some(c => c.name === "quick_id"))
      db.exec("ALTER TABLE daily_tasks ADD COLUMN quick_id INTEGER REFERENCES daily_quick_tasks(id) ON DELETE SET NULL");
    if (!columns.some(c => c.name === "remark"))
      db.exec("ALTER TABLE daily_tasks ADD COLUMN remark TEXT");
    // 一个模板在同一天可以生成多个独立任务，已有时间段仍属于原任务。
    db.exec(`DROP INDEX IF EXISTS daily_quick_day;
      CREATE INDEX daily_quick_day ON daily_tasks(user_id,quick_id,planned_date);
      CREATE TABLE IF NOT EXISTS daily_task_slots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        task_id INTEGER NOT NULL REFERENCES daily_tasks(id) ON DELETE CASCADE,
        scheduled_start INTEGER NOT NULL, duration_min INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0);
      CREATE INDEX IF NOT EXISTS daily_slot_task ON daily_task_slots(task_id, scheduled_start)`);
    if (first) db.exec(`INSERT INTO daily_task_slots (task_id, scheduled_start, duration_min, done)
      SELECT id, scheduled_start, duration_min, status='done' FROM daily_tasks
      WHERE scheduled_start IS NOT NULL AND planned_date IS NOT NULL`);
  }).immediate();
}
