import { calendarRange, listMemosInRange } from "../data";
import { weekDates } from "../date";
import { WeekCalendar } from "../client/week";

export function WeekView({ userId, date, today }: { userId: number; date: string; today: string }) {
  const days = weekDates(date);
  const tasks = calendarRange(userId, days[0], days[6]);
  const memos = listMemosInRange(userId, days[0], days[6]);
  return (
    <WeekCalendar
      key={days[0]}
      date={date}
      today={today}
      days={days.map((day) => ({ day, tasks: tasks[day]?.tasks ?? [], memos: memos.filter((m) => m.date === day) }))}
    />
  );
}
