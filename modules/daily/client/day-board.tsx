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
import { ArrowRight, Check, CircleAlert, Undo2, ChevronDown, CircleCheck, Clock, Ellipsis, GripVertical, Inbox, ListTodo, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useFinance } from "@/core/finance/client";
import type { DailyExpenses } from "@/core/finance/model";
import { cn } from "@/core/ui";
import { DeleteAction } from "@/core/ui/delete-action";
import { addDays, DAY_MINUTES, formatDateLabel, formatDuration, formatMinutes, today } from "../date";
import type { MemoEntry } from "../data";
import type { QuickTask, TaskSlot } from "../schema";
import type { ScheduledTask as Task } from "../schedule";
import { snap, DEFAULT_MINUTES, progress, slotDrop } from "../slots";
import { QuickBar, SlotForm, type SlotAction } from "./task-slots";
import { AddRemarkButton, EditTaskButton, TaskEditor } from "./task-editor";
import { callApi } from "./api";
import { goBackToCalendar } from "./back-to-calendar";
import { TaskTitle } from "./task-title";
import { AddTaskForm } from "./tasks";
import { PX_PER_MIN, Timeline, TIMELINE_ID } from "./timeline";

type Tone = "todo" | "scheduled" | "done";
const groupId = (tone: Tone) => `group-${tone}`;

type DragState = { slotId?: number; taskId: number; from: "list" | "timeline"; grabOffset: number } | null;

