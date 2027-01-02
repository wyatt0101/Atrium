import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight, Check } from "lucide-react";
import { Card, cn } from "@/core/ui";
import { money } from "@/core/finance/model";
import { formatMinutes, weekdays } from "../daily/date";
import { imageURL } from "../daily/image-model";
import { Feelings, Hours } from "./charts";
import { duration, weekday } from "./period";
import { Library, Panel, Section, caption, pair } from "./shared";
import type { Review } from "./data";

export function HabitGrid({daily,groups}: Pick<Review,"daily"|"groups">) {
  const offset = weekday(daily[0].date);
  const labels = weekdays.map((_,i) => weekdays[(offset+i)%7]);
  const habits = groups.filter(g => g.id !== null);
  return <div className="grid grid-cols-[minmax(0,4fr)_repeat(7,minmax(0,1fr))_auto] items-center gap-x-1 gap-y-4 text-center text-xs">
      <span/>{labels.map(d=><span key={d} className="text-muted">{d}</span>)}<span className="text-muted">次数</span>
      {habits.map(g=><div key={g.id} className="contents">
        <span className="line-clamp-2 text-left wrap-anywhere" title={g.title}>{g.title}</span>
        {labels.map((d,i)=>{
          const day = daily[i];
          const done = day?.done.includes(g.id!);
          const planned = day?.planned.includes(g.id!);
          return <span key={d} title={"周"+d+(done?"已完成":planned?"未完成":"未安排")}
            className={cn("mx-auto grid aspect-square w-full max-w-5 place-items-center rounded-full",
              done?"bg-primary text-primary-foreground":planned?"border border-primary":"bg-surface-2")}>
            {done && <Check size={12}/>}
          </span>;
        })}
        <b>{g.count}</b>
      </div>)}
    </div>;
}

export function Weekly({r}:{r:Review}) {
  const photosByMoment = new Map<number, string[]>();
  for (const photo of r.photos) {
    const ids = photosByMoment.get(photo.memo) ?? [];
    ids.push(photo.id);
    photosByMoment.set(photo.memo, ids);
  }
  const f = r.finance;
  const peak = Math.max(1,...r.flow.map(d=>d.expense));
  return <>
    <Panel title="一周时间全景" meta={duration(r.minutes)}>
      <Hours groups={r.groups} days={r.daily.map(({date,slots,minutes})=>({date,slots,minutes}))}/>
    </Panel>
    <div className={pair}>
      <Panel title="本周坚持的事" meta={r.groups.filter(g=>g.id !== null).length+" 项"}>
        {r.groups.some(g=>g.id !== null) ? <HabitGrid daily={r.daily} groups={r.groups}/> :
          <p className={caption}>本周还没有安排常用任务</p>}
      </Panel>
      <div id="moods" className="scroll-mt-5">
        <Panel title="一周心情" meta={r.moodCount+" 条记录"}>
          <Feelings series={r.moods} days={r.daily.map(({date,moments})=>({date,moments}))}/>
        </Panel>
      </div>
    </div>
    <Section name="这一周的日常" number="01" href="/m/daily/memos">
      <Card className="divide-y divide-border px-4 py-0 sm:px-6">
        {r.daily.map((day,i)=>{
          return <article key={day.date} className="flex gap-4 py-5 sm:gap-8">
            <Link href={"/m/daily/day/"+day.date} className="shrink-0 text-center text-muted hover:text-primary">
              <span className="block text-xs">周{weekdays[i]}</span>
              <b className="font-serif text-3xl text-foreground">{day.date.slice(-2)}</b>
            </Link>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                <b className="text-primary">{duration(day.minutes)}</b>
                <span>完成 {day.completed} 项</span><span>{day.memos} 条瞬间</span><span>{day.notes} 篇笔记</span>
              </div>
              {day.moments.length > 0 && (
                <ul className="mt-3 space-y-2">
                  {day.moments.slice().reverse().map(moment => {
                    const photos = photosByMoment.get(moment.id) ?? [];
                    const time = formatMinutes(moment.minute);
                    return (
                      <li key={moment.id}>
                        <Link href={"/m/daily/memos?moment=" + moment.id}
                          className="group block rounded-xl bg-surface-2/70 p-3 transition hover:bg-primary/10 sm:px-4">
                          <div className="flex items-center justify-between text-xs text-muted group-hover:text-primary">
                            <time dateTime={day.date + "T" + time}>{time}</time>
                            <ArrowUpRight size={14} aria-hidden="true"/>
                          </div>
                          {moment.preview && (
                            <p className="mt-1.5 line-clamp-3 text-sm leading-relaxed whitespace-pre-line wrap-anywhere">
                              {moment.preview}
                            </p>
                          )}
                          {photos.length > 0 && (
                            <div className="mt-2 flex gap-1.5">
                              {photos.slice(0,4).map((id,index) => (
                                <span key={id} className="relative aspect-square w-[22%] max-w-28 overflow-hidden rounded-lg">
                                  <Image unoptimized fill alt={time+" 的照片 "+(index+1)} src={imageURL(id,"thumb")} className="object-cover"/>
                                  {index===3 && photos.length>4 && (
                                    <span className="absolute inset-0 grid place-items-center bg-black/50 text-sm font-medium text-white">
                                      +{photos.length-4}
                                    </span>
                                  )}
                                </span>
                              ))}
                            </div>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </article>;
        })}
      </Card>
    </Section>
    <div className={pair}>
      <Section number="02" name="阅读与学习" href="/m/library">
        <Library works={r.works}/>
        {r.notes.length>0 && <Link href="/m/notes" className="flex flex-wrap gap-2">
          {r.notes.map((n,i)=><span className="rounded-xl bg-surface-2 px-3 py-2 text-sm wrap-anywhere" key={i}>{n.name} · {n.count} 篇</span>)}
        </Link>}
      </Section>
      <Section number="03" name="本周收支" href="/m/finance">
        {f ? <Panel title={"结余 "+money(f.income-f.expense)}>
          <div className="flex flex-wrap justify-between gap-2 text-sm"><span>收入 {money(f.income)}</span><span>支出 {money(f.expense)}</span></div>
          <div className="my-5 flex h-28 items-end gap-2">
            {weekdays.map((d,i)=>{
              const row = r.flow[i];
              return <div key={d} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1 text-xs text-muted" title={row && money(row.expense)}>
                <div className="w-2/3 max-w-10 rounded-t-md bg-primary/75" style={{height:row ? Math.max(2,row.expense/peak*85) : 0}}/>
                {d}
              </div>;
            })}
          </div>
          {f.groups.slice(0,3).map((g,i)=><div className="flex justify-between border-t border-border py-2 text-sm" key={i}>
            <span className="truncate">{g.name}</span><b>{money(g.value)}</b>
          </div>)}
        </Panel> : <Card>收支已隐藏</Card>}
      </Section>
    </div>
  </>;
}
