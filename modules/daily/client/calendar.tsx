"use client";
// 月历 + 任务池：日期方块里列出当天任务；任务可以在日期之间拖动，也可以在任务池和日期之间拖动
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type CollisionDetection,
  type DragStartEvent,
} from "@dnd-kit/core";
import Link from "next/link";
import { CalendarDays, Check, ChevronLeft, ChevronRight, GripVertical, Inbox, Minus, Move, Plus, Trash2 } from "lucide-react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, ViewTransition, type ReactNode } from "react";
import { Button, cn } from "@/core/ui";
import { DeleteAction } from "@/core/ui/delete-action";
import type { CalendarTask, DayStat } from "../data";
import { addMonths, formatMinutes, monthGrid, monthOf } from "../date";
import { EditTaskButton, TaskEditor } from "./task-editor";
import type { Mention } from "@/core/data/mentions";
import { TaskTitle, type AddTask, useTaskTitle } from "./task-title";
import { callApi } from "./api";
import { saveCalendarOrigin, takeCalendarReturn } from "./back-to-calendar";
import { dayTransition } from "./morph";
import { QuickAdd } from "./quick-add";

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];
const POOL_ID = "pool";
const PREV_ID = "prev-month";
const NEXT_ID = "next-month";

type Stats = Record<string, DayStat>;

const POPOVER = { duration: 0.17, ease: [0.2, 0.75, 0.2, 1] } as const;

// 只对用户切换后的新月份做一次入场。翻页中断、页面隐藏时取消，避免残留的位移影响拖放和日期快照。
function useMonthMotion(month: string, dragging: boolean) {
  const grid = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLSpanElement>(null);
  const previous = useRef(month);
  useLayoutEffect(() => {
    const direction = Math.sign(month.localeCompare(previous.current));
    previous.current = month;
    if (!direction || dragging || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const easing = "cubic-bezier(0.2, 0.75, 0.2, 1)";
    const slide = grid.current?.animate(
      [{ opacity: 0.45, transform: `translateX(${direction * 18}px)` }, { opacity: 1, transform: "none" }],
      { duration: 230, easing },
    );
    const roll = title.current?.animate(
      [{ opacity: 0.5, transform: `translateY(${direction * 7}px)` }, { opacity: 1, transform: "none" }],
      { duration: 180, easing },
    );
    return () => {
      slide?.cancel();
      roll?.cancel();
    };
  }, [month, dragging]);
  return { grid, title };
}

/** 优先命中任务池（它浮在日历上方，下面的日期方块不应该抢走放置） */
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  const pool = hits.find((h) => h.id === POOL_ID);
  return pool ? [pool] : hits;
};
/** from：任务原来在哪天，null 表示在任务池 */
type DragData = { task: CalendarTask; from: string | null };

