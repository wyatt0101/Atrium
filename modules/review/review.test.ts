import { timeColors } from "./time-colors";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { annualSelection } from "./annual-selection";
import { periodOf } from "./period";

test("跨年周、闰月和当前周期的截止日", () => {
  const week = periodOf("week", "2026-12-31", "2027-01-09");
  assert.equal(week.start, "2026-12-28");
  assert.equal(week.end, "2027-01-03");
  assert.equal(week.next, "2027-01-04");
  assert.equal(periodOf("month","2024-02-02","2026-12-30").days.length,29);
  assert.equal(periodOf("year","2024-02-02","2026-12-30").days.length,366);
  const current = periodOf("month","2099-02-09","2026-12-30");
  assert.equal(current.end,"2026-12-30");
  assert.equal(current.next,null);
});

test("个人回顾按账号隔离、分段计时、按日去重、作品归期、收支和隐私", async t => {
  const dir = mkdtempSync(join(tmpdir(),"atrium-review-"));
  process.env.DATABASE_PATH = join(dir,"test.db");
  const {db} = await import("@/core/db/client");
  const sql = db.$client;
  t.after(()=> {sql.close();rmSync(dir,{recursive:true,force:true});});
  sql.exec(`
    CREATE TABLE daily_tasks(id, user_id, planned_date, status, quick_id);
    INSERT INTO daily_tasks VALUES (1,1,'2026-12-01','done',1),(2,1,'2026-12-01','todo',1),(3,2,'2026-12-02','done',2),(4,1,'2027-01-01','done',1);
    CREATE TABLE daily_quick_tasks(id,user_id,title);
    INSERT INTO daily_quick_tasks VALUES (1,1,'学习');
    CREATE TABLE daily_task_slots(task_id,scheduled_start,duration_min,done);
    INSERT INTO daily_task_slots VALUES (1,570,50,1),(1,730,30,1),(2,900,15,1),(2,940,60,0);
    CREATE TABLE daily_memos(id,user_id,date,moods,folder_id,favorite);
    INSERT INTO daily_memos VALUES (1,1,'2026-12-01','["happy","calm"]',null,1),(2,2,'2026-12-02','[]',null,0);
    CREATE TABLE daily_memo_images(id,user_id,memo_id,deleted_at,position);
    INSERT INTO daily_memo_images VALUES ('A',1,1,null,0),('B',1,1,10,1),('C',2,2,null,0);
    ALTER TABLE daily_memo_images ADD COLUMN width INTEGER;
    ALTER TABLE daily_memo_images ADD COLUMN height INTEGER;
    ALTER TABLE daily_memo_images ADD COLUMN path TEXT;
    ALTER TABLE daily_memo_images ADD COLUMN created_at INTEGER;
    CREATE TABLE notes_entries(user_id,date,folder_id,content);
    INSERT INTO notes_entries VALUES(1,'2026-12-01',2,'笔记正文');
    CREATE TABLE notes_folders(id,user_id,name,parent_id,sort_order,created_at,updated_at);
    INSERT INTO notes_folders VALUES(1,1,'经济',null,0,0,0),(2,1,'基础',1,0,0,0);
    CREATE TABLE library_items(id,user_id,title,kind,status,finished,created_at,cover);
    INSERT INTO library_items VALUES ('a',1,'书','book','done','2026-12-04',0,null),('b',1,'电影','movie','done','',0,null),('c',2,'剧','tv','done','2026-12-04',0,null);
    ALTER TABLE daily_memos ADD COLUMN minute INTEGER DEFAULT 540;
    ALTER TABLE daily_memos ADD COLUMN created_at INTEGER DEFAULT 0;
    ALTER TABLE daily_memos ADD COLUMN title TEXT;
    ALTER TABLE daily_memos ADD COLUMN content TEXT;
    ALTER TABLE daily_tasks ADD COLUMN remark TEXT;
    ALTER TABLE daily_tasks ADD COLUMN title TEXT DEFAULT '读书';
    ALTER TABLE daily_quick_tasks ADD COLUMN finished_at INTEGER;
    ALTER TABLE library_items ADD COLUMN rating INTEGER;
    CREATE TABLE finance_settings(user_id,hidden);
    CREATE TABLE finance_categories(id,user_id,name,icon,color,archived,kind,parent_id,position);
    INSERT INTO finance_categories VALUES(1,1,'餐饮','','',0,'expense',null,0),(2,1,'早餐','','',0,'expense',1,0);
    CREATE TABLE finance_transactions(user_id,date,kind,category_id,cny);
    INSERT INTO finance_transactions VALUES(1,'2026-12-03','expense',2,2400),(1,'2026-12-03','transfer',null,9999),(1,'2026-12-03','income',null,5000),(2,'2026-12-02','expense',null,300);
  `);
  const {review} = await import("./data");
  const range = periodOf("month",null,"2026-12-30");
  const r = review(1,range);
  assert.deepEqual([r.active,r.completed,r.planned,r.minutes,r.memos],[3,1,2,95,1]);
  assert.deepEqual(r.daily[0].slots.map(s => s.start).sort((a,b)=>a-b), [570,730,900]);
  assert.equal(r.daily[0].minutes,95);
  assert.equal(r.daily[1].slots.length,0);
  assert.equal(r.moodCount,1);
  assert.equal(r.groups[0].count,1);
  assert.equal(r.moods.length,2);
  assert.equal(r.noteWords,4);
  assert.deepEqual(r.notes,[{name:"经济",count:1}]);
  assert.deepEqual(r.photos.map(p=>p.id),["A"]);
  assert.deepEqual(r.works.map(w=>w.id),["a"]);
  assert.deepEqual(r.finance,{income:5000,expense:2400,sources:[{name:"其他",value:5000}],groups:[{name:"餐饮",value:2400}]});
  sql.exec(`
    INSERT INTO daily_memos(id,user_id,date,moods,minute,content) VALUES
      (3,1,'2026-12-01','["tired","happy"]',420,'早上'),
      (4,1,'2026-12-01','["calm","hopeful"]',1200,'晚上');
    INSERT INTO daily_tasks(id,user_id,planned_date,status,quick_id) VALUES (5,1,'2025-12-30','done',1);
    INSERT INTO daily_task_slots VALUES (5,620,35,1);
    UPDATE daily_quick_tasks SET finished_at=1798731000000;
  `);
  const month = review(1,range);
  const moments = month.daily[0].moments;
  assert.deepEqual(moments.map(m=>m.minute),[420,540,1200]);
  assert.deepEqual([...new Set(moments.flatMap(m=>m.moods))],["tired","happy","calm","hopeful"]);
  const week = review(1,periodOf("week","2026-12-01","2026-12-31"));
  assert.deepEqual(week.daily[1].done,[1]);
  assert.equal(week.flow[3].expense,2400);
  assert.equal(week.daily[1].moments.length,3);
  const year = review(1,periodOf("year",null,"2026-12-31"));
  assert.equal(year.achievements.length,1);
  assert.equal(year.achievements[0].count,2);
  assert.equal(year.achievements[0].minutes,130);
  assert.equal(year.minutes,95);
  assert.equal(year.flow[11].income,5000);
  assert.equal(year.daily.flatMap(d=>d.moments).length,0);
  assert.deepEqual(review(2,periodOf("year",null,"2026-12-31")).achievements,[]);
  sql.exec("INSERT INTO finance_settings VALUES(1,1)");
  assert.deepEqual(review(1,range).flow,[]);
  assert.equal(review(1,range).finance,null);
  assert.equal(review(3,range).active,0);
});

test("年度照片优先覆盖不同月份，保留优先级并按时间排序", () => {
  const december = Array.from({length:20},(_,i)=>({date:"2026-12-"+String(20-i).padStart(2,"0")}));
  const earlier = Array.from({length:11},(_,i)=>({date:"2026-"+String(i+1).padStart(2,"0")+"-01"}));
  assert.deepEqual(annualSelection([...december,...earlier]),[...earlier,december[0]]);
  assert.deepEqual(annualSelection(december),december.slice(0,12).reverse());
  assert.deepEqual(annualSelection([]),[]);
});

test("时间图只给可见任务分配颜色，稀疏编号和时长排序不影响区分", () => {
  const groups = [null, 1, 7, 92, 101, 120, 133, 150, 167, 201].map(id => ({id, minutes:30}));
  const color = timeColors([...groups, {id:2, minutes:0}]);
  const reordered = timeColors([...groups].reverse());
  assert.equal(new Set(groups.map(g=>color(g.id))).size,groups.length);
  for (const {id} of groups) assert.equal(color(id),reordered(id));
  assert.match(color(null), /--time-other/);
  assert.match(color(1), /--time-task-7,/);
  assert.match(color(7), /--time-task-4,/);
  assert.match(color(92), /--time-task-1,/);
});
