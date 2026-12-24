"use client";
import Image from "next/image";
import { useEffect, useState } from "react";
import { ArrowUpDown, Check, ChevronRight, Plus, Search, SlidersHorizontal, X } from "lucide-react";
import { Button, cn } from "@/core/ui";
import { kinds, labels, LibraryError, statuses, transition, type Item, type Kind, type Status } from "./model";
import { chip, icon, panel, Poster, progressLabel, request, Sheet, tap, types, url } from "./ui";
import { RatingControl, RatingLine } from "./rating";
import { Picker } from "./picker";
import { Editor, type Draft } from "./editor";

const sorts = { updatedAt: "最近更新", createdAt: "加入时间", rating: "我的评分" };
type Sort = keyof typeof sorts;
function Continue({
  item,
  onEdit,
  onAdvance,
  busy,
}: {
  item: Item;
  onEdit: (quick?: boolean) => void;
  onAdvance: () => void;
  busy: boolean;
}) {
  const { kind, progress, total } = item;
  const complete = kind === "movie" || !!(total && total === progress);
  return (
    <div
      className={cn(
        panel,
        "relative flex w-[88%] max-w-[344px] shrink-0 snap-start gap-3 p-3 sm:w-[322px]",
        kind === "movie"
          ? "bg-gradient-to-br from-violet-400/10 to-transparent"
          : kind === "book"
          ? "bg-gradient-to-br from-amber-500/10 to-transparent"
          : "bg-gradient-to-br from-teal-500/10 to-transparent",
      )}
    >
      <Poster className="w-[74px] text-xs" src={url(item)} kind={kind} title={item.title} />
      <div className="flex min-w-0 flex-1 flex-col justify-center">
        <button onClick={() => onEdit()} className="text-left after:absolute after:inset-0 after:rounded-3xl">
          <div className="truncate font-semibold">{item.title}</div>
          <div className="mt-1 text-xs text-muted">{progressLabel(item)}</div>
        </button>
        {kind !== "movie" && total != null && (
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-foreground/10">
            <div
              className={cn(
                "h-full rounded-full transition-[width] duration-300",
                kind === "tv" ? "bg-teal-500" : "bg-amber-500",
              )}
              style={{ width: (100 * progress) / total + "%" }}
            />
          </div>
        )}
        <button
          disabled={busy}
          onClick={complete || kind === "tv" ? onAdvance : () => onEdit(true)}
          className={cn(
            tap,
            "relative mt-3 flex min-h-8 items-center gap-1 self-start rounded-xl bg-surface shadow-card px-3 text-xs font-medium text-primary hover:bg-primary hover:text-white",
          )}
        >
          {complete ? (
            <>
              <Check size={14} />
              {kind === "book" ? "标记已读" : "标记已看"}
            </>
          ) : kind === "tv" ? (
            <>
              <Plus size={14} />1 集
            </>
          ) : (
            <>
              更新页码
              <ChevronRight size={14} />
            </>
          )}
        </button>
      </div>
    </div>
  );
}

function Welcome({ add }: { add: () => void }) {
  return (
    <section
      className={cn(
        panel,
        "relative isolate mt-6 flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-primary/5 via-surface to-surface text-center py-14 px-5 sm:py-20",
      )}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_50%_30%,rgba(138,129,227,0.14),transparent_65%)]"
      />
      <div aria-hidden className="mb-9 flex items-center justify-center">
        {(["book", "movie", "tv"] as const).map((kind, i) => {
          const Icon = icon[kind];
          return (
            <div
              key={kind}
              className={cn(
                "relative flex h-32 w-[90px] items-center justify-center overflow-hidden rounded-[14px] border border-white/50 text-white shadow-pop",
                i === 0
                  ? "translate-x-5 translate-y-2 -rotate-[16deg] bg-gradient-to-br from-[#e3ab69] to-[#bb6d56]"
                  : i === 1
                  ? "z-10 bg-gradient-to-br from-[#938bec] to-[#4545a9]"
                  : "-translate-x-5 translate-y-2 rotate-[16deg] bg-gradient-to-br from-[#78bdb1] to-[#37747c]",
              )}
            >
              <span className="absolute -right-8 -bottom-14 size-32 rounded-full bg-white/10 ring-1 ring-white/30" />
              <span className="absolute -top-6 -left-7 size-24 rotate-45 rounded-2xl border border-white/25" />
              <Icon size={34} strokeWidth={1.4} />
            </div>
          );
        })}
      </div>
      <h2 className="text-xl font-semibold tracking-tight">收藏第一部作品</h2>
      <p className="mt-2 text-sm text-muted leading-6">记下想看的电影、正在追的剧，或是手边的书。</p>
      <Button onClick={add} className="mt-6 px-6 py-3">
        <Plus size={17} />
        添加作品
      </Button>
    </section>
  );
}

