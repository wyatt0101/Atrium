"use client";

import { DndContext, MouseSensor, TouchSensor, closestCenter, useDraggable, useDroppable, useSensor, useSensors } from "@dnd-kit/core";
import { motion } from "motion/react";
import { Check, Circle, Clock3, GripVertical, Pencil, Plus, Trash2, X, Zap } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useOptimistic, useState, useTransition, type ReactNode } from "react";
import { cn } from "@/core/ui";
import { DeleteAction } from "@/core/ui/delete-action";
import { DAY_MINUTES, formatMinutes, parseTime, today } from "../date";
import type { ScheduledTask } from "../schedule";
import type { QuickTask, TaskSlot } from "../schema";
import { DEFAULT_MINUTES, STEP } from "../slots";
import { TaskTitle, useTaskTitle } from "./task-title";
import { callApi } from "./api";

export type SlotAction = {
  action: "plan" | "auto" | "add" | "edit" | "remove" | "toggle" | "complete" | "reopen";
  taskId?: number;
  slotId?: number;
  quickId?: number;
  remark?: string;
  scheduledStart?: number;
  durationMin?: number;
};

type Controls = { change: (input: SlotAction) => Promise<boolean>; saving: boolean };
const primary = "min-h-10 rounded-xl bg-primary px-3 text-sm font-medium text-primary-foreground transition active:scale-95 disabled:opacity-50";
const icon = "grid size-9 shrink-0 place-items-center rounded-xl text-muted transition hover:bg-surface-2 hover:text-primary";
const field = "h-10 min-w-0 rounded-xl bg-surface-2 px-2 text-base outline-none focus:ring-2 focus:ring-primary/20 [color-scheme:light_dark]";

function QuickTaskForm({ task, onSave, onCancel }: { task?: QuickTask; onSave: () => void; onCancel?: () => void }) {
  const [busy, setBusy] = useState(false);
  const { title, input, picker, links } = useTaskTitle(busy, task);
  return (
    <form className="flex w-full flex-wrap items-center gap-1 sm:gap-2" onSubmit={async e => {
      e.preventDefault();
      if (!title.trim() || busy) return;
      const durationMin = Number(new FormData(e.currentTarget).get("durationMin"));
      setBusy(true);
      try {
        await callApi("/quick-tasks", "POST", { action: task ? "rename" : "create", id: task?.id, title: title.trim(), mentions: links, durationMin });
        onSave();
      } catch { /* 接口已提示 */ }
      finally { setBusy(false); }
    }}>
      <div className="flex min-w-0 flex-1 basis-full items-center gap-1 sm:basis-36">
        <input className={field + " flex-1"} maxLength={120} aria-label={task ? "编辑常用任务名称" : "常用任务名称"}
          autoFocus {...input}
          onKeyDown={e => {
            if (e.key === "Escape" && !busy && !e.nativeEvent.isComposing) {
              e.stopPropagation();
              if (picker.panel) picker.close();
              else onCancel?.();
            }
          }}/>
        {picker.button}
      </div>
      <label className="mr-auto flex items-center gap-1.5 text-xs text-muted">
        时长
        <input type="number" inputMode="numeric" name="durationMin" required readOnly={busy}
          min={DEFAULT_MINUTES} max={DAY_MINUTES} defaultValue={task?.durationMin ?? DEFAULT_MINUTES}
          className={field + " w-16 sm:w-20 text-center text-foreground tabular-nums"}/>
        分钟
      </label>
      <button className={primary} disabled={!title.trim() || busy}>{task ? "保存" : "创建"}</button>
      {onCancel && <button className={icon} type="button" disabled={busy} aria-label="取消编辑" onClick={onCancel}><X size={16}/></button>}
      {picker.panel && <div className="min-w-0 basis-full">{picker.panel}</div>}
    </form>
  );
}

type MoveQuick = (from: number, to: number) => void;

