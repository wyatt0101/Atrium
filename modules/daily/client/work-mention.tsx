import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, LoaderCircle, X } from "lucide-react";
import type { Mention } from "@/core/data/mentions";
import { kinds, labels, progressLabel, url, type Item } from "@/modules/library/model";
import { Poster, request } from "@/modules/library/ui";
import { RatingLine } from "@/modules/library/rating";

export function WorkMention({ mention }: { mention: Mention }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [mode, setMode] = useState<"preview" | "pinned" | null>(null);
  const open = !!mode;
  const pinned = mode === "pinned";

  function close() {
    window.clearTimeout(timer.current);
    setMode(null);
  }

  function leave() {
    window.clearTimeout(timer.current);
    if (mode === "preview") timer.current = window.setTimeout(close, 160);
  }

  useLayoutEffect(() => {
    const anchor = trigger.current;
    const panel = card.current;
    if (!open || !anchor || !panel) return;
    function place() {
      const r = anchor!.getBoundingClientRect();
      const w = panel!.offsetWidth, h = panel!.offsetHeight;
      const x = r.left + (r.width - w) / 2;
      const below = window.innerHeight - r.bottom;
      const y = below >= h + 18 || below >= r.top ? r.bottom + 10 : r.top - h - 10;
      panel!.style.left = Math.max(8, Math.min(x, window.innerWidth - w - 8)) + "px";
      panel!.style.top = Math.max(8, Math.min(y, window.innerHeight - h - 8)) + "px";
    }
    function outside(event: PointerEvent) {
      const node = event.target as Node;
      if (!panel!.contains(node) && !anchor!.contains(node)) close();
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      close();
      anchor!.focus({ preventScroll: true });
    }
    place();
    const observer = new ResizeObserver(place);
    observer.observe(panel);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", escape, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("keydown", escape, true);
    };
  }, [open]);

  useLayoutEffect(() => () => close(), []);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        className="relative z-[1] max-w-full cursor-pointer rounded-sm text-left font-medium text-primary hover:underline aria-expanded:underline [.truncate_&]:min-w-0 [.truncate_&]:truncate"
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onPointerEnter={(e) => {
          if (e.pointerType !== "mouse") return;
          window.clearTimeout(timer.current);
          if (!open) timer.current = window.setTimeout(() => {
            if (!document.querySelector("[data-work-preview]")) setMode("preview");
          }, 220);
        }}
        onPointerLeave={leave}
        onClick={(e) => {
          e.stopPropagation();
          window.clearTimeout(timer.current);
          if (pinned) close();
          else {
            setMode("pinned");
            if (!e.detail) requestAnimationFrame(() => card.current?.focus({ preventScroll: true }));
          }
        }}
      >
        @{mention.title}
      </button>
      {open && createPortal(
        <div
          id={id}
          data-work-preview=""
          ref={card}
          role="dialog"
          aria-label={mention.title + "的作品信息"}
          tabIndex={-1}
          onPointerEnter={() => window.clearTimeout(timer.current)}
          onPointerLeave={leave}
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onClick={(e) => { e.stopPropagation(); setMode("pinned"); }}
          onKeyDown={(e) => e.stopPropagation()}
          className="fixed z-[80] max-h-[min(75dvh,28rem)] w-[min(22rem,calc(100vw-1rem))] overflow-auto overscroll-contain rounded-2xl border border-border bg-surface p-4 text-sm text-foreground shadow-pop outline-none"
        >
          <button
            type="button"
            aria-label="关闭作品信息"
            className="absolute top-2 right-2 grid size-8 place-items-center rounded-full text-muted hover:bg-surface-2"
            onClick={(e) => {
              e.stopPropagation();
              close();
              trigger.current?.focus({ preventScroll: true });
            }}
          >
            <X size={16} />
          </button>
          <WorkInfo key={mention.itemId} itemId={mention.itemId} />
        </div>,
        document.body,
      )}
    </>
  );
}

function WorkInfo({ itemId }: { itemId: string }) {
  const [item, setItem] = useState<Item>();
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    request<Item>("/items/" + encodeURIComponent(itemId), { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setItem(result); })
      .catch((e) => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [itemId, attempt]);

  if (error) return (
    <div role="alert" className="py-3 pr-6 text-muted">
      {error}
      <button type="button" className="ml-2 text-primary" onClick={() => { setError(""); retry(attempt + 1); }}>重试</button>
    </div>
  );
  if (!item) return (
    <div role="status" className="flex h-28 items-center justify-center gap-2 text-muted">
      <LoaderCircle size={16} className="motion-safe:animate-spin" />正在读取作品…
    </div>
  );
  const more = item.kind === "book" ? item.publisher : item.cast;
  return (
    <>
      <div className="flex items-start gap-3.5">
        <Poster kind={item.kind} title={item.title} src={url(item)} className="w-20 text-xs" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 pr-6 text-xs text-muted">
            {[kinds[item.kind], item.year].filter(Boolean).join(" · ")}
            <span className="rounded-full bg-primary/10 px-2 py-0.5 font-medium text-primary">{labels(item.kind)[item.status]}</span>
          </div>
          <h3 className="text-base leading-snug font-semibold wrap-anywhere">{item.title}</h3>
          {item.creator && <p className="text-xs text-muted wrap-anywhere">{item.creator}</p>}
          {(item.kind === "movie" ? item.runtime : item.progress || item.total) ? (
            <p className="text-xs tabular-nums text-muted">{progressLabel(item)}</p>
          ) : null}
          {item.rating && <RatingLine rating={item.rating} />}
        </div>
      </div>
      {more && <p className="mt-3 line-clamp-2 text-xs leading-5 text-muted wrap-anywhere">{item.kind === "book" ? "出版" : "主演"} · {more}</p>}
      {item.description && (
        <details className="group mt-3 border-t border-border pt-2">
          <summary className="flex cursor-pointer list-none items-center justify-between text-xs font-medium text-muted">
            作品简介 <ChevronDown size={15} className="transition-transform group-open:rotate-180" />
          </summary>
          <p className="mt-2 leading-relaxed wrap-anywhere whitespace-pre-wrap">{item.description}</p>
        </details>
      )}
    </>
  );
}
