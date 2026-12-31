"use client";
// 右侧时刻表：0:00 → 24:00，1 分钟 = 1 像素。任务块可拖动换时间、拖底边改时长。
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { ArrowUpDown, Check, SlidersHorizontal, X } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { Visibility } from "@/core/finance/editor";
import type { DailyExpenses } from "@/core/finance/model";
import { ExpenseMarkers } from "./expenses";
import { interval, TimeAdjuster } from "./time-adjuster";
import { TaskTitle } from "./task-title";
import { cn } from "@/core/ui";
import { arrangeSlots } from "../week-layout";
import { DAY_MINUTES } from "../date";
import type { MemoEntry } from "../data";
import type { TaskSlot } from "../schema";
import type { LinkedTitle } from "./task-title";
import { snap, STEP } from "../slots";

type Task = TaskSlot & LinkedTitle & { position: number; count: number };
import { MemoMarkers } from "./memo-marker";

export const PX_PER_MIN = 1;
export const TIMELINE_ID = "timeline";

type Props = {
  finance?: DailyExpenses;
  tasks: Task[]; // 已排进时刻表的任务
  memos: MemoEntry[]; // 这天的随手记，在时间轴上显示成小圆点
  isToday: boolean;
  draggingSlotId: number | null;
  preview: { start: number; duration: number } | null;
  innerRef: RefObject<HTMLDivElement | null>;
  onAdjust: (slot: TaskSlot, start: number, duration: number) => Promise<boolean>;
  onResize: (id: number, duration: number) => void;
  onResizeEnd: (id: number, duration: number) => void;
  onUnschedule: (id: number) => void;
  onToggle: (id: number) => void;
};

