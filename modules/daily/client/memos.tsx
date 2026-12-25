"use client";
// 「随手记」总览：所有随手记按记录时间排成一条时间线（按月吸顶分组 → 每天一个节点 → 每条一个圆点）。
// 顶部可以直接写一条、搜索；每条可编辑 / 删除；点日期跳到那一天；滚到底自动加载更早的记录。
import { ArrowUpRight, Feather, Pencil, Search, Star, Trash2, X } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/core/ui";
import { DeleteAction } from "@/core/ui/delete-action";
import { addDays, formatMinutes, nowMinute, today } from "../date";
import type { Mention } from "@/core/data/mentions";
import type { MemoEntry } from "../data";
import { MemoGallery } from "./memo-gallery";
import { PickPhotos, checkFiles } from "./photo-picker";
import { callApi } from "./api";
import { MEMO_GRADIENT, MemoEditor, type MemoDraft } from "./memo-editor";

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

/** 时间线顺序：日期、时间都倒序 */
const byTimeDesc = (a: MemoEntry, b: MemoEntry) =>
  b.date.localeCompare(a.date) || b.minute - a.minute || b.id - a.id;

const daysBetween = (a: string, b: string) =>
  Math.round((new Date(`${a}T00:00:00`).getTime() - new Date(`${b}T00:00:00`).getTime()) / 86_400_000);

type DayGroup = { date: string; memos: MemoEntry[] };
type MonthGroup = { month: string; days: DayGroup[]; count: number };

function groupByMonth(list: MemoEntry[]): MonthGroup[] {
  const months: MonthGroup[] = [];
  for (const m of list) {
    const month = m.date.slice(0, 7);
    let g = months.at(-1);
    if (g?.month !== month) months.push((g = { month, days: [], count: 0 }));
    const d = g.days.at(-1);
    if (d?.date === m.date) d.memos.push(m);
    else g.days.push({ date: m.date, memos: [m] });
    g.count++;
  }
  return months;
}

