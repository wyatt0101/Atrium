"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/core/ui";
import { money } from "@/core/finance/model";
import { moods, type Mood } from "../daily/memo-category";
import Link from "next/link";
import { X } from "lucide-react";
import { arrangeSlots } from "../daily/week-layout";
import { categoryColor as color } from "./category-color";
import { timeColors } from "./time-colors";
import { addDays, weekdays, formatMinutes } from "../daily/date";
import { treemap } from "../finance/treemap";
import type { Review } from "./data";
import { duration, weekday } from "./period";

export function Series({ labels, points }: { labels: string[]; points: number[] }) {
  const max = Math.max(...points);
  const [selected, select] = useState(points.indexOf(max));
  const step = Math.ceil(points.length / 7);
  return <>
    <div className="mb-2 flex justify-between text-xs text-muted">
      <span>峰值 {duration(max)}</span>
      <span className="font-medium text-foreground" aria-live="polite">{labels[selected]} · {duration(points[selected])}</span>
    </div>
    <div className="flex h-36 border-b border-border bg-[linear-gradient(to_top,var(--border)_1px,transparent_1px)] bg-[length:100%_50%]">
      {points.map((n,i) => <button key={i} type="button" aria-label={labels[i]+" "+duration(n)}
        onPointerEnter={() => select(i)} onFocus={() => select(i)} onClick={() => select(i)}
        className="flex min-w-0 flex-1 items-end justify-center hover:bg-primary/5">
        <span className={cn("w-[73%] max-w-10 rounded-t-md transition-colors", i === selected ? "bg-primary" : "bg-primary/35")}
          style={{height: n ? Math.max(n / max * 100, 2) + "%" : 2}}/>
      </button>)}
    </div>
    <div className="mt-2 flex text-[10px] text-muted">{labels.map((label,i) =>
      <span key={i} className="flex min-w-0 flex-1 justify-center whitespace-nowrap">{i % step === 0 && label}</span>)}</div>
  </>;
}

export const moodColors: Record<Mood, string> = {
  happy: "#e7a036", loved: "#dc738a", excited: "#ef7046", satisfied: "#80a057",
  confident: "#ae7abb", hopeful: "#4d9bb7", calm: "#449d8c", bored: "#998b79",
  disappointed: "#8678a2", sad: "#577fc4", tired: "#8875b5", anxious: "#bc7356",
  angry: "#d44b4b", hurt: "#bd7298", lonely: "#737f99", confused: "#898477",
};