export function Timeline(props: Props) {
  const { tasks, memos, isToday, preview, innerRef } = props;
  const { setNodeRef, isOver } = useDroppable({ id: TIMELINE_ID });
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [adjusting, adjust] = useState<number | null>();
  const [nowMin, setNowMin] = useState<number | null>(null);

  // 当前时间红线（只在今天显示），在整分钟更新，回到页面时校准
  useEffect(() => {
    if (!isToday) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      clearTimeout(timer);
      const d = new Date();
      setNowMin(d.getHours() * 60 + d.getMinutes());
      timer = setTimeout(tick, 60000 - d.getTime() % 60000);
    };
    timer = setTimeout(tick, 0);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [isToday]);

  // 打开时滚到合适的位置：今天滚到“现在”附近，其他日子滚到早上 7 点
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const d = new Date();
    const target = isToday ? d.getHours() * 60 + d.getMinutes() - 90 : 7 * 60;
    el.scrollTo({ top: Math.max(0, target * PX_PER_MIN), behavior: "instant" as ScrollBehavior });
  }, [isToday]);

  const layout = arrangeSlots(tasks);

  return (
    <div
      ref={(el) => {
        setNodeRef(el);
        scrollRef.current = el;
      }}
      className={cn(
        "thin-scroll relative h-[70dvh] overflow-y-auto rounded-2xl border bg-surface shadow-card transition-colors lg:h-[calc(100vh-7rem)]",
        isOver ? "border-primary/60 ring-4 ring-primary/10" : "border-border/70",
      )}
    >
      <div className="sticky top-0 z-20 flex items-center justify-between border-b border-border/70 bg-surface/85 px-4 py-2.5 backdrop-blur">
        <span className="flex items-center gap-1 text-sm font-medium">
          时刻表
          {!!props.finance?.items.length && <Visibility hidden={props.finance.hidden} />}
        </span>
        {tasks.length > 0 && <button type="button" onClick={() => adjust(tasks.length === 1 ? tasks[0].id : null)}
          className="ml-auto -my-1 flex min-h-10 items-center gap-1 rounded-xl bg-primary/10 px-3 text-xs font-medium text-primary">
          <SlidersHorizontal size={15}/>调整时间
        </button>}
        <span className={cn("text-xs text-muted", tasks.length > 0 && "hidden lg:ml-3 lg:block")}>
          {memos.length > 0 ? (
            <>
              <span className="mr-1 inline-block size-1.5 -translate-y-px rounded-full bg-gradient-to-br from-primary to-[color-mix(in_oklab,var(--primary),#ec4899_55%)] align-middle" />
              {memos.length} 条 Moments
            </>
          ) : (
            <><span className="lg:hidden">点任务的 ··· 安排时间</span><span className="hidden lg:inline pointer-coarse:lg:hidden">拖动任务移动 · 拖底边调整时长</span><span className="hidden pointer-coarse:lg:inline">长按移动 · 拖右侧箭头调整时长</span></>
          )}
        </span>
      </div>
      {adjusting !== undefined && <TimeAdjuster slots={tasks} initial={adjusting} save={props.onAdjust} close={() => adjust(undefined)}/>}
      <div ref={innerRef} className="relative" style={{ height: DAY_MINUTES * PX_PER_MIN }}>
        <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-12 w-1.5 opacity-50"
          style={{ background: `repeating-linear-gradient(to bottom, var(--border) 0 1px, transparent 1px ${STEP * PX_PER_MIN}px)` }} />
        {/* 小时刻度 */}
        {Array.from({ length: 24 }, (_, h) => (
          <div key={h} className="absolute inset-x-0 flex" style={{ top: h * 60 * PX_PER_MIN }}>
            <span className="w-12 -translate-y-1/2 pr-2 text-right text-[11px] text-muted tabular-nums">{h === 0 ? "" : `${h}:00`}</span>
            <div className="flex-1 border-t border-border/60" />
          </div>
        ))}
        {/* 半点虚线 */}
        {Array.from({ length: 24 }, (_, h) => (
          <div
            key={`half-${h}`}
            className="absolute right-0 left-12 border-t border-dashed border-border/40"
            style={{ top: (h * 60 + 30) * PX_PER_MIN }}
          />
        ))}

        <div className={cn("absolute inset-y-0 left-14", props.finance?.items.length ? "right-[72px]" : "right-2")}>
          {layout.map(({ task, lane, columns }) => (
            <Block adjust={adjust} key={task.id} task={task} lane={lane} lanes={columns} {...props} />
          ))}

          {/* 拖动时的落点预览 */}
          {preview && (
            <motion.div
              layout
              transition={{ type: "spring", stiffness: 600, damping: 40 }}
              className="pointer-events-none absolute inset-x-0 z-10 rounded-md border border-dashed border-primary bg-primary/10 text-xs font-medium text-primary"
              style={{ top: preview.start * PX_PER_MIN, height: preview.duration * PX_PER_MIN }}
            >
              <span className={cn("absolute left-0 whitespace-nowrap rounded-md bg-primary px-2 py-1 text-primary-foreground tabular-nums",
                preview.start < 30 ? "top-full" : "bottom-full")}>
                {interval(preview.start, preview.duration)}
              </span>
            </motion.div>
          )}
        </div>

        {props.finance && <ExpenseMarkers finance={props.finance} pxPerMin={PX_PER_MIN} />}
        <MemoMarkers memos={memos} pxPerMin={PX_PER_MIN} />

        {/* 现在 */}
        {isToday && nowMin !== null && (
          <div className="pointer-events-none absolute right-0 left-12 z-10 flex h-0 items-center" style={{ top: nowMin * PX_PER_MIN }}>
            <span className="-ml-1 size-2.5 rounded-full bg-danger shadow-[0_0_0_4px] shadow-danger/20" />
            <div className="h-0.5 flex-1 bg-danger/80" />
          </div>
        )}
      </div>
    </div>
  );
}

