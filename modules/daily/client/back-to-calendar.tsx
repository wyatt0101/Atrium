"use client";
// 从某一天返回日历：优先回到“进来时的那个地址”。
// 地址完全相同，Next 才会直接显示之前保留的日历页面（不重新加载），返回动画和滚动位置才不会抖。
import { CalendarDays } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { isDateString, monthGrid, monthOf } from "../date";
import { dayTransition } from "./morph";

const ORIGIN_KEY = "daily.calendar.origin";
type Router = ReturnType<typeof useRouter>;

type Origin = { href: string; path?: string; month: string; y: number; date?: string };

function writeOrigin(origin: Origin) {
  try {
    sessionStorage.setItem(ORIGIN_KEY, JSON.stringify(origin));
  } catch {}
}

// 本地翻月不会更改地址。切过月后返回对应的月份路由，即使 Next 已释放原页面也能恢复。
export function saveCalendarOrigin(month: string, initialMonth: string) {
  const path = window.location.pathname;
  const href = month === initialMonth ? path : `/m/daily/month/${month}`;
  writeOrigin({ href, path, month, y: window.scrollY });
}

function readOrigin(): Origin | null {
  try {
    return JSON.parse(sessionStorage.getItem(ORIGIN_KEY) ?? "null");
  } catch {
    return null;
  }
}

export function takeCalendarReturn() {
  const origin = readOrigin();
  if (!origin) return;
  try {
    sessionStorage.removeItem(ORIGIN_KEY);
  } catch {}
  if (![origin.path, origin.href].includes(window.location.pathname)) return;
  return { y: origin.y, date: isDateString(origin.date) ? origin.date : undefined };
}

/** 返回地址：如果进来时那一页日历包含这一天，就回到原地址；否则回到这一天所在的月份 */
export function calendarHrefFor(date: string) {
  if (typeof window !== "undefined" && window.location.pathname.endsWith("/week")) return "/m/daily/week/" + date;
  const o = readOrigin();
  if (o?.href?.startsWith("/m/daily") && o.month && monthGrid(o.month).includes(date)) return o.href;
  return `/m/daily/month/${monthOf(date)}`;
}

export function goBackToCalendar(router: Router, date: string) {
  const href = calendarHrefFor(date);
  if (!href.startsWith("/m/daily/week/")) {
    const origin = readOrigin();
    writeOrigin(origin?.href === href ? { ...origin, date } : { href, date, month: monthOf(date), y: 0 });
  }
  router.push(href, { scroll: false, transitionTypes: ["nav-back", dayTransition(date).name] });
}

/** 日期栏左上角的「日历」按钮；进入页面时预加载返回地址 */
export function BackToCalendar({ date, fromWeek }: { date: string; fromWeek: boolean }) {
  const router = useRouter();
  useEffect(() => {
    router.prefetch(calendarHrefFor(date));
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