export function Library({ initial, tmdb, selected }: { initial: Item[]; tmdb: boolean; selected?: Item }) {
  const [items, setItems] = useState(initial);
  const [kind, setKind] = useState<Kind>(selected?.kind ?? "movie");
  const [status, setStatus] = useState<Status>(selected?.status ?? "done");
  const [query, setQuery] = useState("");
  const [year, setYear] = useState(0),
    [minimum, setMinimum] = useState(0);
  const [sort, order] = useState<Sort>("updatedAt");
  const [sheet, open] = useState<"picker" | "filters" | "sort" | "">("");
  const [draft, edit] = useState<Draft | undefined>(selected ? { row: selected } : undefined);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [limit, setLimit] = useState(48);
  useEffect(() => {
    let active = true;
    function sync() {
      if (document.hidden || pending || draft || sheet) return;
      request<Item[]>("/items")
        .then((rows) => {
          if (active) setItems(rows);
        })
        .catch(() => {
          if (active) setError("无法同步收藏，请稍后刷新重试");
        });
    }
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      active = false;
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [pending, draft, sheet]);
  function close() {
    if (selected && location.search.includes("item=")) window.history.replaceState(null, "", "/m/library");
    open("");
    edit(undefined);
  }
  function reset() {
    setYear(0);
    setMinimum(0);
    setQuery("");
    setLimit(48);
  }
  const byType = items.filter((v) => v.kind === kind);
  const years = Array.from(new Set(byType.flatMap((v) => (v.year ? [v.year] : [])))).sort((a, b) => b - a);
  const results = byType
    .filter(
      (i) =>
        i.status === status &&
        (!year || i.year === year) &&
        (!minimum || (i.rating ?? 0) >= minimum) &&
        [i.title, i.creator, i.cast, i.isbn].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => (b[sort] ?? 0) - (a[sort] ?? 0) || b.updatedAt - a.updatedAt);
  const active = status === "active" ? [...results].sort((a, b) => b.updatedAt - a.updatedAt) : [];
  function replace(row: Item) {
    setItems((prev) => [row, ...prev.filter((i) => i.id !== row.id)]);
    setError("");
  }
  async function advance(item: Item) {
    if (pending) return;
    let next = { ...item };
    if (item.kind !== "movie" && (!item.total || item.progress < item.total)) {
      next.progress++;
      if (next.progress === item.total && window.confirm("已到最后一集，标记为已看吗？"))
        next = { ...next, ...transition(next, "done") };
    } else next = { ...item, ...transition(item, "done") };
    setPending(item.id);
    try {
      replace(
        await request<Item>("/items/" + item.id, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            updatedAt: item.updatedAt,
            progress: next.progress,
            status: next.status,
          }),
        }),
      );
    } catch (e) {
      setError((e as Error).message);
      await request<Item[]>("/items")
        .then(setItems)
        .catch(() => {});
    } finally {
      setPending("");
    }
  }
  const old = draft && "id" in draft.row ? draft.row : null;
  async function syncOnConflict(e: unknown): Promise<never> {
    if (e instanceof LibraryError && (e.status === 409 || e.status === 404)) {
      await request<Item[]>("/items")
        .then(setItems)
        .catch(() => {});
    }
    throw e;
  }
  async function save(body: FormData) {
    const row = await request<Item>(old ? "/items/" + old.id : "/items", {
      method: old ? "PATCH" : "POST",
      body,
    }).catch(syncOnConflict);
    replace(row);
    if (!old) {
      reset();
      setKind(row.kind);
      setStatus(row.status);
      order("updatedAt");
    }
    close();
  }
  async function remove() {
    if (!old) return;
    await request("/items/" + old.id + "?updatedAt=" + old.updatedAt, { method: "DELETE" }).catch(
      syncOnConflict,
    );
    setItems((prev) => prev.filter((v) => v.id !== old.id));
    close();
  }
  const add = () => open("picker");
  return (
    <div className="mx-auto max-w-[1180px] pb-10">
      <header className="mb-5 flex items-center justify-between gap-3 sm:mb-6">
        <div className="flex items-center gap-3">
          <h1 className="text-[29px] font-bold tracking-[-.045em] sm:text-[34px]">Library</h1>
          <span className="hidden text-sm text-muted sm:inline">我的影音书库</span>
        </div>
        <Button onClick={add} className="py-2.5 pl-3.5 pr-4 shadow-sm shadow-primary/15">
          <Plus size={18} />
          添加作品
        </Button>
      </header>
      <div className="mb-4 flex border-b border-border gap-2 sm:gap-7" role="group" aria-label="作品类型">
        {types.map((k) => {
          const Icon = icon[k];
          const current = kind === k;
          return (
            <button
              key={k}
              aria-pressed={current}
              onClick={() => {
                setKind(k);
                setStatus("done");
                reset();
              }}
              className={cn(
                tap,
                "relative flex flex-1 items-center justify-center gap-2 pb-3 text-[15px] font-semibold sm:flex-none sm:px-1",
                current ? "text-primary" : "text-muted hover:text-foreground",
              )}
            >
              <Icon size={18} strokeWidth={current ? 2.3 : 1.8} />
              {kinds[k]}
              <span
                className={cn(
                  "absolute bottom-[-1px] h-[3px] inset-x-2 rounded-full bg-primary transition-transform duration-200 sm:inset-x-0",
                  current ? "scale-x-100" : "scale-x-0",
                )}
              />
            </button>
          );
        })}
      </div>
      {error && (
        <button className="text-danger flex items-center gap-2 text-sm" onClick={() => setError("")}>
          {error}
          <X size={16} />
        </button>
      )}
      {!items.length ? (
        <Welcome add={add} />
      ) : (
        <>
          <section id="collection" className="space-y-5 sm:space-y-6">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div
                className="grid grid-cols-3 rounded-[15px] bg-foreground/[.045] p-1 lg:min-w-[296px]"
                role="group"
                aria-label="收藏状态"
              >
                {statuses.map((s) => (
                  <button
                    key={s}
                    aria-pressed={s === status}
                    onClick={() => {
                      setStatus(s);
                      setLimit(48);
                    }}
                    className={cn(
                      tap,
                      "flex items-center justify-center gap-2 rounded-xl px-2 py-2 text-sm",
                      s === status
                        ? "bg-surface font-semibold text-foreground shadow-sm ring-1 ring-border/40"
                        : "text-muted hover:text-foreground",
                    )}
                  >
                    {labels(kind)[s]}
                    <span className={cn("text-xs tabular-nums", s === status ? "text-primary" : "opacity-80")}>
                      {byType.filter((i) => i.status === s).length}
                    </span>
                  </button>
                ))}
              </div>
              <div className="flex min-w-0 items-center gap-2">
                <label className="flex flex-1 min-w-0 items-center gap-2 rounded-xl px-3 h-10 bg-surface border border-border/80 focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-primary/10 transition lg:w-52">
                  <Search size={16} className="text-muted shrink-0" />
                  <input
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setLimit(48);
                    }}
                    type="search"
                    className="min-w-0 flex-1 bg-transparent text-base placeholder:text-sm sm:text-sm outline-none"
                    placeholder="搜索我的收藏"
                  />
                </label>
                <button
                  onClick={() => open("filters")}
                  aria-label="筛选"
                  className={cn(
                    tap,
                    "flex items-center justify-center gap-2 text-sm px-3 h-10 rounded-xl border hover:text-primary",
                    year || minimum
                      ? "text-primary bg-primary/10 border-primary/20"
                      : "border-border/80 bg-surface",
                  )}
                >
                  <SlidersHorizontal size={16} />
                  <span className="hidden sm:block">筛选</span>
                </button>
                <button
                  onClick={() => open("sort")}
                  aria-label="排序"
                  title={sorts[sort]}
                  className={cn(
                    tap,
                    "flex items-center justify-center gap-2 text-sm px-3 h-10 rounded-xl border border-border/80 bg-surface hover:text-primary",
                    sort !== "updatedAt" && "text-primary",
                  )}
                >
                  <ArrowUpDown size={16} />
                  <span className="hidden sm:block">{sorts[sort]}</span>
                </button>
              </div>
            </div>
            {year || minimum ? (
              <button
                onClick={() => {
                  setYear(0);
                  setMinimum(0);
                }}
                className="flex items-center gap-1 text-primary text-sm"
              >
                {[year && year + " 年", minimum && minimum + " 星及以上"].filter(Boolean).join(" · ")}
                <X size={16} />
              </button>
            ) : null}
            {!!active.length && (
              <section>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="font-semibold text-lg">{kind === "book" ? "继续阅读" : "继续观看"}</h2>
                </div>
                <div className="flex overflow-x-auto snap-x gap-3 thin-scroll pb-3">
                  {active.map((i) => (
                    <Continue
                      key={i.id}
                      item={i}
                      busy={!!pending}
                      onAdvance={() => advance(i)}
                      onEdit={(quick) => edit({ row: i, quick })}
                    />
                  ))}
                </div>
              </section>
            )}
            {!results.length ? (
              <div className={cn(panel, "py-14 text-center text-sm text-muted")}>
                {year || minimum || query.trim() ? (
                  <>
                    <p>没有符合条件的作品</p>
                    <Button onClick={reset} variant="soft" className="mt-4">
                      清除筛选
                    </Button>
                  </>
                ) : (
                  <>
                    <p>
                      还没有「{labels(kind)[status]}」的{kinds[kind]}
                    </p>
                    <Button onClick={add} variant="soft" className="mt-4">
                      添加作品
                    </Button>
                  </>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-x-3 gap-y-6 sm:grid-cols-4 sm:gap-x-5 sm:gap-y-8 lg:grid-cols-5 xl:grid-cols-6">
                {results.slice(0, limit).map((i) => (
                  <button
                    key={i.id}
                    onClick={() => edit({ row: i })}
                    className={cn(
                      tap,
                      "group flex min-w-0 flex-col items-stretch rounded-xl text-left focus-visible:outline-offset-4 focus-visible:outline-primary",
                    )}
                  >
                    <Poster
                      kind={i.kind}
                      title={i.title}
                      src={url(i)}
                      className="w-full shadow-[0_4px_10px_-4px_#14173430,0_1px_2px_#1417341a] ring-1 ring-black/5 transition duration-300 motion-safe:group-hover:-translate-y-1 group-hover:shadow-pop dark:ring-white/10"
                    />
                    <div className="mt-3 truncate font-semibold text-sm leading-tight sm:text-[15px] group-hover:text-primary">
                      {i.title}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-1 text-xs text-muted tabular-nums">
                      {i.rating ? (
                        <RatingLine rating={i.rating} />
                      ) : (
                        <span className="truncate">{i.creator || i.year || labels(kind)[i.status]}</span>
                      )}
                      {i.year && (i.rating || i.creator) && <span className="hidden xl:inline">{i.year}</span>}
                    </div>
                  </button>
                ))}
              </div>
            )}
            {results.length > limit && (
              <div className="text-center">
                <Button variant="soft" onClick={() => setLimit((n) => n + 48)}>
                  查看更多
                </Button>
              </div>
            )}
          </section>
        </>
      )}
      <footer className="mt-12 flex flex-wrap items-center justify-between gap-3 text-[11px] leading-5 text-muted pt-5 border-t border-border/70">
        <div className="flex items-center gap-3">
          资料来源
          <a href="https://www.themoviedb.org/" target="_blank" rel="noreferrer">
            <Image src="/tmdb.svg" width={88} height={12} alt="TMDB" unoptimized />
          </a>
          <a href="https://openlibrary.org/" target="_blank" rel="noreferrer">
            Open Library
          </a>
        </div>
        <p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
      </footer>
      {sheet === "picker" && (
        <Picker
          initial={kind}
          items={items}
          tmdb={tmdb}
          close={close}
          select={(row, warning) => {
            open("");
            edit({ row, warning });
          }}
          edit={(row) => {
            open("");
            edit({ row });
          }}
        />
      )}
      {draft && <Editor draft={draft} close={close} save={save} remove={remove} />}
      {sheet === "sort" && (
        <Sheet title="排序" close={close}>
          <div className="px-5 pb-6">
            {(Object.keys(sorts) as Sort[]).map((k) => (
              <button
                key={k}
                onClick={() => {
                  order(k);
                  close();
                }}
                className={cn(
                  "flex justify-between w-full rounded-xl p-3.5 text-sm hover:bg-surface-2",
                  sort === k && "bg-primary/5 text-primary font-medium",
                )}
              >
                {sorts[k]}
                {sort === k && <Check size={18} />}
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {sheet === "filters" && (
        <Sheet title="筛选收藏" close={close}>
          <div className="px-5 pb-5 space-y-4 overflow-y-auto">
            <h3 className="text-sm font-medium">发行年份</h3>
            <div className="flex flex-wrap gap-2">
              {[0, ...years].map((y) => (
                <button
                  key={y}
                  onClick={() => setYear(y)}
                  className={cn(chip, y === year ? "bg-primary text-white" : "bg-surface-2")}
                >
                  {y || "不限"}
                </button>
              ))}
            </div>
            <RatingControl rating={minimum || null} onChange={(value) => setMinimum(value ?? 0)} minimum />
            <div className="flex gap-2">
              <Button
                variant="soft"
                onClick={() => {
                  setYear(0);
                  setMinimum(0);
                }}
              >
                重置
              </Button>
              <Button className="flex-1" onClick={close}>
                查看 {results.length} 部作品
              </Button>
            </div>
          </div>
        </Sheet>
      )}
    </div>
  );
}
