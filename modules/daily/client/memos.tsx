"use client";
// 「随手记」总览：所有随手记按记录时间排成一条时间线（按月吸顶分组 → 每天一个节点 → 每条一个圆点）。
// 顶部可以直接写一条、搜索；每条可编辑 / 删除；点日期跳到那一天；滚到底自动加载更早的记录。
import { ArrowUpRight, Feather, Pencil, Search, Trash2, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/core/ui";
import { addDays, formatMinutes, nowMinute, today } from "../date";
import type { MemoEntry } from "../data";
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

export function MemoJournal({
  initial,
  pageSize,
  stats,
}: {
  initial: MemoEntry[];
  pageSize: number;
  stats: { count: number; days: number };
}) {
  const [more, setMore] = useState<MemoEntry[]>([]);
  const [hasMore, setHasMore] = useState(initial.length >= pageSize);
  const [loading, setLoading] = useState(false);
  const [patched, setPatched] = useState<Map<number, MemoEntry>>(new Map()); // 编辑后的新内容（较早页的数据不会随刷新更新）
  const [deleted, setDeleted] = useState<Set<number>>(new Set());
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MemoEntry[] | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);

  // 合并：首页（服务端，每次刷新都是最新的）+ 加载的更早几页，去重后按时间排序
  const all = new Map<number, MemoEntry>();
  for (const m of [...more, ...initial]) all.set(m.id, m);
  const timeline = [...all.values()].sort(byTimeDesc);
  const shown = (results ?? timeline)
    .filter((m) => !deleted.has(m.id))
    .map((m) => patched.get(m.id) ?? m)
    .sort(byTimeDesc);
  const months = groupByMonth(shown);
  const q = query.trim();

  async function loadMore() {
    const last = timeline.at(-1);
    if (!last || loading) return;
    setLoading(true);
    try {
      const page = await callApi<MemoEntry[]>(`/memos?before=${last.date}_${last.minute}_${last.id}`);
      setMore((prev) => [...prev, ...page]);
      setHasMore(page.length >= pageSize);
    } catch {
    } finally {
      setLoading(false);
    }
  }

  // 滚到底部附近自动加载更早的记录
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore || results) return;
    const io = new IntersectionObserver((entries) => entries[0].isIntersecting && void loadMore(), { rootMargin: "400px" });
    io.observe(el);
    return () => io.disconnect();
  });

  // 搜索：停止输入 300ms 后自动查询
  useEffect(() => {
    if (!q) return;
    let stale = false;
    const t = setTimeout(async () => {
      try {
        const list = await callApi<MemoEntry[]>(`/memos?q=${encodeURIComponent(q)}`);
        if (!stale) setResults(list);
      } catch {}
    }, 300);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [q]);

  const actions: ItemActions = {
    saved: (m) => setPatched((prev) => new Map(prev).set(m.id, m)),
    deleted: (id) => setDeleted((prev) => new Set(prev).add(id)),
  };

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <Composer />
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
            placeholder="搜索随手记"
            className="h-12 w-full rounded-2xl border border-border/70 bg-surface pr-9 pl-10 text-sm shadow-card outline-none transition placeholder:text-muted/70 focus:border-primary focus:ring-4 focus:ring-primary/15"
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

      <p className="mt-4 mb-2 px-1 text-xs text-muted">
        {results
          ? `找到 ${shown.length} 条包含「${q}」的记录${results.length >= 100 ? "（只显示最近 100 条）" : ""}`
          : stats.count > 0
            ? `共 ${stats.count} 条 · 记录了 ${stats.days} 天`
            : ""}
      </p>

      {months.length === 0 ? (
        <Empty searching={!!results} />
      ) : (
        <div className="relative">
          {/* 贯穿的时间轴 */}
          <div className="pointer-events-none absolute top-2 bottom-0 left-[4.25rem] w-px bg-gradient-to-b from-border via-border to-transparent" />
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
                    {gap > 2 && (
                      <div className="flex items-center py-1">
                        <span className="w-[4.25rem]" />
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

      {!results && hasMore && (
        <div ref={sentinel} className="flex justify-center py-6">
          <button type="button" onClick={loadMore} disabled={loading} className="rounded-xl px-4 py-2 text-sm text-muted transition hover:bg-surface-2 hover:text-foreground">
            {loading ? "加载中…" : "加载更早的记录"}
          </button>
        </div>
      )}
      {!results && !hasMore && timeline.length > 0 && <p className="py-8 text-center text-xs text-muted/70">— 已经到最早的一条了 —</p>}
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
        <span className="w-[4.25rem] pr-4 text-right text-2xl leading-none font-semibold tabular-nums tracking-tight">{d.getDate()}</span>
        <span className={cn("-ml-[7px] size-3.5 shrink-0 rounded-full border-2 bg-background", tag === "今天" ? "border-primary" : "border-muted/50")} />
        <span className="ml-4 flex items-center gap-2 text-sm">
          <span className="font-medium">{WEEKDAYS[d.getDay()]}</span>
          {tag && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">{tag}</span>}
          <span className="text-xs text-muted">{day.memos.length} 条</span>
          <ArrowUpRight className="size-3.5 text-muted opacity-0 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" />
        </span>
      </Link>
      <ul className="space-y-2">
        {/* 同一天里按时间先后，读起来更顺 */}
        {[...day.memos].reverse().map((m) => (
          <MemoRow key={m.id} memo={m} query={query} actions={actions} />
        ))}
      </ul>
    </div>
  );
}

function MemoRow({ memo, query, actions }: { memo: MemoEntry; query: string; actions: ItemActions }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<MemoDraft>({ content: memo.content, minute: memo.minute });

  async function save(d: MemoDraft) {
    const m = await callApi<MemoEntry>(`/memos/${memo.id}`, "PATCH", d);
    actions.saved(m);
    setEditing(false);
    router.refresh();
  }

  async function remove() {
    if (!confirm("确定删除这条随手记吗？")) return;
    try {
      await callApi(`/memos/${memo.id}`, "DELETE");
      actions.deleted(memo.id);
      router.refresh();
    } catch {}
  }

  return (
    <motion.li
      initial={{ opacity: 0, y: 10 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-20px" }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="group flex items-start"
    >
      <span className="w-[4.25rem] pt-3.5 pr-4 text-right text-xs text-muted tabular-nums">{formatMinutes(memo.minute)}</span>
      <span className={cn("mt-[1.15rem] -ml-1 size-2 shrink-0 rounded-full ring-4 ring-background transition group-hover:scale-125", MEMO_GRADIENT)} />
      <div
        className={cn(
          "relative ml-4 min-w-0 flex-1 rounded-2xl border bg-surface px-4 py-3 shadow-card transition",
          editing ? "border-primary/50 ring-4 ring-primary/10" : "border-border/70 group-hover:-translate-y-px group-hover:border-primary/30",
        )}
      >
        {editing ? (
          <MemoEditor
            autoFocus
            content={draft.content}
            onContentChange={(content) => setDraft((d) => ({ ...d, content }))}
            minute={draft.minute}
            onMinuteChange={(minute) => setDraft((d) => ({ ...d, minute }))}
            onSubmit={save}
            onCancel={() => setEditing(false)}
            submitLabel="保存"
          />
        ) : (
          <>
            <p className="pr-14 text-sm leading-relaxed break-words whitespace-pre-wrap">
              <Highlight text={memo.content} query={query} />
            </p>
            <span className="absolute top-2 right-2 flex gap-0.5 opacity-0 transition group-hover:opacity-100">
              <button
                type="button"
                title="编辑"
                aria-label="编辑"
                onClick={() => {
                  setDraft({ content: memo.content, minute: memo.minute });
                  setEditing(true);
                }}
                className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-foreground"
              >
                <Pencil className="size-3.5" />
              </button>
              <button type="button" title="删除" aria-label="删除" onClick={remove} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-danger">
                <Trash2 className="size-3.5" />
              </button>
            </span>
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
  const [minute, setMinute] = useState(0);

  function show() {
    setMinute(nowMinute());
    setOpen(true);
  }

  // 快捷键 M（正在输入时不触发）
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) return;
      if (e.key.toLowerCase() === "m" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setMinute(nowMinute());
        setOpen(true);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function save(d: MemoDraft) {
    await callApi("/memos", "POST", d);
    setContent("");
    setOpen(false);
    router.refresh();
  }

  return (
    <div className="min-w-0 flex-1">
      <AnimatePresence mode="popLayout" initial={false}>
        {open ? (
          <motion.div
            key="open"
            layoutId="memo-composer"
            transition={{ type: "spring", stiffness: 480, damping: 38 }}
            className="overflow-hidden rounded-2xl border border-primary/40 bg-surface shadow-pop ring-4 ring-primary/10"
          >
            <div className={cn("h-1", MEMO_GRADIENT)} />
            <div className="p-4">
              <MemoEditor
                autoFocus
                content={content}
                onContentChange={setContent}
                minute={minute}
                onMinuteChange={setMinute}
                dateLabel="今天"
                onSubmit={save}
                onCancel={() => setOpen(false)}
              />
            </div>
          </motion.div>
        ) : (
          <motion.button
            key="closed"
            layoutId="memo-composer"
            type="button"
            onClick={show}
            transition={{ type: "spring", stiffness: 480, damping: 38 }}
            className="group flex h-12 w-full items-center gap-3 rounded-2xl border border-border/70 bg-surface pr-3 pl-2 text-left text-sm text-muted shadow-card transition hover:border-primary/40"
          >
            <span className={cn("flex size-8 items-center justify-center rounded-xl text-white shadow-sm shadow-primary/30 transition group-hover:rotate-[-12deg]", MEMO_GRADIENT)}>
              <Feather className="size-4" />
            </span>
            <span className="flex-1 truncate">{content.trim() ? content : "写下此刻的想法…"}</span>
            <kbd className="rounded-md bg-surface-2 px-1.5 py-0.5 font-sans text-[10px]">M</kbd>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

function Empty({ searching }: { searching: boolean }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-border px-6 py-16 text-center">
      <span className={cn("mb-4 flex size-12 items-center justify-center rounded-2xl text-white shadow-md shadow-primary/30", MEMO_GRADIENT)}>
        {searching ? <Search className="size-5" /> : <Feather className="size-5" />}
      </span>
      <p className="text-sm font-medium">{searching ? "没有找到匹配的记录" : "还没有随手记"}</p>
      <p className="mt-1 text-xs text-muted">{searching ? "换个关键词试试" : "按 M 或点上面的输入框，写下第一个想法；在每天的页面里也可以随时记录"}</p>
    </div>
  );
}
