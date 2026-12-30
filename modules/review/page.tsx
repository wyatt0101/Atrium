import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ModulePageContext } from "@/core/module-types";
import { money, shanghai } from "@/core/finance/model";
import { Card, cn } from "@/core/ui";
import { imageURL } from "../daily/image-model";
import { duration, periodOf, periods, type Period } from "./period";
import { review, type Review } from "./data";
import { Expenses, Feelings, MonthHours } from "./charts";

import { Library, Panel, Section, TimeGroups, caption, pair, href } from "./shared";
import { Weekly } from "./weekly";
import { Annual } from "./annual";

const control = "grid size-9 shrink-0 place-items-center rounded-xl bg-surface-2 transition hover:text-primary active:scale-95";

function MonthTime({ r }: { r: Review }) {
  const peak = Math.max(...r.daily.map(day => day.minutes));
  const average = Math.round(r.minutes / r.daily.length);
  return <Panel title="整月时间全景">
    <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_13rem] lg:gap-7">
      <dl className="grid min-w-0 grid-cols-2 items-center gap-y-3 rounded-2xl bg-surface-2/70 p-4 tabular-nums sm:grid-cols-[1.3fr_1fr_1fr] lg:order-last lg:grid-cols-1 lg:gap-0 lg:self-center lg:px-6 lg:py-8">
        <div className="col-span-2 flex items-baseline justify-between gap-1 border-b border-border pb-3 sm:col-span-1 sm:block sm:border-0 sm:pb-0 lg:border-b lg:pb-6">
          <dt className={caption}>本月投入</dt>
          <dd className="text-2xl font-semibold tracking-tight text-primary sm:mt-1 lg:mt-2 lg:text-3xl">{duration(r.minutes)}</dd>
        </div>
        {([["日均投入", average], ["单日峰值", peak]] as const).map(([label,value],i) =>
          <div key={label} className={cn("sm:border-l sm:border-border sm:pl-5 lg:border-l-0 lg:pt-6 lg:pl-0", i === 1 && "border-l border-border pl-4")}>
            <dt className={caption}>{label}</dt>
            <dd className="mt-1 text-lg font-medium tracking-tight lg:text-xl">{duration(value)}</dd>
          </div>)}
      </dl>
      <div className="min-w-0">
        <MonthHours peak={peak} groups={r.groups} days={r.daily.map(({date,slots,minutes})=>({date,slots,minutes}))}/>
      </div>
    </div>
  </Panel>;
}

