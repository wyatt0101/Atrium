"use client";
// 某一天的主区域：左边任务方块，右边时刻表，任务方块可以拖进时刻表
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
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { ArrowRight, Check, ChevronDown, CircleCheck, Clock, Ellipsis, GripVertical, Inbox, ListTodo, Play, Timer, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useFinance } from "@/core/finance/client";
import type { DailyExpenses } from "@/core/finance/model";
import { cn } from "@/core/ui";
import { addDays, DAY_MINUTES, formatDateLabel, formatDuration, formatMinutes, parseTime, today } from "../date";
import type { MemoEntry } from "../data";
import type { Task } from "../schema";
import { callApi } from "./api";
import { goBackToCalendar } from "./back-to-calendar";
import { MemoDock } from "./memo-dock";
import { AddTaskForm } from "./tasks";
import { PX_PER_MIN, snap, Timeline, TIMELINE_ID } from "./timeline";

export type DayTask = Task & { spentMs: number };

const LIST_ID = "task-list";
type Tone = "todo" | "scheduled" | "done";
const groupId = (tone: Tone) => `group-${tone}`;

/** 指针下同时有分组面板和外层任务区时，优先分组面板 */
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  const group = hits.find((h) => String(h.id).startsWith("group-"));
  return group ? [group] : hits;
};

type DragState = { taskId: number; from: "list" | "timeline"; grabOffset: number } | null;

