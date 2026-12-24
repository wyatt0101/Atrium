"use client";
import { CalendarDays, Check, PencilLine } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { callApi } from "@/modules/daily/client/api";

export function ReviewDate({ date, today, label }: { date: string; today: string; label: string }) {
  const router = useRouter();
  return (
    <label className="relative flex items-center gap-1.5 rounded-xl px-2 py-2 text-sm font-medium text-primary hover:bg-primary/10 focus-within:ring-2">
      <CalendarDays size={15} />
      {label}
      <input
        type="date"
        className="absolute inset-0 size-full cursor-pointer opacity-0 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:size-full"
        aria-label="选择回顾日期"
        min="1900-01-01"
        max={today}
        value={date}
        onChange={(e) => {
          const value = e.target.value;
          if (value && value <= today && value >= "1900-01-01")
            router.push(value === today ? "/" : "/?date=" + value, { scroll: false });
        }}
      />
    </label>
  );
}

export function ReviewList({ children }: { children: ReactNode[] }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <ol>{expanded ? children : children.slice(0, 6)}</ol>
      {children.length > 6 && (
        <button
          type="button"
          className="mt-3 w-full rounded-xl py-2 text-sm text-primary hover:bg-surface-2"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "收起" : "展开全部 " + children.length + " 条记录"}
        </button>
      )}
    </>
  );
}

export function Reflection({ date, initial }: { date: string; initial: string }) {
  const router = useRouter();
  // 翻看其他日期时保留未保存的小结，仅存在当前页面内。
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const editing = Object.hasOwn(drafts, date);
  const draft = drafts[date] ?? initial;
  function setDraft(text: string) {
    setDrafts((prev) => ({ ...prev, [date]: text }));
  }
  function discard() {
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[date];
      return next;
    });
  }
  const [saving, setSaving] = useState(false);
  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      await callApi("/review/" + date, "PUT", { reflection: draft.trim() });
      discard();
      router.refresh();
    } catch {
      /* 失败时保留草稿 */
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="rounded-2xl bg-primary/[.055] px-4 py-3">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="flex items-center gap-2 font-medium">
          <PencilLine size={16} className="text-primary" />
          一日小结
        </span>
        {!editing && (
          <button type="button" className="py-1 text-primary" onClick={() => setDraft(initial)}>
            {initial ? "编辑" : "写小结"}
          </button>
        )}
      </div>
      {editing ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <textarea
            autoFocus
            aria-label="一日小结"
            disabled={saving}
            placeholder="这一天，有什么想留给自己？"
            rows={3}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="mt-3 w-full rounded-xl bg-surface p-3 text-base outline-primary sm:text-sm"
          />
          <div className="mt-2 flex justify-end gap-3 text-sm">
            <button type="button" disabled={saving} onClick={discard} className="px-2 text-muted">
              取消
            </button>
            <button type="submit" disabled={saving} className="rounded-xl bg-primary px-4 py-2 text-white">
              {saving ? "保存中…" : "保存小结"}
            </button>
          </div>
        </form>
      ) : (
        initial && <p className="mt-2 text-sm leading-6 whitespace-pre-wrap wrap-anywhere">{initial}</p>
      )}
    </div>
  );
}

export function Complete({
  id,
  title,
  date,
  carried,
}: {
  id: number;
  title: string;
  date: string;
  carried: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      aria-label={"完成" + title}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await callApi("/tasks/" + id, "PATCH", { status: "done", ...(carried ? { plannedDate: date } : {}) });
          router.refresh();
        } catch {
          /* callApi 已提示错误 */
        } finally {
          setBusy(false);
        }
      }}
      className="group -ml-2 grid size-9 shrink-0 place-items-center"
    >
      <span className="grid size-[18px] place-items-center rounded-md border border-muted/45 text-transparent transition group-hover:border-primary group-hover:text-primary group-disabled:bg-primary group-disabled:text-white">
        <Check size={14} />
      </span>
    </button>
  );
}

// 返回保留的页面或从另一台设备切回时，重新读取当天内容和金额显隐设置。
export function RefreshHome() {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => router.refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [router]);
  return null;
}