// 两条时间线分别保存翻页位置，切换收藏筛选时不丢失已加载的内容。
function useMemoFeed(initial: MemoEntry[], pageSize: number, favorites: boolean, item?: string) {
  const [loaded, setLoaded] = useState<MemoEntry[]>([]);
  const [hasMore, setHasMore] = useState<boolean>();
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const entries = new Map<number, MemoEntry>();
  for (const m of [...loaded, ...initial]) entries.set(m.id, m);
  const timeline = [...entries.values()].sort(byTimeDesc);

  async function loadMore() {
    const last = timeline.at(-1);
    if (!last || loading) return;
    setLoading(true);
    setFailed(false);
    try {
      const params = new URLSearchParams({ before: `${last.date}_${last.minute}_${last.id}` });
      if (item) params.set("item", item);
      if (favorites) params.set("favorites", "1");
      const page = await callApi<MemoEntry[]>(`/memos?${params}`);
      setLoaded([...timeline, ...page]);
      setHasMore(page.length >= pageSize);
    } catch {
      // 失败时保留手动重试入口。
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }
  return { timeline, failed, hasMore: hasMore ?? initial.length >= pageSize, loading, loadMore };
}

export function MemoJournal({
  initial,
  initialFavorites,
  item,
  pageSize,
  stats,
}: {
  initial: MemoEntry[];
  initialFavorites: MemoEntry[];
  item?: string;
  pageSize: number;
  stats: { count: number; days: number; favorites: number };
}) {
  const [favorites, setFavorites] = useState(false);
  const all = useMemoFeed(initial, pageSize, false, item);
  const starred = useMemoFeed(initialFavorites, pageSize, true, item);
  const { timeline, loading, loadMore, hasMore, failed } = favorites ? starred : all;
  const [patched, setPatched] = useState<Map<number, MemoEntry>>(new Map());
  const [deleted, setDeleted] = useState<Set<number>>(new Set());
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MemoEntry[] | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const q = query.trim();
  // 已加载的收藏可能跨好几页。刚收藏的旧记录也要补进对应位置，不能改变下一页的游标。
  const visible = new Map((results ?? timeline).map((m) => [m.id, m]));
  if (favorites && !results) {
    const last = timeline.at(-1);
    for (const m of patched.values()) {
      if (m.favorite && (!hasMore || !last || byTimeDesc(m, last) <= 0)) visible.set(m.id, m);
    }
  }
  const shown = [...visible.values()]
    .map((m) => patched.get(m.id) ?? m)
    .filter(
      (m) =>
        (!item || m.mentions.some((x) => x.itemId === item)) &&
        !deleted.has(m.id) &&
        (!favorites || m.favorite),
    )
    .sort(byTimeDesc);
  const months = groupByMonth(shown);

  // 滚到底部附近自动加载更早的记录
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore || q || loading || failed) return;
    const io = new IntersectionObserver((entries) => entries[0].isIntersecting && void loadMore(), {
      rootMargin: "400px",
    });
    io.observe(el);
    return () => io.disconnect();
  });

  // 搜索：停止输入 300ms 后自动查询
  useEffect(() => {
    if (!q) return;
    let stale = false;
    const t = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q });
        if (item) params.set("item", item);
        if (favorites) params.set("favorites", "1");
        const list = await callApi<MemoEntry[]>(`/memos?${params}`);
        if (!stale) setResults(list);
      } catch {}
    }, 300);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [q, favorites, patched, item]);

  const actions: ItemActions = {
    saved: (m) => setPatched((prev) => new Map(prev).set(m.id, m)),
    deleted: (id) => setDeleted((prev) => new Set(prev).add(id)),
  };

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        {!item && <Composer />}
        <div className="relative sm:w-56">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" />
          <input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (!e.target.value.trim()) setResults(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setQuery("");
                setResults(null);
              }
            }}
            placeholder="搜索 Moments"
            className="h-12 w-full rounded-2xl border border-border/70 bg-surface pr-9 pl-10 text-base sm:text-sm shadow-card outline-none transition placeholder:text-muted/70 focus:border-primary focus:ring-4 focus:ring-primary/15"
          />
          {query && (
            <button
              type="button"
              aria-label="清除搜索"
              onClick={() => {
                setQuery("");
                setResults(null);
              }}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-muted hover:bg-surface-2 hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="筛选 Moments" className="flex gap-1 rounded-2xl bg-surface-2 p-1">
          {[false, true].map((onlyStars) => (
            <button
              key={String(onlyStars)}
              type="button"
              aria-pressed={favorites === onlyStars}
              onClick={() => {
                if (favorites === onlyStars) return;
                setResults(null);
                setFavorites(onlyStars);
              }}
              className="flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-muted transition-colors hover:text-foreground aria-pressed:bg-surface aria-pressed:text-foreground aria-pressed:shadow-card"
            >
              {onlyStars && <Star className={cn("size-4", favorites && "fill-amber-400 text-amber-500")} />}
              {onlyStars ? "收藏" : "全部"}
              <span className="text-xs text-muted tabular-nums">
                {onlyStars ? stats.favorites : stats.count}
              </span>
            </button>
          ))}
        </div>
        <span className="text-xs text-muted">{stats.days > 0 && `记录了 ${stats.days} 天`}</span>
      </div>
      {results && (
        <p role="status" className="mt-3 px-1 text-xs wrap-anywhere text-muted">
          找到 {shown.length} 条包含「{q}」的{favorites ? "收藏" : "记录"}
          {results.length >= 100 && "（只显示最近 100 条）"}
        </p>
      )}

      {months.length === 0 ? (
        <Empty searching={!!results} favorites={favorites} />
      ) : (
        <div className="relative">
          {/* 贯穿的时间轴 */}
          <div className="pointer-events-none absolute top-2 bottom-0 left-2 sm:left-[4.25rem] w-px bg-gradient-to-b from-border via-border to-transparent" />
          {months.map((g) => (
            <section key={g.month}>
              <h2 className="sticky top-0 z-10 -mx-2 mb-1 flex items-baseline gap-2 bg-background/80 px-2 pt-4 pb-2 backdrop-blur-md">
                <span className="text-base font-semibold tracking-tight">
                  {Number(g.month.slice(0, 4))} 年 {Number(g.month.slice(5))} 月
                </span>
                <span className="text-xs text-muted">{g.count} 条</span>
              </h2>
              {g.days.map((d, i) => {
                // 和上一天（时间线上方那一天）隔了多久
                const prev = i > 0 ? g.days[i - 1].date : months[months.indexOf(g) - 1]?.days.at(-1)?.date;
                const gap = prev ? daysBetween(prev, d.date) : 0;
                return (
                  <Fragment key={d.date}>
                    {!favorites && !q && gap > 2 && (
                      <div className="flex items-center py-1">
                        <span className="w-2 sm:w-[4.25rem]" />
                        <span className="-ml-[3px] flex h-6 flex-col justify-between">
                          <span className="size-[3px] rounded-full bg-border" />
                          <span className="size-[3px] rounded-full bg-border" />
                        </span>
                        <span className="ml-5 text-[11px] text-muted/70">{gap - 1} 天没有记录</span>
                      </div>
                    )}
                    <DayBlock day={d} query={results ? q : ""} actions={actions} />
                  </Fragment>
                );
              })}
            </section>
          ))}
        </div>
      )}

      {!q && hasMore && (
        <div ref={sentinel} className="flex justify-center py-6">
          <button
            type="button"
            onClick={loadMore}
            disabled={loading}
            className="rounded-xl px-4 py-2 text-sm text-muted transition hover:bg-surface-2 hover:text-foreground"
          >
            {loading ? "加载中…" : failed ? "重试加载" : "加载更早的记录"}
          </button>
        </div>
      )}
      {!q && !hasMore && shown.length > 0 && (
        <p className="py-8 text-center text-xs text-muted/70">— 已经到最早的一条了 —</p>
      )}
    </div>
  );
}

