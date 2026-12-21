"use client";
// 右侧时刻表：0:00 → 24:00，1 分钟 = 1 像素。任务块可拖动换时间、拖底边改时长。
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { Check, X } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { Visibility } from "@/core/finance/editor";
import type { DailyExpenses } from "@/core/finance/model";
import { ExpenseMarkers } from "./expenses";
import { cn } from "@/core/ui";
import { DAY_MINUTES, formatMinutes } from "../date";
import type { MemoEntry } from "../data";
import type { DayTask } from "./day-board";
import { MemoMarkers } from "./memo-marker";

export const PX_PER_MIN = 1;
export const SNAP_MIN = 15;
export const snap = (min: number) => Math.round(min / SNAP_MIN) * SNAP_MIN;
export const TIMELINE_ID = "timeline";

type Props = {
  finance?: DailyExpenses;
  tasks: DayTask[]; // 已排进时刻表的任务
  memos: MemoEntry[]; // 这天的随手记，在时间轴上显示成小圆点
  isToday: boolean;
  activeTaskId: number | null;
  draggingTaskId: number | null;
  preview: { start: number; duration: number } | null;
  innerRef: RefObject<HTMLDivElement | null>;
  onResize: (id: number, duration: number) => void;
  onResizeEnd: (id: number, duration: number) => void;
  onUnschedule: (id: number) => void;
};

