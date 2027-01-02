"use client";
// 「随手记」总览：所有随手记按记录时间排成一条时间线（按月吸顶分组 → 左侧日期 → 右侧记录）。
// 顶部可以直接写一条、搜索；每条可编辑 / 删除；点日期跳到那一天；滚到底自动加载更早的记录。
import { ChevronDown, Feather, Pencil, Search, Star, Trash2, X } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { MemoMarkdown } from "./memo-markdown";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/core/ui";
import { DeleteAction } from "@/core/ui/delete-action";
import { addDays, formatMinutes, nowMinute, today } from "../date";
import type { Mention } from "@/core/data/mentions";
import type { MemoEntry } from "../data";
import { MemoBadges } from "./memo-badges";
import { CategoryFilters, type CategoryCount } from "./memo-categories";
import type { MemoCategory, Mood } from "../memo-category";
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
function useMemoFeed(initial: MemoEntry[], pageSize: number, favorites: boolean, item: string | undefined, categories: MemoCategory[], mood?: Mood) {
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
      for (const key of categories) params.append("category", key);
      if (mood) params.set("mood", mood);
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

type FeedProps = {
  moment?: number;
  historical?: boolean;
  initial: MemoEntry[];
  initialFavorites: MemoEntry[];
  item?: string;
  categories: MemoCategory[];
  mood?: Mood;
  pageSize: number;
};

export function MemoJournal({ counts, stats, ...feed }: FeedProps & {
  counts: CategoryCount[];
  stats: { count: number; days: number; favorites: number };
}) {
  const [favorites, setFavorites] = useState(false);
  const [query, setQuery] = useState("");
  const { categories, item } = feed;
  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        {!item && <Composer />}
        <div className="relative sm:w-56">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setQuery("");
              }
            }}
            placeholder="搜索 Moments"
            className="h-12 w-full rounded-2xl border border-border/70 bg-surface pr-9 pl-10 text-base sm:text-sm shadow-card outline-none transition placeholder:text-muted/70 focus:border-primary focus:ring-4 focus:ring-primary/15"
          />
          {query && (
            <button
              type="button"
              aria-label="清除搜索"
              onClick={() => setQuery("")}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-muted hover:bg-surface-2 hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="筛选 Moments" className="segmented flex gap-1 rounded-2xl bg-surface-2 p-1">
          {[false, true].map((onlyStars) => (
            <button
              key={String(onlyStars)}
              type="button"
              aria-pressed={favorites === onlyStars}
              onClick={() => {
                if (favorites === onlyStars) return;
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
      <CategoryFilters mood={feed.mood} category={categories[0]} item={item} counts={counts} favorites={favorites} />
      <MemoFeed key={categories.join(",") + ":" + (feed.mood ?? "")} {...feed} favorites={favorites} q={query.trim()} />
    </div>
  );
}

function MemoFeed({ initial, initialFavorites, moment, historical, item, categories, mood, pageSize, favorites, q }:
  FeedProps & { favorites: boolean; q: string }) {
  const all = useMemoFeed(initial, pageSize, false, item, categories, mood);
  const starred = useMemoFeed(initialFavorites, pageSize, true, item, categories, mood);
  const { timeline, loading, loadMore, hasMore, failed } = favorites ? starred : all;
  const [patched, setPatched] = useState<Map<number, MemoEntry>>(new Map());
  const [deleted, setDeleted] = useState<Set<number>>(new Set());
  const [search, setSearch] = useState<{ q: string; favorites: boolean; rows: MemoEntry[] }>();
  const results = q && search?.q === q && search.favorites === favorites ? search.rows : null;
  const sentinel = useRef<HTMLDivElement>(null);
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
        (!categories.length || m.categories.some((key) => categories.includes(key))) &&
        (!mood || m.moods.includes(mood)) &&
        !deleted.has(m.id) &&
        (!favorites || m.favorite),
    )
    .sort(byTimeDesc);
  const months = groupByMonth(shown);

  useEffect(() => {
    if (!moment) return;
    const frame = requestAnimationFrame(() => {
      const row = document.getElementById(`moment-${moment}`);
      if (!row) return;
      row.scrollIntoView({ block: "start" });
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        row.animate([{ backgroundColor: "var(--surface-2)" }, { backgroundColor: "transparent" }], 1800);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [moment]);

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
        for (const key of categories) params.append("category", key);
        if (mood) params.set("mood", mood);
        if (favorites) params.set("favorites", "1");
        const list = await callApi<MemoEntry[]>(`/memos?${params}`);
        if (!stale) setSearch({ q, favorites, rows: list });
      } catch {}
    }, 300);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [q, favorites, patched, item, categories, mood]);

  const edit = useSearchParams().get("edit") === "1";
  const actions: ItemActions = {
    target: moment,
    editId: edit ? moment : undefined,
    saved: (m) => setPatched((prev) => new Map(prev).set(m.id, m)),
    deleted: (id) => setDeleted((prev) => new Set(prev).add(id)),
  };

  return (
    <>
      {historical && !favorites && !q && (
        <Link href="/m/daily/memos" className="mt-3 block text-center text-sm text-primary">回到最新记录 ↑</Link>
      )}
      {results && (
        <p role="status" className="mt-3 px-1 text-xs wrap-anywhere text-muted">
          找到 {shown.length} 条包含「{q}」的{favorites ? "收藏" : "记录"}
          {results.length >= 100 && "（只显示最近 100 条）"}
        </p>
      )}

      {months.length === 0 ? (
        <Empty searching={!!results} favorites={favorites} filtered={categories.length > 0} />
      ) : (
        <div className="relative">
          {months.map((g) => (
            <section key={g.month}>
              <h2 className="sticky top-0 z-10 -mx-2 mb-1 flex items-baseline gap-2 bg-background/80 px-2 pt-1 pb-2 backdrop-blur-md">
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
                    {!favorites && !categories.length && !item && !q && gap > 2 && (
                      <p className="py-2 pl-12 text-[11px] text-muted/70 sm:pl-20">{gap - 1} 天没有记录</p>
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
    </>
  );
}

type ItemActions = { target?: number; editId?: number; saved: (m: MemoEntry) => void; deleted: (id: number) => void };

/** 一天：日期节点 + 当天的记录 */
function DayBlock({ day, query, actions }: { day: DayGroup; query: string; actions: ItemActions }) {
  const d = new Date(`${day.date}T00:00:00`);
  const t = today();
  const tag = day.date === t ? "今天" : day.date === addDays(t, -1) ? "昨天" : null;
  return (
    <div className="flex items-start gap-2 border-t border-border/75 py-3 sm:gap-5 sm:py-4">
      <Link
        href={`/m/daily/day/${day.date}`}
        transitionTypes={["nav-forward"]}
        className={cn("sticky top-12 flex w-10 shrink-0 flex-col items-center gap-0.5 pt-1 text-muted transition hover:text-primary sm:w-14",
          tag === "今天" && "text-primary")}
        aria-label={day.date + "，打开这一天"}
      >
        <span className="text-[11px] sm:text-xs">{WEEKDAYS[d.getDay()]}</span>
        <b className="font-serif text-2xl leading-none tabular-nums sm:text-3xl">{day.date.slice(-2)}</b>
        {tag && <span className="mt-1 text-[11px] font-medium text-primary">{tag}</span>}
      </Link>
      <ul className="min-w-0 flex-1 space-y-2">
        {day.memos.map((m) => (
          <MemoRow key={actions.editId === m.id ? "edit-" + m.id : actions.target === m.id ? "target-" + m.id : m.id} memo={m} query={query} actions={actions} />
        ))}
      </ul>
    </div>
  );
}

const actionClass =
  "grid size-9 cursor-pointer place-items-center rounded-lg transition disabled:cursor-wait sm:pointer-fine:size-7";
const secondaryAction = cn(
  actionClass,
  "hover:bg-surface-2 sm:pointer-fine:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100",
);

function MemoRow({ memo, query, actions }: { memo: MemoEntry; query: string; actions: ItemActions }) {
  const router = useRouter();
  const [editing, setEditing] = useState(actions.editId === memo.id);
  const [draft, setDraft] = useState<MemoDraft>({
    moods: memo.moods,
    categories: memo.categories,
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
    <li id={`moment-${memo.id}`} className="moment-row group scroll-mt-20">
      <div className={cn(
        "moment-card min-w-0 rounded-xl px-3 sm:px-4",
        editing ? "bg-surface py-4 ring-2 ring-primary/20" :
          "bg-surface py-2 ring-1 ring-border/40 transition-colors hover:ring-primary/25",
      )}>
        {editing ? (
          <MemoEditor
            initialTitle={memo.title}
            images={memo.images}
            moods={draft.moods}
            onMoodsChange={(moods) => setDraft((d) => ({ ...d, moods }))}
            categories={draft.categories}
            onCategoriesChange={(categories) => setDraft((d) => ({ ...d, categories }))}
            content={draft.content}
            mentions={draft.mentions}
            onContentChange={(content, mentions) => setDraft((d) => ({ ...d, content, mentions }))}
            minute={draft.minute}
            onMinuteChange={(minute) => setDraft((d) => ({ ...d, minute }))}
            onSubmit={save}
            onCancel={() => {
              setEditing(false);
            }}
            submitLabel="保存"
          />
        ) : (
          <>
            <div className="-mt-1 -mr-1.5 flex items-start justify-between gap-1">
              <div className="flex min-h-9 min-w-0 flex-wrap items-center gap-1 sm:pointer-fine:min-h-7">
                <time className="mr-1 text-xs font-medium text-muted tabular-nums">{formatMinutes(memo.minute)}</time>
                <MemoBadges memo={memo} />
              </div>
              <div className="flex shrink-0 items-center text-muted">
                <button
                  type="button"
                  title="编辑"
                  aria-label="编辑"
                  disabled={saving}
                  onClick={() => {
                    setDraft({ moods: memo.moods, categories: memo.categories, content: memo.content, minute: memo.minute, mentions: memo.mentions });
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
                  subject={memo.title || memo.content.trim() || `${memo.date} · ${formatMinutes(memo.minute)}`}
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
            <MomentBody memo={memo} query={query} open={actions.target === memo.id || !!query}/>
          </>
        )}
      </div>
    </li>
  );
}

const previewHeight = 3 * 26; // 三行正文，展开前后使用相同的行高。

function MomentBody({ memo, query, open }: { memo: MemoEntry; query: string; open: boolean }) {
  const [expanded, setExpanded] = useState(open);
  const [overflow, setOverflow] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);

  // 按渲染后的高度判断，适配换行、Markdown 和不同屏宽。
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    const measure = () => setOverflow(el.scrollHeight > previewHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const full = expanded || !!query;
  const hasImages = memo.images.length > 0;
  const more = overflow || hasImages;
  const expandLabel = overflow ? (hasImages ? "展开全文和图片" : "展开全文") : "展开图片";
  function toggle() {
    if (full && preview.current && preview.current.getBoundingClientRect().top < 48) {
      preview.current.scrollIntoView({ block: "start" });
    }
    setExpanded(!full);
  }
  return (
    <div ref={preview} className="scroll-mt-24">
      <div
        id={`moment-body-${memo.id}`}
        style={{ maxHeight: full ? undefined : previewHeight }}
        className={cn(!full && "overflow-hidden", !full && more && "cursor-pointer")}
        onFocusCapture={() => { if (!full && overflow) setExpanded(true); }}
        onClick={e => {
          if (full || !more || (e.target as Element).closest("a,button") || window.getSelection()?.toString()) return;
          setExpanded(true);
        }}
      >
        <div ref={body} className="flow-root">
          {memo.title && <h3 className="text-[15px] leading-[26px] font-semibold wrap-anywhere">{memo.title}</h3>}
          {memo.content && <MemoMarkdown content={memo.content} mentions={memo.mentions} query={query}
            className="text-[15px] leading-[26px]"/>}
        </div>
      </div>
      {hasImages && <div id={`moment-images-${memo.id}`}>
        <MemoGallery images={memo.images} strip={!full}/>
      </div>}
      {more && !query && (
        <button type="button" aria-expanded={full} onClick={toggle}
          aria-controls={`moment-body-${memo.id}` + (hasImages ? ` moment-images-${memo.id}` : "")}
          className="mt-1 inline-flex min-h-7 items-center gap-1 text-xs font-medium text-primary hover:underline">
          {full ? "收起" : expandLabel}
          <ChevronDown size={13} className={cn("transition-transform", full && "rotate-180")}/>
        </button>
      )}
    </div>
  );
}

/** 顶部输入框：平时是一行，点开展开成编辑卡。时间默认“现在”，可以改 */
function Composer() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState<string>();
  const [moods, setMoods] = useState<Mood[]>([]);
  const [categories, setCategories] = useState<MemoCategory[]>([]);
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
    setTitle(undefined);
    setMoods([]);
    setCategories([]);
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
              initialTitle={title}
              onTitleChange={setTitle}
              moods={moods}
              onMoodsChange={setMoods}
              categories={categories}
              onCategoriesChange={setCategories}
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

function Empty({ searching, favorites, filtered }: { searching: boolean; favorites: boolean; filtered: boolean }) {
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
        {searching ? "没有找到匹配的记录" : favorites ? "还没有收藏" : filtered ? "这个分类还没有记录" : "还没有 Moments"}
      </p>
      <p className="mt-1 text-xs text-muted">
        {searching
          ? "换个关键词试试"
          : filtered
          ? "点击已选分类可以取消筛选"
          : favorites
          ? "点记录上的星标，把喜欢的瞬间留在这里"
          : "点上面的输入框，写下第一个想法"}
      </p>
    </div>
  );
}