type ItemActions = { saved: (m: MemoEntry) => void; deleted: (id: number) => void };

/** 一天：日期节点 + 当天的记录 */
function DayBlock({ day, query, actions }: { day: DayGroup; query: string; actions: ItemActions }) {
  const d = new Date(`${day.date}T00:00:00`);
  const t = today();
  const tag = day.date === t ? "今天" : day.date === addDays(t, -1) ? "昨天" : null;
  return (
    <div className="pb-4">
      <Link
        href={`/m/daily/day/${day.date}`}
        transitionTypes={["nav-forward"]}
        className="group flex items-center py-2"
        title="打开这一天"
      >
        <span className="order-1 ml-3 text-xl sm:order-none sm:ml-0 sm:w-[4.25rem] sm:pr-4 sm:text-right sm:text-2xl leading-none font-semibold tabular-nums tracking-tight">
          {d.getDate()}
        </span>
        <span
          className={cn(
            "ml-px sm:-ml-[7px] size-3.5 shrink-0 rounded-full border-2 bg-background",
            tag === "今天" ? "border-primary" : "border-muted/50",
          )}
        />
        <span className="order-2 ml-2 flex items-center gap-2 text-sm sm:ml-4">
          <span className="font-medium">{WEEKDAYS[d.getDay()]}</span>
          {tag && (
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
              {tag}
            </span>
          )}
          <span className="text-xs text-muted">{day.memos.length} 条</span>
          <ArrowUpRight className="size-3.5 text-muted opacity-0 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" />
        </span>
      </Link>
      <ul className="mt-1 space-y-3">
        {day.memos.map((m) => (
          <MemoRow key={m.id} memo={m} query={query} actions={actions} />
        ))}
      </ul>
    </div>
  );
}

