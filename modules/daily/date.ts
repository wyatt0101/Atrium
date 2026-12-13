// 日期工具：统一用本机时区的 YYYY-MM-DD 字符串表示“哪一天”
// （这个文件不依赖数据库，客户端组件也可以引用）

export const POMODORO_MINUTES = 25;

const pad = (n: number) => String(n).padStart(2, "0");

export function toDateString(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function today() {
  return toDateString(new Date());
}

export function isDateString(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00`);
  return !Number.isNaN(d.getTime()) && toDateString(d) === s;
}

export function addDays(date: string, days: number) {
  const d = new Date(`${date}T00:00:00`);
  d.setDate(d.getDate() + days);
  return toDateString(d);
}

/** 某天 00:00 到次日 00:00 的时间范围（毫秒） */
export function dayRange(date: string): [number, number] {
  const start = new Date(`${date}T00:00:00`).getTime();
  return [start, new Date(`${addDays(date, 1)}T00:00:00`).getTime()];
}

/** 毫秒 → “1 小时 5 分” / “12 分” / “不到 1 分” */
export function formatDuration(ms: number) {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return ms > 0 ? "不到 1 分" : "0 分";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} 小时${m ? ` ${m} 分` : ""}` : `${m} 分`;
}

/** 毫秒 → “05:07” 或 “1:05:07”，用于计时器显示 */
export function formatClock(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];

/** “12月7日 周一”，是今天/昨天时加上标注 */
export function formatDateLabel(date: string) {
  const d = new Date(`${date}T00:00:00`);
  const base = `${d.getMonth() + 1}月${d.getDate()}日 周${WEEKDAYS[d.getDay()]}`;
  const t = today();
  if (date === t) return `今天 · ${base}`;
  if (date === addDays(t, -1)) return `昨天 · ${base}`;
  return base;
}

export function formatTime(d: Date | number) {
  const x = new Date(d);
  return `${pad(x.getHours())}:${pad(x.getMinutes())}`;
}

// ───────── 月份（YYYY-MM） ─────────

export function isMonthString(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
}

export function monthOf(date: string) {
  return date.slice(0, 7);
}

export function addMonths(month: string, n: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

/** 日历网格：从包含 1 号那周的周一开始，共 6 周 42 天 */
export function monthGrid(month: string) {
  const first = new Date(`${month}-01T00:00:00`);
  const offset = (first.getDay() + 6) % 7; // 周一 = 0
  const start = addDays(`${month}-01`, -offset);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

// ───────── 时刻表（当天分钟数） ─────────

export const DAY_MINUTES = 24 * 60;

/** 分钟数 → “09:30” */
export function formatMinutes(min: number) {
  return `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;
}

/** 现在是当天的第几分钟 */
export function nowMinute() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

/** “14:32” → 872；格式不对返回 null（配合 <input type="time"> 使用） */
export function parseTime(s: string) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

export function isMinute(v: unknown): v is number {
  return Number.isInteger(v) && (v as number) >= 0 && (v as number) < DAY_MINUTES;
}