export function Feelings({ series, days, week = false, agenda = false }: {
  series: Review["moods"]; days: Pick<Review["daily"][number], "date"|"moments">[]; week?: boolean; agenda?: boolean;
}) {
  const [active, setActive] = useState<Mood>();
  const [selected, select] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const current = days[selected];
  useLayoutEffect(() => {
    if (window.location.hash === "#moods") document.getElementById("moods")?.scrollIntoView();
  }, []);
  if (!series.length && agenda) return null;
  if (!series.length) return <p className="py-9 text-center text-sm text-muted">这段时间没有标注具体心情</p>;

  const cells = days.map(day => {
    const records = day.moments.filter(m => m.moods.length);
    const tags = [...new Set(records.flatMap(m => m.moods))];
    return { ...day, records, tags, label: day.date.slice(5).replace("-", "/") };
  });
  function show(index:number) {
    select(index);
    dialog.current?.showModal();
  }
  const chip = "rounded-xl bg-surface-2 px-2.5 py-1.5 text-xs transition active:scale-95 aria-pressed:ring-1 aria-pressed:ring-primary";
  return <>
    {week ? <div className="grid grid-cols-[auto_repeat(3,minmax(0,1fr))] items-center gap-1 text-xs">
      {["","上午","下午","晚上"].map(part => <span key={part} className="pb-2 text-center text-muted">{part}</span>)}
      {weekdays.map((d,i) => {
        const cell = cells[i];
        return <button type="button" key={d} onClick={() => show(i)} disabled={!cell?.tags.length}
          aria-label={"周"+d+" 心情时间线"} className="col-span-4 grid min-h-9 grid-cols-subgrid items-stretch rounded-lg enabled:hover:bg-primary/5">
          <span className="self-center pr-2">周{d}</span>
          {[[0,720],[720,1080],[1080,1440]].map(([from,to])=>{
            const tags = [...new Set(cell?.records.filter(m=>m.minute>=from && m.minute<to).flatMap(m=>m.moods))];
            return <span key={from} className="flex flex-wrap items-center justify-center rounded-lg bg-surface-2 text-base">
              {tags.length ? tags.map(k=><span key={k} title={moods[k][1]}>{moods[k][0]}</span>) : <span className="text-xs text-muted">·</span>}
            </span>;
          })}
        </button>;
      })}
    </div> : <>
      <div className="@container">
        <div className="grid grid-cols-7 gap-1">
          {!agenda && weekdays.map(day => <span key={day} className="pb-1 text-center text-xs text-muted">{day}</span>)}
          {cells.map(({label,date,tags},i) => {
            const match = !active || tags.includes(active);
            const color = active && match ? active : tags[0];
            const description = label+" "+tags.map(k=>moods[k][1]).join("、");
            return <button key={date} type="button" disabled={!tags.length} onClick={()=>show(i)}
              aria-label={description} title={description} aria-haspopup="dialog"
              style={{gridColumnStart:i ? undefined : weekday(date)+1,
                backgroundColor:color ? `color-mix(in srgb,${moodColors[color]} 17%,var(--surface))` : undefined}}
              className={cn(agenda ? "min-h-11" : "min-h-16", "flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl bg-surface-2 px-0 py-1 transition enabled:hover:-translate-y-0.5 enabled:active:scale-95 disabled:opacity-55", !match && "opacity-30")}>
              {!agenda && <span className="text-[11px] tabular-nums">{Number(date.slice(-2))}</span>}
              {agenda && !tags.length && <span aria-hidden="true" className="text-muted">·</span>}
              <span aria-hidden="true" className="flex w-full min-w-0 items-center justify-center text-[clamp(12px,4cqw,15px)] leading-none">
                {(active && match ? [active, ...tags.filter(tag => tag !== active)] : tags).slice(0,3).map((k,j) =>
                  <span key={k} className={cn("text-center", j===1 && "hidden @min-[280px]:inline", j===2 && "hidden @min-[450px]:inline")}>{moods[k][0]}</span>)}
              </span>
              {tags.length > 1 && <span aria-hidden="true" className="text-[10px] leading-none font-medium text-primary">
                <span className="@min-[280px]:hidden">+{tags.length-1}</span>
                {tags.length>2 && <span className="hidden @min-[280px]:inline @min-[450px]:hidden">+{tags.length-2}</span>}
                {tags.length>3 && <span className="hidden @min-[450px]:inline">+{tags.length-3}</span>}
              </span>}
            </button>;
          })}
        </div>
      </div>
      {!agenda && <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={()=>setActive(undefined)} aria-pressed={!active} className={chip}>全部</button>
        {series.map(({key,count}) =>
          <button key={key} type="button" onClick={()=>setActive(key===active ? undefined : key)} aria-pressed={active===key} className={chip}>
            {moods[key].join(" ")} · {count}
          </button>)}
      </div>}
    </>}
    <dialog ref={dialog} aria-label="心情时间线" onClick={e=>{if(e.target===e.currentTarget) dialog.current?.close();}}
      className="fixed inset-0 m-auto max-h-[80dvh] w-[min(28rem,92vw)] overflow-y-auto overscroll-contain rounded-3xl bg-surface text-foreground shadow-pop backdrop:bg-black/35">
      <div className="p-5">
        <div className="mb-5 flex items-center justify-between">
          <h3 className="font-semibold">{current.date} · 心情时间线</h3>
          <button aria-label="关闭" className="rounded-full bg-surface-2 p-2" onClick={()=>dialog.current?.close()}><X size={16}/></button>
        </div>
        {current.moments.filter(m=>m.moods.length).map(m=>
          <Link key={m.id} href={"/m/daily/memos?moment="+m.id} onClick={()=>dialog.current?.close()}
            className="group flex items-start gap-3 text-sm">
            <time className="mt-0.5 text-xs text-muted">{formatMinutes(m.minute)}</time>
            <div className="relative min-w-0 flex-1 border-l border-border pb-5 pl-4">
              <span className="absolute top-1.5 -left-1 size-2 rounded-full bg-primary"/>
              <div className="flex flex-wrap gap-2 font-medium">{m.moods.map(k=><span key={k}>{moods[k].join(" ")}</span>)}</div>
              <p className="mt-1.5 line-clamp-3 text-muted wrap-anywhere group-hover:text-primary">{m.preview || "查看瞬间"} ↗</p>
            </div>
          </Link>)}
      </div>
    </dialog>
  </>;
}

const time = (minute: number) => minute === 1440 ? "24:00" : formatMinutes(minute);

type ScheduleDay = Pick<Review["daily"][number], "slots"|"minutes"|"date">;
type Schedule = { days: ScheduleDay[]; groups: Review["groups"] };

