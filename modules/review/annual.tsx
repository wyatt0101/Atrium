import Image from "next/image";
import Link from "next/link";
import { Card, cn } from "@/core/ui";
import { money } from "@/core/finance/model";
import { imageURL } from "../daily/image-model";
import { moods } from "../daily/memo-category";
import { treemap } from "../finance/treemap";
import { kinds, url, type Kind } from "../library/model";
import { Poster } from "../library/ui";
import { Expenses, Series } from "./charts";
import { Activity, Panel, Section, TimeGroups, caption, href, pair } from "./shared";
import { duration } from "./period";
import type { Review } from "./data";

const colors = ["var(--primary)", "#418879", "#bf8045", "#776ca3", "#547fa5", "#ae6378"];

function Albums({r}:{r:Review}) {
  const year = r.daily[0].date.slice(0,4);
  const months = Array.from({length:12},(_,i)=>{
    const date = year+"-"+String(i+1).padStart(2,"0");
    const days = r.daily.filter(d=>d.date.startsWith(date));
    const photo = r.photos.find(p=>p.date.startsWith(date));
    const count = days.reduce((sum,d)=>sum+d.memos,0);
    return {date,photo,count,days};
  });
  return <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
    {months.map(({date,photo,count,days},i)=>{
      const content = <>
        {photo && <Image fill unoptimized src={imageURL(photo.id,"thumb")} alt="" className="object-cover transition duration-500 group-hover:scale-105"/>}
        {photo && <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-black/25"/>}
        <span className="relative font-serif text-3xl tracking-tight sm:text-4xl">{date.slice(5)}<small className="ml-1 text-xs">月</small></span>
        <span className="relative flex flex-wrap items-center justify-between gap-1 text-xs">
          {days.length ? <><span>{count} 条瞬间</span><span>{duration(r.trend[i])}</span></> : "—"}
        </span>
      </>;
      const style = {backgroundColor:`color-mix(in srgb, ${colors[i%colors.length]} 12%, var(--surface))`};
      const classes = cn("group relative flex min-h-28 flex-col justify-between overflow-hidden rounded-2xl p-3 sm:aspect-[1.6] sm:p-4",photo && "text-white");
      return days.length ? <Link key={date} className={classes} style={style} href={href("month",date+"-01")}>{content}</Link> :
        <div key={date} className={classes+" opacity-50"} style={style}>{content}</div>;
    })}
  </div>;
}

function Bookshelf({works}:Pick<Review,"works">) {
  const sorted = [...works].sort((a,b)=>(b.rating??0)-(a.rating??0));
  const best = sorted.filter(w=>w.rating !== null).slice(0,5);
  return <>
    {best.length>0 && <Panel title="我的年度 Top 5">
      <div className="grid grid-cols-3 gap-4 sm:grid-cols-5">
        {best.map((item,i)=><Link key={item.id} className="min-w-0" href={"/m/library?item="+encodeURIComponent(item.id)}>
          <Poster kind={item.kind} title={item.title} src={url(item)} className="w-full"/>
          <p className="mt-2 truncate text-sm font-medium">{i+1}. {item.title}</p>
          <span className="text-xs text-primary">★ {item.rating!/2}</span>
        </Link>)}
      </div>
    </Panel>}
    {(["book","movie","tv"] as Kind[]).map(kind=>{
      const items = works.filter(w=>w.kind===kind);
      if (!items.length) return null;
      return <Panel key={kind} title={kinds[kind]} meta={items.length}>
        <div className="grid grid-cols-4 gap-3 sm:grid-cols-6 xl:grid-cols-10">{items.map(w=>
          <Link key={w.id} href={"/m/library?item="+encodeURIComponent(w.id)}>
            <Poster kind={kind} title={w.title} src={url(w)} className="w-full"/>
            <div className="mt-1 truncate text-xs">{w.title}</div>
          </Link>)}</div>
      </Panel>;
    })}
    {!works.length && <Card>今年还没有读完或看完的作品</Card>}
  </>;
}

function Highlights({r}:{r:Review}) {
  const busy = [...r.daily].sort((a,b)=>b.minutes-a.minutes)[0];
  const most = [...r.daily].sort((a,b)=>b.memos-a.memos)[0];
  const habit = r.groups.filter(g=>g.id!==null).sort((a,b)=>b.count-a.count)[0];
  const months = r.labels.map((label,i)=>({
    label, minutes:r.trend[i], photos:r.photos.filter(p=>Number(p.date.slice(5,7))===i+1).length,
    notes:r.daily.reduce((s,d)=>s+(Number(d.date.slice(5,7))===i+1?d.notes:0),0)
  }));
  const peak = (field:"notes"|"photos"|"minutes")=>[...months].sort((a,b)=>b[field]-a[field])[0];
  const photos=peak("photos"), notes=peak("notes"), time=peak("minutes");
  const feeling = r.moods[0];
  const rows = [
    ["投入最多的一天", busy.minutes && busy.date.slice(5)+" · "+duration(busy.minutes)],
    ["记录最多的一天", most.memos && most.date.slice(5)+" · "+most.memos+" 条"],
    ["坚持最多的事", habit?.count && habit.title+" · "+habit.count+" 次"],
    ["照片最多的月份", photos.photos && photos.label+" · "+photos.photos+" 张"],
    ["笔记最多的月份", notes.notes && notes.label+" · "+notes.notes+" 篇"],
    ["投入最多的月份", time.minutes && time.label+" · "+duration(time.minutes)],
    ["最常记录的心情", feeling && moods[feeling.key].join(" ")+" · "+feeling.count+" 次"],
  ].filter(row=>row[1]);
  return rows.length ? <Panel title="年度之最"><dl className="divide-y divide-border">
    {rows.map(([label,value])=><div key={label} className="flex flex-wrap justify-between gap-2 py-2.5 text-sm">
      <dt className="text-muted">{label}</dt><dd className="font-medium wrap-anywhere">{value}</dd>
    </div>)}
  </dl></Panel> : null;
}

export function Annual({r}:{r:Review}) {
  const f=r.finance;
  const peak = Math.max(1,...r.flow.flatMap(m=>[m.income,m.expense]));
  const biggest = [...r.flow].sort((a,b)=>b.expense-a.expense)[0];
  const tiles=treemap(r.notes.map(n=>n.count));
  return <>
    <Activity daily={r.daily} active={r.active} annual/>
    <Section name="十二个月的故事" number="01" href="/m/daily/memos/photos">
      <Albums r={r}/>
    </Section>
    <Section name="这一年的时间" number="02" href="/m/daily">
      <Panel title="每月投入" meta={duration(r.minutes)}><Series labels={r.labels} points={r.trend}/></Panel>
      <TimeGroups groups={r.groups} minutes={r.minutes}/>
      {r.achievements.length>0 && <Panel title="今年完结的长期任务">
        <div className="grid gap-3 sm:grid-cols-2">{r.achievements.map(item=>
          <div key={item.id} className="rounded-xl bg-surface-2 p-4">
            <small className="text-primary">{item.finished} 完结</small>
            <h4 className="my-2 font-medium wrap-anywhere">{item.title}</h4>
            <p className={caption}>{item.days && "历时 "+item.days+" 天 · "}完成 {item.count} 次 · 累计 {duration(item.minutes)}</p>
          </div>)}</div>
      </Panel>}
    </Section>
    <Section name="值得记住的瞬间" number="03" href="/m/daily/memos">
      <div className={pair}>
        <div id="moods" className="scroll-mt-5">
          <Panel title="年度心情" meta={r.moodCount+" 条记录"}>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {r.moods.map(({key,count},i)=><div key={key}
                className="flex shrink-0 flex-col items-center justify-center rounded-full text-xs"
                style={{width:60+68*Math.sqrt(count/r.moods[0].count),aspectRatio:"1",
                  backgroundColor:`color-mix(in srgb,${colors[i%colors.length]} 17%,var(--surface))`}}>
                <span className="text-xl">{moods[key][0]}</span>{moods[key][1]} · {count}
              </div>)}
            </div>
            {!r.moods.length && <p className={caption}>今年还没有标注具体心情</p>}
          </Panel>
        </div>
        <Highlights r={r}/>
      </div>
      {r.photos.length>0 && <div className="grid grid-flow-dense auto-rows-[95px] grid-cols-3 gap-1.5 sm:auto-rows-[140px] sm:grid-cols-6">
        {r.photos.slice(0,18).map((photo,i)=><Link key={photo.id} href={"/m/daily/memos?moment="+photo.memo}
          className={cn("relative overflow-hidden rounded-xl",(i===0 || i===7 || i===13) && "col-span-2 row-span-2")}>
          <Image unoptimized fill alt={photo.date+" 的照片"} src={imageURL(photo.id,"thumb")} className="object-cover"/>
        </Link>)}
      </div>}
    </Section>
    <Section name="年度书影音" number="04" href="/m/library"><Bookshelf works={r.works}/></Section>
    <Section name="知识地图" number="05" href="/m/notes">
      {tiles.length ? <div className="relative h-60">{tiles.map(({left,top,width,height},i)=>
        <div key={i} className="absolute p-0.5" style={{left:left+"%",top:top+"%",height:height+"%",width:width+"%"}}>
          <div className="flex size-full flex-col items-center justify-center overflow-hidden rounded-xl" style={{background:`color-mix(in srgb,${colors[i%colors.length]} 20%,var(--surface))`}}>
            <span className="max-w-full truncate px-2 font-medium">{r.notes[i].name}</span><span className="text-sm">{r.notes[i].count} 篇</span>
          </div>
        </div>)}</div> : <Card>今年还没有归档笔记</Card>}
    </Section>
    <Section name="年度财务" number="06" href="/m/finance">
      {f ? <>
        <Card className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[["收入",money(f.income)],["支出",money(f.expense)],["结余",money(f.income-f.expense)],["储蓄率",f.income?((f.income-f.expense)/f.income*100).toFixed(1)+"%":"—"]].map(([label,n])=>
            <div key={label}><span className={caption}>{label}</span><p className="mt-1 text-lg font-semibold wrap-anywhere">{n}</p></div>)}
        </Card>
        <div className={pair}>
          <Panel title="月度收支" meta={biggest?.expense ? "支出最高 · "+Number(biggest.date.slice(-2))+" 月" : ""}>
            <div className="mb-3 flex gap-4 text-xs"><span className="text-success">● 收入</span><span className="text-primary">● 支出</span></div>
            <div className="flex h-48 gap-1">
              {r.flow.map((row,i)=><Link key={row.date} href={href("month",row.date+"-01")}
                className="flex min-w-0 flex-1 flex-col items-center justify-end gap-2 text-[10px]"
                title={money(row.income)+" / "+money(row.expense)}>
                <span className="flex h-40 w-full max-w-10 items-end justify-center gap-px">
                  <span className="w-2/5 rounded-t bg-success" style={{height:row.income/peak*100+"%"}}/>
                  <span className="w-2/5 rounded-t bg-primary" style={{height:row.expense/peak*100+"%"}}/>
                </span>{i+1}月
              </Link>)}
            </div>
          </Panel>
          <Panel title="年度支出构成"><Expenses {...f}/></Panel>
        </div>
      </> : <Card>收支已隐藏</Card>}
    </Section>
  </>;
}
