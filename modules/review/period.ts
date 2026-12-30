import { addDays, addMonths, isDateString, weekDates } from "../daily/date";

export const periods = { week: "周", month: "月", year: "年" };
export type Period = keyof typeof periods;

export function periodOf(unit: Period, requested: unknown, today: string) {
  const date = isDateString(requested) && requested >= "1900-01-01" && requested <= today ? requested : today;
  const month = date.slice(0, 7);
  const year = date.slice(0, 4);
  const start = unit === "year" ? year + "-01-01" : unit === "week" ? weekDates(date)[0] : month + "-01";
  const next = unit === "week" ? addDays(start, 7) : addMonths(start.slice(0, 7), unit === "month" ? 1 : 12) + "-01";
  const end = next > today ? today : addDays(next, -1);
  const label = unit === "week" ? start.replaceAll("-", ".") + " – " + end.slice(start.slice(0,4) === end.slice(0,4) ? 5 : 0).replaceAll("-", ".")
    : year + " 年" + (unit === "month" ? " " + Number(month.slice(5)) + " 月" : "");
  const days = [];
  for (let day = start; day <= end; day = addDays(day, 1)) days.push(day);
  return { unit, date, label, start, end, days, prev: addDays(start, -1), next: next <= today ? next : null };
}

export function duration(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? h + "h" + (m ? " " + m + "m" : "") : m + "m";
}

export const weekday = (date: string) => (new Date(date + "T00:00:00").getDay() + 6) % 7;