function TimeLegend({groups, timeColor}: Pick<Schedule,"groups"> & { timeColor: ReturnType<typeof timeColors> }) {
  const visible = groups.filter(g => g.minutes > 0);
  if (!visible.length) return null;
  return <ul aria-label="时间图例" className="mb-5 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted">
    {visible.map(g => <li key={g.id ?? "other"} className="flex min-w-0 items-center gap-1.5">
      <span className="size-2.5 shrink-0 rounded-full" style={{background:timeColor(g.id)}}/>
      <span className="wrap-anywhere">{g.title}</span>
    </li>)}
  </ul>;
}

function segments(day: ScheduleDay) {
  return arrangeSlots(day.slots.map((slot,id) => ({
    ...slot, id, scheduledStart:slot.start, durationMin:slot.length,
  })));
}

export function Hours({ days, groups, stretch }: Schedule & { stretch?: boolean }) {
  const [detail, setDetail] = useState("");
  const timeColor = timeColors(groups);
  const rows = [...days];
  while (rows.length < 7) rows.push({date:addDays(days[0].date,rows.length),minutes:0,slots:[]});
  return <>
    <TimeLegend groups={groups} timeColor={timeColor}/>
    <div className={cn("grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 text-xs", stretch && "flex-1 grid-rows-[auto_repeat(7,minmax(1.75rem,1fr))]")}>
      <span/>
      <div className="relative h-4 text-[10px] text-muted">
        {[0,6,12,18,24].map(h => <span key={h} className="absolute -translate-x-1/2" style={{left:h/24*100+"%"}}>{String(h).padStart(2,"0")}</span>)}
      </div>
      <span className="text-right text-[10px] text-muted">时长</span>
      {rows.map(day => <div key={day.date} className="group col-span-3 grid min-h-7 grid-cols-subgrid items-center hover:text-primary">
        <Link href={"/m/daily/day/"+day.date}>
          {Number(day.date.slice(-2))}日 <span className="text-muted">周{weekdays[weekday(day.date)]}</span>
        </Link>
        <span className="relative h-5 overflow-hidden rounded-sm bg-surface-2 group-hover:bg-primary/10">
          {[25,50,75].map(left => <span key={left} className="absolute inset-y-0 w-px bg-border" style={{left:left+"%"}}/>)}
          {segments(day).map(({task,start,end,lane,columns}) => {
            const text = day.date.slice(5)+" · "+time(start)+"–"+time(end)+" "+task.title;
            return <button key={task.id} aria-label={text} title={text} onClick={()=>setDetail(text)} onFocus={()=>setDetail(text)}
              className="absolute min-w-px rounded-sm hover:brightness-110 focus-visible:-outline-offset-2"
              style={{left:start/1440*100+"%",width:(end-start)/1440*100+"%",top:lane/columns*100+"%",height:100/columns+"%",background:timeColor(task.group)}}/>;
          })}
        </span>
        <span className="text-right text-[11px]">{day.minutes ? duration(day.minutes) : "—"}</span>
      </div>)}
    </div>
    {detail && <p className="mt-2 text-xs text-muted wrap-anywhere" aria-live="polite">{detail}</p>}
  </>;
}

