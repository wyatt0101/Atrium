"use client";
import Link from "next/link";
import { useState, useCallback } from "react";
import { ChevronLeft, ChevronRight, Grid2x2, Grid3x3, Images, Star, ArrowUpRight } from "lucide-react";
import { cn } from "@/core/ui";
import type { photoArchive } from "../images";
import { formatMinutes, shortDate, monthOf } from "../date";
import { MomentPhoto, Viewer } from "./memo-gallery";

const path = "/m/daily/memos/photos";
const href = (month: string, page = 1) => {
  const params = new URLSearchParams();
  if (month !== "all") params.set("month", month);
  if (page > 1) params.set("page", String(page));
  return params.size ? path + "?" + params : path;
};
const label = (month: string) => month.slice(0, 4) + "年" + Number(month.slice(5)) + "月";
type Props = ReturnType<typeof photoArchive> & { month: string; page: number };
export function PhotoWall({ total, months, pages, photos, month, page }: Props) {
  const [view, setView] = useState<number>();
  const close = useCallback(() => setView(undefined), []);
  const [dense, setDense] = useState(false);
  const [original, setOriginal] = useState(false);
  const groups = new Map<string, number[]>();
  photos.forEach(({ date }, i) => {
    const m = monthOf(date);
    if (!groups.has(m)) groups.set(m, []);
    groups.get(m)!.push(i);
  });
  return (
    <div className="mx-auto max-w-6xl">
      <Link
        href="/m/daily/memos"
        className="mb-4 inline-flex items-center gap-1 text-sm text-muted transition hover:text-primary"
      >
        <ChevronLeft size={16} />
        Moments
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">
          照片墙<span className="ml-3 text-sm font-normal text-muted">{total} 张</span>
        </h1>
        {!!total && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-pressed={original}
              title="加载原图，消耗更多流量"
              onClick={() => setOriginal(!original)}
              className="rounded-xl bg-surface-2 px-3 py-2.5 text-sm font-medium text-muted transition aria-pressed:bg-primary aria-pressed:text-white"
            >
              原图
            </button>
            <div className="flex rounded-xl bg-surface-2 p-1">
              {[Grid2x2, Grid3x3].map((Icon, i) => (
                <button
                  type="button"
                  key={i}
                  aria-label={i ? "紧凑排列" : "大图排列"}
                  aria-pressed={dense === !!i}
                  onClick={() => setDense(!!i)}
                  className="grid size-9 place-items-center rounded-lg text-muted transition aria-pressed:bg-surface aria-pressed:text-primary aria-pressed:shadow-sm"
                >
                  <Icon size={18} />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      {!!total && (
        <nav
          aria-label="按月份查看"
          className="thin-scroll sticky top-0 z-10 flex gap-1.5 overflow-x-auto bg-background/95 py-4 backdrop-blur"
        >
          {[{ key: "all" }, ...months].map(({ key }) => (
            <Link
              prefetch={false}
              key={key}
              href={href(key)}
              onNavigate={() => window.scrollTo({ top: 0 })}
              aria-current={month === key ? "page" : undefined}
              className="shrink-0 rounded-full bg-surface px-4 py-2 text-sm text-muted ring-1 ring-inset ring-border transition hover:text-primary aria-[current]:bg-primary aria-[current]:text-white aria-[current]:ring-transparent"
            >
              {key === "all" ? "全部" : label(key)}
            </Link>
          ))}
        </nav>
      )}
      {!photos.length && (
        <div className="mt-6 rounded-3xl border border-dashed border-border bg-surface px-5 py-20 text-center">
          <div className="mx-auto mb-5 grid size-16 -rotate-6 place-items-center rounded-2xl bg-primary/10 text-primary">
            <Images size={30} />
          </div>
          <h2 className="mb-4 font-semibold">{total ? "这里还没有照片" : "在 Moments 里留下第一张照片"}</h2>
          <Link
            href={total ? path : "/m/daily/memos"}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm text-white"
          >
            {total ? "查看全部" : "去发布"}
            <ArrowUpRight size={16} />
          </Link>
        </div>
      )}
      {Array.from(groups, ([key, indices]) => (
        <section key={key} className="mb-9">
          <div className="mb-3 mt-2 flex items-baseline gap-2">
            <h2 className="text-lg font-semibold">{label(key)}</h2>
            <span className="text-xs text-muted">{months.find((m) => m.key === key)?.count} 张</span>
          </div>
          <div
            className={cn(
              "grid gap-1 sm:gap-2",
              dense ? "grid-cols-4 sm:grid-cols-6 lg:grid-cols-8" : "grid-cols-3 sm:grid-cols-4 xl:grid-cols-5",
            )}
          >
            {indices.map((index) => {
              const p = photos[index];
              const when = shortDate(p.date) + (p.minute !== null ? " " + formatMinutes(p.minute) : "");
              return (
                <button
                  type="button"
                  key={p.id}
                  title={when}
                  aria-label={"查看 " + when + " " + p.name}
                  onClick={() => setView(index)}
                  className={cn(
                    "group/photo relative aspect-square cursor-zoom-in overflow-hidden bg-surface-2",
                    dense ? "rounded-lg" : "rounded-xl sm:rounded-2xl",
                  )}
                >
                  <MomentPhoto image={p} original={original} />
                  {!dense && (
                    <span className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/50 to-transparent px-2 pt-6 pb-1.5 text-left text-[11px] text-white sm:px-3 sm:pb-2 sm:text-xs">
                      {Number(p.date.slice(8))}日
                      <span className="hidden sm:inline"> {p.minute !== null && formatMinutes(p.minute)}</span>
                    </span>
                  )}
                  {p.favorite && (
                    <Star className="absolute top-2 right-2 size-4 fill-amber-300 text-white drop-shadow" />
                  )}
                </button>
              );
            })}
          </div>
        </section>
      ))}
      {pages > 1 && (
        <nav aria-label="照片分页" className="flex items-center justify-center gap-5 text-sm">
          {page > 1 && (
            <Link href={href(month, page - 1)} className="flex items-center rounded-xl bg-surface p-3">
              <ChevronLeft size={16} />
              上一页
            </Link>
          )}
          <span className="text-muted">
            {page} / {pages}
          </span>
          {page < pages && (
            <Link href={href(month, page + 1)} className="flex items-center rounded-xl bg-surface p-3">
              下一页
              <ChevronRight size={16} />
            </Link>
          )}
        </nav>
      )}
      {view !== undefined && photos[view] && <Viewer images={photos} index={view} close={close} />}
    </div>
  );
}
