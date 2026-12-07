"use client";

import { ChevronLeft, ChevronRight, CalendarDays } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, cn } from "@/core/ui";
import type { DayStat } from "../data";
import { addMonths, formatDuration, monthGrid, monthOf } from "../date";
import { callApi } from "./api";

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];
const FULL_FOCUS_MS = 6 * 3600_000; // 专注满 6 小时时颜色最深

type Stats = Record<string, DayStat>;

export function MonthCalendar({ today, initialMonth, initialStats }: { today: string; initialMonth: string; initialStats: Stats }) {
  const [month, setMonth] = useState(initialMonth);
  const [direction, setDirection] = useState(0);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [cache, setCache] = useState<Record<string, Stats>>({ [initialMonth]: initialStats });
  const requested = useRef(new Set<string>([initialMonth]));
  const dragged = useRef(false);

  const load = useCallback((m: string) => {
    if (requested.current.has(m)) return;
    requested.current.add(m);
    callApi<Stats>(`/calendar/${m}`).then(
      (s) => setCache((c) => ({ ...c, [m]: s })),
      () => requested.current.delete(m),
    );
  }, []);

  // 预加载前后两个月，切换时立即有数据
  useEffect(() => {
    load(month);
    load(addMonths(month, -1));
    load(addMonths(month, 1));
  }, [month, load]);

  const go = useCallback(
    (target: string) => {
      if (target === month) return;
      setDirection(target > month ? 1 : -1);
      setMonth(target);
    },
    [month],
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLElement && ["INPUT", "TEXTAREA"].includes(e.target.tagName)) return;
      if (e.key === "ArrowLeft") go(addMonths(month, -1));
      if (e.key === "ArrowRight") go(addMonths(month, 1));
      if (e.key === "Escape") setPickerOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, month]);

  const stats = cache[month];
  const days = monthGrid(month);
  const [y, m] = month.split("-").map(Number);

  // 本月汇总
  const inMonth = Object.entries(stats ?? {}).filter(([d]) => monthOf(d) === month).map(([, s]) => s);
  const sum = inMonth.reduce((a, s) => ({ done: a.done + s.done, focus: a.focus + s.focusMs, memos: a.memos + s.memos }), {
    done: 0,
    focus: 0,
    memos: 0,
  });

  return (
    <div className="space-y-5">
      {/* 顶部：月份标题 + 切换 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative">
          <button
            type="button"
            onClick={() => setPickerOpen((o) => !o)}
            className="group flex items-baseline gap-2 rounded-xl px-2 py-1 -ml-2 transition hover:bg-surface-2"
          >
            <AnimatePresence mode="popLayout" initial={false} custom={direction}>
              <motion.span
                key={month}
                custom={direction}
                initial={{ y: direction * 16, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: direction * -16, opacity: 0 }}
                transition={{ type: "spring", stiffness: 400, damping: 32 }}
                className="text-3xl font-semibold tracking-tight tabular-nums"
              >
                {y}年{m}月
              </motion.span>
            </AnimatePresence>
            <ChevronRight className={cn("size-4 text-muted transition", pickerOpen && "rotate-90")} />
          </button>
          <AnimatePresence>
            {pickerOpen && (
              <MonthPicker
                current={month}
                today={today}
                onPick={(t) => {
                  go(t);
                  setPickerOpen(false);
                }}
                onClose={() => setPickerOpen(false)}
              />
            )}
          </AnimatePresence>
        </div>
        <div className="flex items-center gap-1">
          {month !== monthOf(today) && (
            <Button variant="soft" className="px-3" onClick={() => go(monthOf(today))}>
              <CalendarDays className="size-4" />
              今天
            </Button>
          )}
          <Button variant="ghost" className="px-2.5" aria-label="上个月" onClick={() => go(addMonths(month, -1))}>
            <ChevronLeft className="size-5" />
          </Button>
          <Button variant="ghost" className="px-2.5" aria-label="下个月" onClick={() => go(addMonths(month, 1))}>
            <ChevronRight className="size-5" />
          </Button>
        </div>
      </div>

      <p className="text-sm text-muted">
        本月完成 <b className="text-foreground">{sum.done}</b> 个任务 · 专注 <b className="text-foreground">{formatDuration(sum.focus)}</b> · 随手记{" "}
        <b className="text-foreground">{sum.memos}</b> 条
      </p>

      {/* 星期表头 */}
      <div className="grid grid-cols-7 gap-2 text-center text-xs font-medium text-muted">
        {WEEKDAYS.map((w, i) => (
          <div key={w} className={cn(i >= 5 && "text-primary/70")}>
            周{w}
          </div>
        ))}
      </div>

      {/* 日期方块：切换月份时左右滑动 */}
      <div className="relative overflow-hidden">
        <AnimatePresence mode="popLayout" initial={false} custom={direction}>
          <motion.div
            key={month}
            custom={direction}
            variants={{
              enter: (d: number) => ({ x: d * 80, opacity: 0, scale: 0.98 }),
              center: { x: 0, opacity: 1, scale: 1 },
              exit: (d: number) => ({ x: d * -80, opacity: 0, scale: 0.98 }),
            }}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ type: "spring", stiffness: 320, damping: 32 }}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.15}
            onDragStart={() => {
              dragged.current = true;
            }}
            onClickCapture={(e) => {
              // 刚拖动过就不要触发日期链接
              if (dragged.current) {
                e.preventDefault();
                e.stopPropagation();
              }
            }}
            onDragEnd={(_, info) => {
              setTimeout(() => (dragged.current = false), 0);
              if (info.offset.x < -60) go(addMonths(month, 1));
              else if (info.offset.x > 60) go(addMonths(month, -1));
            }}
            className="grid grid-cols-7 gap-1.5 sm:gap-2"
          >
            {days.map((d, i) => (
              <DayCell key={d} date={d} index={i} inMonth={monthOf(d) === month} isToday={d === today} stat={stats?.[d]} />
            ))}
          </motion.div>
        </AnimatePresence>
      </div>
      <p className="text-center text-xs text-muted">提示：可以用键盘 ← → 或左右拖动切换月份</p>
    </div>
  );
}

