import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { ReactNode } from "react";
import { Card, cn } from "@/core/ui";
import { kinds, url } from "../library/model";
import { Poster } from "../library/ui";
import { duration, weekday, type Period } from "./period";
import type { Review } from "./data";

export const caption = "text-xs leading-relaxed text-muted";
export const pair = "grid min-w-0 gap-4 xl:grid-cols-2";
export const href = (unit: Period, date: string) => "/m/review?period=" + unit + "&date=" + date;

export function Section({ name, number, href, children }: { name:string; number:string; href:string; children:ReactNode }) {
  return <section className="min-w-0 space-y-4">
    <Link href={href} className="mt-3 inline-flex items-center gap-2 hover:text-primary">
      <span className="font-serif text-lg italic text-primary">{number}.</span>
      <h2 className="text-xl font-semibold">{name}</h2><ArrowUpRight size={16} className="text-muted"/>
    </Link>
    {children}
  </section>;
}

export function Panel({ title, meta, children }: { title:string; meta?:ReactNode; children:ReactNode }) {
  return <Card className="min-w-0 p-4 sm:p-5">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">{title}</h3><span className={caption}>{meta}</span>
    </div>
    {children}
  </Card>;
}

export function Activity({ daily, active, annual }: Pick<Review,"daily"|"active"> & { annual:boolean }) {
  const high = Math.max(1,...daily.map(d=>d.count));
  const offset = weekday(daily[0].date);
  const columns = `repeat(${Math.max(53,Math.ceil((daily.length+offset)/7))}, minmax(0, 1fr))`;
  return <Panel title="活跃日历" meta={active + " / " + daily.length + " 天"}>
    <div className="thin-scroll overflow-x-auto">
      {annual && <div className="mb-1 grid min-w-[620px] gap-1 text-[10px] text-muted" style={{gridTemplateColumns:columns}}>
        {daily.map(({date},i) => date.endsWith("-01") && <span key={date} className="whitespace-nowrap" style={{gridColumn:Math.floor((i+offset)/7)+1}}>{Number(date.slice(5,7))}月</span>)}
      </div>}
      <div style={annual ? {gridTemplateColumns:columns} : undefined} className={cn("grid gap-1", annual ? "min-w-[620px] grid-flow-col grid-rows-7" : "grid-cols-7 sm:flex")}>
        {daily.map(({date,count},i) => <Link href={"/m/daily/day/"+date} key={date}
          className={cn("grid min-w-0 flex-1 place-items-center rounded-md bg-surface-2 text-xs transition hover:ring-1 hover:ring-primary",
            annual ? "h-4 rounded-[3px]" : "h-9")}
          style={{gridRow: annual && !i ? offset+1 : undefined, backgroundColor:count ? `color-mix(in srgb,var(--primary) ${20+80*count/high}%,var(--surface))` : undefined,
            color:count/high > 0.55 ? "var(--primary-foreground)" : undefined}}
          title={date+" · "+count+" 条活动"} aria-label={date+" · "+count+" 条活动"}>
          {!annual && Number(date.slice(-2))}
        </Link>)}
      </div>
    </div>
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
      <span className={caption}>完成任务或时间段、写瞬间、记账、读完或看完作品的日期</span>
      <span className="flex items-center gap-1 text-xs text-muted">少{[0.12,0.32,0.55,0.78,1].map(opacity =>
        <span key={opacity} className="size-3 rounded-[3px] bg-primary" style={{opacity}}/>)}多</span>
    </div>
  </Panel>;
}

export function TimeGroups({ groups, minutes }: Pick<Review,"groups"|"minutes">) {
  const ranked = groups.filter(g => g.id !== null);
  const parts = groups.filter(g => g.minutes);
  const colors = ["var(--primary)","#329589","#c28c46","#9773aa","#5d84ad","#bd6d68"];
  return <div className={pair}>
    <Panel title="常用任务排行" meta="完成次数 / 投入时长">
      {ranked.length ? <ol className="thin-scroll max-h-64 space-y-4 overflow-y-auto">
        {ranked.map((g,i) => <li key={g.id} className="flex items-center gap-3 text-sm">
          <span className="font-serif text-lg italic text-muted">{String(i+1).padStart(2,"0")}</span>
          <div className="min-w-0 flex-1"><div className="mb-1.5 flex gap-3"><span className="mr-auto truncate" title={g.title}>{g.title}</span>
            <span className="shrink-0 text-muted">{g.count} 次</span><b className="shrink-0">{duration(g.minutes)}</b></div>
            <div className="h-1 rounded-full bg-surface-2"><div className="h-full rounded-full bg-primary" style={{width:100*g.minutes/(ranked[0].minutes||1)+"%"}}/></div>
          </div>
        </li>)}
      </ol> : <p className={caption}>本期没有安排常用任务</p>}
    </Panel>
    <Panel title="时间构成" meta={duration(minutes)}>
      {minutes ? <>
        <div className="mb-5 flex h-7 overflow-hidden rounded-lg">{parts.map((g,i) =>
          <span key={i} title={g.title} style={{width:g.minutes/minutes*100+"%",background:colors[i%colors.length]}}/>)}</div>
        <ul className="thin-scroll max-h-52 space-y-2.5 overflow-y-auto">{parts.map((g,i) =>
          <li key={i} className="flex items-center gap-2 text-sm"><span className="size-2 shrink-0 rounded-full" style={{background:colors[i%colors.length]}}/>
            <span className="mr-auto truncate">{g.title}</span><span className="shrink-0 text-muted">{duration(g.minutes)}</span>
            <b className="w-16 shrink-0 text-right">{(100*g.minutes/minutes).toFixed(1)}%</b></li>)}</ul>
      </> : <p className={caption}>完成时间段后，这里会显示各项任务的时长占比。</p>}
    </Panel>
  </div>;
}

export function Library({ works }: Pick<Review,"works">) {
  return <Panel title="本期读完与看完" meta={works.length+" 部作品"}>
    <div className="flex flex-wrap gap-2">{(["book","movie","tv"] as const).map(k =>
      <span key={k} className="rounded-xl bg-surface-2 px-3 py-2 text-sm">{kinds[k]} · {works.filter(w=>w.kind===k).length}</span>)}</div>
    {works.length > 0 && <div className="thin-scroll mt-4 flex gap-4 overflow-x-auto pb-2">{works.map(w =>
      <Link key={w.id} href={"/m/library?item="+encodeURIComponent(w.id)} className="w-24 shrink-0 sm:w-28">
        <Poster kind={w.kind} title={w.title} src={url(w)} className="w-full"/>
        <p className="mt-2 truncate text-sm font-medium">{w.title}</p><span className={caption}>{kinds[w.kind]} · {w.finished.slice(5)}</span>
      </Link>)}</div>}
  </Panel>;
}