export function DayBoard({
  date,
  tasks: serverTasks,
  shortcuts,
  memos,
}: {
  date: string;
  shortcuts: QuickTask[];
  tasks: Task[];
  memos: MemoEntry[];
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
    useSensor(MouseSensor, { activationConstraint: { distance: 3 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  );

  function update(id: number, patch: Partial<Task>) {
    setTasks(list => list.map(t => {
      if (t.id !== id) return t;
      const slots = patch.scheduledStart === null ? [] : patch.status
        ? t.slots.map(s => ({ ...s, done: patch.status === "done" })) : t.slots;
      return { ...t, ...patch, slots };
    }));
    callApi(`/tasks/${id}`, "PATCH", patch).then(
      () => router.refresh(),
      () => { setTasks(serverTasks); router.refresh(); },
    );
  }

  const [notice, setNotice] = useState<{ text: string; slot?: TaskSlot; created?: { id: number; quickId: number; title: string; split?: { date: string; slotId?: number } } }>();
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(undefined), notice.created ? 8000 : 5500);
    return () => clearTimeout(timer);
  }, [notice]);

  async function change(input: SlotAction) {
    if (saving) return false;
    setSaving(true);
    setNotice(undefined);
    try {
      const { taskId, slot, reused } = await callApi<{ taskId: number; slot?: TaskSlot; reused: boolean }>("/slots", "POST", { ...input, date }, { inlineError: true });
      const template = shortcuts.find(q => q.id === input.quickId);
      const created = template && {
        id: taskId, quickId: template.id, title: template.title,
        split: reused ? {date, slotId:slot?.id} : undefined,
      };
      if (input.action === "plan") {
        setNotice({ text: reused ? "当天已有此任务" : "已添加到待安排", created });
      } else if (input.action === "auto" && slot) {
        const end = slot.scheduledStart + slot.durationMin;
        setNotice({ text: `${reused ? "已追加" : "已安排"} ${formatMinutes(slot.scheduledStart)} – ${end === DAY_MINUTES ? "24:00" : formatMinutes(end)}`, slot, created });
        innerRef.current?.parentElement?.scrollTo({ top: Math.max(0, slot.scheduledStart * PX_PER_MIN - 80), behavior: "smooth" });
      }
      return true;
    } catch (e) {
      setNotice({ text: e instanceof Error ? e.message : "安排失败，请重试" });
      setTasks(serverTasks);
      return false;
    } finally {
      setSaving(false);
      router.refresh();
    }
  }

  // 完成顺延过来的任务时，把它归到这一天
  const markDone = (t: Task) =>
    update(t.id, { status: "done", ...(t.plannedDate !== null && t.plannedDate < date ? { plannedDate: date } : {}) });

  const act = (fn: () => Promise<unknown>) => fn().then(() => router.refresh(), () => router.refresh());
  const defaultMinutes = (task: Task) => shortcuts.find(q => q.id === task.quickId)?.durationMin ?? DEFAULT_MINUTES;
  const actions: TileActions = {
    defaultMinutes,
    change,
    saving,
    toggle: (t) => (t.status === "done" ? update(t.id, { status: "todo" }) : markDone(t)),
    tomorrow: (t) => {
      setTasks((list) => list.filter((x) => x.id !== t.id));
      act(() => callApi(`/tasks/${t.id}`, "PATCH", { plannedDate: addDays(date > today() ? date : today(), 1) }));
    },
    toInbox: (t) => {
      setTasks((list) => list.filter((x) => x.id !== t.id));
      act(() => callApi(`/tasks/${t.id}`, "PATCH", { plannedDate: null }));
    },
    remove: async (t) => {
      await callApi(`/tasks/${t.id}`, "DELETE");
      setTasks((list) => list.filter((x) => x.id !== t.id));
      router.refresh();
    },
  };

  // ── 拖动 ──
  function trackPointer(e: PointerEvent | TouchEvent) {
    pointerY.current = "touches" in e ? (e.touches[0]?.clientY ?? pointerY.current) : e.clientY;
  }

  function onDragStart(e: DragStartEvent) {
    const data = e.active.data.current as Omit<NonNullable<DragState>, "grabOffset">;
    const ev = e.activatorEvent as PointerEvent | TouchEvent;
    pointerY.current = "touches" in ev ? ev.touches[0].clientY : ev.clientY;
    // 从时刻表拖：保持手指在块上的相对位置；从列表拖：块的上沿放在指针上方一点
    const source = tasks.find(t => t.id === data.taskId);
    const block = ev.target instanceof Element ? ev.target.closest("[data-slot]") : null;
    const grabOffset = data.from === "timeline"
      ? pointerY.current - (block?.getBoundingClientRect().top ?? e.active.rect.current.initial?.top ?? pointerY.current)
      : (source ? defaultMinutes(source) : DEFAULT_MINUTES) * PX_PER_MIN / 2;
    setDrag({ ...data, grabOffset });
    window.addEventListener("pointermove", trackPointer);
    window.addEventListener("touchmove", trackPointer);
  }

  function slotFor(taskId: number) {
    const inner = innerRef.current;
    const task = tasks.find((t) => t.id === taskId);
    if (!inner || !task || !drag) return null;
    const raw = (pointerY.current - drag.grabOffset - inner.getBoundingClientRect().top) / PX_PER_MIN;
    const duration = task.slots.find(s => s.id === drag.slotId)?.durationMin ?? defaultMinutes(task);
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
    if (drag?.slotId != null) {
      const slot = t.slots.find(s => s.id === drag.slotId);
      return slot ? slotDrop(groupId(tone), slot.done)?.hint ?? null : null;
    }
    if (tone === "todo" && t.slots.length > 1 && t.plannedDate === date) return "松开：移除全部时间段";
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
        if (slot) void change({ action: drag.slotId ? "edit" : "add", taskId: task.id, slotId: drag.slotId,
          scheduledStart: slot.start, durationMin: slot.duration });
      } else if (drag.slotId != null) {
        const slot = task.slots.find(s => s.id === drag.slotId);
        const drop = slot && slotDrop(over, slot.done);
        if (drop) void change({ action: drop.action, taskId: task.id, slotId: drag.slotId });
      } else if (over === groupId("done") && dropRule("done", task)) {
        markDone(task);
      } else if (over === groupId("todo") && dropRule("todo", task)) {
        update(task.id, { scheduledStart: null, ...(task.status === "done" ? { status: "todo" as const } : {}) });
      } else if (over === groupId("scheduled") && dropRule("scheduled", task)) {
        update(task.id, { status: "todo" });
      }
    }
    endDrag();
  }

  // Esc：回到这一天所在月份的日历（正在输入或拖动时不触发）
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape" || drag || e.defaultPrevented || document.querySelector(".pswp")) return;
      const t = e.target as HTMLElement;
      if (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) return;
      goBackToCalendar(router, date);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drag, date, router]);

  // ── 分组 ──
  const onTimeline = tasks.filter(t => t.plannedDate === date).flatMap(t => t.slots.map((s, i) => ({
    ...s, title: t.title, remark: t.remark, mentions: t.mentions, position: i + 1, count: t.slots.length,
  })));
  const scheduledIds = new Set(onTimeline.map(s => s.taskId));
  function modify(slotId: number, action: "remove" | "toggle" | "edit", durationMin?: number) {
    const slot = onTimeline.find(s => s.id === slotId);
    if (slot) void change({ action, taskId: slot.taskId, slotId, scheduledStart: slot.scheduledStart, durationMin });
  }
  const todo = tasks.filter((t) => t.status === "todo");
  const unscheduled = todo.filter((t) => !scheduledIds.has(t.id));
  const scheduled = todo.filter((t) => scheduledIds.has(t.id)).sort((a, b) => a.scheduledStart! - b.scheduledStart!);
  const done = tasks.filter((t) => t.status === "done");
  const dragging = drag ? tasks.find((t) => t.id === drag.taskId) : undefined;
  const plannedMin = onTimeline.reduce((a, t) => a + t.durationMin, 0);

  return (
    <TaskEditor>
    <DndContext id={dndId} sensors={sensors} collisionDetection={pointerWithin} onDragStart={onDragStart} onDragMove={onDragMove} onDragEnd={onDragEnd} onDragCancel={endDrag}>
      <div className="grid gap-4 sm:gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 sm:space-y-6 lg:col-span-2">
          <div className="grid grid-cols-2 gap-2 sm:gap-3">
            <Stat label="完成" value={`${done.length}/${tasks.length}`} progress={tasks.length ? done.length / tasks.length : 0} />
            <Stat label="已排时间" value={formatDuration(plannedMin * 60_000)} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex w-full items-center gap-2 lg:w-auto">
              <AddTaskForm plannedDate={date} hotkey="n" placeholder={isToday ? "今天要做什么？回车添加" : `给 ${formatDateLabel(date)} 加个任务`} />
              <button
                type="button"
                aria-label="跳到时刻表"
                title="时刻表"
                onClick={() => innerRef.current?.parentElement?.scrollIntoView({ block: "start" })}
                className="ml-auto grid size-10 shrink-0 place-items-center rounded-full bg-surface text-primary shadow-card lg:hidden">
                <Clock className="size-5" />
              </button>
            </div>
            <span className="hidden text-xs text-muted lg:block">{isToday ? "点击任务自动安排，拖入时刻表手动安排" : "拖入时刻表安排时间，再拖一次追加一段 →"}</span>
          </div>

          <QuickBar isToday={isToday} shortcuts={shortcuts} change={change} saving={saving}/>
          {notice && <div role="status" className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-50 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-col gap-2 rounded-2xl border border-border bg-surface p-2.5 text-sm text-foreground shadow-pop sm:bottom-6 sm:flex-row sm:items-center sm:gap-4">
            <div className="flex min-w-0 items-center gap-2.5 pr-2">
              {notice.created || notice.slot
                ? <span className="grid size-8 shrink-0 place-items-center rounded-full bg-success/12 text-success"><Check size={17} strokeWidth={2.5}/></span>
                : <CircleAlert size={18} className="ml-1 shrink-0 text-danger"/>}
              <span className="font-medium tabular-nums wrap-anywhere">{notice.text}</span>
            </div>
            {(notice.created || notice.slot) && <div className="flex shrink-0 items-center gap-1.5">
              {notice.created && <AddRemarkButton task={notice.created} dismiss={() => setNotice(undefined)} />}
              {notice.slot && <button type="button" className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl px-2.5 text-xs font-medium whitespace-nowrap text-muted transition hover:bg-surface-2 hover:text-foreground active:scale-95" onClick={() => void change({
                action: "remove", taskId: notice.slot!.taskId, slotId: notice.slot!.id,
              })}><Undo2 size={14}/>撤销此段</button>}
            </div>}
          </div>}
          <div className="space-y-4">
            <Group tone="todo" title="待安排" tasks={unscheduled} empty="没有待安排的任务，点上面的「添加任务」" dropHint={dropRule("todo", dragging)} {...{ date, drag, actions }} />
            <Group tone="scheduled" title="已安排" tasks={scheduled} empty={isToday ? "点击任务或拖入时刻表即可安排" : "把任务拖进时刻表，它就会出现在这里"} dropHint={dropRule("scheduled", dragging)} {...{ date, drag, actions }} />
            <Group tone="done" title="已完成" tasks={done} empty="把任务拖到这里，或点任务左上角的圆圈" collapsible dropHint={dropRule("done", dragging)} {...{ date, drag, actions }} />
          </div>
        </div>

        <div className="lg:sticky lg:top-6 lg:self-start">
          <Timeline
            tasks={onTimeline}
            memos={memos}
            finance={finance}
            isToday={isToday}
            draggingSlotId={drag?.slotId ?? null}
            preview={preview}
            innerRef={innerRef}
            onResize={(id, durationMin) => setTasks(list => list.map(t => ({
              ...t, slots: t.slots.map(s => s.id === id ? { ...s, durationMin } : s),
            })))}
            onAdjust={(slot, scheduledStart, durationMin) => change({
              action: "edit", taskId: slot.taskId, slotId: slot.id, scheduledStart, durationMin,
            })}
            onResizeEnd={(id, durationMin) => modify(id, "edit", durationMin)}
            onUnschedule={id => modify(id, "remove")}
            onToggle={id => modify(id, "toggle")}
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
                <p className="opacity-80">{preview ? `${formatMinutes(preview.start)} – ${formatMinutes(preview.start + preview.duration)}` : "拖到目标分组"}</p>
              </div>
            ) : (
              <TileView task={dragging} date={date} minutes={defaultMinutes(dragging)} overlay />
            )}
          </motion.div>
        )}
      </DragOverlay>
    </DndContext>
    </TaskEditor>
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

