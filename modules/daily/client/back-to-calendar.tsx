"use client";
// 从某一天返回日历：优先回到“进来时的那个地址”。
// 地址完全相同，Next 才会直接显示之前保留的日历页面（不重新加载），返回动画和滚动位置才不会抖。
import { CalendarDays } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { monthGrid, monthOf } from "../date";
import { armMorph } from "./morph";

const ORIGIN_KEY = "daily.calendar.origin";
type Router = ReturnType<typeof useRouter>;

export function saveCalendarOrigin(href: string, month: string) {
  try {
    sessionStorage.setItem(ORIGIN_KEY, JSON.stringify({ href, month }));
  } catch {}
}

/** 返回地址：如果进来时那一页日历包含这一天，就回到原地址；否则回到这一天所在的月份 */
export function calendarHrefFor(date: string) {
  if (typeof window !== "undefined" && window.location.pathname.endsWith("/week")) return "/m/daily/week/" + date;
  try {
    const o = JSON.parse(sessionStorage.getItem(ORIGIN_KEY) ?? "null") as { href?: string; month?: string } | null;
    if (o?.href?.startsWith("/m/daily") && o.month && monthGrid(o.month).includes(date)) return o.href;
  } catch {}
  return `/m/daily/month/${monthOf(date)}`;
}

export function goBackToCalendar(router: Router, date: string) {
  armMorph(date);
  router.push(calendarHrefFor(date), { scroll: false, transitionTypes: ["nav-back"] });
}

/** 日期栏左上角的「日历」按钮；进入页面时预加载返回地址 */
export function BackToCalendar({ date, fromWeek }: { date: string; fromWeek: boolean }) {
  const router = useRouter();
  useEffect(() => {
    router.prefetch(calendarHrefFor(date));
    armMorph(date); // 用浏览器的后退按钮返回日历时也能正确变形
  }, [router, date]);
  return (
    <button
      type="button"
      onClick={() => goBackToCalendar(router, date)}
      aria-label={fromWeek ? "返回周视图" : "返回日历"}
      title={fromWeek ? "返回周视图（Esc）" : "返回日历（Esc）"}
      className="flex size-9 items-center justify-center sm:mr-1 sm:size-auto gap-1.5 rounded-xl px-2.5 py-1.5 text-sm text-muted transition hover:bg-surface-2 hover:text-foreground"
    >
      <CalendarDays className="size-4" />
      <span className="hidden sm:inline">{fromWeek ? "周视图" : "日历"}</span>
      <kbd className="hidden rounded border border-border px-1 text-[10px] text-muted sm:inline">Esc</kbd>
    </button>
  );
}