function Block({
  adjust,
  task,
  lane,
  lanes,
  draggingSlotId,
  onResize,
  onResizeEnd,
  onUnschedule,
  onToggle,
}: Props & { adjust: (id: number) => void; task: Task; lane: number; lanes: number }) {
  const { setNodeRef, listeners, attributes } = useDraggable({ id: `block-${task.id}`, data: { taskId: task.taskId, slotId: task.id, from: "timeline" } });
  const [resizing, setResizing] = useState(false);
  const start = task.scheduledStart!;
  const height = task.durationMin * PX_PER_MIN;
  const compact = height < 44;
  const tiny = height < 15;
  const done = task.done;

  function startResize(e: ReactPointerEvent) {
    e.stopPropagation();
    e.preventDefault();
    const startY = e.clientY;
    const startDur = task.durationMin;
    let dur = startDur;
    setResizing(true);
    const move = (ev: PointerEvent) => {
      dur = Math.min(Math.max(startDur + snap((ev.clientY - startY) / PX_PER_MIN), STEP), DAY_MINUTES - start);
      onResize(task.id, dur);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      setResizing(false);
      if (dur !== startDur) onResizeEnd(task.id, dur);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }

  return (
    <motion.div
      ref={setNodeRef}
      data-slot={task.id}
      title={`${task.title}${task.remark ? " · " + task.remark : ""} · ${interval(start, task.durationMin)}`}
      {...listeners}
      {...attributes}
      onClick={e => {
        if (!(e.target as Element).closest("button, a, [data-resize]")) adjust(task.id);
      }}
      onKeyDown={e => {
        if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          adjust(task.id);
        }
      }}
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: draggingSlotId === task.id ? 0.25 : 1, scale: 1, top: start * PX_PER_MIN, height }}
      transition={resizing ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 38 }}
      style={{ left: `calc(${(lane / lanes) * 100}% + ${lane ? 2 : 0}px)`, width: `calc(${100 / lanes}% - ${lanes > 1 ? 2 : 0}px)` }}
      className={cn(
        "group absolute cursor-grab touch-none text-xs select-none active:cursor-grabbing",
        resizing ? "z-20" : "z-[5] hover:z-[8] focus-within:z-[8]",
      )}
    >
      {resizing && (
        <span className={cn("pointer-events-none absolute right-0 rounded-md bg-primary px-2 py-1 text-primary-foreground tabular-nums whitespace-nowrap",
          start + task.durationMin > DAY_MINUTES - 30 ? "bottom-full" : "top-full")}>
          {interval(start, task.durationMin)} · {task.durationMin} 分钟
        </span>
      )}
      <div className={cn(
        "absolute inset-x-0 bottom-0 h-full overflow-hidden rounded-xl border-l-[3px] pl-7 pr-6 shadow-sm pointer-coarse:pr-16",
        tiny && "group-hover:min-h-6 group-focus-within:min-h-6 group-hover:bg-surface! group-focus-within:bg-surface!",
        done
          ? "border-success bg-success/10 text-muted"
          : "border-primary bg-primary/12 text-foreground hover:bg-primary/18",
        compact ? "flex items-center gap-2 rounded-md leading-none" : "py-1.5",
      )}>
        <div className={cn("contents", tiny && "invisible group-hover:visible group-focus-within:visible")}>
          <p className={cn("truncate font-medium", !!task.mentions?.length && "flex items-center", done && "line-through")}>
            {task.count > 1 && <span className="mr-1 text-[10px] opacity-70">{task.position}/{task.count}</span>}
            <TaskTitle task={task} />
          </p>
          <p className={cn("truncate opacity-70 tabular-nums", compact && (lanes > 1 ? "hidden" : "shrink-0 text-[10px]"))}>
            {interval(start, task.durationMin)}
          </p>
          <button type="button" aria-label={`${done ? "取消完成" : "完成"}${task.title}第${task.position}段`}
            aria-pressed={done} onMouseDown={e => e.stopPropagation()} onTouchStart={e => e.stopPropagation()}
            onClick={() => onToggle(task.id)}
            className="absolute top-0 left-0 z-10 grid h-full max-h-6 w-6 place-items-center">
            <span className={cn("grid place-items-center rounded-full border", height < 20 ? "size-3" : "size-4", done ? "bg-success text-white border-success" : "border-primary/70")}>
              {done && <Check size={12}/>}
            </span>
          </button>
          <button
            type="button"
            title="移出时刻表"
            aria-label="移出时刻表"
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onClick={() => onUnschedule(task.id)}
            className="absolute top-0 right-0 pointer-coarse:right-10 z-10 grid h-full max-h-6 w-6 place-items-center rounded-md pointer-fine:opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100 hover:bg-black/10"
          >
            <X className="size-3.5" />
          </button>
        </div>
      </div>
      {/* 拖底边改时长 */}
      <div
        data-resize
        onPointerDown={startResize}
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        className={cn("absolute inset-x-5 bottom-0 flex cursor-ns-resize justify-center opacity-0 transition group-hover:opacity-100",
          "pointer-coarse:inset-x-auto pointer-coarse:right-0 pointer-coarse:h-full pointer-coarse:max-h-11 pointer-coarse:w-10 pointer-coarse:items-center pointer-coarse:opacity-100",
          tiny ? "h-0.5" : compact ? "h-1" : "h-2")}
      >
        <span className="mt-0.5 h-1 w-6 rounded-full bg-current opacity-40 pointer-coarse:hidden" />
        {!tiny && <ArrowUpDown size={16} className="hidden text-primary pointer-coarse:block" />}
      </div>
    </motion.div>
  );
}
