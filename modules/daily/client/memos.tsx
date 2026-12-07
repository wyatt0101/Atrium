"use client";

import { Pencil, Search, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type KeyboardEvent } from "react";
import { Button, Card, cn, Input } from "@/core/ui";
import { formatDateLabel, formatTime } from "../date";
import type { Memo } from "../schema";
import { callApi } from "./api";

const textareaClass =
  "w-full resize-y rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20";

/** 写一条随手记。Ctrl/⌘ + Enter 快速保存 */
export function MemoComposer() {
  const router = useRouter();
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!content.trim() || busy) return;
    setBusy(true);
    try {
      await callApi("/memos", "POST", { content });
      setContent("");
      router.refresh();
    } catch {
      // 错误已在 callApi 里提示
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        void submit();
      }}
      className="space-y-2"
    >
      <textarea
        value={content}
        onChange={(e) => setContent(e.target.value)}
        onKeyDown={(e: KeyboardEvent) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void submit();
        }}
        rows={3}
        placeholder="此刻在想什么？（Ctrl/⌘ + Enter 保存）"
        className={textareaClass}
      />
      <div className="flex justify-end">
        <Button type="submit" disabled={busy || !content.trim()}>
          记下来
        </Button>
      </div>
    </form>
  );
}

/** 单条随手记：显示、编辑、删除 */
function MemoItem({ memo, showDate, onDeleted }: { memo: Memo; showDate?: boolean; onDeleted?: (id: number) => void }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(memo.content);
  const [content, setContent] = useState(memo.content);

  async function save() {
    if (!draft.trim()) return;
    try {
      await callApi(`/memos/${memo.id}`, "PATCH", { content: draft });
      setContent(draft.trim());
      setEditing(false);
      router.refresh();
    } catch {}
  }

  async function remove() {
    if (!confirm("确定删除这条随手记吗？")) return;
    try {
      await callApi(`/memos/${memo.id}`, "DELETE");
      onDeleted?.(memo.id);
      router.refresh();
    } catch {}
  }

  return (
    <li className="group py-3">
      <div className="mb-1 flex items-center justify-between text-xs text-muted">
        <span>
          {showDate && `${formatDateLabel(memo.date)} `}
          {formatTime(memo.createdAt)}
        </span>
        {!editing && (
          <span className="flex gap-1 opacity-60 transition group-hover:opacity-100">
            <button type="button" title="编辑" aria-label="编辑" onClick={() => setEditing(true)} className="rounded p-1 hover:bg-border/60">
              <Pencil className="size-3.5" />
            </button>
            <button type="button" title="删除" aria-label="删除" onClick={remove} className="rounded p-1 hover:bg-border/60 hover:text-danger">
              <Trash2 className="size-3.5" />
            </button>
          </span>
        )}
      </div>
      {editing ? (
        <div className="space-y-2">
          <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} className={textareaClass} autoFocus />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => { setDraft(content); setEditing(false); }}>
              取消
            </Button>
            <Button onClick={save} disabled={!draft.trim()}>
              保存
            </Button>
          </div>
        </div>
      ) : (
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{content}</p>
      )}
    </li>
  );
}

/** 简单列表（今日页、总结页用） */
export function MemoList({ memos, empty }: { memos: Memo[]; empty: string }) {
  if (memos.length === 0) return <p className="py-2 text-sm text-muted">{empty}</p>;
  return (
    <ul className="divide-y divide-border">
      {memos.map((m) => (
        <MemoItem key={`${m.id}-${m.updatedAt.valueOf()}`} memo={m} />
      ))}
    </ul>
  );
}

/** 时间线：按日期分组 + 加载更多 + 搜索 */
export function MemoTimeline({ initial, pageSize }: { initial: Memo[]; pageSize: number }) {
  const [more, setMore] = useState<Memo[]>([]);
  const [hasMore, setHasMore] = useState(initial.length >= pageSize);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Memo[] | null>(null);
  const [deleted, setDeleted] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(false);

  // 接口返回的日期是字符串，转成 Date
  const revive = (list: Memo[]) => list.map((m) => ({ ...m, createdAt: new Date(m.createdAt), updatedAt: new Date(m.updatedAt) }));

  const seen = new Set(initial.map((m) => m.id));
  const timeline = [...initial, ...more.filter((m) => !seen.has(m.id))];
  const shown = (results ?? timeline).filter((m) => !deleted.has(m.id));

  async function loadMore() {
    const last = timeline.at(-1);
    if (!last) return;
    setLoading(true);
    try {
      const page = revive(await callApi<Memo[]>(`/memos?before=${last.id}`));
      setMore((prev) => [...prev, ...page]);
      setHasMore(page.length >= pageSize);
    } catch {
    } finally {
      setLoading(false);
    }
  }

  async function search(e: FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q) return setResults(null);
    setLoading(true);
    try {
      setResults(revive(await callApi<Memo[]>(`/memos?q=${encodeURIComponent(q)}`)));
    } catch {
    } finally {
      setLoading(false);
    }
  }

  // 按日期分组（列表已按时间倒序）
  const groups: Array<{ date: string; memos: Memo[] }> = [];
  for (const m of shown) {
    const g = groups.at(-1);
    if (g?.date === m.date) g.memos.push(m);
    else groups.push({ date: m.date, memos: [m] });
  }

  return (
    <div className="space-y-4">
      <form onSubmit={search} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜索随手记…" className="pl-9" />
        </div>
        <Button type="submit" disabled={loading}>
          搜索
        </Button>
        {results && (
          <Button variant="ghost" onClick={() => { setQuery(""); setResults(null); }}>
            <X className="size-4" />
            清除
          </Button>
        )}
      </form>

      {results && <p className="text-sm text-muted">找到 {shown.length} 条包含「{query.trim()}」的记录{shown.length >= pageSize && "（只显示最近的 " + pageSize + " 条）"}</p>}

      {groups.length === 0 ? (
        <Card>
          <p className="text-sm text-muted">{results ? "没有找到匹配的记录" : "还没有随手记，在上面写下第一条吧"}</p>
        </Card>
      ) : (
        groups.map((g) => (
          <Card key={g.date}>
            <h2 className="text-sm font-medium">{formatDateLabel(g.date)}</h2>
            <ul className="divide-y divide-border">
              {g.memos.map((m) => (
                <MemoItem
                  key={`${m.id}-${m.updatedAt.valueOf()}`}
                  memo={m}
                  onDeleted={(id) => setDeleted((prev) => new Set(prev).add(id))}
                />
              ))}
            </ul>
          </Card>
        ))
      )}

      {!results && hasMore && (
        <div className="flex justify-center">
          <Button variant="ghost" onClick={loadMore} disabled={loading} className={cn(loading && "opacity-50")}>
            {loading ? "加载中…" : "加载更早的记录"}
          </Button>
        </div>
      )}
    </div>
  );
}