export function MonthCalendar({
  today,
  initialMonth,
  initialStats,
  initialPool,
}: {
  today: string;
  initialMonth: string;
  initialStats: Stats;
  initialPool: CalendarTask[];
}) {
  const router = useRouter();
  const dndId = useId(); // 固定 id，避免 dnd-kit 生成的属性在服务端和浏览器不一致（hydration 报错）
  const [month, setMonth] = useState(initialMonth);
  const pickerRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<DragData | null>(null);
  const { grid, title } = useMonthMotion(month, !!active);
  const [pickerOpen, setPickerOpen] = useState(false);
  const header = useRef<HTMLDivElement>(null);

  // 在浏览器拍快照前恢复视口，确保日期数字露在吸顶栏下方。
  useLayoutEffect(() => {
    const origin = takeCalendarReturn();
    if (!origin) return;
    if (Number.isFinite(origin.y)) window.scrollTo({ top: origin.y, behavior: "instant" });
    if (!origin.date) return;
    const cell = grid.current?.querySelector<HTMLElement>(`[data-date="${origin.date}"]`);
    if (!cell) return;
    const rect = cell.getBoundingClientRect();
    const top = header.current?.getBoundingClientRect().bottom ?? 0;
    if (rect.top < top || rect.top >= window.innerHeight - 24) {
      window.scrollBy({ top: rect.top - top - 12, behavior: "instant" });
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const highlight = cell.animate(
      [{ outlineColor: "var(--primary)" }, { outlineColor: "transparent" }],
      { duration: 650, easing: "ease-out" },
    );
    return () => highlight.cancel();
  }, [grid]);

  // 本地副本：操作后立刻更新界面；服务端数据更新（例如从某天页面改完任务回来）时以服务端为准
  const [cache, setCache] = useState<Record<string, Stats>>({ [initialMonth]: initialStats });
  const [base, setBase] = useState(initialStats);
  if (base !== initialStats) {
    setBase(initialStats);
    // 只更新服务端给的这个月，别的月份先保留旧数据（下面的 effect 会重新拉取）。
    // 以前整个清空：从某天返回时如果正看着别的月份，格子会先变空再出现，表现为“抖一下”
    setCache((c) => ({ ...c, [initialMonth]: initialStats }));
  }
  const [pool, setPool] = useState(initialPool);
  const [basePool, setBasePool] = useState(initialPool);
  if (basePool !== initialPool) {
    setBasePool(initialPool);
    setPool(initialPool);
  }

  // 翻月预取可能与拖放、勾选同时进行，过期响应不能把刚改好的任务移回原位。
  const writes = useRef(new Set<Promise<unknown>>());
  const revision = useRef(0);
  async function save<T>(request: Promise<T>) {
    const pending = writes.current;
    pending.add(request);
    try {
      return await request;
    } finally {
      pending.delete(request);
      revision.current++;
    }
  }

  // 加载当前月和前后两个月（预加载让切换时立即有数据）
  useEffect(() => {
    let cancelled = false;
    async function load(m: string) {
      while (!cancelled) {
        if (writes.current.size) {
          await Promise.allSettled(writes.current);
          continue;
        }
        const version = revision.current;
        const stats = await callApi<Stats>(`/calendar/${m}`);
        if (cancelled) return;
        if (version !== revision.current || writes.current.size) continue;
        setCache((c) => ({ ...c, [m]: stats }));
        return;
      }
    }
    for (const m of [month, addMonths(month, -1), addMonths(month, 1)]) {
      if (m === initialMonth && month === initialMonth) continue;
      void load(m).catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [month, initialMonth, base]);

  const shift = useCallback((n: number) => {
    setMonth((m) => addMonths(m, n));
  }, []);

  useEffect(() => {
    function onDown(e: PointerEvent) {
      if (!pickerRef.current?.contains(e.target as Node)) setPickerOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || e.metaKey || e.altKey || e.ctrlKey || e.isComposing) return;
      if (e.target instanceof HTMLElement && (e.target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName))) return;
      if (pickerOpen) {
        if (e.key === "Escape") {
          setPickerOpen(false);
          pickerRef.current?.querySelector("button")?.focus({ preventScroll: true });
        }
        return;
      }
      if (active) return;
      if (e.key === "ArrowLeft") shift(-1);
      if (e.key === "ArrowRight") shift(1);
    }
    if (pickerOpen) window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [shift, pickerOpen, active]);

  // ── 数据操作（先改界面，再同步服务端；失败就用服务端数据恢复） ──
  const resync = () => router.refresh();

  function editDay(date: string, fn: (tasks: CalendarTask[]) => CalendarTask[]) {
    // 月份网格首尾会重叠，所有包含这一天的已缓存月份都要更新
    setCache((c) => {
      const next = { ...c };
      for (const m of Object.keys(next)) {
        if (!monthGrid(m).includes(date)) continue;
        const day = next[m][date] ?? { tasks: [] };
        next[m] = { ...next[m], [date]: { ...day, tasks: fn(day.tasks) } };
      }
      return next;
    });
  }

  async function addTask(date: string | null, title: string, mentions: Mention[]) {
    const t = await save(callApi<CalendarTask>("/tasks", "POST", { title, mentions, plannedDate: date }));
    const task = { id: t.id, title: t.title, mentions: t.mentions, status: t.status, scheduledStart: null };
    if (date) editDay(date, (list) => [...list, task]);
    else setPool((p) => [task, ...p]);
  }

  function toggleTask(date: string, task: CalendarTask) {
    const status = task.status === "done" ? "todo" : "done";
    editDay(date, (list) => list.map((t) => (t.id === task.id ? { ...t, status } : t)));
    save(callApi(`/tasks/${task.id}`, "PATCH", { status })).catch(resync);
  }

  /** 在任务池里直接完成：记到今天 */
  function completeFromPool(task: CalendarTask) {
    setPool((p) => p.filter((t) => t.id !== task.id));
    editDay(today, (list) => [...list, { ...task, status: "done" }]);
    save(callApi(`/tasks/${task.id}`, "PATCH", { status: "done" })).catch(resync);
  }

  async function deleteFromPool(task: CalendarTask) {
    await save(callApi(`/tasks/${task.id}`, "DELETE"));
    setPool((p) => p.filter((t) => t.id !== task.id));
  }

  function moveTask({ task, from }: DragData, to: string | null) {
    if (from === to) return;
    if (from) editDay(from, (list) => list.filter((t) => t.id !== task.id));
    else setPool((p) => p.filter((t) => t.id !== task.id));
    const moved = { ...task, scheduledStart: null }; // 换了日期，原来的时刻表位置作废
    if (to) editDay(to, (list) => [...list, moved]);
    else setPool((p) => [moved, ...p]);
    save(callApi(`/tasks/${task.id}`, "PATCH", { plannedDate: to })).catch(resync);
  }

  // ── 拖动 ──
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  );
  const justDragged = useRef(false);
  const flipTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopFlip = useCallback(() => {
    if (flipTimer.current) clearInterval(flipTimer.current);
    flipTimer.current = null;
  }, []);
  useLayoutEffect(() => stopFlip, [stopFlip]);

  function onDragStart(e: DragStartEvent) {
    setActive(e.active.data.current as DragData);
    setPickerOpen(false);
  }

  // 拖着任务停在 ◀ / ▶ 上：自动翻月，可以跨月移动
  function onDragOver(e: DragOverEvent) {
    const id = e.over?.id;
    stopFlip();
    if (id === PREV_ID || id === NEXT_ID) {
      const n = id === PREV_ID ? -1 : 1;
      flipTimer.current = setInterval(() => shift(n), 700);
    }
  }

  function onDragEnd(e: DragEndEvent) {
    stopFlip();
    justDragged.current = true;
    setTimeout(() => (justDragged.current = false), 150);
    // 跨月时原来的拖动节点已卸载，保留开始拖动时的任务。
    const data = active ?? (e.active.data.current as DragData | undefined);
    setActive(null);
    if (!data) return;
    const over = e.over?.data.current as { date?: string; pool?: boolean } | undefined;
    if (over?.date) moveTask(data, over.date);
    else if (over?.pool) moveTask(data, null);
  }

  function onDragCancel() {
    stopFlip();
    setActive(null);
  }

  const stats = cache[month];
  const days = monthGrid(month);
  const [y, m] = month.split("-").map(Number);
  const inMonth = Object.entries(stats ?? {}).filter(([d]) => monthOf(d) === month).map(([, s]) => s);
  const sum = inMonth.reduce(
    (a, s) => ({ done: a.done + s.tasks.filter((t) => t.status === "done").length, total: a.total + s.tasks.length }),
    { done: 0, total: 0 },
  );

  return (
    <MotionConfig reducedMotion="user">
      <TaskEditor onRename={async ({ id, date }, request) => {
        const { title, mentions, remark } = await save(request);
        const rename = (list: CalendarTask[]) => list.map((t) => t.id === id ? { ...t, title, mentions, remark } : t);
        if (date) editDay(date, rename);
        else setPool(rename);
      }}>
      <DndContext id={dndId} sensors={sensors} collisionDetection={collision} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={onDragCancel}>
        <div className="space-y-3 sm:space-y-5">
          {/* 吸顶：月份标题、汇总和星期行，往下滚动时保持在窗口顶部 */}
          <div ref={header} className="sticky top-0 z-30 -mx-4 space-y-2 border-b border-border/60 bg-background/85 px-4 pt-1 sm:space-y-3 sm:pt-3 pb-2.5 backdrop-blur-md md:-mx-10 md:px-10">
            {/* 顶部：月份标题 + 切换 */}
            <div className="module-toolbar calendar-toolbar flex flex-wrap items-center justify-between gap-1 sm:gap-3">
              <div ref={pickerRef} className="relative">
                <button
                  aria-expanded={pickerOpen}
                  type="button"
                  onClick={() => setPickerOpen((o) => !o)}
                  className="group -ml-2 flex items-center gap-0.5 sm:gap-2 rounded-xl px-2 py-1 transition hover:bg-surface-2"
                >
                  <span ref={title} aria-live="polite" aria-atomic="true" className="module-title whitespace-nowrap text-lg min-[360px]:text-xl sm:text-3xl font-semibold tracking-tight tabular-nums">
                    {y}年{m}月
                  </span>
                  <ChevronRight className={cn("size-4 text-muted motion-safe:transition-transform motion-safe:duration-200", pickerOpen && "rotate-90")} />
                </button>
                <AnimatePresence>
                  {pickerOpen && (
                    <MonthPicker
                      current={month}
                      today={today}
                      onPick={(t) => {
                        setMonth(t);
                        setPickerOpen(false);
                      }}
                    />
                  )}
                </AnimatePresence>
              </div>
              <div className="flex items-center sm:gap-1">
                {month !== monthOf(today) && (
                  <Button variant="soft" className="max-sm:px-1.5 max-sm:text-xs sm:px-3" onClick={() => setMonth(monthOf(today))}>
                    <CalendarDays className="hidden size-4 sm:block" />
                    今天
                  </Button>
                )}
                <MonthArrow id={PREV_ID} label="上个月" dragging={!!active} onClick={() => shift(-1)}>
                  <ChevronLeft className="size-5" />
                </MonthArrow>
                <MonthArrow id={NEXT_ID} label="下个月" dragging={!!active} onClick={() => shift(1)}>
                  <ChevronRight className="size-5" />
                </MonthArrow>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-xs sm:text-sm text-muted tabular-nums">
                <span>本月完成 <b className="text-foreground">{stats ? sum.done : "—"}</b>/{stats ? sum.total : "—"} 个任务</span>
                <span aria-hidden="true" className="h-1.5 w-12 overflow-hidden rounded-full bg-primary/10 sm:w-20">
                  <span
                    className={cn("block size-full origin-left rounded-full motion-safe:transition-transform motion-safe:duration-300 motion-safe:ease-out", sum.total > 0 && sum.done === sum.total ? "bg-success" : "bg-primary")}
                    style={{ transform: `scaleX(${sum.total ? sum.done / sum.total : 0})` }}
                  />
                </span>
                <span className="ml-3 hidden items-center gap-3 align-middle text-xs lg:inline-flex">
                  <Legend className="border-accent">待安排</Legend>
                  <Legend className="border-primary bg-primary/15">已安排</Legend>
                  <Legend className="border-success bg-success">已完成</Legend>
                </span>
                <span className="ml-2 hidden text-xs 2xl:inline">· ← → 切换月份 · 拖动任务到其他日期，停在 ◀ ▶ 上可跨月 · P 键开关任务池</span>
              </p>
              <Link href={"/m/daily/week/" + (month === monthOf(today) ? today : month + "-01")} className="shrink-0 rounded-xl bg-primary/10 px-3 py-2 text-xs font-medium text-primary transition hover:bg-primary/20 active:scale-95 sm:text-sm">周视图</Link>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center sm:gap-2 text-xs font-medium text-muted">
              {WEEKDAYS.map((w, i) => (
                <div key={w} className={cn(i >= 5 && "text-primary/70")}>
                  周{w}
                </div>
              ))}
            </div>
          </div>

          {/* overflow-x-clip：只在水平方向裁剪（月份滑动动画需要），弹出的输入框可以超出下边 */}
          <div className="relative overflow-x-clip">
            <div key={month} ref={grid} aria-busy={!stats} className="grid grid-cols-7 gap-1 sm:gap-2">
              {days.map((d, i) => (
                <DayCell
                  key={d}
                  date={d}
                  column={i % 7}
                  onNavigate={() => saveCalendarOrigin(month, initialMonth)}
                  inMonth={monthOf(d) === month}
                  isToday={d === today}
                  stat={stats?.[d]}
                  draggingId={active?.task.id ?? null}
                  canNavigate={() => !active && !justDragged.current}
                  onAdd={(...args) => addTask(d, ...args)}
                  onToggle={(t) => toggleTask(d, t)}
                />
              ))}
            </div>
          </div>
        </div>

        <FloatingPool
          pool={pool}
          draggingFromCalendar={!!active && active.from !== null}
          draggingFromPool={!!active && active.from === null}
          draggingId={active?.task.id ?? null}
          onAdd={(...args) => addTask(null, ...args)}
          onComplete={completeFromPool}
          onDelete={deleteFromPool}
        />

        <DragOverlay dropAnimation={null}>{active && <TaskChip task={active.task} />}</DragOverlay>
      </DndContext>
      </TaskEditor>
    </MotionConfig>
  );
}

type Status = "unscheduled" | "scheduled" | "done";
const statusOf = (t: CalendarTask): Status => (t.status === "done" ? "done" : t.scheduledStart !== null ? "scheduled" : "unscheduled");
const STATUS_DOT: Record<Status, string> = { unscheduled: "bg-accent", scheduled: "bg-primary", done: "bg-success" };

function Legend({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className={cn("size-2.5 rounded-full border-[1.5px]", className)} />
      {children}
    </span>
  );
}

/** 拖动时跟着指针走的任务条 */
function TaskChip({ task }: { task: CalendarTask }) {
  return (
    <motion.div
      initial={{ scale: 1, rotate: 0 }}
      animate={{ scale: 1.05, rotate: -2 }}
      className="flex max-w-60 cursor-grabbing items-center gap-2 rounded-xl border border-primary/50 bg-surface px-3 py-2 text-sm font-medium shadow-pop"
    >
      <span className={cn("size-2 shrink-0 rounded-full", STATUS_DOT[statusOf(task)])} />
      <span className="truncate">{task.title}</span>
    </motion.div>
  );
}

function MonthArrow({ id, label, dragging, onClick, children }: { id: string; label: string; dragging: boolean; onClick: () => void; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div ref={setNodeRef}>
      <Button
        variant="ghost"
        aria-label={label}
        title={label}
        onClick={onClick}
        className={cn("max-sm:size-9 max-sm:p-0 sm:px-2.5", dragging && "ring-1 ring-primary/30", isOver && "motion-safe:animate-pulse bg-primary text-primary-foreground hover:bg-primary")}
      >
        {children}
      </Button>
    </div>
  );
}

function DayCell({
  date,
  column,
  onNavigate,
  inMonth,
  isToday,
  stat,
  draggingId,
  canNavigate,
  onAdd,
  onToggle,
}: {
  date: string;
  column: number;
  onNavigate: () => void;
  inMonth: boolean;
  isToday: boolean;
  stat?: DayStat;
  draggingId: number | null;
  canNavigate: () => boolean;
  onAdd: AddTask;
  onToggle: (t: CalendarTask) => void;
}) {
  const router = useRouter();
  const { setNodeRef, isOver } = useDroppable({ id: `day-${date}`, data: { date } });
  const [adding, setAdding] = useState(false);
  const day = Number(date.slice(8));
  const weekend = column >= 5;
  const tasks = stat?.tasks ?? [];
  // sm 高度可容纳 4 行，lg 可容纳 5 行。溢出时最后一行留给计数。
  const visible = tasks.length > 5 ? tasks.slice(0, 4) : tasks;
  const href = `/m/daily/day/${date}`;
  const open = () => {
    if (!canNavigate()) return;
    onNavigate();
    router.push(href, { transitionTypes: ["nav-forward", dayTransition(date).name] });
  };

  return (
    <div className={cn("relative min-w-0", (adding || isOver) && "z-20")}>
      <ViewTransition {...dayTransition(date)}>
      <div
        ref={setNodeRef}
        role="link"
        data-date={date}
        aria-current={isToday ? "date" : undefined}
        tabIndex={0}
        onClick={open}
        onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && open()}
        onPointerEnter={() => { if (!draggingId) router.prefetch(href); }}
        onFocus={(e) => { if (e.target === e.currentTarget) router.prefetch(href); }}
        className={cn(
          "calendar-cell group flex h-[4.25rem] min-w-0 cursor-pointer flex-col items-center rounded-xl border bg-surface px-0.5 py-1 sm:items-stretch motion-safe:transition-[background-color,border-color,box-shadow] motion-safe:duration-150 outline-2 outline-transparent -outline-offset-2 hover:shadow-card hover:border-primary/45 active:bg-primary/10 focus-visible:ring-4 focus-visible:ring-primary/20 sm:h-36 sm:rounded-2xl lg:h-40 sm:p-2",
          isOver ? "border-primary bg-primary/10 shadow-pop ring-4 ring-primary/20" : isToday ? "border-primary ring-2 ring-primary/25" : "border-border/70",
          !inMonth && !isOver && "opacity-50",
        )}
      >
        <div className="flex items-center gap-1">
          <span
            className={cn(
              "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums sm:size-7 sm:text-sm",
              isToday ? "bg-primary text-primary-foreground" : weekend ? "text-primary/80" : "text-foreground",
            )}
          >
            {day}
          </span>
          <button
            type="button"
            aria-label="在这天添加任务"
            title="在这天添加任务"
            onClick={(e) => {
              e.stopPropagation();
              setAdding(true);
            }}
            className="ml-auto hidden size-6 items-center justify-center rounded-lg text-muted opacity-0 transition group-hover:opacity-100 hover:bg-primary hover:text-primary-foreground focus-visible:opacity-100 sm:flex"
          >
            <Plus className="size-4" />
          </button>
        </div>

        {/* 手机上空间不够，用小圆点表示任务 */}
        {tasks.length > 0 && (
          <div className="mt-1 flex max-w-5 flex-wrap justify-center gap-0.5 sm:hidden">
            {tasks.slice(0, 6).map((t) => (
              <span key={t.id} className={cn("size-1 rounded-full motion-safe:transition-colors", STATUS_DOT[statusOf(t)])} />
            ))}
          </div>
        )}

        <ul className="mt-1 hidden min-h-0 flex-1 space-y-px overflow-hidden sm:block">
          {visible.map((t, i) => (
            <TaskRow key={t.id} largeOnly={i >= 3 && tasks.length > 4} task={t} from={date} hidden={t.id === draggingId} onToggle={() => onToggle(t)} />
          ))}
          {tasks.length > 4 && (
            <li className={cn("flex h-5 items-center truncate px-1 text-[11px] whitespace-nowrap text-muted", tasks.length === 5 && "lg:hidden")}>
              <span className="lg:hidden">剩下 {tasks.length - 3} 项…</span>
              {tasks.length > 5 && <span className="hidden lg:inline">剩下 {tasks.length - 4} 项…</span>}
            </li>
          )}
        </ul>
      </div>
      </ViewTransition>

      <AnimatePresence>{adding && <CellAdd align={column < 4 ? "left" : "right"} onAdd={onAdd} onClose={() => setAdding(false)} />}</AnimatePresence>
    </div>
  );
}

