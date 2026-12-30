"use client";

import { useCallback, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/core/ui";
import { Viewer } from "../daily/client/memo-gallery";
import { imageURL } from "../daily/image-model";
import { annualSelection } from "./annual-selection";
import type { Review } from "./data";

export function AnnualPhotos({photos}: Pick<Review,"photos">) {
  const [month, setMonth] = useState("");
  const [index, setIndex] = useState<number>();
  const close = useCallback(() => setIndex(undefined), []);
  const months = [...new Set(photos.map(p=>p.date.slice(0,7)))].sort();
  const visible = useMemo(() => month
    ? photos.filter(p=>p.date.startsWith(month)).sort((a,b)=>a.date.localeCompare(b.date)||a.position-b.position)
    : annualSelection(photos), [month, photos]);
  const images = useMemo(()=>visible.map(p=>({
    id:p.id, name:p.date+" 的照片", width:p.width ?? 1024, height:p.height ?? 1024,
  })),[visible]);
  return <section id="annual-photos" className="min-w-0 scroll-mt-5 rounded-3xl border border-border bg-surface p-4 shadow-card sm:p-5">
    <div className="flex items-baseline justify-between gap-2">
      <h3 className="font-semibold">年度照片墙</h3>
      <span className="text-xs text-muted">{months.length} 个月 · {photos.length} 张</span>
    </div>
    {!photos.length ? <p className="py-8 text-center text-sm text-muted">这一年还没有带照片的瞬间</p> : <>
      <div role="group" aria-label="按月份浏览年度照片" className="thin-scroll my-4 flex gap-1 overflow-x-auto">
        {["",...months].map(key=><button key={key} type="button" onClick={()=>setMonth(key)} aria-pressed={key===month}
          className="min-h-9 shrink-0 rounded-xl px-3 text-xs font-medium text-muted transition hover:bg-surface-2 aria-pressed:bg-primary/10 aria-pressed:text-primary">
          {key ? Number(key.slice(5))+"月" : "年度精选"}
        </button>)}
      </div>
      <div className={cn("grid gap-1.5 sm:gap-2",visible.length===1?"grid-cols-1":"grid-cols-2 sm:grid-cols-6")}>
        {visible.map((photo,i)=>{
          const last = visible.length-i;
          const single = visible.length===1;
          const pair = visible.length%3===2 && last<=2;
          const wide = i%3===(Math.floor(i/3)%2 ? 2 : 0);
          return <div key={photo.id} className={cn("group relative isolate overflow-hidden rounded-xl bg-surface-2",
            single ? "h-64 sm:h-96" : cn(
              "h-36 sm:h-52 xl:h-64",
              last===1 && visible.length%2===1 && "col-span-2",
              pair ? "sm:col-span-3" : last===1 && i%3===0 ? "sm:col-span-6" :
                wide ? "sm:col-span-3" : i%3===1 ? "sm:col-span-2" : "sm:col-span-1",
            ))}>
            <button type="button" className="absolute inset-0 cursor-zoom-in focus-visible:-outline-offset-4" aria-label={"放大 "+photo.date+" 的照片 "+(i+1)}
              onClick={()=>setIndex(i)}>
              <Image unoptimized fill src={imageURL(photo.id,"thumb")} alt=""
                className={cn("motion-safe:transition-transform motion-safe:duration-500",single?"object-contain":"object-cover motion-safe:group-hover:scale-[1.03]")}/>
            </button>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/65 to-transparent px-2 pt-8 pb-2 text-white sm:px-3">
              <time dateTime={photo.date} className="pb-1 text-xs tracking-wide">{photo.date.slice(5).replace("-"," / ")}</time>
              <Link prefetch={false} href={"/m/daily/memos?moment="+photo.memo} aria-label={"查看 "+photo.date+" 的 Moment"}
                className="pointer-events-auto grid size-8 place-items-center rounded-full bg-white/20 backdrop-blur-sm hover:bg-white/35">
                <ArrowUpRight size={16}/>
              </Link>
            </div>
          </div>;
        })}
      </div>
      {index!==undefined && <Viewer images={images} index={index} close={close}/>}
    </>}
  </section>;
}