export async function Page({ user, slug, searchParams }: ModulePageContext) {
  if (slug.length) notFound();
  const params = await searchParams;
  const unit = params.period === "week" || params.period === "year" ? params.period : "month";
  const today = shanghai().date;
  const range = periodOf(unit,params.date,today);
  const r = review(user.id,range);
  const notes = r.notes.reduce((n,g)=>n+g.count,0);
  const f = r.finance;
  return <div className="mx-auto min-w-0 max-w-7xl space-y-5 pb-10 tabular-nums">
    <div className="module-toolbar flex flex-wrap items-center justify-between gap-3">
      <h1 className="module-title text-3xl font-semibold tracking-tight">Review</h1>
      <div className="flex rounded-2xl border border-border bg-surface p-1">
        {(Object.keys(periods) as Period[]).map(u =>
          <Link key={u} href={href(u,range.date)} aria-current={unit===u ? "page" : undefined}
            className="rounded-xl px-5 py-2 text-sm font-medium text-muted transition hover:text-primary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground">{periods[u]}</Link>)}
      </div>
    </div>
    <Card className="rounded-3xl p-5 sm:p-7">
      <div className="flex items-center gap-2 text-xs font-medium tracking-[.18em] text-primary">
        {unit==="week" ? "WEEKLY" : unit==="month" ? "MONTHLY" : "ANNUAL"} REVIEW
        {range.next && <Link className="rounded-full bg-surface px-2 py-1 tracking-normal" href={href(unit,today)}>回到本{periods[unit]}</Link>}
      </div>
      <div className="mt-3 flex items-center gap-2 sm:gap-4">
        <Link href={href(unit,range.prev)} aria-label="上一期" className={control}><ChevronLeft size={17}/></Link>
        <h2 className={cn("font-semibold tracking-tight sm:text-4xl",unit==="week"?"text-base":unit==="year"?"text-4xl sm:text-6xl font-serif":"text-2xl")}>{range.label}</h2>
        {range.next ? <Link href={href(unit,range.next)} aria-label="下一期" className={control}><ChevronRight size={17}/></Link> :
          <button disabled aria-label="下一期" className={control+" opacity-40"}><ChevronRight size={17}/></button>}
      </div>
      <p className="mt-3 text-xs text-muted">{range.start} 至 {range.end}<span className="hidden sm:inline"> · 共 {range.days.length} 天</span></p>
      <dl className={cn("mt-6 grid grid-cols-2 gap-5 border-t border-border/70 pt-5",unit==="week"?"sm:grid-cols-4":"sm:grid-cols-3 xl:grid-cols-6")}>
        {(unit==="week" ? [["时间投入",duration(r.minutes)],["完成任务",r.completed+" 项"],["Moments",r.memos+" 条"],["学习笔记",notes+" 篇"]] : [["活跃天数",r.active+" 天"],["时间投入",duration(r.minutes)],["完成任务",r.completed+" 项"],["Moments",r.memos+" 条"],["学习笔记",notes+" 篇"],["书影音",r.works.length+" 部"]]).map(([name,value]) =>
          <div key={name}><dt className={caption}>{name}</dt><dd className={cn("mt-1 font-semibold tracking-tight",unit==="year"?"text-2xl sm:text-3xl":"text-xl sm:text-2xl")}>{value}</dd></div>)}
      </dl>
    </Card>
    {unit === "week" ? <Weekly key={range.start} r={r}/> : unit === "year" ? <Annual key={range.start} r={r}/> : <>
    <Section number="01" name="时间与任务" href="/m/daily">
      <MonthTime key={range.end} r={r}/>
      <TimeGroups groups={r.groups} minutes={r.minutes}/>
    </Section>
    <Section number="02" name="生活瞬间" href="/m/daily/memos">
      <div className={pair}>
        <div id="moods" className="min-w-0 scroll-mt-5">
          <Panel title="心情变化" meta={r.moodCount+" 条心情记录"}>
            <Feelings key={range.start+unit} days={r.daily.map(({date,moments})=>({date,moments}))} series={r.moods}/>
          </Panel>
        </div>
        <Panel title="精选照片" meta={<Link href="/m/daily/memos/photos">照片墙 ↗</Link>}>
          {r.photos.length ? <div className="grid h-64 grid-flow-dense auto-rows-fr grid-cols-3 gap-1.5 overflow-hidden rounded-xl">
            {r.photos.map(({id,memo,date},i) => <Link key={id} href={"/m/daily/memos?moment="+memo}
              className={cn("group relative overflow-hidden", !i && r.photos.length===1 && "col-span-3",
                !i && r.photos.length>1 && "col-span-2", !i && r.photos.length>2 && "row-span-2",
                i===3 && r.photos.length===4 && "col-span-3", i===3 && r.photos.length===5 && "col-span-2")}>
              <Image unoptimized src={imageURL(id,"thumb")} alt={date+" 的瞬间"} fill className="object-cover transition duration-300 group-hover:scale-105"/>
              <span className="absolute right-1 bottom-1 rounded bg-black/40 px-1.5 py-0.5 text-[10px] text-white">{date.slice(5)}</span>
            </Link>)}
          </div> : <p className={caption}>本期还没有带照片的瞬间</p>}
        </Panel>
      </div>
    </Section>
    <Section number="03" name="财务回顾" href="/m/finance">
      {f ? <div className={pair}>
        <Panel title="收支概览" meta="人民币 · 不含转账">
          <div className="my-6 text-sm text-muted">净结余<div className="mt-2 text-3xl font-semibold tracking-tight text-foreground wrap-anywhere">{money(f.income-f.expense)}</div></div>
          {([["总收入",f.income,"bg-success"],["总支出",f.expense,"bg-(--review-outflow)"]] as const).map(([label,n,c]) =>
            <div key={label} className="mt-5"><div className="mb-2 flex flex-wrap justify-between gap-2 text-sm">{label}<b>{money(n)}</b></div>
              <div className="h-2 rounded-full bg-surface-2"><div className={cn("h-full rounded-full",c)} style={{width:100*n/Math.max(f.income,f.expense,1)+"%"}}/></div></div>)}
        </Panel>
        <Panel title="支出构成" meta="按一级分类"><Expenses key={range.start+unit} {...f}/></Panel>
      </div> : <Card>已按 Finance 的设置隐藏收支和支出构成。</Card>}
    </Section>
    <div className={pair}>
      <Section number="04" name="书影音" href="/m/library"><Library works={r.works}/></Section>
      <Section number="05" name="学习笔记" href="/m/notes">
        <Panel title="目录分布" meta={notes+" 篇 · "+r.noteWords+" 字"}>
          {notes ? <div className="space-y-4">{r.notes.map((g,i) => <div key={i}>
            <div className="mb-2 flex gap-3 text-sm"><span className="mr-auto truncate">{g.name}</span><b>{g.count} 篇</b></div>
            <div className="h-2 rounded-full bg-surface-2"><div className="h-full rounded-full bg-primary" style={{width:g.count/notes*100+"%"}}/></div>
          </div>)}</div> : <p className={caption}>本期还没有笔记</p>}
        </Panel>
      </Section>
    </div>
    </>}
  </div>;
}
