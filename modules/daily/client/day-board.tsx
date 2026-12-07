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
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { ArrowRight, Check, Clock, GripVertical, Inbox, Play, Timer, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { cn } from "@/core/ui";
import { addDays, DAY_MINUTES, formatDateLabel, formatDuration, formatMinutes, today } from "../date";
import type { Task } from "../schema";
import { callApi } from "./api";
import { AddTaskForm } from "./tasks";
import { PX_PER_MIN, snap, Timeline, TIMELINE_ID } from "./timeline";

export type DayTask = Task & { spentMs: number };

const LIST_ID = "task-list";

type DragState = { taskId: number; from: "list" | "timeline"; grabOffset: number } | null;

export function DayBoard({
  date,
  tasks: serverTasks,
  activeTaskId,
  children,
}: {
  date: string;
  tasks: DayTask[];
  activeTaskId: number | null;
  /** 左栏下方的其他内容（随手记、复盘） */
  children?: ReactNode;
}) {
  const router = useRouter();
  const isToday = date === today();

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

  const act = (fn: () => Promise<unknown>) => fn().then(() => router.refresh(), () => router.refresh());
  const actions: TileActions = {
    toggle: (t) => update(t.id, { status: t.status === "done" ? "todo" : "done" }),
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

  function onDragEnd(e: DragEndEvent) {
    if (drag) {
      if (e.over?.id === TIMELINE_ID) {
        const slot = slotFor(drag.taskId);
        if (slot) update(drag.taskId, { plannedDate: date, scheduledStart: slot.start });
      } else if (e.over?.id === LIST_ID && drag.from === "timeline") {
        update(drag.taskId, { scheduledStart: null });
      }
    }
    endDrag();
  }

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
    <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={onDragStart} onDragMove={onDragMove} onDragEnd={onDragEnd} onDragCancel={endDrag}>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <div className="grid grid-cols-3 gap-3">
            <Stat label="完成" value={`${done.length}/${tasks.length}`} progress={tasks.length ? done.length / tasks.length : 0} />
            <Stat label="已排时间" value={formatDuration(plannedMin * 60_000)} />
            <Stat label="专注" value={formatDuration(focusMs)} />
          </div>

          <TaskZone isDraggingBlock={drag?.from === "timeline"}>
            <AddTaskForm plannedDate={date} placeholder={isToday ? "今天要做什么？回车添加" : `给 ${formatDateLabel(date)} 加个任务`} />
            <Group title="待安排" hint={unscheduled.length ? "拖到右边的时刻表" : undefined} tasks={unscheduled} empty="没有待安排的任务" {...{ date, activeTaskId, drag, actions }} />
            {scheduled.length > 0 && <Group title="已安排" tasks={scheduled} {...{ date, activeTaskId, drag, actions }} />}
            {done.length > 0 && <Group title="已完成" tasks={done} {...{ date, activeTaskId, drag, actions }} />}
          </TaskZone>

          {children}
        </div>

        <div className="lg:sticky lg:top-6 lg:self-start">
          <Timeline
            tasks={onTimeline}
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
    <div className="rounded-2xl border border-border/70 bg-surface px-4 py-3 shadow-card">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-0.5 text-xl font-semibold tabular-nums">{value}</p>
      {progress !== undefined && (
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-border/80">
          <motion.div className="h-full rounded-full bg-primary" initial={false} animate={{ width: `${progress * 100}%` }} />
        </div>
      )}
    </div>
  );
}

/** 左侧任务区：也是一个放置区，把时刻表里的块拖回来就取消安排 */
function TaskZone({ isDraggingBlock, children }: { isDraggingBlock: boolean; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: LIST_ID });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "relative space-y-5 rounded-2xl border bg-surface p-5 shadow-card transition",
        isDraggingBlock && isOver ? "border-primary/60 ring-4 ring-primary/10" : "border-border/70",
      )}
    >
      {children}
      <AnimatePresence>
        {isDraggingBlock && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-2xl bg-surface/80 text-sm font-medium text-primary backdrop-blur-[2px]"
          >
            拖到这里，移出时刻表
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

type TileActions = {
  toggle: (t: DayTask) => void;
  start: (t: DayTask, mode: "stopwatch" | "pomodoro") => void;
  stop: () => void;
  tomorrow: (t: DayTask) => void;
  toInbox: (t: DayTask) => void;
  remove: (t: DayTask) => void;
};

function Group({
  title,
  hint,
  tasks,
  empty,
  date,
  activeTaskId,
  drag,
  actions,
}: {
  title: string;
  hint?: string;
  tasks: DayTask[];
  empty?: string;
  date: string;
  activeTaskId: number | null;
  drag: DragState;
  actions: TileActions;
}) {
  return (
    <section>
      <div className="mb-2.5 flex items-baseline gap-2">
        <h3 className="text-sm font-medium">{title}</h3>
        <span className="text-xs text-muted tabular-nums">{tasks.length}</span>
        {hint && <span className="ml-auto text-xs text-muted">{hint}</span>}
      </div>
      {tasks.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border py-6 text-center text-sm text-muted">{empty}</p>
      ) : (
        <motion.ul layout className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          <AnimatePresence initial={false} mode="popLayout">
            {tasks.map((t) => (
              <motion.li
                key={t.id}
                layout
                initial={{ opacity: 0, scale: 0.85 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.85 }}
                transition={{ type: "spring", stiffness: 500, damping: 36 }}
              >
                <DraggableTile task={t} date={date} active={t.id === activeTaskId} hidden={drag?.from === "list" && drag.taskId === t.id} actions={actions} />
              </motion.li>
            ))}
          </AnimatePresence>
        </motion.ul>
      )}
    </section>
  );
}