type TileActions = {
  defaultMinutes: (task: Task) => number;
  change: (input: SlotAction) => Promise<boolean>;
  saving: boolean;
  toggle: (t: Task) => void;
  tomorrow: (t: Task) => void;
  toInbox: (t: Task) => void;
  remove: (t: Task) => Promise<void>;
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
  drag,
  actions,
}: {
  tone: Tone;
  /** 正在拖的任务能放进这个分组时，松手后会发生什么；null 表示不能放 */
  dropHint: string | null;
  title: string;
  tasks: Task[];
  empty: string;
  collapsible?: boolean;
  date: string;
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
      className={cn("task-panel rounded-2xl border p-3 sm:p-4 shadow-card transition-[border-color,box-shadow]", t.panel, dropHint && (isOver ? t.over : t.target))}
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
                        <DraggableTile task={x} date={date} hidden={drag?.from === "list" && drag.taskId === x.id} actions={actions} />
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

function DraggableTile({ task, date, hidden, actions }: { task: Task; date: string; hidden: boolean; actions: TileActions }) {
  const { setNodeRef, listeners, attributes } = useDraggable({ id: `task-${task.id}`, data: { taskId: task.id, from: "list" } });
  return (
    <div ref={setNodeRef} {...listeners} {...attributes} className={cn("h-full outline-none", hidden && "opacity-30")}>
      <TileView task={task} date={date} minutes={actions.defaultMinutes(task)} actions={actions} />
    </div>
  );
}

/** 任务方块 */
function TileView({ task, date, actions, overlay, minutes }: { task: Task; minutes: number; date: string; actions?: TileActions; overlay?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const done = task.status === "done";
  const { count, total } = progress(task.slots);
  const onTimeline = task.plannedDate === date && task.scheduledStart !== null;

  return (
    <div
      className={cn(
        "group relative flex min-w-0 flex-col rounded-2xl border p-2.5 lg:aspect-[4/3] lg:min-h-28 lg:p-3 transition select-none",
        done ? "cursor-grab border-border/60 bg-surface-2/60 active:cursor-grabbing" : "cursor-grab border-border bg-surface hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-pop active:cursor-grabbing",
        overlay && "rotate-0 border-primary/50 shadow-pop",
      )}
    >
      {actions && !done && date === today() && (
        <button
          type="button"
          aria-label={`自动安排下一段：${task.title}`}
          disabled={actions.saving}
          onClick={() => void actions.change({ action: "auto", taskId: task.id })}
          className="absolute inset-0 cursor-pointer rounded-[inherit] focus-visible:ring-2 focus-visible:ring-primary active:cursor-grabbing"
        />
      )}
      <div className="flex items-start gap-2 max-lg:items-center">
        <button
          type="button"
          aria-label={done ? "标记为未完成" : "标记为完成"}
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onClick={() => actions?.toggle(task)}
          className={cn(
            "relative flex size-6 lg:mt-0.5 lg:size-5 shrink-0 items-center justify-center rounded-full border-2 transition",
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
        <p className={cn("min-w-0 flex-1 text-sm leading-snug font-medium wrap-anywhere lg:line-clamp-3", done && "text-muted line-through")}><TaskTitle task={task} /></p>
        {done && actions && <EditTaskButton task={task} className="size-9 lg:size-7" />}
        {actions && (
          <button
            type="button"
            aria-label={task.title + "的操作"}
            aria-expanded={expanded}
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onClick={() => setExpanded(!expanded)}
            className="relative grid size-9 shrink-0 place-items-center rounded-xl bg-surface-2 text-muted aria-expanded:bg-primary/10 aria-expanded:text-primary lg:hidden">
            <Ellipsis size={18} />
          </button>
        )}
        {!done && !overlay && <GripVertical className="hidden size-4 shrink-0 text-muted/50 opacity-0 transition group-hover:opacity-100 lg:block" />}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 pl-8 text-[11px] lg:mt-auto lg:pt-2 lg:pl-0">
        {onTimeline && (
          <span className="flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-primary tabular-nums">
            <Clock className="size-3" />
            {task.slots.length > 1 ? `${count}/${task.slots.length} 段 · ${total} 分` : formatMinutes(task.scheduledStart!)}
          </span>
        )}
        {!onTimeline && !done && <span className="text-muted">{minutes} 分</span>}
      </div>

      {expanded && actions && (
        <SlotForm task={task} date={date} defaultMinutes={minutes} change={actions.change} saving={actions.saving} />
      )}
      {/* 桌面悬停显示，小屏点更多操作展开。 */}
      {actions && !done && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          className={cn(
            "relative mt-2 justify-between lg:absolute lg:right-2 lg:bottom-2 lg:mt-0 lg:flex lg:gap-0.5 lg:rounded-xl lg:border lg:border-border lg:bg-surface/95 lg:p-0.5 lg:opacity-0 lg:shadow-sm lg:backdrop-blur lg:transition lg:group-hover:opacity-100 lg:focus-within:opacity-100",
            expanded ? "flex" : "hidden",
          )}
        >
          <EditTaskButton task={task} className="size-10 lg:size-7" />
          <TileBtn title="移到明天" onClick={() => actions.tomorrow(task)}>
            <ArrowRight className="size-3.5" />
          </TileBtn>
          <TileBtn title="放回任务池" onClick={() => actions.toInbox(task)}>
            <Inbox className="size-3.5" />
          </TileBtn>
          <DeleteAction
            title="删除"
            aria-label="删除"
            heading="删除任务？"
            subject={task.remark ? task.title + " · " + task.remark : task.title}
            description={onTimeline ? "时刻表中的安排也会移除，删除后无法恢复。" : undefined}
            onDelete={() => actions.remove(task)}
            className={cn(tileButton, "hover:text-danger")}
          >
            <Trash2 className="size-3.5" />
          </DeleteAction>
        </div>
      )}
    </div>
  );
}

const tileButton = "flex size-10 lg:size-7 items-center justify-center rounded-lg text-muted transition hover:bg-surface-2";
function TileBtn({ title, onClick, children }: { title: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className={cn(tileButton, "hover:text-foreground")}
    >
      {children}
    </button>
  );
}