const actionClass =
  "grid size-10 cursor-pointer place-items-center rounded-xl transition disabled:cursor-wait sm:pointer-fine:size-9";
const secondaryAction = cn(
  actionClass,
  "hover:bg-surface-2 sm:pointer-fine:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100",
);

function MemoRow({ memo, query, actions }: { memo: MemoEntry; query: string; actions: ItemActions }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<MemoDraft>({
    content: memo.content,
    minute: memo.minute,
    mentions: memo.mentions,
  });
  const [pendingStar, setPendingStar] = useState<boolean>();
  const favorite = pendingStar ?? memo.favorite;
  const saving = pendingStar !== undefined;

  async function toggleFavorite() {
    if (saving) return;
    setPendingStar(!memo.favorite);
    try {
      const updated = await callApi<MemoEntry>(`/memos/${memo.id}`, "PATCH", { favorite: !memo.favorite });
      actions.saved(updated);
      router.refresh();
    } catch {
      // 请求失败时还原星标，接口已提示错误。
    } finally {
      setPendingStar(undefined);
    }
  }

  async function save(d: MemoDraft) {
    const m = await callApi<MemoEntry>(`/memos/${memo.id}`, "PATCH", d);
    actions.saved(m);
    setEditing(false);
    router.refresh();
  }

  async function remove() {
    await callApi(`/memos/${memo.id}`, "DELETE");
    actions.deleted(memo.id);
    router.refresh();
  }

  return (
    <motion.li
      initial={{ opacity: 0, y: 10 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-20px" }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="group flex items-start"
    >
      <time className="hidden w-[4.25rem] shrink-0 pt-5 pr-4 text-right text-xs font-medium text-muted tabular-nums sm:block">
        {formatMinutes(memo.minute)}
      </time>
      <span
        className={cn(
          "relative mt-6 ml-1 size-2 shrink-0 rounded-full ring-4 ring-background transition-colors sm:-ml-1",
          favorite ? "bg-amber-400" : "bg-primary/45 group-hover:bg-primary",
        )}
      />
      <div
        className={cn(
          "relative ml-3 min-w-0 flex-1 rounded-[20px] bg-surface px-4 py-4 shadow-card ring-1 transition-[box-shadow,background-color] sm:ml-4 sm:px-5",
          editing
            ? "ring-4 ring-primary/10"
            : favorite
            ? "ring-amber-400/40"
            : "ring-border/30 hover:ring-primary/20",
        )}
      >
        {editing ? (
          <MemoEditor
            images={memo.images}
            autoFocus={!!memo.content}
            content={draft.content}
            mentions={draft.mentions}
            onContentChange={(content, mentions) => setDraft((d) => ({ ...d, content, mentions }))}
            minute={draft.minute}
            onMinuteChange={(minute) => setDraft((d) => ({ ...d, minute }))}
            onSubmit={save}
            onCancel={() => setEditing(false)}
            submitLabel="保存"
          />
        ) : (
          <>
            <div className="-mt-3 -mr-2 mb-0.5 flex items-center justify-between sm:absolute sm:top-2 sm:right-2 sm:m-0">
              <time className="text-xs font-medium text-muted tabular-nums sm:hidden">
                {formatMinutes(memo.minute)}
              </time>
              <div className="flex items-center text-muted">
                <button
                  type="button"
                  title="编辑"
                  aria-label="编辑"
                  disabled={saving}
                  onClick={() => {
                    setDraft({ content: memo.content, minute: memo.minute, mentions: memo.mentions });
                    setEditing(true);
                  }}
                  className={cn(secondaryAction, "hover:text-foreground")}
                >
                  <Pencil className="size-3.5" />
                </button>
                <DeleteAction
                  title="删除"
                  aria-label="删除"
                  disabled={saving}
                  heading="删除这条 Moment？"
                  subject={memo.content.trim() || `${memo.date} · ${formatMinutes(memo.minute)}`}
                  description={memo.images.length ? `这条记录和其中的 ${memo.images.length} 张照片将一起移除，无法在应用内恢复。` : undefined}
                  onDelete={remove}
                  className={cn(secondaryAction, "hover:text-danger")}
                >
                  <Trash2 className="size-3.5" />
                </DeleteAction>
                <button
                  type="button"
                  aria-label={favorite ? "取消收藏" : "收藏"}
                  title={favorite ? "取消收藏" : "收藏"}
                  aria-pressed={favorite}
                  disabled={saving}
                  onClick={toggleFavorite}
                  className={cn(actionClass, "hover:bg-amber-400/10 hover:text-amber-500 active:scale-90")}
                >
                  <Star
                    className={cn(
                      "size-[18px] transition-all motion-reduce:transition-none",
                      favorite && "scale-110 fill-amber-400 text-amber-500 dark:text-amber-400",
                    )}
                  />
                </button>
              </div>
            </div>
            {memo.content && (
              <p className="text-[15px] leading-[1.8] wrap-anywhere whitespace-pre-wrap sm:pr-28 sm:text-base sm:leading-[1.8]">
                <LinkedContent memo={memo} query={query} />
              </p>
            )}
            <div className={cn(!memo.content && "sm:pt-6")}>
              <MemoGallery images={memo.images} />
            </div>
          </>
        )}
      </div>
    </motion.li>
  );
}

/** 搜索结果里把关键词标出来 */
function Highlight({ text, query }: { text: string; query: string }): ReactNode {
  if (!query) return text;
  const lower = text.toLowerCase();
  const needle = query.toLowerCase();
  const parts: ReactNode[] = [];
  let i = 0;
  for (let at = lower.indexOf(needle); at !== -1; at = lower.indexOf(needle, i)) {
    parts.push(text.slice(i, at));
    parts.push(
      <mark key={at} className="rounded bg-accent/25 px-0.5 text-foreground">
        {text.slice(at, at + needle.length)}
      </mark>,
    );
    i = at + needle.length;
  }
  parts.push(text.slice(i));
  return parts;
}

/** 顶部输入框：平时是一行，点开展开成编辑卡。时间默认“现在”，可以改 */
function Composer() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [content, setContent] = useState("");
  const [mentions, setMentions] = useState<Mention[]>([]);
  const [minute, setMinute] = useState(0);

  const [files, setFiles] = useState<File[]>([]);
  const compose = useSearchParams().get("compose") === "1";
  useEffect(() => {
    if (!compose) return;
    const frame = requestAnimationFrame(() => {
      if (!open) {
        setMinute(nowMinute());
        setOpen(true);
      }
      // 只在点击首页快捷入口时展开一次，刷新页面不会再自动打开。
      window.history.replaceState(null, "", "/m/daily/memos");
    });
    return () => cancelAnimationFrame(frame);
  }, [compose, open]);
  function attach(files: File[]) {
    const error = checkFiles(files, 0);
    if (error) {
      alert(error);
      return;
    }
    setFiles(files);
    setMinute(nowMinute());
    setOpen(true);
  }
  function show() {
    setFiles([]);
    setMinute(nowMinute());
    setOpen(true);
  }

  // 快捷键 M（正在输入时不触发）
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (document.querySelector(".pswp")) return;
      const t = e.target as HTMLElement;
      if (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) return;
      if (e.key.toLowerCase() === "m" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setMinute(nowMinute());
        setOpen(true);
      }
    }
    function paste(e: ClipboardEvent) {
      if (
        open ||
        !e.clipboardData?.files.length ||
        document.querySelector(".pswp") ||
        (e.target instanceof HTMLElement && e.target.closest("textarea,input,[contenteditable]"))
      )
        return;
      e.preventDefault();
      attach(Array.from(e.clipboardData.files));
    }
    window.addEventListener("paste", paste);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("paste", paste);
    };
  }, [open]);

  async function save(d: MemoDraft) {
    await callApi("/memos", "POST", d);
    setContent("");
    setMentions([]);
    setFiles([]);
    setOpen(false);
    router.refresh();
  }

  // 只有一个容器，平滑改变高度（不在两个元素之间做变形，避免拉伸和下方内容跳动）
  return (
    <motion.div
      initial={false}
      animate={{ height: open ? "auto" : 48 }}
      transition={{ type: "spring", stiffness: 420, damping: 40 }}
      className={cn(
        "min-w-0 sm:flex-1 overflow-hidden rounded-2xl border bg-surface transition-[border-color,box-shadow]",
        open
          ? "border-primary/40 shadow-pop ring-4 ring-primary/10"
          : "border-border/70 shadow-card hover:border-primary/40",
      )}
    >
      {open ? (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }}>
          <div className={cn("h-1", MEMO_GRADIENT)} />
          <div className="p-4">
            <MemoEditor
              files={files}
              autoFocus={!files.length}
              content={content}
              mentions={mentions}
              onContentChange={(v, links) => {
                setContent(v);
                setMentions(links);
              }}
              minute={minute}
              onMinuteChange={setMinute}
              dateLabel="今天"
              onSubmit={save}
              onCancel={() => {
                setFiles([]);
                setOpen(false);
              }}
            />
          </div>
        </motion.div>
      ) : (
        <div
          className="flex items-center pr-1"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            attach(Array.from(e.dataTransfer.files));
          }}
        >
          <motion.button
            type="button"
            onClick={show}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.18 }}
            className="group flex h-12 min-w-0 flex-1 items-center gap-3 pr-3 pl-2 text-left text-sm text-muted"
          >
            <span
              className={cn(
                "flex size-8 items-center justify-center rounded-xl text-white shadow-sm shadow-primary/30 transition group-hover:rotate-[-12deg]",
                MEMO_GRADIENT,
              )}
            >
              <Feather className="size-4" />
            </span>
            <span className="flex-1 truncate">{content.trim() ? content : "写下此刻的想法…"}</span>
            <kbd className="hidden sm:inline rounded-md bg-surface-2 px-1.5 py-0.5 font-sans text-[10px]">
              M
            </kbd>
          </motion.button>
          <PickPhotos short add={attach} />
        </div>
      )}
    </motion.div>
  );
}

