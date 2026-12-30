// 日历 + 任务池：本月所有日期的方块（点进去就是那一天），右侧是任务池
import { ViewTransition } from "react";
import { MonthCalendar } from "../client/calendar";
import { getMonthSummary, listInbox } from "../data";

export function CalendarView({ userId, month, today }: { userId: number; month: string; today: string }) {
  const pool = listInbox(userId).map((t) => ({ id: t.id, title: t.title, remark:t.remark, quickId:t.quickId, mentions: t.mentions, status: t.status, scheduledStart: t.scheduledStart }));
  return (
    // 从某一天返回时日历淡入；点进某一天时日历淡出
    <ViewTransition enter={{ "nav-back": "fade-in", default: "daily-reveal" }} exit={{ "nav-forward": "fade-out", default: "none" }} default="none">
      <MonthCalendar key={month} today={today} initialMonth={month} initialStats={getMonthSummary(userId, month)} initialPool={pool} />
    </ViewTransition>
  );
}