function TaskRow({ largeOnly, task, from, hidden, onToggle }: { largeOnly: boolean; task: CalendarTask; from: string; hidden: boolean; onToggle: () => void }) {
  const { setNodeRef, listeners, attributes } = useDraggable({ id: `cal-${task.id}`, data: { task, from } satisfies DragData });
  const status = statusOf(task);
  const done = status === "done";
  return (
    <li
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      role="listitem"
      tabIndex={-1}
      title={done ? "已完成" : status === "scheduled" ? `已安排 ${formatMinutes(task.scheduledStart!)}` : "待安排"}
      className={cn(
        largeOnly ? "hidden lg:flex" : "flex",
        hidden && "opacity-30",
        "group/task motion-safe:transition-[background-color,opacity] h-5 cursor-grab items-center gap-1.5 rounded-md px-1 text-[11px] leading-none outline-none active:cursor-grabbing",
        status === "scheduled" ? "bg-primary/10 hover:bg-primary/15" : "hover:bg-surface-2/80",
      )}
    >
      <button
        type="button"
        aria-label={done ? "标记为未完成" : "标记为完成"}
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        className={cn(
          "flex size-3.5 shrink-0 items-center justify-center rounded-full border-[1.5px] transition",
          done && "border-success bg-success text-white",
          status === "scheduled" && "border-primary hover:bg-primary/20",
          status === "unscheduled" && "border-accent hover:bg-accent/20",
        )}
      >
        <Check className={cn("size-2.5 motion-safe:transition-transform motion-safe:duration-150", !done && "scale-0")} strokeWidth={3.5} />
      </button>
      <span className={cn("truncate motion-safe:transition-colors", done && "text-muted line-through")}><TaskTitle task={task} hideOccurrence /></span>
      <EditTaskButton task={task} date={from} className="ml-auto size-5 pointer-fine:opacity-0 group-hover/task:opacity-100 focus-visible:opacity-100" />
    </li>
  );
}

