// 日历：本月所有日期的方块，点进去就是那一天
import { MonthCalendar } from "../client/calendar";
import { getMonthSummary } from "../data";

export function CalendarView({ userId, month, today }: { userId: number; month: string; today: string }) {
  return (
    <div className="mx-auto max-w-5xl">
      <MonthCalendar key={month} today={today} initialMonth={month} initialStats={getMonthSummary(userId, month)} />
    </div>
  );
}