export function DayBoard({
  date,
  tasks: serverTasks,
  memos,
  activeTaskId,
}: {
  date: string;
  tasks: DayTask[];
  memos: MemoEntry[];
  activeTaskId: number | null;
}) {
  const router = useRouter();
  const dndId = useId(); // 固定 id，避免 hydration 报错
  const isToday = date === today();
  const { data: finance } = useFinance<DailyExpenses>("daily?from=" + date);

  // 本地副本：拖动后立刻更新界面，再同步到服务端（服务端数据回来时以服务端为准）
  const [base, setBase] = useState(serverTasks);
  const [tasks, setTasks] = useState(serverTasks);
  if (base !== serverTasks) {
    setBase(serverTasks);
    setTasks(serverTasks);
  }

  const [drag, setDrag] = useState<DragState>(null);
  const [preview, setPreview] = useState<{ start: number; duration: number } | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const pointerY = useRef(0);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  );

  function update(id: number, patch: Partial<Task>, sync = true) {
    setTasks((list) => list.map((t) => (t.id === id ? { ...t, ...patch } : t)));
    if (sync) {
      callApi(`/tasks/${id}`, "PATCH", patch).then(
        () => router.refresh(),
        () => router.refresh(), // 失败时用服务端数据恢复
      );
    }
  }

  // 完成顺延过来的任务时，把它归到这一天
  const markDone = (t: Task) =>
    update(t.id, { status: "done", ...(t.plannedDate !== null && t.plannedDate < date ? { plannedDate: date } : {}) });

  const act = (fn: () => Promise<unknown>) => fn().then(() => router.refresh(), () => router.refresh());
  const actions: TileActions = {
    schedule: (t, scheduledStart) => update(t.id, { plannedDate: date, scheduledStart }),
    toggle: (t) => (t.status === "done" ? update(t.id, { status: "todo" }) : markDone(t)),
    start: (t, mode) => {
      if (mode === "pomodoro" && "Notification" in window && Notification.permission === "default") void Notification.requestPermission();
      act(() => callApi("/timer/start", "POST", { taskId: t.id, mode }));
    },
    stop: () => act(() => callApi("/timer/stop", "POST")),
    tomorrow: (t) => {
      setTasks((list) => list.filter((x) => x.id !== t.id));
      act(() => callApi(`/tasks/${t.id}`, "PATCH", { plannedDate: addDays(date > today() ? date : today(), 1) }));
    },
    toInbox: (t) => {
      setTasks((list) => list.filter((x) => x.id !== t.id));
      act(() => callApi(`/tasks/${t.id}`, "PATCH", { plannedDate: null }));
    },
    remove: (t) => {
      if (!confirm(`删除「${t.title}」？计时记录也会一起删除。`)) return;
      setTasks((list) => list.filter((x) => x.id !== t.id));
      act(() => callApi(`/tasks/${t.id}`, "DELETE"));
    },
  };

  // ── 拖动 ──
  function trackPointer(e: PointerEvent | TouchEvent) {
    pointerY.current = "touches" in e ? (e.touches[0]?.clientY ?? pointerY.current) : e.clientY;
  }

  function onDragStart(e: DragStartEvent) {
    const data = e.active.data.current as { taskId: number; from: "list" | "timeline" };
    const task = tasks.find((t) => t.id === data.taskId);
    const ev = e.activatorEvent as PointerEvent | TouchEvent;
    pointerY.current = "touches" in ev ? ev.touches[0].clientY : ev.clientY;
    // 从时刻表拖：保持手指在块上的相对位置；从列表拖：块的上沿放在指针上方一点
    const grabOffset =
      data.from === "timeline" ? pointerY.current - (e.active.rect.current.initial?.top ?? pointerY.current) : Math.min(task?.durationMin ?? 30, 60) / 2;
    setDrag({ ...data, grabOffset });
    window.addEventListener("pointermove", trackPointer);
    window.addEventListener("touchmove", trackPointer);
  }

  function slotFor(taskId: number) {
    const inner = innerRef.current;
    const task = tasks.find((t) => t.id === taskId);
    if (!inner || !task || !drag) return null;
    const raw = (pointerY.current - drag.grabOffset - inner.getBoundingClientRect().top) / PX_PER_MIN;
    const duration = task.durationMin;
    return { start: Math.min(Math.max(snap(raw), 0), DAY_MINUTES - duration), duration };
  }

  function onDragMove(e: DragMoveEvent) {
    const next = e.over?.id === TIMELINE_ID && drag ? slotFor(drag.taskId) : null;
    setPreview((p) => (p?.start === next?.start && p?.duration === next?.duration ? p : next));
  }

  function endDrag() {
    setDrag(null);
    setPreview(null);
    window.removeEventListener("pointermove", trackPointer);
    window.removeEventListener("touchmove", trackPointer);
  }

  /** 拖着的任务能不能放进某个分组，以及松手后会发生什么 */
  function dropRule(tone: Tone, t: Task | undefined): string | null {
    if (!t) return null;
    const isDone = t.status === "done";
    const onThisTimeline = t.plannedDate === date && t.scheduledStart !== null;
    if (tone === "done") return isDone ? null : "松开：标记完成";
    if (tone === "todo") return isDone ? "松开：恢复为未完成" : onThisTimeline ? "松开：移出时刻表" : null;
    return isDone && onThisTimeline ? "松开：恢复为未完成" : null; // 已安排
  }

  function onDragEnd(e: DragEndEvent) {
    const task = drag ? tasks.find((t) => t.id === drag.taskId) : undefined;
    const over = e.over?.id;
    if (drag && task) {
      if (over === TIMELINE_ID) {
        const slot = slotFor(drag.taskId);
        if (slot) update(drag.taskId, { plannedDate: date, scheduledStart: slot.start });
      } else if (over === groupId("done") && dropRule("done", task)) {
        markDone(task);
      } else if (over === groupId("todo") && dropRule("todo", task)) {
        update(task.id, { scheduledStart: null, ...(task.status === "done" ? { status: "todo" as const } : {}) });
      } else if (over === groupId("scheduled") && dropRule("scheduled", task)) {
        update(task.id, { status: "todo" });
      } else if (over === LIST_ID && drag.from === "timeline") {
        update(drag.taskId, { scheduledStart: null });
      }
    }
    endDrag();
  }

  // Esc：回到这一天所在月份的日历（正在输入或拖动时不触发）
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape" || drag || e.defaultPrevented) return;
      const t = e.target as HTMLElement;
      if (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) return;
      goBackToCalendar(router, date);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drag, date, router]);

  // ── 分组 ──
  const onTimeline = tasks.filter((t) => t.plannedDate === date && t.scheduledStart !== null);
  const scheduledIds = new Set(onTimeline.map((t) => t.id));
  const todo = tasks.filter((t) => t.status === "todo");
  const unscheduled = todo.filter((t) => !scheduledIds.has(t.id));
  const scheduled = todo.filter((t) => scheduledIds.has(t.id)).sort((a, b) => a.scheduledStart! - b.scheduledStart!);
  const done = tasks.filter((t) => t.status === "done");
  const dragging = drag ? tasks.find((t) => t.id === drag.taskId) : undefined;
  const plannedMin = onTimeline.reduce((a, t) => a + t.durationMin, 0);
  const focusMs = tasks.reduce((a, t) => a + t.spentMs, 0);

  return (
    <DndContext id={dndId} sensors={sensors} collisionDetection={collision} onDragStart={onDragStart} onDragMove={onDragMove} onDragEnd={onDragEnd} onDragCancel={endDrag}>
      <div className="grid gap-4 sm:gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 sm:space-y-6 lg:col-span-2">
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <Stat label="完成" value={`${done.length}/${tasks.length}`} progress={tasks.length ? done.length / tasks.length : 0} />
            <Stat label="已排时间" value={formatDuration(plannedMin * 60_000)} />
            <Stat label="专注" value={formatDuration(focusMs)} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex w-full items-center gap-2 lg:w-auto">
              <AddTaskForm plannedDate={date} hotkey="n" placeholder={isToday ? "今天要做什么？回车添加，可以连续输入" : `给 ${formatDateLabel(date)} 加个任务`} />
              <MemoDock date={date} isToday={isToday} />
              <button
                type="button"
                aria-label="跳到时刻表"
                title="时刻表"
                onClick={() => innerRef.current?.parentElement?.scrollIntoView({ block: "start" })}
                className="ml-auto grid size-10 shrink-0 place-items-center rounded-full bg-surface text-primary shadow-card lg:hidden">
                <Clock className="size-5" />
              </button>
            </div>
            <span className="hidden text-xs text-muted lg:block">按住任务方块，拖到右边的时刻表 →</span>
          </div>

          <TaskZone>
            <Group tone="todo" title="待安排" tasks={unscheduled} empty="没有待安排的任务，点上面的「添加任务」" dropHint={dropRule("todo", dragging)} {...{ date, activeTaskId, drag, actions }} />
            <Group tone="scheduled" title="已安排" tasks={scheduled} empty="把任务拖进时刻表，它就会出现在这里" dropHint={dropRule("scheduled", dragging)} {...{ date, activeTaskId, drag, actions }} />
            <Group tone="done" title="已完成" tasks={done} empty="把任务拖到这里，或点任务左上角的圆圈" collapsible dropHint={dropRule("done", dragging)} {...{ date, activeTaskId, drag, actions }} />
          </TaskZone>
        </div>

        <div className="lg:sticky lg:top-6 lg:self-start">
          <Timeline
            tasks={onTimeline}
            memos={memos}
            finance={finance}
            isToday={isToday}
            activeTaskId={activeTaskId}
            draggingTaskId={drag?.from === "timeline" ? drag.taskId : null}
            preview={preview}
            innerRef={innerRef}
            onResize={(id, durationMin) => update(id, { durationMin }, false)}
            onResizeEnd={(id, durationMin) => update(id, { durationMin })}
            onUnschedule={(id) => update(id, { scheduledStart: null })}
          />
        </div>
      </div>

      {/* 拖动中跟随指针的“浮起”方块；落进时刻表时不需要飞回动画 */}
      <DragOverlay dropAnimation={preview ? null : undefined}>
        {dragging && (
          <motion.div initial={{ scale: 1, rotate: 0 }} animate={{ scale: 1.04, rotate: -2 }} className="cursor-grabbing">
            {drag?.from === "timeline" ? (
              <div className="rounded-xl border-l-[3px] border-primary bg-primary px-2.5 py-1.5 text-xs text-primary-foreground shadow-pop">
                <p className="truncate font-medium">{dragging.title}</p>
                <p className="opacity-80">{preview ? `${formatMinutes(preview.start)} – ${formatMinutes(preview.start + preview.duration)}` : "松开移出时刻表"}</p>
              </div>
            ) : (
              <TileView task={dragging} date={date} active={false} overlay />
            )}
          </motion.div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

function Stat({ label, value, progress }: { label: string; value: string; progress?: number }) {
  return (
    <div className="rounded-2xl border border-border/70 bg-surface px-2.5 py-2.5 shadow-card sm:px-4 sm:py-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-0.5 text-base font-semibold tabular-nums sm:text-xl">{value}</p>
      {progress !== undefined && (
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-border/80">
          <motion.div className="h-full rounded-full bg-primary" initial={false} animate={{ width: `${progress * 100}%` }} />
        </div>
      )}
    </div>
  );
}

/** 左侧任务区：兜底的放置区（时刻表的块拖到分组之间的空隙也算移出时刻表）；具体放到哪个分组由分组面板处理 */
function TaskZone({ children }: { children: ReactNode }) {
  const { setNodeRef } = useDroppable({ id: LIST_ID });
  return (
    <div ref={setNodeRef} className="space-y-4">
      {children}
    </div>
  );
}

type TileActions = {
  schedule: (t: DayTask, start: number | null) => void;
  toggle: (t: DayTask) => void;
  start: (t: DayTask, mode: "stopwatch" | "pomodoro") => void;
  stop: () => void;
  tomorrow: (t: DayTask) => void;
  toInbox: (t: DayTask) => void;
  remove: (t: DayTask) => void;
};

const TONES = {
  todo: {
    icon: ListTodo,
    panel: "border-accent/30 bg-[color-mix(in_oklab,var(--accent)_5%,var(--surface))]",
    iconBox: "bg-accent/15 text-amber-600 dark:text-amber-300",
    count: "bg-accent/15 text-amber-700 dark:text-amber-300",
    target: "border-dashed border-accent ring-2 ring-accent/20",
    over: "border-solid border-accent ring-4 ring-accent/35",
  },
  scheduled: {
    icon: Clock,
    panel: "border-primary/25 bg-[color-mix(in_oklab,var(--primary)_5%,var(--surface))]",
    iconBox: "bg-primary/15 text-primary",
    count: "bg-primary/15 text-primary",
    target: "border-dashed border-primary ring-2 ring-primary/20",
    over: "border-solid border-primary ring-4 ring-primary/35",
  },
  done: {
    icon: CircleCheck,
    panel: "border-success/30 bg-[color-mix(in_oklab,var(--success)_5%,var(--surface))]",
    iconBox: "bg-success/15 text-emerald-600 dark:text-emerald-300",
    count: "bg-success/15 text-emerald-700 dark:text-emerald-300",
    target: "border-dashed border-success ring-2 ring-success/20",
    over: "border-solid border-success ring-4 ring-success/35",
  },
};

function Group({
  tone,
  title,
  tasks,
  empty,
  collapsible,
  dropHint,
  date,
  activeTaskId,
  drag,
  actions,
}: {
  tone: Tone;
  /** 正在拖的任务能放进这个分组时，松手后会发生什么；null 表示不能放 */
  dropHint: string | null;
  title: string;
  tasks: DayTask[];
  empty: string;
  collapsible?: boolean;
  date: string;
  activeTaskId: number | null;
  drag: DragState;
  actions: TileActions;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const { setNodeRef, isOver } = useDroppable({ id: groupId(tone), disabled: !dropHint });
  const t = TONES[tone];
  const Icon = t.icon;
  const open = !(collapsible && collapsed);

  return (
    <motion.section
      ref={setNodeRef}
      layout="position"
      animate={{ scale: isOver ? 1.01 : 1 }}
      transition={{ type: "spring", stiffness: 500, damping: 36 }}
      className={cn("rounded-2xl border p-3 sm:p-4 shadow-card transition-[border-color,box-shadow]", t.panel, dropHint && (isOver ? t.over : t.target))}
    >
      <button
        type="button"
        disabled={!collapsible}
        onClick={() => setCollapsed((c) => !c)}
        className="flex w-full items-center gap-2.5 text-left disabled:cursor-default"
      >
        <span className={cn("flex size-7 items-center justify-center rounded-lg", t.iconBox)}>
          <Icon className="size-4" />
        </span>
        <h3 className="text-sm font-semibold">{title}</h3>
        <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium tabular-nums", t.count)}>{tasks.length}</span>
        <AnimatePresence>
          {dropHint && (
            <motion.span
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: isOver ? 1 : 0.6, x: 0 }}
              exit={{ opacity: 0 }}
              className={cn("rounded-full px-2 py-0.5 text-xs font-medium", t.count)}
            >
              {isOver ? dropHint : "可放到这里"}
            </motion.span>
          )}
        </AnimatePresence>
        {collapsible && <ChevronDown className={cn("ml-auto size-4 text-muted transition", !open && "-rotate-90")} />}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ type: "spring", stiffness: 400, damping: 38 }}
            className="overflow-hidden"
          >
            <div className="pt-3.5">
              {tasks.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border py-5 text-center text-xs text-muted">{empty}</p>
              ) : (
                <motion.ul layout className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3 xl:grid-cols-4">
                  <AnimatePresence initial={false} mode="popLayout">
                    {tasks.map((x) => (
                      <motion.li
                        key={x.id}
                        layout
                        initial={{ opacity: 0, scale: 0.85 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.85 }}
                        transition={{ type: "spring", stiffness: 500, damping: 36 }}
                      >
                        <DraggableTile task={x} date={date} active={x.id === activeTaskId} hidden={drag?.from === "list" && drag.taskId === x.id} actions={actions} />
                      </motion.li>
                    ))}
                  </AnimatePresence>
                </motion.ul>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}

function DraggableTile({ task, date, active, hidden, actions }: { task: DayTask; date: string; active: boolean; hidden: boolean; actions: TileActions }) {
  const { setNodeRef, listeners, attributes } = useDraggable({ id: `task-${task.id}`, data: { taskId: task.id, from: "list" } });
  return (
    <div ref={setNodeRef} {...listeners} {...attributes} className={cn("h-full outline-none", hidden && "opacity-30")}>
      <TileView task={task} date={date} active={active} actions={actions} />
    </div>
  );
}

/** 任务方块 */
function TileView({ task, date, active, actions, overlay }: { task: DayTask; date: string; active: boolean; actions?: TileActions; overlay?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const done = task.status === "done";
  const carried = !done && task.plannedDate !== null && task.plannedDate < date;
  const onTimeline = task.plannedDate === date && task.scheduledStart !== null;

  return (
    <div
      className={cn(
        "group relative flex min-w-0 flex-col rounded-2xl border p-2.5 lg:aspect-[4/3] lg:min-h-28 lg:p-3 transition select-none",
        done ? "cursor-grab border-border/60 bg-surface-2/60 active:cursor-grabbing" : "cursor-grab border-border bg-surface hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-pop active:cursor-grabbing",
        active && "border-primary bg-primary/5 ring-2 ring-primary/30",
        overlay && "rotate-0 border-primary/50 shadow-pop",
      )}
    >
      <div className="flex items-start gap-2 max-lg:items-center">
        <button
          type="button"
          aria-label={done ? "标记为未完成" : "标记为完成"}
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onClick={() => actions?.toggle(task)}
          className={cn(
            "flex size-6 lg:mt-0.5 lg:size-5 shrink-0 items-center justify-center rounded-full border-2 transition",
            done ? "border-success bg-success text-white" : "border-border hover:border-primary hover:bg-primary/10",
          )}
        >
          <AnimatePresence>
            {done && (
              <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}>
                <Check className="size-3" strokeWidth={3} />
              </motion.span>
            )}
          </AnimatePresence>
        </button>
        <p className={cn("min-w-0 flex-1 text-sm leading-snug font-medium wrap-anywhere lg:line-clamp-3", done && "text-muted line-through")}>{task.title}</p>
        {!done && actions && (
          <button
            type="button"
            aria-label={task.title + "的操作"}
            aria-expanded={expanded}
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onClick={() => setExpanded(!expanded)}
            className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-2 text-muted aria-expanded:bg-primary/10 aria-expanded:text-primary lg:hidden">
            <Ellipsis size={18} />
          </button>
        )}
        {!done && !overlay && <GripVertical className="hidden size-4 shrink-0 text-muted/50 opacity-0 transition group-hover:opacity-100 lg:block" />}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 pl-8 text-[11px] lg:mt-auto lg:pt-2 lg:pl-0">
        {active && (
          <span className="flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 font-medium text-primary-foreground">
            <span className="size-1.5 animate-pulse rounded-full bg-white" />
            计时中
          </span>
        )}
        {onTimeline && (
          <span className="flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-primary tabular-nums">
            <Clock className="size-3" />
            {formatMinutes(task.scheduledStart!)}
          </span>
        )}
        {carried && <span className="rounded-full bg-accent/15 px-2 py-0.5 text-amber-700 dark:text-amber-300">顺延</span>}
        {task.spentMs >= 60_000 && <span className="text-muted">已用 {formatDuration(task.spentMs)}</span>}
        {!onTimeline && !done && !active && <span className="text-muted">{task.durationMin} 分</span>}
      </div>

      {/* 小屏上可直接选时间，不需要把任务拖到屏幕下方。 */}
      {expanded && actions && !done && (
        <form
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onSubmit={(e) => {
            e.preventDefault();
            const start = parseTime(String(new FormData(e.currentTarget).get("start")));
            if (start === null) return;
            actions.schedule(task, start);
            setExpanded(false);
          }}
          className="mt-2 flex flex-wrap items-center gap-2 border-t border-border pt-2 lg:hidden"
        >
          <input
            type="time"
            aria-label="开始时间"
            name="start"
            required
            max={formatMinutes(DAY_MINUTES - task.durationMin)}
            defaultValue={onTimeline ? formatMinutes(task.scheduledStart!) : ""}
            className="h-10 min-w-0 flex-1 rounded-xl bg-surface-2 px-2 text-base [color-scheme:light_dark]"
          />
          <button type="submit" className="rounded-xl bg-primary px-3 py-2.5 text-sm text-primary-foreground">
            {onTimeline ? "修改时间" : "安排时间"}
          </button>
          {onTimeline && <button type="button" className="text-sm text-muted" onClick={() => actions.schedule(task, null)}>取消安排</button>}
        </form>
      )}
      {/* 桌面悬停显示，小屏点更多操作展开。 */}
      {actions && !done && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          className={cn(
            "mt-2 justify-between lg:absolute lg:right-2 lg:bottom-2 lg:mt-0 lg:flex lg:gap-0.5 lg:rounded-xl lg:border lg:border-border lg:bg-surface/95 lg:p-0.5 lg:opacity-0 lg:shadow-sm lg:backdrop-blur lg:transition lg:group-hover:opacity-100 lg:focus-within:opacity-100",
            expanded ? "flex" : "hidden",
          )}
        >
          {active ? (
            <TileBtn title="停止计时" onClick={actions.stop} className="text-primary">
              <span className="block size-3 rounded-[3px] bg-current" />
            </TileBtn>
          ) : (
            <>
              <TileBtn title="开始计时" onClick={() => actions.start(task, "stopwatch")}>
                <Play className="size-3.5" />
              </TileBtn>
              <TileBtn title="番茄钟 25 分钟" onClick={() => actions.start(task, "pomodoro")}>
                <Timer className="size-3.5" />
              </TileBtn>
            </>
          )}
          <TileBtn title="移到明天" onClick={() => actions.tomorrow(task)}>
            <ArrowRight className="size-3.5" />
          </TileBtn>
          <TileBtn title="放回任务池" onClick={() => actions.toInbox(task)}>
            <Inbox className="size-3.5" />
          </TileBtn>
          <TileBtn title="删除" onClick={() => actions.remove(task)} className="hover:text-danger">
            <Trash2 className="size-3.5" />
          </TileBtn>
        </div>
      )}
    </div>
  );
}

function TileBtn({ title, onClick, className, children }: { title: string; onClick: () => void; className?: string; children: ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className={cn("flex size-10 lg:size-7 items-center justify-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-foreground", className)}
    >
      {children}
    </button>
  );
}
