import { useEffect, useRef, useState } from "react";
import { ArrowRight, LoaderCircle, PenLine, Search } from "lucide-react";
import { Button } from "@/core/ui";
import { blank, kinds, type Item, type Kind, type Result } from "./model";
import type { Match } from "./sources";
import { bookDetails, searchBooks } from "./books";
import { field, Poster, preview, request, Sheet, TypeBar, types } from "./ui";

export function Picker({
  initial,
  items,
  filmSearchEnabled,
  close,
  select,
  edit,
}: {
  initial: Kind;
  items: Item[];
  filmSearchEnabled: boolean;
  close: () => void;
  select: (v: Result, warning?: string) => void;
  edit: (item: Item) => void;
}) {
  const [kind, setKind] = useState(initial);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Match[]>();
  const [loading, setLoading] = useState("");
  const [error, setError] = useState("");
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const online = kind === "book" || filmSearchEnabled;
  function reset() {
    pending.current?.abort();
    setError("");
    setLoading("");
    setResults(undefined);
  }
  async function lookup() {
    if (!q.trim() || !online) return;
    reset();
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    setLoading("search");
    try {
      const data = kind === "book"
        ? await searchBooks(q.trim(), signal)
        : await request<Match[]>("/search?" + new URLSearchParams({ kind, q: q.trim() }), { signal });
      if (!signal.aborted) setResults(data);
    } catch (e) {
      if (!signal.aborted) setError((e as Error).message);
    } finally {
      if (!signal.aborted) setLoading("");
    }
  }
  async function choose(match: Match) {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    const id = match.externalId!;
    const existing = items.find((i) => i.kind === kind && i.externalId === id);
    if (existing) return edit(existing);
    setLoading(id);
    try {
      const details = kind === "book"
        ? await bookDetails(id, match.edition || "", signal)
        : await request<Partial<Result>>("/details?" + new URLSearchParams({ kind, id }), { signal });
      if (!signal.aborted) {
        const row = { ...match, ...details };
        if (kind === "book" && match.poster && row.poster !== match.poster) row.alternatePoster = match.poster;
        select(row);
      }
    } catch {
      if (!signal.aborted) select(match, "部分资料未能获取，可手动补充。");
    }
  }
  return (
    <Sheet
      title="添加作品"
      close={() => {
        reset();
        close();
      }}
    >
      <div className="thin-scroll min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-6 pb-6 space-y-4">
        <TypeBar
          current={kind}
          types={types}
          onChange={(k) => {
            reset();
            setKind(k);
          }}
        />
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (online) void lookup();
            else select({ ...blank(kind), title: q.trim() });
          }}
        >
          <input
            type="search"
            maxLength={150}
            className={field}
            placeholder={online ? "搜索" + kinds[kind] + "名称" : "输入" + kinds[kind] + "名称"}
            value={q}
            onChange={(e) => {
              reset();
              setQ(e.target.value);
            }}
          />
          {online ? (
            <Button type="submit" disabled={!!loading || !q.trim()} aria-label="搜索作品" className="shrink-0">
              {loading === "search" ? (
                <LoaderCircle size={18} className="animate-spin" />
              ) : (
                <Search size={18} />
              )}
            </Button>
          ) : (
            <Button className="shrink-0" type="submit">
              下一步
            </Button>
          )}
        </form>
        {!online && (
          <p className="text-sm leading-6 text-muted">
            影视搜索暂未启用。可以直接输入片名，手动填写资料和上传封面。
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        {results?.length === 0 && (
          <p className="text-sm text-muted">没有找到匹配的作品，试试原名或手动添加。</p>
        )}
        {online && (
          <button
            className="flex w-full items-center gap-2 rounded-2xl bg-primary/6 p-3 text-sm font-medium text-primary hover:bg-primary/10"
            onClick={() => {
              reset();
              select({ ...blank(kind), title: q.trim() });
            }}
          >
            <PenLine size={16} />
            手动添加{kinds[kind]}
            <ArrowRight size={16} className="ml-auto" />
          </button>
        )}
        <div className="divide-y divide-border/60">
          {results?.map((m) => (
            <button
              key={m.externalId}
              disabled={!!loading}
              onClick={() => choose(m)}
              className="flex w-full items-center gap-3.5 py-3 text-left transition hover:text-primary active:bg-primary/5"
            >
              <Poster src={preview(m)} kind={kind} title={m.title} className="w-[52px] rounded-lg text-[9px]" />
              <div className="min-w-0 flex-1">
                <div className="line-clamp-2 font-semibold text-[15px]">{m.title}</div>
                <div className="truncate mt-1 text-xs text-muted">
                  {!m.poster && <span className="mr-1.5">暂无封面</span>}
                  {[m.year, m.creator || m.description].filter(Boolean).join(" · ")}
                </div>
              </div>
              {loading === m.externalId ? (
                <LoaderCircle className="animate-spin" size={17} />
              ) : items.some((i) => i.kind === kind && i.externalId === m.externalId) ? (
                <span className="text-xs text-primary">已收藏</span>
              ) : (
                <ArrowRight size={16} />
              )}
            </button>
          ))}
        </div>
      </div>
    </Sheet>
  );
}
