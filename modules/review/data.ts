import { addDays, weekDates } from "../daily/date";
import { noteLength } from "../notes/inline-images";
import { entries } from "../notes/schema";
import { and, asc, between, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/core/db/client";
import { dailyTasks as t, taskSlots as s, quickTasks as q, dailyMemos as m, dailyMemoImages as img } from "../daily/schema";
import { hasImageTable } from "../daily/image-schema";
import { isMood, type Mood } from "../daily/memo-category";
import { categories, transactions as tx, settings } from "../finance/schema";
import { libraryItems as lib } from "../library/schema";
import { hasLibrary } from "../library/migration";
import { directories } from "../notes/data";
import { trail } from "../notes/model";
import type { periodOf } from "./period";

type Range = ReturnType<typeof periodOf>;
type Group = { id: number | null; title: string; minutes: number; count: number };

function finance(uid: number, { start, end, unit, days }: Range) {
  const rows = db.select({ date: tx.date, kind: tx.kind, category: tx.categoryId, count: sql<number>`count(*)`, value: sql<number>`sum(${tx.cny})` })
    .from(tx).where(and(eq(tx.userId, uid), between(tx.date, start, end)))
    .groupBy(tx.date, tx.kind, tx.categoryId).all();
  const cats = new Map(db.select().from(categories).where(eq(categories.userId, uid)).all().map(c => [c.id, c]));
  const dates = new Map<string, number>();
  const earnings = new Map<number, number>();
  const spending = new Map<number, number>();
  const bucket = (day:string) => unit === "year" ? day.slice(0,7) : day;
  const flow = new Map(days.map(day => [bucket(day), { date: bucket(day), income: 0, expense: 0 }]));
  let income = 0, expense = 0;
  for (const row of rows) {
    dates.set(row.date, (dates.get(row.date) ?? 0) + row.count);
    if (row.kind === "transfer") continue;
    flow.get(bucket(row.date))![row.kind] += row.value;
    if (row.kind === "income") income += row.value;
    else expense += row.value;
    const root = cats.get(row.category!)?.parentId ?? row.category ?? 0;
    const amounts = row.kind === "income" ? earnings : spending;
    amounts.set(root, (amounts.get(root) ?? 0) + row.value);
  }
  const byCategory = (amounts: Map<number, number>) =>
    Array.from(amounts, ([id, value]) => ({ name: cats.get(id)?.name ?? "其他", value }))
    .filter(g => g.value > 0).sort((a,b) => b.value - a.value);
  const hidden = db.select().from(settings).where(eq(settings.userId, uid)).get()?.hidden ?? false;
  return { dates, flow: hidden ? [] : [...flow.values()], summary: hidden ? null : { income, expense, groups: byCategory(spending), sources: byCategory(earnings) } };
}

function photos(uid: number, { start, end, unit }: Range) {
  if (!hasImageTable(db.$client)) return [];
  // 每条记录优先取首图，收藏优先，同一天的第二张排在其他日期之后。
  const rows = db.select({ id: img.id, memo: m.id, date: m.date, position: img.position, width: img.width, height: img.height })
    .from(img).innerJoin(m, eq(img.memoId, m.id))
    .where(and(eq(img.userId, uid), eq(m.userId, uid), isNull(img.deletedAt), between(m.date, start, end)))
    .orderBy(desc(m.favorite), asc(img.position), desc(m.date), desc(m.id)).all();
  const seen = new Set<string>();
  const unique = rows.filter(row => {
    if (seen.has(row.date)) return false;
    seen.add(row.date);
    return true;
  });
  const ordered = Array.from(new Set([...unique, ...rows]));
  return unit === "month" ? ordered.slice(0,6) : ordered;
}

export type Moment = { id: number; minute: number; moods: Mood[]; preview: string };
type Day = {
  date: string; count: number; minutes: number; completed: number; memos: number; notes: number;
  slots: {start:number; length:number; title:string; group:number|null}[];
  moments: Moment[]; done: number[]; planned: number[];
};

// 跨年任务按完结日期归入年度，累计次数和时间覆盖任务整个生命周期。
function achievements(uid: number, {start,end}: Range) {
  const rows = db.select({id:q.id,title:q.title,finished:q.finishedAt,first:sql<string | null>`min(${t.plannedDate})`,
    count:sql<number>`count(distinct case when ${t.status}='done' then ${t.id} end)`,
    minutes:sql<number>`coalesce(sum(${s.durationMin}),0)`})
    .from(q).leftJoin(t,and(eq(t.userId,uid),eq(t.quickId,q.id),
      sql`${t.plannedDate} <= date(${q.finishedAt}/1000, 'unixepoch', '+8 hours')`))
    .leftJoin(s,and(eq(s.taskId,t.id),eq(s.done,true)))
    .where(and(eq(q.userId,uid),between(q.finishedAt,new Date(start+"T00:00:00+08:00"),new Date(end+"T23:59:59.999+08:00"))))
    .groupBy(q.id).orderBy(desc(q.finishedAt)).all();
  return rows.map(row => {
    const finished = new Date(row.finished!.getTime()+8*3600000).toISOString().slice(0,10);
    const days = row.first && row.first <= finished ? 1+(Date.parse(finished)-Date.parse(row.first))/86400000 : null;
    return {...row,finished,days};
  });
}

function activitySummary(uid: number, range: Pick<Range, "start" | "end" | "days" | "unit">) {
  const { start, end, days, unit } = range;
  const activity = new Map<string, Day>(days.map(date => [date, {
    date, count:0, minutes:0, completed:0, memos:0, notes:0, slots:[], moments:[], done:[], planned:[]
  }]));
  const groups = new Map<number | null, Group>();
  const tasks = db.select({ id: t.id, date: t.plannedDate, status: t.status, quick: q.id, title: q.title,
    taskTitle: unit !== "year" ? sql<string>`${t.title} || coalesce(' · ' || ${t.remark}, '')` : sql<string>`''`, slot: s.scheduledStart, length: s.durationMin }).from(t)
    .leftJoin(q, and(eq(t.quickId, q.id), eq(q.userId, uid)))
    .leftJoin(s, and(eq(s.taskId, t.id), eq(s.done, true)))
    .where(and(eq(t.userId, uid), between(t.plannedDate, start, end))).all();
  const seen = new Set<number>();
  let completed = 0, minutes = 0;
  for (const row of tasks) {
    const day = activity.get(row.date!)!;
    const group = groups.get(row.quick) ?? { id: row.quick, title: row.title ?? "其他任务", minutes: 0, count: 0 };
    groups.set(row.quick, group);
    if (!seen.has(row.id)) {
      seen.add(row.id);
      if (row.quick !== null) day.planned.push(row.quick);
      if (row.status === "done") {
        completed++; group.count++; day.completed++;
        if (row.quick !== null) day.done.push(row.quick);
      }
      if (row.status === "done" || row.slot !== null) day.count++;
    }
    if (row.slot === null || !row.length) continue;
    minutes += row.length;
    day.minutes += row.length;
    group.minutes += row.length;
    if (unit !== "year") day.slots.push({ start: row.slot, length: row.length, title: row.taskTitle, group: row.quick });
  }
  const memos = db.select({ id:m.id, date:m.date, minute:m.minute, created:m.createdAt, moods:m.moods,
    preview: unit === "year" ? sql<string>`''` : sql<string>`substr(coalesce(nullif(${m.title},''),${m.content},''),1,120)`
  }).from(m)
    .where(and(eq(m.userId, uid), between(m.date, start, end))).all();
  const bucket = (date: string) => unit === "year" ? date.slice(0,7) : date;
  const trend = new Map<string, number>();
  const moodSeries = new Map<Mood, Map<string, number>>();
  for (const memo of memos) {
    const day = activity.get(memo.date)!;
    day.count++;
    day.memos++;
    const tags = memo.moods.filter(isMood);
    if (unit === "week" || (unit === "month" && tags.length)) {
      const minute = memo.minute ?? memo.created.getHours()*60 + memo.created.getMinutes();
      day.moments.push({id:memo.id,minute,moods:tags,preview:memo.preview});
    }
    for (const mood of tags) {
      const series = moodSeries.get(mood) ?? new Map<string, number>();
      const key = bucket(memo.date);
      series.set(key, (series.get(key) ?? 0) + 1);
      moodSeries.set(mood, series);
    }
  }
  const daily = Array.from(activity.values());
  for (const day of daily) {
    day.moments.sort((a,b) => a.minute-b.minute || a.id-b.id);
    day.slots.sort((a,b) => a.start-b.start);
    const key = bucket(day.date);
    trend.set(key, (trend.get(key) ?? 0) + day.minutes);
  }
  const labels = Array.from(trend.keys()).map(key => Number(key.slice(-2)) + (unit === "year" ? "月" : "日"));
  const moods = Array.from(moodSeries, ([key, values]) => {
    const points = Array.from(trend.keys(), d => values.get(d) ?? 0);
    return { key, points, count: points.reduce((a,b) => a+b,0) };
  }).sort((a,b) => b.count-a.count);
  return {
    daily, labels, trend: Array.from(trend.values()), completed, planned: seen.size, minutes,
    groups: [...groups.values()].sort((a,b) => b.minutes-a.minutes || b.count-a.count),
    memos: memos.length, moodCount: memos.filter(memo => memo.moods.some(isMood)).length, moods,
  };
}

export function recentSevenDays(uid: number, today: string) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  return activitySummary(uid, { unit: "week", start: days[0], end: today, days });
}