export function MonthHours({ days, groups, peak }: Schedule & { peak: number }) {
  const timeColor = timeColors(groups);
  const [selected, select] = useState(() => {
    const last = days.findLastIndex(d => d.minutes > 0);
    return last < 0 ? days.length - 1 : last;
  });
  const current = days[selected];
  const [year, month] = days[0].date.split("-").map(Number);
  const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return <>
    <TimeLegend groups={groups} timeColor={timeColor}/>
    <div className="mb-2 flex items-center justify-between text-xs text-muted">
      <span>每日投入</span>
      <span>{selected+1}日 · <b className="font-medium text-foreground">{duration(current.minutes)}</b></span>
    </div>
    <div className="@container pt-20">
      <div className="relative ml-7 mr-1 flex h-64 sm:h-72">
        {[0,4,8,12,16,20,24].map(h => <div key={h} className="pointer-events-none absolute inset-x-0 border-t border-border/70" style={{top:h/24*100+"%"}}>
          <span className="absolute right-full -translate-y-1/2 pr-2 text-[10px] text-muted">{String(h).padStart(2,"0")}</span>
        </div>)}
        {Array.from({length},(_,i) => {
          const day = days[i];
          const n = i+1;
          const date = day?.date ?? addDays(days[0].date,i);
          const weekend = weekday(date)>=5;
          return <button key={date} type="button" aria-label={date+" "+duration(day?.minutes ?? 0)}
            disabled={!day} aria-pressed={selected===i} onClick={()=>select(i)} onFocus={()=>select(i)}
            onPointerEnter={e => { if (day && e.pointerType === "mouse") select(i); }}
            className={cn("relative min-w-0 flex-1 transition-colors enabled:hover:bg-primary/10 focus-visible:-outline-offset-1 disabled:opacity-40",
              selected===i ? "bg-primary/15" : weekend && "bg-foreground/5")}>
            <span aria-hidden="true" className="absolute inset-x-0 -top-20 flex h-20 items-end justify-center pb-4">
              <span className={cn("w-[72%] max-w-6 rounded-t-sm transition-colors", selected===i ? "bg-primary" : "bg-primary/35")}
                style={{height:day?.minutes && peak ? Math.max(3,day.minutes/peak*100)+"%" : 0}}/>
            </span>
            <span className="absolute inset-y-0 inset-x-px overflow-hidden @min-[640px]:inset-x-1">
              {day && segments(day).map(({task,start,end,lane,columns}) =>
                <span key={task.id} title={time(start)+"–"+time(end)+" "+task.title}
                  className="absolute min-h-px rounded-[2px]"
                  style={{top:start/1440*100+"%",height:(end-start)/1440*100+"%",left:lane/columns*100+"%",width:100/columns+"%",background:timeColor(task.group)}}/>)}
            </span>
            <span className={cn("absolute top-full left-1/2 mt-2 -translate-x-1/2 text-[10px]",
              selected===i ? "font-bold text-primary" : "text-muted",
              n!==1 && n%5!==0 && "hidden @min-[640px]:block")}>{n}</span>
          </button>;
        })}
      </div>
    </div>
    <div className="mt-10 border-t border-border pt-3 text-xs" aria-live="polite">
      <div className="flex items-center justify-between gap-2">
        <Link className="font-medium text-primary hover:underline" href={"/m/daily/day/"+current.date}>
          {selected+1}日 · 周{weekdays[weekday(current.date)]} ↗
        </Link>
        <span>{current.minutes ? duration(current.minutes) : "暂无已完成时间段"}</span>
      </div>
      <ul key={current.date} aria-label={current.date+" 已完成时间段"} className="thin-scroll mt-2 flex h-16 flex-wrap content-start gap-x-5 gap-y-2 overflow-y-auto [scrollbar-gutter:stable]">
        {segments(current).map(({task,start,end}) => <li key={task.id} className="flex min-w-0 items-center gap-2">
          <span className="size-2 shrink-0 rounded-full" style={{background:timeColor(task.group)}}/>
          <span className="shrink-0 text-muted">{time(start)}–{time(end)}</span>
          <span className="wrap-anywhere">{task.title}</span>
        </li>)}
      </ul>
    </div>
  </>;
}

// 收支图的绿、红只表示资金方向。分类用独立色板，避免主题色覆盖。

export function Expenses({ groups, expense }: NonNullable<Review["finance"]>) {
  const [selected, select] = useState(0);
  if (!expense || !groups.length) return <p className="py-9 text-center text-sm text-muted">这段时间没有支出</p>;
  const tiles = treemap(groups.map(g => g.value));
  const share = (value:number) => (100*value/expense).toFixed(1)+"%";
  const current = groups[selected] ?? groups[0];
  return <div className="finance-dashboard">
    <div className="relative h-48 sm:h-56" role="group" aria-label="支出构成矩形树图">
      {tiles.map(({ left, top, width, height },i) => {
        const {name,value} = groups[i];
        return <button key={i} className="absolute p-0.5 transition hover:brightness-110" aria-label={[name,money(value),share(value)].join(" ")}
          style={{left:left+"%",top:top+"%",width:width+"%",height:height+"%"}}
          onPointerEnter={() => select(i)} onFocus={() => select(i)} onClick={() => select(i)}>
          <span className="expense-tile flex size-full flex-col items-center justify-center overflow-hidden rounded-lg text-xs text-white" style={{background:color(i)}}>
            {width > 12 && height > 12 && <span className="max-w-full truncate px-1">{name}</span>}
            {width > 15 && height > 21 && <b>{share(value)}</b>}
          </span>
        </button>;
      })}
    </div>
    <div className="mt-3 flex items-center gap-2 text-sm" aria-live="polite"><span className="size-2 rounded-full" style={{background:color(selected)}}/>
      <span className="truncate">{current.name}</span><b className="ml-auto">{money(current.value)}</b>{share(current.value)}</div>
  </div>;
}
