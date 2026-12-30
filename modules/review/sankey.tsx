"use client";

import { useState } from "react";
import { money } from "@/core/finance/model";
import { cn } from "@/core/ui";
import { categoryColor } from "./category-color";
import type { Review } from "./data";

type Summary = NonNullable<Review["finance"]>;
type Item = { name: string; value: number; color: string };
const height = 210;

function labelAmount(value: number) {
  const full = money(value).replace(/\.00$/, "");
  if (full.length <= 8) return full;
  if (value < 1_000_000) return full.replace(",", "");
  const unit = value >= 1e10 ? 1e10 : 1e6;
  return "¥" + Number((value / unit).toFixed(2)) + (unit === 1e10 ? "亿" : "万");
}

function compact(groups: Summary["groups"], left: boolean, extra?: Item) {
  const limit = extra ? 4 : 5;
  const count = groups.length > limit ? limit - 1 : groups.length;
  const items = groups.slice(0, count).map((g,i) => ({
    ...g, color: left ? `color-mix(in srgb, var(--success) ${100-i*18}%, var(--muted))` : categoryColor(i),
  }));
  if (count < groups.length) items.push({
    name: "其余分类", value: groups.slice(count).reduce((n,g)=>n+g.value,0), color: "var(--muted)",
  });
  if (extra) items.push(extra);
  return items;
}

// 两侧共用金额比例。每个标签至少占 34px，避免小额分类挤在一起。
function flows(items: Item[], total: number, left: boolean, scale: number) {
  const sizes = items.map(item => item.value / total * scale);
  const slots = sizes.map(size => Math.max(34, size + 6));
  let edge = (height - slots.reduce((a,b)=>a+b,0))/2;
  let center = (height - scale)/2;
  return items.map((item,i) => {
    const size = sizes[i];
    const y = edge + (slots[i]-size)/2;
    const x = left ? 0 : 600, mid = left ? 296 : 304, bend = (x+mid)/2;
    const d = `M${x} ${y} C${bend} ${y} ${bend} ${center} ${mid} ${center}
      v${size} C${bend} ${center+size} ${bend} ${y+size} ${x} ${y+size} Z`;
    edge += slots[i];
    center += size;
    return {...item, size, y, d, left, key:(left?"in":"out")+i};
  });
}

export function Sankey({income,expense,groups,sources}: Summary) {
  const [selected, select] = useState("");
  const total = Math.max(income,expense);
  if (!total) return <p className="py-9 text-center text-sm text-muted">本月暂无收支</p>;
  const balance = income-expense;
  const from = compact(sources,true,balance<0 ? {name:"收支缺口",value:-balance,color:"var(--review-outflow)"} : undefined);
  const to = compact(groups,false,balance>0 ? {name:"结余",value:balance,color:"var(--success)"} : undefined);
  const fits = (items:Item[], scale:number) =>
    items.reduce((h,g)=>h+Math.max(34,g.value/total*scale+6),0)<=height;
  let scale = 156;
  while (scale > 0 && (!fits(from,scale) || !fits(to,scale))) scale -= 4;
  const bands = [...flows(from,total,true,scale), ...flows(to,total,false,scale)];
  const active = bands.find(b=>b.key===selected);
  return <>
    <dl className="grid grid-cols-3 gap-2">
      {([["总收入",income,"text-success"],["总支出",expense,"text-(--review-outflow)"],["净结余",balance,""]] as const).map(([label,n,color])=>
        <div key={label}><dt className="text-xs text-muted">{label}</dt>
          <dd className={cn("mt-1 text-xs font-semibold wrap-anywhere sm:text-base",color)}>{money(n)}</dd></div>)}
    </dl>
    <div role="group" aria-label="消费桑基图" className="relative mx-(--label-width) mt-2 [--label-width:4rem] sm:[--label-width:5.5rem]" style={{height}}>
      <svg aria-hidden="true" viewBox={`0 0 600 ${height}`} preserveAspectRatio="none" className="absolute inset-0 size-full">
        {bands.map(b=><g key={b.key} fill={b.color} onClick={()=>select(b.key)}
          onPointerEnter={e=>{if(e.pointerType==="mouse")select(b.key)}}
          className="cursor-pointer transition-opacity" opacity={active && active.left===b.left && active!==b ? 0.22 : 1}>
          <path d={b.d} fillOpacity={active===b?0.85:0.48}/>
          <rect x={b.left?0:590} y={b.y} width="10" height={Math.max(1,b.size)}/>
        </g>)}
        <rect x="296" y={(height-scale)/2} width="8" height={scale} fill="var(--muted)"/>
      </svg>
      {bands.map(b=><button key={b.key} type="button" aria-pressed={b===active} onClick={()=>select(active===b?"":b.key)}
        aria-label={(b.left?"来源":"去向")+" "+b.name+" "+money(b.value)}
        style={{top:b.y+b.size/2}}
        className={cn("absolute flex h-8 w-(--label-width) -translate-y-1/2 flex-col justify-center text-[11px] leading-[1.2] sm:text-xs",
          b.left?"right-full items-end pr-1.5":"left-full items-start pl-1.5",active===b&&"text-primary")}>
        <span className="max-w-full truncate">{b.name}</span><b className="max-w-full truncate max-sm:tracking-tight"><span className="sm:hidden">{labelAmount(b.value)}</span><span className="hidden sm:inline">{money(b.value)}</span></b>
      </button>)}
    </div>
    <div aria-live="polite" className="flex min-h-7 flex-wrap items-center justify-center gap-2 text-xs text-muted">
      {active ? <><span className="size-2 rounded-full" style={{background:active.color}}/>
        <span className="wrap-anywhere">{active.name}</span><b className="text-foreground">{money(active.value)}</b>
        占资金总额 {(active.value/total*100).toFixed(1)}%
        <button type="button" className="text-primary" onClick={()=>select("")}>全部</button></>
        : <>资金来源 → {money(total)} → 资金去向</>}
    </div>
  </>;
}