function QuickRow({ task, items, disabled, move, children }: {
  task: QuickTask; items: QuickTask[]; disabled: boolean; move: MoveQuick; children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging, transform } = useDraggable({ id: task.id, disabled });
  const { setNodeRef: target, isOver, active } = useDroppable({ id: task.id, disabled });
  const index = items.indexOf(task);
  const below = active && items.findIndex(q => q.id === active.id) < index;
  return <motion.div ref={target} layout="position" transition={{ duration: 0.18 }}
    className={cn("relative", isDragging && "z-10",
      isOver && !isDragging && "after:absolute after:inset-x-0 after:h-0.5 after:rounded-full after:bg-primary",
      below ? "after:-bottom-1" : "after:-top-1")}>
    <div ref={setNodeRef} style={transform ? { transform: `translateY(${transform.y}px)` } : undefined}
      className={cn("flex items-center gap-1 rounded-xl bg-surface text-sm", isDragging && "shadow-pop ring-1 ring-primary/40")}>
      {items.length > 1 && <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners}
        aria-label={"排序常用任务 " + task.title} title="长按拖动排序，也可使用上下方向键"
        className={icon + " -ml-2 cursor-grab select-none active:cursor-grabbing [-webkit-touch-callout:none]"}
        onContextMenu={e => e.preventDefault()}
        onKeyDown={e => {
          if (disabled || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
          e.preventDefault();
          const next = items[index + (e.key === "ArrowUp" ? -1 : 1)];
          if (next) move(task.id, next.id);
        }}>
        <GripVertical size={17}/>
      </button>}
      {children}
    </div>
  </motion.div>;
}

