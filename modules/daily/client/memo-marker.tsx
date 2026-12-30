"use client";
// 时刻表上的随手记标记：在刻度栏和任务区的交界线上，按记录时间放一个小圆点。
// 悬停预览内容，点击固定弹出卡查看全文。相距很近的几条合并成一个带数字的点。
import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/core/ui";
import { formatMinutes } from "../date";
import type { MemoEntry } from "../data";
import { MemoMarkdown } from "./memo-markdown";
import { MemoBadges } from "./memo-badges";
import { MemoGallery } from "./memo-gallery";
import { MEMO_GRADIENT } from "./memo-editor";

/** 两条记录相隔不到这么多分钟（像素）就合并成一个点，避免圆点叠在一起 */
const MERGE_MIN = 14;
/** 圆点的水平位置：刻度栏（w-12 = 48px）的右边缘 */
const AXIS_X = 48;

type Cluster = { key: number; minute: number; memos: MemoEntry[] };

function clusterMemos(memos: MemoEntry[], week: boolean, pxPerMin: number): Cluster[] {
  const sorted = [...memos].sort((a, b) => a.minute - b.minute || a.id - b.id);
  const out: Cluster[] = [];
  for (const m of sorted) {
    const last = out.at(-1);
    if (last && (week ? (m.minute - last.minute) * pxPerMin < 24 : m.minute - last.memos.at(-1)!.minute < MERGE_MIN)) last.memos.push(m);
    else out.push({ key: m.id, minute: m.minute, memos: [m] });
  }
  if (week) for (const group of out) group.memos.reverse();
  return out;
}

export function MemoMarkers({ memos, pxPerMin, weekStart }: {
  memos: MemoEntry[];
  pxPerMin: number;
  /** 周视图从可见的第一个整点开始，每列沿左侧显示标记。 */
  weekStart?: number;
}) {
  const week = weekStart !== undefined;
  const axis = week ? 10 : AXIS_X;
  const clusters = clusterMemos(memos, week, pxPerMin);
  const [hover, setHover] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const anchors = useRef(new Map<number, HTMLButtonElement>());

  const openKey = pinned ?? hover;
  const openCluster = clusters.find((c) => c.key === openKey || c.memos.some((m) => m.id === openKey));
  // 记录被删光了：收起弹出卡
  if (pinned !== null && !clusters.some((c) => c.key === pinned)) {
    const moved = clusters.find((c) => c.memos.some((m) => m.id === pinned));
    setPinned(moved ? moved.key : null);
  }

  return (
    <>
      <div className={cn("pointer-events-none absolute inset-0", week ? "z-[5]" : "z-[15]")}>
        <AnimatePresence initial={false}>
          {clusters.map((c) => {
            const active = c.key === openKey;
            const many = c.memos.length > 1;
            return (
              <div key={c.key} className="absolute inset-x-0" style={{ top: (c.minute - (weekStart ?? 0)) * pxPerMin }}>
                {/* 指向任务区的细线：平时是一小段，激活时横贯整个时刻表 */}
                <motion.div
                  className="absolute h-px origin-left bg-gradient-to-r from-primary/60 to-transparent"
                  style={{ left: axis, right: 8 }}
                  initial={false}
                  animate={{ scaleX: active ? 1 : 0.12, opacity: active ? 1 : 0.7 }}
                  transition={{ type: "spring", stiffness: 300, damping: 30 }}
                />
                <motion.button
                  ref={(el) => {
                    if (el) anchors.current.set(c.key, el);
                    else anchors.current.delete(c.key);
                  }}
                  type="button"
                  aria-label={week ? `${c.memos[0].date} ${formatMinutes(c.minute)} · ${c.memos.length} 条 Moments` : `${formatMinutes(c.minute)} 的 Moment`}
                  initial={{ scale: 0 }}
                  animate={{ scale: active ? 1.35 : 1 }}
                  exit={{ scale: 0 }}
                  whileHover={{ scale: 1.35 }}
                  transition={{ type: "spring", stiffness: 500, damping: 22 }}
                  onPointerEnter={(e) => { if (e.pointerType === "mouse") setHover(c.key); }}
                  onPointerLeave={() => setHover((h) => (h === c.key ? null : h))}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => setPinned((p) => (p === c.key ? null : c.key))}
                  className={cn(
                    "pointer-events-auto absolute flex pointer-coarse:after:absolute pointer-coarse:after:size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-white shadow-sm shadow-primary/40 ring-2 ring-surface",
                    MEMO_GRADIENT,
                    many ? "h-4 min-w-4 px-1 text-[9px] leading-none font-semibold" : "size-2.5",
                  )}
                  style={{ left: axis }}
                >
                  {many && c.memos.length}
                </motion.button>
              </div>
            );
          })}
        </AnimatePresence>
      </div>

      {openCluster && (
        <MemoPopover
          key={openCluster.key}
          cluster={openCluster}
          anchors={anchors}
          pinned={pinned === openCluster.key}
          onClose={() => {
            setPinned(null);
            setHover(null);
          }}
        />
      )}
    </>
  );
}