function DayCell({ date, index, inMonth, isToday, stat }: { date: string; index: number; inMonth: boolean; isToday: boolean; stat?: DayStat }) {
  const day = Number(date.slice(8));
  const weekend = index % 7 >= 5;
  const heat = stat ? Math.min(stat.focusMs / FULL_FOCUS_MS, 1) : 0;
  const progress = stat && stat.total ? stat.done / stat.total : 0;

  return (
    <motion.div whileHover={{ y: -3 }} whileTap={{ scale: 0.96 }} transition={{ type: "spring", stiffness: 500, damping: 30 }}>
      <Link
        href={`/m/daily/day/${date}`}
        draggable={false}
        style={heat > 0 ? { backgroundColor: `color-mix(in oklab, var(--primary) ${Math.round(6 + heat * 28)}%, var(--surface))` } : undefined}
        className={cn(
          "group relative flex aspect-square flex-col rounded-xl border p-1.5 transition-shadow sm:rounded-2xl sm:p-2.5",
          "bg-surface hover:shadow-pop",
          isToday ? "border-primary ring-2 ring-primary/25" : "border-border/70",
          !inMonth && "opacity-40",
        )}
      >
        <span
          className={cn(
            "flex size-6 items-center justify-center rounded-full text-xs font-semibold tabular-nums sm:size-7 sm:text-sm",
            isToday ? "bg-primary text-primary-foreground" : weekend ? "text-primary/80" : "text-foreground",
          )}
        >
          {day}
        </span>

        {stat && (
          <div className="mt-auto space-y-1">
            <div className="hidden items-center gap-1 sm:flex">
              {stat.memos > 0 && <span className="size-1.5 rounded-full bg-accent" title={`${stat.memos} 条随手记`} />}
              {stat.reflected && <span className="size-1.5 rounded-full bg-success" title="已复盘" />}
              {stat.focusMs >= 60_000 && <span className="ml-auto truncate text-[10px] text-muted">{formatDuration(stat.focusMs)}</span>}
            </div>
            {stat.total > 0 && (
              <div className="h-1 overflow-hidden rounded-full bg-border/80" title={`完成 ${stat.done}/${stat.total}`}>
                <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.max(progress * 100, 6)}%` }} />
              </div>
            )}
          </div>
        )}
      </Link>
    </motion.div>
  );
}

function MonthPicker({ current, today, onPick, onClose }: { current: string; today: string; onPick: (m: string) => void; onClose: () => void }) {
  const [year, setYear] = useState(Number(current.slice(0, 4)));
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDown(e: PointerEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    // 延迟注册，避免打开它的那次点击立刻把它关掉
    const t = setTimeout(() => window.addEventListener("pointerdown", onDown), 0);
    return () => {
      clearTimeout(t);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [onClose]);

  return (
    <motion.div
      ref={ref}
      initial={{ opacity: 0, y: -8, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -8, scale: 0.96 }}
      transition={{ type: "spring", stiffness: 500, damping: 34 }}
      className="absolute top-full left-0 z-30 mt-2 w-72 origin-top-left rounded-2xl border border-border bg-surface p-3 shadow-pop"
    >
      <div className="mb-2 flex items-center justify-between">
        <Button variant="ghost" className="px-2" aria-label="上一年" onClick={() => setYear((y) => y - 1)}>
          <ChevronLeft className="size-4" />
        </Button>
        <span className="font-semibold tabular-nums">{year} 年</span>
        <Button variant="ghost" className="px-2" aria-label="下一年" onClick={() => setYear((y) => y + 1)}>
          <ChevronRight className="size-4" />
        </Button>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {Array.from({ length: 12 }, (_, i) => {
          const m = `${year}-${String(i + 1).padStart(2, "0")}`;
          return (
            <button
              key={m}
              type="button"
              onClick={() => onPick(m)}
              className={cn(
                "rounded-xl py-2 text-sm transition hover:bg-surface-2",
                m === current && "bg-primary font-medium text-primary-foreground hover:bg-primary",
                m !== current && m === monthOf(today) && "text-primary ring-1 ring-primary/40",
              )}
            >
              {i + 1}月
            </button>
          );
        })}
      </div>
    </motion.div>
  );
}
