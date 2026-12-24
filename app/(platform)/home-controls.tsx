"use client";
import { CalendarDays, Check } from "lucide-react";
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