/** 弹出卡：用 portal 挂到 body 上（时刻表会裁剪溢出的内容），位置跟着圆点走 */
function MemoPopover({
  cluster,
  anchors,
  pinned,
  onClose,
}: {
  cluster: Cluster;
  /** 每个圆点的 DOM 元素（按 cluster.key），只在事件和副作用里读取 */
  anchors: RefObject<Map<number, HTMLButtonElement>>;
  pinned: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({ visibility: "hidden" });

  // 计算位置：优先放在圆点左边；左边放不下（窄屏）就放在下面。时刻表滚动、窗口变化时重新计算
  useLayoutEffect(() => {
    function place() {
      const el = ref.current;
      const anchor = anchors.current.get(cluster.key);
      if (!anchor || !el) return;
      const r = anchor.getBoundingClientRect();
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (r.left - w - 16 >= 8) {
        setStyle({ left: r.left - w - 14, top: Math.min(Math.max(8, r.top - 18), vh - h - 8) });
      } else {
        setStyle({
          left: Math.min(Math.max(8, r.left - w / 2), vw - w - 8),
          top: Math.max(8, Math.min(r.bottom + 10, vh - h - 8)),
        });
      }
    }
    place();
    const ro = new ResizeObserver(place);
    if (ref.current) ro.observe(ref.current);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [anchors, cluster.key]);

  // 固定状态下：按 Esc 或点外面关闭
  useEffect(() => {
    if (!pinned) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape" || document.querySelector(".pswp, [data-work-preview]")) return;
      e.preventDefault(); // 不触发“Esc 返回日历”
      onClose();
    }
    function onDown(e: PointerEvent) {
      const t = e.target as Node;
      if (
        document.querySelector(".pswp") ||
        (t instanceof Element && t.closest("[data-work-preview]")) ||
        ref.current?.contains(t) ||
        anchors.current.get(cluster.key)?.contains(t)
      )
        return;
      onClose();
    }
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [pinned, anchors, cluster.key, onClose]);

  return createPortal(
    <motion.div
      ref={ref}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.14 }}
      style={style}
      className={cn(
        "fixed z-50 w-80 max-w-[calc(100vw-1rem)] overflow-hidden rounded-2xl border border-border/70 bg-surface/95 shadow-pop backdrop-blur",
        !pinned && "pointer-events-none",
      )}
    >
      <div className={cn("h-1", MEMO_GRADIENT)} />
      {pinned && (
        <button
          type="button"
          aria-label="关闭"
          onClick={onClose}
          className="absolute top-2.5 right-2 rounded-md p-1 text-muted transition hover:bg-surface-2 hover:text-foreground"
        >
          <X className="size-3.5" />
        </button>
      )}
      <ul className="thin-scroll max-h-[60dvh] divide-y divide-border/70 overflow-y-auto">
        {cluster.memos.map((m) => (
          <li key={m.id} className="px-4 py-3">
            <div className="mb-1.5 flex flex-wrap items-center gap-1.5 pr-5">
              <time className="text-xs font-medium text-primary tabular-nums">{formatMinutes(m.minute)}</time>
              <MemoBadges memo={m} />
            </div>
            {m.title && <strong className="mb-1 block wrap-anywhere">{m.title}</strong>}
            {m.content && (
              <MemoMarkdown content={m.content} mentions={m.mentions} passive={!pinned}
                className={cn("text-sm leading-relaxed", !pinned && "max-h-24 overflow-hidden")} />
            )}
            {pinned ? (
              <MemoGallery images={m.images} compact />
            ) : (
              m.images.length > 0 && <p className="mt-1 text-xs text-muted">{m.images.length} 张图片</p>
            )}
          </li>
        ))}
      </ul>
      {!pinned && <p className="border-t border-border/70 px-4 py-1.5 text-[11px] text-muted">点击查看全文</p>}
    </motion.div>,
    document.body,
  );
}