/** 重叠的任务块并排显示：计算每个块在第几列、一共几列 */
function layoutLanes(tasks: DayTask[]) {
  const sorted = [...tasks].sort((a, b) => a.scheduledStart! - b.scheduledStart! || b.durationMin - a.durationMin);
  const result = new Map<number, { lane: number; lanes: number }>();
  let cluster: DayTask[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -1;
  const flush = () => {
    for (const t of cluster) result.get(t.id)!.lanes = laneEnds.length;
    cluster = [];
    laneEnds = [];
  };
  for (const t of sorted) {
    const start = t.scheduledStart!;
    const end = start + t.durationMin;
    if (start >= clusterEnd) flush();
    let lane = laneEnds.findIndex((e) => e <= start);
    if (lane === -1) lane = laneEnds.push(end) - 1;
    else laneEnds[lane] = end;
    result.set(t.id, { lane, lanes: 0 });
    cluster.push(t);
    clusterEnd = Math.max(clusterEnd, end);
  }
  flush();
  return result;
}

export function Timeline(props: Props) {
  const { tasks, memos, isToday, preview, innerRef } = props;
  const { setNodeRef, isOver } = useDroppable({ id: TIMELINE_ID });
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [nowMin, setNowMin] = useState<number | null>(null);

  // 当前时间红线（只在今天显示），每 30 秒更新
  useEffect(() => {
    if (!isToday) return;
    const tick = () => {
      const d = new Date();
      setNowMin(d.getHours() * 60 + d.getMinutes());
    };
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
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

  const lanes = layoutLanes(tasks);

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
        <span className="text-xs text-muted">
          {memos.length > 0 ? (
            <>
              <span className="mr-1 inline-block size-1.5 -translate-y-px rounded-full bg-gradient-to-br from-primary to-[color-mix(in_oklab,var(--primary),#ec4899_55%)] align-middle" />
              {memos.length} 条 Moments
            </>
          ) : (
            <><span className="lg:hidden">点任务的 ··· 安排时间</span><span className="hidden lg:inline">把任务拖到这里安排时间</span></>
          )}
        </span>
      </div>
      <div ref={innerRef} className="relative" style={{ height: DAY_MINUTES * PX_PER_MIN }}>
        {/* 小时刻度 */}
        {Array.from({ length: 24 }, (_, h) => (
          <div key={h} className="absolute inset-x-0 flex" style={{ top: h * 60 * PX_PER_MIN }}>
            <span className="w-12 -translate-y-2 pr-2 text-right text-[11px] text-muted tabular-nums">{h === 0 ? "" : `${h}:00`}</span>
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
          {tasks.map((t) => {
            const l = lanes.get(t.id) ?? { lane: 0, lanes: 1 };
            return <Block key={t.id} task={t} lane={l.lane} lanes={l.lanes} {...props} />;
          })}

          {/* 拖动时的落点预览 */}
          {preview && (
            <motion.div
              layout
              transition={{ type: "spring", stiffness: 600, damping: 40 }}
              className="pointer-events-none absolute inset-x-0 z-10 rounded-xl border-2 border-dashed border-primary bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary"
              style={{ top: preview.start * PX_PER_MIN, height: preview.duration * PX_PER_MIN }}
            >
              {formatMinutes(preview.start)} – {formatMinutes(preview.start + preview.duration)}
            </motion.div>
          )}
        </div>

        {props.finance && <ExpenseMarkers finance={props.finance} pxPerMin={PX_PER_MIN} />}
        <MemoMarkers memos={memos} pxPerMin={PX_PER_MIN} scrollRef={scrollRef} />

        {/* 现在 */}
        {nowMin !== null && (
          <div className="pointer-events-none absolute right-0 left-12 z-10 flex items-center" style={{ top: nowMin * PX_PER_MIN }}>
            <span className="-ml-1 size-2.5 rounded-full bg-danger shadow-[0_0_0_4px] shadow-danger/20" />
            <div className="h-0.5 flex-1 bg-danger/80" />
          </div>
        )}
      </div>
    </div>
  );
}

function Block({
  task,
  lane,
  lanes,
  activeTaskId,
  draggingTaskId,
  onResize,
  onResizeEnd,
  onUnschedule,
}: Props & { task: DayTask; lane: number; lanes: number }) {
  const { setNodeRef, listeners, attributes } = useDraggable({ id: `block-${task.id}`, data: { taskId: task.id, from: "timeline" } });
  const [resizing, setResizing] = useState(false);
  const start = task.scheduledStart!;
  const height = Math.max(task.durationMin * PX_PER_MIN, 22);
  const compact = height < 44;
  const done = task.status === "done";
  const active = task.id === activeTaskId;

  function startResize(e: ReactPointerEvent) {
    e.stopPropagation();
    e.preventDefault();
    const startY = e.clientY;
    const startDur = task.durationMin;
    let dur = startDur;
    setResizing(true);
    const move = (ev: PointerEvent) => {
      dur = Math.min(Math.max(snap(startDur + (ev.clientY - startY) / PX_PER_MIN), SNAP_MIN), DAY_MINUTES - start);
      onResize(task.id, dur);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setResizing(false);
      if (dur !== startDur) onResizeEnd(task.id, dur);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  return (
    <motion.div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: draggingTaskId === task.id ? 0.25 : 1, scale: 1, top: start * PX_PER_MIN, height }}
      transition={resizing ? { duration: 0 } : { type: "spring", stiffness: 500, damping: 38 }}
      style={{ left: `calc(${(lane / lanes) * 100}% + ${lane ? 2 : 0}px)`, width: `calc(${100 / lanes}% - ${lanes > 1 ? 2 : 0}px)` }}
      className={cn(
        "group absolute z-[5] cursor-grab touch-none overflow-hidden rounded-xl border-l-[3px] px-2.5 pointer-coarse:pr-6 text-xs shadow-sm select-none active:cursor-grabbing",
        done
          ? "border-success bg-success/10 text-muted"
          : active
            ? "border-primary bg-primary text-primary-foreground shadow-md shadow-primary/30"
            : "border-primary bg-primary/12 text-foreground hover:bg-primary/18",
        compact ? "flex items-center gap-2" : "py-1.5",
      )}
    >
      <p className={cn("truncate font-medium", done && "line-through")}>
        {done && <Check className="mr-1 inline size-3" />}
        {task.title}
      </p>
      <p className={cn("truncate opacity-70 tabular-nums", compact && "shrink-0")}>
        {formatMinutes(start)} – {formatMinutes(start + task.durationMin)}
      </p>
      <button
        type="button"
        title="移出时刻表"
        aria-label="移出时刻表"
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onClick={() => onUnschedule(task.id)}
        className="absolute top-1 right-1 rounded-md p-0.5 pointer-fine:opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100 hover:bg-black/10"
      >
        <X className="size-3.5" />
      </button>
      {/* 拖底边改时长 */}
      <div
        onPointerDown={startResize}
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        className="absolute inset-x-0 bottom-0 flex h-2 cursor-ns-resize justify-center opacity-0 transition group-hover:opacity-100"
      >
        <span className="mt-0.5 h-1 w-6 rounded-full bg-current opacity-40" />
      </div>
    </motion.div>
  );
}
