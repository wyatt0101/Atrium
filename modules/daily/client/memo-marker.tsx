"use client";
// 时刻表上的随手记标记：在刻度栏和任务区的交界线上，按记录时间放一个小圆点。
// 悬停预览内容，点击固定弹出卡（可编辑内容 / 时间、删除）。相距很近的几条合并成一个带数字的点。
import { Pencil, Trash2, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/core/ui";
import { formatMinutes } from "../date";
import type { MemoEntry } from "../data";
import { callApi } from "./api";
import { MEMO_SAVED_EVENT } from "./memo-dock";
import { MEMO_GRADIENT, MemoEditor } from "./memo-editor";

/** 两条记录相隔不到这么多分钟（像素）就合并成一个点，避免圆点叠在一起 */
const MERGE_MIN = 14;
/** 圆点的水平位置：刻度栏（w-12 = 48px）的右边缘 */
const AXIS_X = 48;

type Cluster = { key: number; minute: number; memos: MemoEntry[] };

function clusterMemos(memos: MemoEntry[]): Cluster[] {
  const sorted = [...memos].sort((a, b) => a.minute - b.minute || a.id - b.id);
  const out: Cluster[] = [];
  for (const m of sorted) {
    const last = out.at(-1);
    if (last && m.minute - last.memos.at(-1)!.minute < MERGE_MIN) last.memos.push(m);
    else out.push({ key: m.id, minute: m.minute, memos: [m] });
  }
  return out;
}

export function MemoMarkers({
  memos,
  pxPerMin,
  scrollRef,
}: {
  memos: MemoEntry[];
  pxPerMin: number;
  scrollRef: RefObject<HTMLDivElement | null>;
}) {
  const clusters = clusterMemos(memos);
  const [hover, setHover] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const [flashId, setFlashId] = useState<number | null>(null);
  const anchors = useRef(new Map<number, HTMLButtonElement>());

  // 刚记下一条：把时刻表滚到它（不在可视范围时），并让它闪一下
  useEffect(() => {
    function onSaved(e: Event) {
      const { id, minute } = (e as CustomEvent<{ id: number; minute: number }>).detail;
      setFlashId(id);
      setTimeout(() => setFlashId((x) => (x === id ? null : x)), 2400);
      const el = scrollRef.current;
      if (!el) return;
      const y = minute * pxPerMin;
      if (y < el.scrollTop + 60 || y > el.scrollTop + el.clientHeight - 60) {
        el.scrollTo({ top: Math.max(0, y - el.clientHeight / 2), behavior: "smooth" });
      }
    }
    window.addEventListener(MEMO_SAVED_EVENT, onSaved);
    return () => window.removeEventListener(MEMO_SAVED_EVENT, onSaved);
  }, [pxPerMin, scrollRef]);

  const openKey = pinned ?? hover;
  const openCluster = clusters.find((c) => c.key === openKey || c.memos.some((m) => m.id === openKey));
  // 记录被删光了：收起弹出卡
  if (pinned !== null && !clusters.some((c) => c.key === pinned)) {
    const moved = clusters.find((c) => c.memos.some((m) => m.id === pinned));
    setPinned(moved ? moved.key : null);
  }

  return (
    <>
      <div className="pointer-events-none absolute inset-0 z-[15]">
        <AnimatePresence initial={false}>
          {clusters.map((c) => {
            const active = c.key === openKey;
            const flashing = c.memos.some((m) => m.id === flashId);
            const many = c.memos.length > 1;
            return (
              <div key={c.key} className="absolute inset-x-0" style={{ top: c.minute * pxPerMin }}>
                {/* 指向任务区的细线：平时是一小段，激活时横贯整个时刻表 */}
                <motion.div
                  className="absolute h-px origin-left bg-gradient-to-r from-primary/60 to-transparent"
                  style={{ left: AXIS_X, right: 8 }}
                  initial={false}
                  animate={{ scaleX: active || flashing ? 1 : 0.12, opacity: active || flashing ? 1 : 0.7 }}
                  transition={{ type: "spring", stiffness: 300, damping: 30 }}
                />
                <motion.button
                  ref={(el) => {
                    if (el) anchors.current.set(c.key, el);
                    else anchors.current.delete(c.key);
                  }}
                  type="button"
                  aria-label={`${formatMinutes(c.minute)} 的 Moment`}
                  initial={{ scale: 0 }}
                  animate={{ scale: active ? 1.35 : 1 }}
                  exit={{ scale: 0 }}
                  whileHover={{ scale: 1.35 }}
                  transition={{ type: "spring", stiffness: 500, damping: 22 }}
                  onMouseEnter={() => setHover(c.key)}
                  onMouseLeave={() => setHover((h) => (h === c.key ? null : h))}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => setPinned((p) => (p === c.key ? null : c.key))}
                  className={cn(
                    "pointer-events-auto absolute flex pointer-coarse:after:absolute pointer-coarse:after:size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-white shadow-sm shadow-primary/40 ring-2 ring-surface",
                    MEMO_GRADIENT,
                    many ? "h-4 min-w-4 px-1 text-[9px] leading-none font-semibold" : "size-2.5",
                  )}
                  style={{ left: AXIS_X }}
                >
                  {many && c.memos.length}
                  {flashing && (
                    <motion.span
                      className="absolute inset-0 rounded-full bg-primary"
                      initial={{ scale: 1, opacity: 0.6 }}
                      animate={{ scale: 3.2, opacity: 0 }}
                      transition={{ duration: 1.1, repeat: 1, ease: "easeOut" }}
                    />
                  )}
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
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({ visibility: "hidden" });
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState({ content: "", minute: 0 });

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
        setStyle({ left: Math.min(Math.max(8, r.left - w / 2), vw - w - 8), top: Math.max(8, Math.min(r.bottom + 10, vh - h - 8)) });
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

  // 固定状态下：Esc 先退出编辑，再关闭；点外面关闭（编辑中不关）
  useEffect(() => {
    if (!pinned) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault(); // 不触发“Esc 返回日历”
      if (editing !== null) setEditing(null);
      else onClose();
    }
    function onDown(e: PointerEvent) {
      if (editing !== null) return;
      const t = e.target as Node;
      if (ref.current?.contains(t) || anchors.current.get(cluster.key)?.contains(t)) return;
      onClose();
    }
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [pinned, editing, anchors, cluster.key, onClose]);

  async function save(id: number, d: { content: string; minute: number }) {
    await callApi(`/memos/${id}`, "PATCH", d);
    setEditing(null);
    router.refresh();
  }

  async function remove(id: number) {
    if (!confirm("确定删除这条 Moment 吗？")) return;
    await callApi(`/memos/${id}`, "DELETE").catch(() => null);
    if (cluster.memos.length <= 1) onClose();
    router.refresh();
  }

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
          <li key={m.id} className="group px-4 py-3">
            {editing === m.id ? (
              <MemoEditor
                autoFocus
                content={draft.content}
                onContentChange={(content) => setDraft((d) => ({ ...d, content }))}
                minute={draft.minute}
                onMinuteChange={(minute) => setDraft((d) => ({ ...d, minute }))}
                onSubmit={(d) => save(m.id, d)}
                onCancel={() => setEditing(null)}
                submitLabel="保存"
                rows={4}
              />
            ) : (
              <>
                <div className="mb-1 flex h-5 items-center gap-1 pr-5 text-xs text-muted">
                  <span className="font-medium text-primary tabular-nums">{formatMinutes(m.minute)}</span>
                  {pinned && (
                    <span className="ml-auto flex gap-0.5 pointer-fine:opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                      <button
                        type="button"
                        title="编辑"
                        aria-label="编辑"
                        onClick={() => {
                          setDraft({ content: m.content, minute: m.minute });
                          setEditing(m.id);
                        }}
                        className="rounded p-1 pointer-coarse:p-2 hover:bg-surface-2 hover:text-foreground"
                      >
                        <Pencil className="size-3.5" />
                      </button>
                      <button type="button" title="删除" aria-label="删除" onClick={() => remove(m.id)} className="rounded p-1 pointer-coarse:p-2 hover:bg-surface-2 hover:text-danger">
                        <Trash2 className="size-3.5" />
                      </button>
                    </span>
                  )}
                </div>
                <p className={cn("text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap", !pinned && "line-clamp-3")}>{m.content}</p>
              </>
            )}
          </li>
        ))}
      </ul>
      {!pinned && <p className="border-t border-border/70 px-4 py-1.5 text-[11px] text-muted">点击查看全部、编辑</p>}
    </motion.div>,
    document.body,
  );
}