export function QuickBar({ isToday, shortcuts, tasks, change, saving }: Controls & { isToday: boolean; shortcuts: QuickTask[]; tasks: ScheduledTask[] }) {
  const router = useRouter();
  const [manage, setManage] = useState(false);
  const [editing, setEditing] = useState<number>();
  const [finished, setFinished] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const dragId = useId();
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
  );
  const [ordered, setOrdered] = useOptimistic(shortcuts);
  const active = ordered.filter(q => !q.finishedAt);
  const archived = ordered.filter(q => q.finishedAt);
  const items = finished ? archived : active;
  const locked = pending || saving || editing !== undefined;
  const move: MoveQuick = (id, targetId) => {
    if (locked || id === targetId) return;
    const from = items.findIndex(q => q.id === id);
    const to = items.findIndex(q => q.id === targetId);
    if (from < 0 || to < 0) return;
    const next = items.slice();
    next.splice(to, 0, ...next.splice(from, 1));
    setError("");
    startTransition(async () => {
      setOrdered(finished ? [...active, ...next] : [...next, ...archived]);
      try {
        await callApi("/quick-tasks", "POST", { action: "move", id, targetId, finished }, { inlineError: true });
      } catch (e) {
        setError(e instanceof Error ? e.message : "排序失败，请重试");
      } finally {
        router.refresh();
      }
    });
  };
  function setCompletion(q: QuickTask) {
    setError("");
    startTransition(async () => {
      try {
        await callApi("/quick-tasks", "POST", { action: q.finishedAt ? "resume" : "finish", id: q.id }, { inlineError: true });
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "操作失败，请重试");
      }
    });
  }
  const [annotating, setAnnotating] = useState<number>();
  return <section className="rounded-2xl border border-border/70 bg-surface p-3 shadow-card sm:px-4">
    <div className="flex items-center justify-between gap-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <Zap className="size-4 text-primary"/>常用任务
      </h3>
      <button type="button" className="flex items-center gap-1 rounded-lg bg-primary/8 px-2 py-1.5 text-xs font-medium text-primary"
        onClick={() => { setEditing(undefined); setAnnotating(undefined); setFinished(false); setError(""); setManage(!manage); }}>
        {!manage && <Plus size={14}/>}{manage ? "收起" : shortcuts.length ? "管理" : "新建"}
      </button>
    </div>
    {manage ? <div className="mt-3 space-y-2">
      <div className="flex gap-1 rounded-xl bg-surface-2 p-1 text-xs font-medium">
        {[false, true].map(value => <button key={String(value)} type="button" aria-pressed={finished === value}
          onClick={() => { setFinished(value); setEditing(undefined); setError(""); }}
          className={cn("min-h-9 flex-1 rounded-lg transition", finished === value ? "bg-surface text-primary shadow-sm" : "text-muted")}>
          {value ? "已完结" : "进行中"} · {value ? archived.length : active.length}
        </button>)}
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {finished && archived.length === 0 && <p className="py-4 text-center text-sm text-muted">还没有完结的常用任务</p>}
      {!finished && <QuickTaskForm onSave={() => {
        setEditing(undefined);
        setManage(false);
        router.refresh();
      }}/>}
      <DndContext id={dragId} sensors={sensors} collisionDetection={closestCenter}
        onDragEnd={({ active, over }) => { if (over) move(Number(active.id), Number(over.id)); }}>
      {items.map(q => editing === q.id ? (
        <QuickTaskForm key={q.id} task={q} onCancel={() => setEditing(undefined)} onSave={() => {
          setEditing(current => current === q.id ? undefined : current);
          router.refresh();
        }}/>
      ) : <QuickRow key={q.id} task={q} items={items} disabled={locked} move={move}>
        <div className="min-w-0 flex-1 py-1">
          <div className="wrap-anywhere"><TaskTitle task={q}/></div>
          <div className="mt-0.5 text-xs text-muted tabular-nums">累计完成 {q.completedCount} 次 · 每次 {q.durationMin} 分钟</div>
        </div>
        <button type="button" disabled={pending || saving} onClick={() => setCompletion(q)}
          aria-label={(finished ? "恢复常用任务 " : "完结常用任务 ") + q.title}
          className="flex min-h-9 shrink-0 items-center gap-1 rounded-lg bg-primary/8 px-2 text-xs font-medium text-primary transition active:scale-95 disabled:opacity-50">
          {!finished && <Check size={14}/>}{finished ? "恢复" : "完结"}
        </button>
        {!finished && <button type="button" className={icon} aria-label={"编辑常用任务 " + q.title}
          onClick={() => setEditing(q.id)}><Pencil size={15}/></button>}
        <DeleteAction className={icon} aria-label={"删除常用任务 " + q.title} subject={q.title} heading="删除常用任务？"
          description="已有的日任务和时间段会保留，但将失去关联和累计次数。" onDelete={async () => {
            await callApi("/quick-tasks", "POST", { action: "delete", id: q.id }, { inlineError: true });
            router.refresh();
          }}><Trash2 size={15}/></DeleteAction>
      </QuickRow>)}
      </DndContext>
    </div> : active.length > 0 && <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
      {active.map(q => {
        const instances = tasks.filter(t => t.quickId === q.id);
        const adding = annotating === q.id;
        const add = (remark?: string) => change({ action: isToday ? "auto" : "plan", quickId: q.id, remark });
        return <div key={q.id} className={cn("relative flex min-w-0 flex-col gap-2 rounded-xl bg-primary/6 p-3 transition",
          adding ? "col-span-full" : "hover:bg-primary/10", saving && "opacity-60")}>
          {!adding && <button type="button" disabled={saving} aria-label={(isToday ? "安排 " : "添加到待安排 ") + q.title}
            onClick={() => void add()} className="absolute inset-0 cursor-pointer rounded-xl focus-visible:ring-2 focus-visible:ring-primary"/>}
          <span className="flex w-full items-start justify-between gap-1 text-sm font-medium">
            <span className="line-clamp-2 min-w-0 wrap-anywhere"><TaskTitle task={q}/></span>
            {!adding && <Plus size={16} className="mt-0.5 shrink-0 text-primary"/>}
          </span>
          <div className="flex items-center gap-1 text-xs font-medium text-primary tabular-nums">
            <Clock3 size={13} aria-hidden="true"/>每次 {q.durationMin} 分钟
          </div>
          <div className="flex flex-wrap gap-x-2 gap-y-1 text-xs text-muted tabular-nums">
            <span>累计完成 {q.completedCount} 次</span>
            {instances.length > 0 && <span>{isToday ? "今日" : "当日"} {instances.length} 项</span>}
          </div>
          {adding ? <form className="flex min-w-0 items-center gap-1" onSubmit={async e => {
            e.preventDefault();
            const text = String(new FormData(e.currentTarget).get("remark") ?? "");
            if (await add(text)) setAnnotating(undefined);
          }}>
            <input autoFocus name="remark" maxLength={120} aria-label="本次备注" placeholder="新任务的备注"
              disabled={saving} className={field + " flex-1"} />
            <button className={primary} disabled={saving}>新建任务</button>
            <button type="button" aria-label="取消新建任务" disabled={saving} className={icon} onClick={() => setAnnotating(undefined)}><X size={16}/></button>
          </form> : <button type="button" disabled={saving} aria-label={"带备注新建任务 " + q.title}
            className="relative mt-auto flex min-h-9 items-center justify-center gap-1 rounded-lg bg-surface/80 px-1 text-xs font-medium text-primary transition hover:bg-surface active:scale-95"
            onClick={() => setAnnotating(q.id)}><Plus size={14} aria-hidden="true"/>带备注新建</button>}
        </div>;
      })}
    </div>}
  </section>;
}