/** 日历格子里的快速添加：从 “+” 附近弹出小输入框；左边几列往右展开，右边几列往左展开 */
function CellAdd({ align, onAdd, onClose }: { align: "left" | "right"; onAdd: AddTask; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const { title, input, links, picker } = useTaskTitle(busy);

  async function submit() {
    const value = title.trim();
    if (!value || busy) return;
    setBusy(true);
    try {
      await onAdd(value, links);
      onClose();
    } catch {
      setBusy(false);
    }
  }

  return (
    <motion.form
      initial={{ opacity: 0, scale: 0.98, y: -4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, y: -3, pointerEvents: "none", transition: { duration: 0.1 } }}
      transition={POPOVER}
      onBlur={(e) => { if (!busy && !e.currentTarget.contains(e.relatedTarget)) onClose(); }}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className={cn(
        "absolute top-9 z-30 w-56 rounded-xl border border-primary/40 bg-surface p-1.5 shadow-pop ring-4 ring-primary/10",
        align === "left" ? "left-1 origin-top-left" : "right-1 origin-top-right",
      )}
    >
      <input
        autoFocus
        {...input}
        onKeyDown={(e) => e.key === "Escape" && onClose()}

        placeholder="新任务，回车添加"
        className="h-8 w-full rounded-lg bg-transparent px-2 text-sm outline-none placeholder:text-muted/70"
      />
      <p className="px-2 pb-0.5 text-[10px] text-muted">回车添加 · @ 关联作品</p>
      {picker.panel}
    </motion.form>
  );
}

// 浮框的偏好（是否收起、位置）存在浏览器里，换页面、刷新后保留
const PREF_EVENT = "daily-pool-pref";
function readPref<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
}
function writePref(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
  window.dispatchEvent(new Event(PREF_EVENT));
}
function subscribePref(cb: () => void) {
  window.addEventListener(PREF_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(PREF_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

const subscribeNothing = () => () => {};

type PoolPos = { right: number; bottom: number };
const EDGE = 16; // 离窗口边缘至少 16px
const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), Math.max(min, max));
function localStorageRaw(key: string) {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}
function parsePos(raw: string): PoolPos {
  try {
    const p = JSON.parse(raw) as Partial<PoolPos>;
    if (typeof p.right === "number" && typeof p.bottom === "number") return { right: p.right, bottom: p.bottom };
  } catch {}
  return { right: 24, bottom: 24 }; // 默认右下角
}

/** 浮在日历上方的任务池：拖标题栏移动位置，可收起成小胶囊（P 键切换） */
function FloatingPool({
  pool,
  draggingFromCalendar,
  draggingFromPool,
  draggingId,
  onAdd,
  onComplete,
  onDelete,
}: {
  pool: CalendarTask[];
  draggingFromCalendar: boolean;
  draggingFromPool: boolean;
  draggingId: number | null;
  onAdd: AddTask;
  onComplete: (t: CalendarTask) => void;
  onDelete: (t: CalendarTask) => Promise<void>;
}) {
  const collapsed = useSyncExternalStore(subscribePref, () => readPref("daily.pool.collapsed", false), () => false);
  const setCollapsed = (v: boolean) => writePref("daily.pool.collapsed", v);
  const { setNodeRef, isOver } = useDroppable({ id: POOL_ID, data: { pool: true }, disabled: draggingFromPool });

  // 小屏任务池排在月历下方，避免遮挡日期。宽屏沿用可拖动的浮框。
  // 位置：离窗口右边、下边的距离。
  // 注意：必须用 right/bottom 定位，不能用 transform 平移——dnd-kit 计算放置区位置时会忽略 transform，
  // 用 transform 移动后，它还以为任务池在原来的右下角，日历任务就拖不回来了。
  const storedPos = useSyncExternalStore(subscribePref, () => localStorageRaw("daily.pool.pos"), () => "");
  const pos = parsePos(storedPos);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const moved = useRef(false); // 刚拖动过浮框，就不要把这次松手当成点击

  const hydrated = useSyncExternalStore(subscribeNothing, () => true, () => false);
  const releaseMove = useRef<(() => void) | null>(null);

  // 胶囊展开、任务数变化或窗口缩小后，保证整个面板仍可触及。
  useLayoutEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    const fit = () => {
      if (getComputedStyle(el).position !== "fixed") return;
      el.style.right = `${clamp(pos.right, EDGE, window.innerWidth - el.offsetWidth - EDGE)}px`;
      el.style.bottom = `${clamp(pos.bottom, EDGE, window.innerHeight - el.offsetHeight - EDGE)}px`;
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    window.addEventListener("resize", fit);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", fit);
      releaseMove.current?.();
    };
  }, [hydrated, pos.right, pos.bottom, collapsed]);

  function startMove(e: React.PointerEvent) {
    if (e.button !== 0) return;
    const el = panelRef.current;
    if (!el || getComputedStyle(el).position !== "fixed") return;
    releaseMove.current?.();
    const { width, height, right, bottom } = el.getBoundingClientRect();
    const start = { x: e.clientX, y: e.clientY, right: window.innerWidth - right, bottom: window.innerHeight - bottom };
    let last: PoolPos = start;
    moved.current = false;
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - start.x;
      const dy = ev.clientY - start.y;
      if (!moved.current && Math.hypot(dx, dy) < 4) return;
      moved.current = true;
      last = {
        right: clamp(start.right - dx, EDGE, window.innerWidth - width - EDGE),
        bottom: clamp(start.bottom - dy, EDGE, window.innerHeight - height - EDGE),
      };
      // 拖动过程中直接改 DOM 样式，不触发 React 重渲染：
      // 里面的任务有 layout 动画，重渲染时会把“浮框移动”当成布局变化，用弹簧慢慢追，看起来就跟不上
      el.style.right = `${last.right}px`;
      el.style.bottom = `${last.bottom}px`;
    };
    const onUp = () => {
      releaseMove.current?.();
      if (moved.current) writePref("daily.pool.pos", last);
      setTimeout(() => (moved.current = false), 0);
    };
    const controller = new AbortController();
    releaseMove.current = () => controller.abort();
    const { signal } = controller;
    window.addEventListener("pointermove", onMove, { signal });
    window.addEventListener("pointerup", onUp, { signal });
    window.addEventListener("pointercancel", onUp, { signal });
    window.addEventListener("blur", onUp, { signal });
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) return;
      if (!e.repeat && !draggingFromPool && !draggingFromCalendar && e.key.toLowerCase() === "p" && !e.metaKey && !e.ctrlKey && !e.altKey) writePref("daily.pool.collapsed", !readPref("daily.pool.collapsed", false));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [draggingFromPool, draggingFromCalendar]);

  // 水合后按本机保存的位置直接显示，避免先在默认位置闪现。
  if (!hydrated) return null;

  const dropHint = draggingFromCalendar && (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className={cn(
        "pointer-events-none absolute inset-0 flex items-center justify-center rounded-[inherit] border-2 border-dashed bg-surface/85 text-sm font-medium backdrop-blur-[2px]",
        isOver ? "border-accent text-amber-600 dark:text-amber-300" : "border-accent/40 text-muted",
      )}
    >
      {collapsed ? "放回" : "拖到这里，放回任务池"}
    </motion.div>
  );

  return (
    <>
      <motion.div
        ref={(el) => {
          setNodeRef(el);
          panelRef.current = el;
        }}
        initial={false}
        animate={{ opacity: draggingFromPool ? 0.3 : 1 }}
        transition={POPOVER}
        className={cn(
          "relative mt-4 border shadow-card max-lg:inset-auto! lg:fixed lg:z-40 lg:mt-0 lg:shadow-pop lg:backdrop-blur-md",
          "border-accent/40 bg-surface/90",
          collapsed ? "w-fit rounded-full" : "w-full rounded-2xl lg:w-72",
          draggingFromPool && "pointer-events-none",
          draggingFromCalendar && isOver && "ring-4 ring-accent/30",
        )}
      >
        <AnimatePresence initial={false}>
          {collapsed ? (
            <motion.button
              key="pill"
              type="button"
              initial={{ opacity: 0.45, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={POPOVER}
              onPointerDown={startMove}
              onClick={() => !moved.current && setCollapsed(false)}
              title="展开任务池（P）"
              className="flex origin-top-left lg:origin-bottom-right lg:touch-none cursor-pointer items-center gap-2 rounded-full py-2 pr-4 pl-2 text-sm font-medium"
            >
              <span className="flex size-7 items-center justify-center rounded-full bg-accent/20 text-amber-600 dark:text-amber-300">
                <Inbox className="size-4" />
              </span>
              任务池
              <span className="rounded-full bg-accent/20 px-2 py-0.5 text-xs text-amber-700 tabular-nums dark:text-amber-300">{pool.length}</span>
            </motion.button>
          ) : (
            <motion.div
              key="panel"
              initial={{ opacity: 0.45, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={POPOVER}
              className="flex origin-top-left lg:origin-bottom-right max-h-[min(32rem,70svh)] flex-col"
            >
              {/* 标题栏：按住拖动整个浮框 */}
              <div
                onPointerDown={startMove}
                className="flex items-center lg:cursor-move lg:touch-none gap-2.5 border-b border-accent/20 px-4 py-3 select-none"
              >
                <span className="flex size-7 items-center justify-center rounded-lg bg-accent/15 text-amber-600 dark:text-amber-300">
                  <Inbox className="size-4" />
                </span>
                <h2 className="text-sm font-semibold">任务池</h2>
                <span className="rounded-full bg-accent/15 px-2 py-0.5 text-xs font-medium text-amber-700 tabular-nums dark:text-amber-300">{pool.length}</span>
                <Move className="ml-auto hidden size-3.5 text-muted/60 lg:block" />
                <button
                  type="button"
                  title="收起（P）"
                  aria-label="收起任务池"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => setCollapsed(true)}
                  className="rounded-lg p-1 text-muted transition hover:bg-surface-2 hover:text-foreground max-lg:ml-auto max-lg:p-2"
                >
                  <Minus className="size-4" />
                </button>
              </div>
              <div className="thin-scroll flex min-h-0 flex-col gap-3 overflow-y-auto p-4">
                <p className="text-xs text-muted">想到就先丢进来，再拖到日历的某一天</p>
                <QuickAdd label="添加到任务池" placeholder="想到要做的事…" onAdd={onAdd} />
                {pool.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-border py-6 text-center text-xs text-muted">任务池是空的</p>
                ) : (
                  <ul className="space-y-1.5">
                    <AnimatePresence initial={false} mode="popLayout">
                      {pool.map((t, i) => (
                        <PoolItem key={t.id} index={i} task={t} hidden={t.id === draggingId} onComplete={() => onComplete(t)} onDelete={() => onDelete(t)} />
                      ))}
                    </AnimatePresence>
                  </ul>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <AnimatePresence>{dropHint}</AnimatePresence>
      </motion.div>
    </>
  );
}

function PoolItem({ index, task, hidden, onComplete, onDelete }: { index: number; task: CalendarTask; hidden: boolean; onComplete: () => void; onDelete: () => Promise<void> }) {
  const { setNodeRef, listeners, attributes } = useDraggable({ id: `pool-${task.id}`, data: { task, from: null } satisfies DragData });
  return (
    <motion.li
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      layout
      layoutDependency={index}
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: hidden ? 0.3 : 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98, pointerEvents: "none", transition: { duration: 0.11 } }}
      transition={{ type: "spring", stiffness: 500, damping: 36 }}
      className="group flex cursor-grab items-center gap-2 rounded-xl border border-border/70 bg-surface px-2.5 py-2 text-sm shadow-sm outline-none transition-shadow hover:shadow-pop active:cursor-grabbing"
    >
      <button
        type="button"
        aria-label="标记为完成"
        title="完成（记到今天）"
        onClick={onComplete}
        className="flex size-4 shrink-0 items-center justify-center rounded-full border-2 border-border transition hover:border-success hover:bg-success/10"
      />
      <span className="min-w-0 flex-1 truncate"><TaskTitle task={task} hideOccurrence /></span>
      <EditTaskButton task={task} className="size-8 sm:size-5 pointer-fine:opacity-0 group-hover:opacity-100 focus-visible:opacity-100" />
      <DeleteAction
        aria-label="删除"
        title="删除"
        heading="删除任务？"
        subject={task.title}
        onDelete={onDelete}
        className="rounded-md p-2 text-muted transition sm:p-0.5 pointer-fine:opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-danger"
      >
        <Trash2 className="size-3.5" />
      </DeleteAction>
      <GripVertical className="size-3.5 shrink-0 text-muted/50" />
    </motion.li>
  );
}

function MonthPicker({ current, today, onPick }: { current: string; today: string; onPick: (m: string) => void }) {
  const [year, setYear] = useState(Number(current.slice(0, 4)));

  return (
    <motion.div
      initial={{ opacity: 0, y: -5, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1, pointerEvents: "auto" }}
      exit={{ opacity: 0, y: -4, pointerEvents: "none", transition: { duration: 0.1 } }}
      transition={POPOVER}
      className="absolute top-full left-0 z-30 mt-2 w-72 max-w-[calc(100vw-2rem)] origin-top-left rounded-2xl border border-border bg-surface p-3 shadow-pop"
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
