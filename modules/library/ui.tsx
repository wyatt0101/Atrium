import { Artwork } from "./artwork";
import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BookOpen, Clapperboard, Tv, X } from "lucide-react";
import { cn } from "@/core/ui";
import { base, kinds, LibraryError, type Kind, type Item, type Result } from "./model";

export const icon = { movie: Clapperboard, tv: Tv, book: BookOpen };
export const tap =
  "transition duration-200 motion-safe:active:scale-95 disabled:opacity-50 disabled:pointer-events-none";
export const chip = "shrink-0 rounded-full px-3.5 py-2 text-sm font-medium " + tap;
export const field =
  "block w-full min-w-0 rounded-xl border border-border bg-surface px-3 py-2.5 text-base sm:text-sm text-foreground outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary";
export const panel = "rounded-3xl border border-border/70 bg-surface shadow-card";
export async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(base + path, options).catch(() => {
    throw new Error("网络连接失败，请稍后再试");
  });
  const data = await response.json().catch(() => {
    throw new Error("服务暂时不可用，请稍后重试");
  });
  if (!response.ok) throw new LibraryError(data.error || "操作失败，请重试", response.status);
  return data;
}
export function url(row: Item) {
  return row.cover ? base + "/covers/" + row.id + "?v=" + row.cover : "";
}
export function preview(row: Result) {
  return row.poster
    ? base +
        "/preview?" +
        new URLSearchParams({
          kind: row.kind,
          poster: row.poster,
          ...(row.alternatePoster ? { alternate: row.alternatePoster } : {}),
        })
    : "";
}
export function Poster({
  kind,
  title,
  src,
  onFailure,
  className,
}: {
  kind: Kind;
  title: string;
  src?: string;
  onFailure?: () => void;
  className?: string;
}) {
  const [loaded, setLoaded] = useState("");
  const [failed, setFailed] = useState("");
  const remote = src?.startsWith(base + "/preview?");
  return (
    <div
      className={cn(
        "relative isolate aspect-[2/3] shrink-0 overflow-hidden rounded-xl bg-surface-2 text-white shadow-card",
        className,
      )}
    >
      {(!src || failed === src) && <Artwork kind={kind} title={title} />}
      {src && (
        <Image
          key={src}
          unoptimized
          fill
          alt=""
          src={src}
          onLoad={() => {
            if (remote) setLoaded(src);
          }}
          onError={(e) => {
            e.currentTarget.hidden = true;
            setFailed(src);
            onFailure?.();
          }}
          className="object-cover"
        />
      )}
      {remote && src !== loaded && (
        <span className="absolute inset-0 grid place-items-center bg-black/35 text-center text-[10px]">
          {failed === src ? "加载失败" : "加载中…"}
        </span>
      )}
    </div>
  );
}
export function Sheet({
  title,
  close,
  children,
  busy = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    d.showModal();
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const mobile = window.matchMedia("(max-width: 639px)").matches;
      d.animate(
        [
          { opacity: 0, transform: mobile ? "translateY(32px)" : "scale(.97)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 180, easing: "ease-out" },
      );
    }
    return () => {
      d.close();
      document.body.style.overflow = before;
    };
  }, []);
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) close();
      }}
      className="fixed inset-0 m-auto mb-0 w-full max-w-xl max-h-[92svh] overflow-hidden rounded-t-[28px] bg-surface text-foreground shadow-2xl backdrop:bg-[#12152a]/40 backdrop:backdrop-blur-[6px] sm:mb-auto sm:rounded-[28px]"
    >
      <div className="flex max-h-[92svh] flex-col">
        <header className="flex items-center justify-between px-5 py-4 sm:px-6">
          <h2 className="font-semibold text-[17px] tracking-tight">{title}</h2>
          <button
            type="button"
            disabled={busy}
            aria-label="关闭"
            onClick={close}
            className={cn("grid size-9 place-items-center rounded-full bg-surface-2 hover:text-primary", tap)}
          >
            <X size={17} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
export function TypeBar<T extends Kind>({
  types,
  current,
  onChange,
}: {
  types: readonly T[];
  current: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex gap-1 rounded-2xl bg-surface-2/90 p-1 w-full">
      {types.map((k) => {
        const Icon: typeof BookOpen = icon[k];
        return (
          <button
            type="button"
            aria-pressed={k === current}
            key={k}
            onClick={() => onChange(k)}
            className={cn(
              "flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-1 py-2.5 font-medium text-sm whitespace-nowrap sm:px-4",
              tap,
              k === current
                ? "bg-surface text-primary shadow-card ring-1 ring-border/50"
                : "text-muted hover:text-foreground",
            )}
          >
            <Icon size={15} className="max-[360px]:hidden" />
            {kinds[k]}
          </button>
        );
      })}
    </div>
  );
}
export const types = ["movie", "tv", "book"] as const;
export function progressLabel(row: Item) {
  if (row.kind === "movie") return row.runtime ? row.runtime + " 分钟" : "电影";
  return row.progress + (row.total ? " / " + row.total : "") + (row.kind === "tv" ? " 集" : " 页");
}