export function SlotForm({ task, date, change, saving, defaultMinutes }: Controls & { task: ScheduledTask; date: string; defaultMinutes: number }) {
  const [edit, setEdit] = useState<TaskSlot>();
  const slots = task.plannedDate === date ? task.slots : [];
  return <div className="relative mt-2 space-y-2 border-t border-border pt-2 text-sm lg:hidden"
    onMouseDown={e => e.stopPropagation()} onTouchStart={e => e.stopPropagation()}>
    {slots.map((s,i) => <div key={s.id} className="flex items-center gap-1">
      <button type="button" disabled={saving} aria-label={`切换第${i+1}段完成状态`} aria-pressed={s.done}
        className="flex min-h-10 flex-1 items-center gap-2 tabular-nums aria-pressed:text-success"
        onClick={() => void change({action:"toggle", taskId:task.id, slotId:s.id})}>
        {s.done ? <Check size={16}/> : <Circle size={15}/>}
        {formatMinutes(s.scheduledStart)} – {s.scheduledStart + s.durationMin === DAY_MINUTES ? "24:00" : formatMinutes(s.scheduledStart + s.durationMin)}
      </button>
      <button type="button" className={icon} onClick={() => setEdit(s)} aria-label={`修改第${i+1}段`}><Pencil size={15}/></button>
      <button type="button" className={icon} disabled={saving} aria-label={`移除第${i+1}段`} onClick={() => {
        if (edit?.id === s.id) setEdit(undefined);
        void change({action:"remove", taskId:task.id, slotId:s.id});
      }}><X size={16}/></button>
    </div>)}
    {!edit && date === today() && <button type="button" disabled={saving}
      className="min-h-10 w-full rounded-xl bg-primary/10 text-sm font-medium text-primary"
      onClick={() => void change({ action: "auto", taskId: task.id })}>＋ 自动安排下一段</button>}
    <form key={edit?.id ?? "new"} className="flex flex-wrap items-end gap-2" onSubmit={e => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      const start = parseTime(String(data.get("start")));
      if (start === null) return;
      void change({action: edit ? "edit" : "add", taskId: task.id, slotId:edit?.id, scheduledStart:start, durationMin:Number(data.get("minutes"))});
      setEdit(undefined);
    }}>
      <label className="grid min-w-0 flex-1 gap-1 text-xs text-muted">开始时间
        <input type="time" className={field + " w-full text-foreground"} required name="start" max="23:45"
          defaultValue={edit ? formatMinutes(edit.scheduledStart) : ""}/>
      </label>
      <label className="grid w-16 gap-1 text-xs text-muted">分钟
        <input type="number" className={field + " w-full text-foreground"} min={STEP} max={DAY_MINUTES} name="minutes"
          required defaultValue={edit?.durationMin ?? defaultMinutes}/>
      </label>
      <button type="submit" disabled={saving} className={primary}>{edit ? "保存" : slots.length ? "追加" : "安排"}</button>
      {edit && <button type="button" className={icon} onClick={() => setEdit(undefined)}>取消</button>}
    </form>
  </div>;
}
