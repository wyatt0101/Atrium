import { useState, useEffect, type RefObject } from "react";
import { AtSign, X } from "lucide-react";
import type { Mention } from "@/core/data/mentions";

type Choice = {
  id: string;
  title: string;
  kind: "movie" | "tv" | "book";
  year: number | null;
  creator: string;
};
const types = { movie: "电影", tv: "电视剧", book: "书籍" };

// 只移动编辑范围外的链接。修改 @标题 本身会让它恢复成普通文本。
export function moveMentions(before: string, after: string, links: Mention[]) {
  let left = 0;
  while (left < before.length && before[left] === after[left]) left++;
  let right = before.length;
  const delta = after.length - before.length;
  while (right > left && right + delta > left && before[right - 1] === after[right + delta - 1]) right--;
  return links.flatMap((link) => {
    if (link.start + link.title.length + 1 <= left) return [link];
    if (link.start >= right) return [{ ...link, start: link.start + delta }];
    return [];
  });
}

export type InputCursor = {
  selection: () => { start: number; end: number };
  focus: (pos: number) => void;
};

export function useMentionInput(
  area: RefObject<HTMLTextAreaElement | HTMLInputElement | null>,
  content: string,
  links: Mention[],
  change: (value: string, links: Mention[]) => void,
  busy: boolean,
  compact = false,
  cursor?: RefObject<InputCursor | null>,
) {
  const [range, select] = useState<{ start: number; end: number } | null>(null);
  const [choices, setChoices] = useState<Choice[]>();
  const [error, setError] = useState(false);
  const show = !!range && !busy;
  useEffect(() => {
    if (!show || choices) return;
    const controller = new AbortController();
    fetch("/api/m/library/choices", { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const rows = await res.json();
        if (!controller.signal.aborted) setChoices(rows);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [show, choices]);
  function update(value: string, end: number) {
    const next = moveMentions(content, value, links);
    change(value, next);
    const start = Math.max(value.lastIndexOf("@", end - 1), value.lastIndexOf("＠", end - 1));
    if (
      start < 0 ||
      end <= start ||
      end - start > 241 ||
      /[\n\r]/.test(value.slice(start, end)) ||
      /[A-Za-z0-9._%+-]/.test(value[start - 1] ?? "") ||
      next.some((m) => m.start === start)
    ) {
      select(null);
      return;
    }
    setError(false);
    select({ start, end });
  }
  function focus(pos: number) {
    requestAnimationFrame(() => {
      if (cursor?.current) return cursor.current.focus(pos);
      area.current?.focus({ preventScroll: true });
      area.current?.setSelectionRange(pos, pos);
    });
  }
  function choose(item: Choice) {
    if (!range) return;
    const { start, end } = range;
    const prefix = content.slice(0, start) + "@" + item.title + " ";
    const value = prefix + content.slice(end);
    const next = moveMentions(content, value, links);
    next.push({ start, itemId: item.id, title: item.title });
    change(
      value,
      next.sort((a, b) => a.start - b.start),
    );
    select(null);
    focus(prefix.length);
  }
  const q = range
    ? content
        .slice(range.start + 1, range.end)
        .toLowerCase()
        .trim()
    : "";
  const matches = choices
    ?.filter((c) => [c.title, c.creator, c.year].join(" ").toLowerCase().includes(q))
    .slice(0, 12);
  const button = (
    <button
      type="button"
      disabled={busy}
      onMouseDown={(e) => e.preventDefault()}
      aria-label="关联作品"
      title="关联作品"
      onClick={() => {
        const selection = cursor?.current?.selection();
        const start = selection?.start ?? area.current?.selectionStart ?? content.length;
        const prefix =
          content.slice(0, start) + (/[A-Za-z0-9._%+-]$/.test(content.slice(0, start)) ? " @" : "@");
        update(prefix + content.slice(selection?.end ?? area.current?.selectionEnd ?? start), prefix.length);
        focus(prefix.length);
      }}
      className="flex gap-1 items-center rounded-xl p-2 text-sm text-primary hover:bg-primary/10"
    >
      <AtSign size={16} />
      {!compact && "作品"}
    </button>
  );
  const panel = show && (
    <div className="rounded-xl border border-border bg-surface p-2 shadow-card">
      <div className="flex items-center justify-between pl-2 text-xs text-muted">
        关联 Library 作品
        <button type="button" aria-label="关闭作品候选" className="p-1" onClick={() => select(null)}>
          <X size={16} />
        </button>
      </div>
      <div className="max-h-44 overflow-y-auto overscroll-contain">
        {matches?.map((m) => (
          <button
            type="button"
            key={m.id}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => choose(m)}
            className="flex w-full gap-2 items-center rounded-lg p-2 text-left hover:bg-primary/10"
          >
            <span className="text-xs text-primary shrink-0">{types[m.kind]}</span>
            <span className="text-sm truncate">{m.title}</span>
            <span className="ml-auto text-xs text-muted truncate">
              {[m.year, m.creator].filter(Boolean).join(" · ")}
            </span>
          </button>
        ))}
        {!matches?.length && (
          <p className="text-xs text-muted p-2">
            {error
              ? "暂时无法读取收藏，请稍后重试"
              : !choices
              ? "正在读取收藏…"
              : !choices.length
              ? "请先在 Library 添加作品"
              : "没有匹配的作品"}
          </p>
        )}
      </div>
    </div>
  );
  return { button, panel, update, close: () => select(null) };
}
