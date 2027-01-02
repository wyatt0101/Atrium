import { ViewTransition } from "react";
import { MonthCalendar } from "../client/calendar";
import { getMonthSummary } from "../data";

export function CalendarView({ userId, month, today }: { userId: number; month: string; today: string }) {
  return (
    // 从某一天返回时日历淡入；点进某一天时日历淡出
    <ViewTransition enter={{ "nav-back": "fade-in", default: "daily-reveal" }} exit={{ "nav-forward": "fade-out", default: "none" }} default="none">
      <MonthCalendar key={month} today={today} initialMonth={month} initialStats={getMonthSummary(userId, month)} />
    </ViewTransition>
  );
}