// 复用首页已经读取的七天数据，只保留本周的心情，未来日期留空。
export function agendaMoods(recent: ReturnType<typeof recentSevenDays>) {
  const week = weekDates(recent.daily[6].date);
  const days = week.map(date => ({
    date,
    moments: recent.daily.find(d => d.date === date)?.moments.filter(m => m.moods.length) ?? [],
  }));
  const series = recent.moods.map(({ key }) => {
    const points = days.map(d => d.moments.filter(m => m.moods.includes(key)).length);
    return { key, points, count: points.reduce((sum, n) => sum + n, 0) };
  }).filter(m => m.count).sort((a,b) => b.count - a.count);
  return { days, series };
}

export function review(uid: number, range: Range) {
  const { start, end, unit } = range;
  const summary = activitySummary(uid, range);
  const activity = new Map(summary.daily.map(day => [day.date, day]));
  const folders = directories(uid);
  const roots = new Map(folders.map(f => [f.id, trail(folders, f.id)[0]]));
  const notes = new Map<number, { name: string; count: number }>();
  const written = db.select({date:entries.date, folder:entries.folderId, content:entries.content})
    .from(entries).where(and(eq(entries.userId, uid), between(entries.date, start, end))).all();
  let noteWords = 0;
  for (const row of written) {
    const day = activity.get(row.date)!;
    day.count++;
    day.notes++;
    noteWords += noteLength(row.content);
    const root = roots.get(row.folder);
    if (!root) continue;
    const note = notes.get(root.id) ?? { name: root.name, count: 0 };
    note.count++;
    notes.set(root.id, note);
  }
  const works = hasLibrary(db.$client) ? db.select({ id: lib.id, title: lib.title, kind: lib.kind, cover: lib.cover, finished: lib.finished })
    .from(lib).where(and(eq(lib.userId, uid), eq(lib.status, "done"), between(lib.finished, start, end)))
    .orderBy(desc(lib.finished), desc(lib.createdAt)).all() : [];
  const dated = works.filter(w => w.finished && activity.has(w.finished));
  for (const work of dated) activity.get(work.finished)!.count++;
  const { dates, summary: financeSummary, flow } = finance(uid, range);
  for (const [date, count] of dates) activity.get(date)!.count += count;
  return {
    ...summary, active: summary.daily.filter(d => d.count).length,
    flow, achievements: unit === "year" ? achievements(uid,range) : [],
    photos: photos(uid, range), works: dated,
    noteWords, notes: [...notes.values()].sort((a,b) => b.count-a.count), finance: financeSummary,
  };
}
export type Review = ReturnType<typeof review>;