function Empty({ searching, favorites }: { searching: boolean; favorites: boolean }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-border px-6 py-16 text-center mt-5">
      <span
        className={cn(
          "mb-4 flex size-12 items-center justify-center rounded-2xl text-white shadow-md shadow-primary/30",
          MEMO_GRADIENT,
        )}
      >
        {searching ? (
          <Search className="size-5" />
        ) : favorites ? (
          <Star className="size-5" />
        ) : (
          <Feather className="size-5" />
        )}
      </span>
      <p className="text-sm font-medium">
        {searching ? "没有找到匹配的记录" : favorites ? "还没有收藏" : "还没有 Moments"}
      </p>
      <p className="mt-1 text-xs text-muted">
        {searching
          ? "换个关键词试试"
          : favorites
          ? "点记录上的星标，把喜欢的瞬间留在这里"
          : "点上面的输入框，写下第一个想法"}
      </p>
    </div>
  );
}

function LinkedContent({ memo, query }: { memo: MemoEntry; query: string }) {
  const parts: ReactNode[] = [];
  let pos = 0;
  for (const link of memo.mentions) {
    parts.push(<Highlight key={"t" + pos} text={memo.content.slice(pos, link.start)} query={query} />);
    parts.push(
      <Link
        key={"m" + link.start}
        href={"/m/library?item=" + encodeURIComponent(link.itemId)}
        className="font-medium text-primary hover:underline"
      >
        @{link.title}
      </Link>,
    );
    pos = link.start + link.title.length + 1;
  }
  return (
    <>
      {parts}
      <Highlight text={memo.content.slice(pos)} query={query} />
    </>
  );
}