function DraggableTile({ task, date, active, hidden, actions }: { task: DayTask; date: string; active: boolean; hidden: boolean; actions: TileActions }) {
  const done = task.status === "done";
  const { setNodeRef, listeners, attributes } = useDraggable({ id: `task-${task.id}`, data: { taskId: task.id, from: "list" }, disabled: done });
  return (
    <div ref={setNodeRef} {...listeners} {...attributes} className={cn("h-full outline-none", hidden && "opacity-30")}>
      <TileView task={task} date={date} active={active} actions={actions} />
    </div>
  );
}

/** 任务方块 */
function TileView({ task, date, active, actions, overlay }: { task: DayTask; date: string; active: boolean; actions?: TileActions; overlay?: boolean }) {
  const done = task.status === "done";
  const carried = !done && task.plannedDate !== null && task.plannedDate < date;
  const onTimeline = task.plannedDate === date && task.scheduledStart !== null;

  return (
    <div
      className={cn(
        "group relative flex aspect-[4/3] min-h-28 flex-col rounded-2xl border p-3 transition select-none",
        done ? "border-border/60 bg-surface-2/60" : "cursor-grab border-border bg-surface hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-pop active:cursor-grabbing",
        active && "border-primary bg-primary/5 ring-2 ring-primary/30",
        overlay && "rotate-0 border-primary/50 shadow-pop",
      )}
    >
      <div className="flex items-start gap-2">
        <button
          type="button"
          aria-label={done ? "标记为未完成" : "标记为完成"}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => actions?.toggle(task)}
          className={cn(
            "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition",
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
        <p className={cn("line-clamp-3 flex-1 text-sm leading-snug font-medium break-words", done && "text-muted line-through")}>{task.title}</p>
        {!done && !overlay && <GripVertical className="size-4 shrink-0 text-muted/50 opacity-0 transition group-hover:opacity-100" />}
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-2 text-[11px]">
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

      {/* 悬停时出现的操作 */}
      {actions && !done && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute right-2 bottom-2 flex gap-0.5 rounded-xl border border-border bg-surface/95 p-0.5 opacity-0 shadow-sm backdrop-blur transition group-hover:opacity-100 focus-within:opacity-100"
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
      className={cn("flex size-7 items-center justify-center rounded-lg text-muted transition hover:bg-surface-2 hover:text-foreground", className)}
    >
      {children}
    </button>
  );
}
