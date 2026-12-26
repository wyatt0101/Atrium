import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarPlus, Check, ChevronDown } from "lucide-react";
import { Button } from "@/core/ui";
import { today } from "../daily/date";
import { callApi } from "../daily/client/api";
import type { Item } from "./model";

export function AddToDaily({ item }: { item: Item }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [detail, setDetail] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const prefix = item.kind === "book" ? "阅读 " : "观看 ";

  async function add() {
    if (!date || busy) return;
    setBusy(true);
    setError("");
    try {
      await callApi("/tasks", "POST", {
        title: (prefix + "@" + item.title + " " + detail.trim()).trimEnd(),
        mentions: [{ itemId: item.id, start: prefix.length }],
        plannedDate: date,
      }, { inlineError: true });
      setSaved(date);
      setDetail("");
      setOpen(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "添加失败，请稍后再试");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 text-sm">
      <button type="button" disabled={busy} aria-expanded={open}
        className="flex w-full items-center gap-2 py-1 text-primary hover:underline"
        onClick={() => {
          if (!open) {
            setDate(today());
            setError("");
            setSaved("");
          }
          setOpen(!open);
        }}>
        <CalendarPlus size={16} />加入 Daily
        <ChevronDown size={16} className={"ml-auto transition " + (open ? "rotate-180" : "")} />
      </button>
      {open && (
        <div className="space-y-3 rounded-2xl bg-surface-2 p-3">
          <p className="wrap-anywhere">{prefix}<span className="font-medium text-primary">@{item.title}</span></p>
          <input aria-label="任务补充" value={detail} disabled={busy}
            placeholder={item.kind === "book" ? "例如 第三章（可选）" : item.kind === "tv" ? "例如 第 8 集（可选）" : "补充任务内容（可选）"}
            onChange={(e) => setDetail(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void add();
              }
            }}
            className="w-full rounded-xl bg-surface px-3 py-2 text-base outline-primary" />
          <div className="flex flex-wrap items-center gap-2">
            <input aria-label="任务日期" type="date" value={date} disabled={busy}
              onChange={(e) => setDate(e.target.value)}
              className="min-w-0 flex-1 rounded-xl bg-surface px-2 py-2 text-base [color-scheme:light_dark]" />
            <Button disabled={!date || busy} onClick={add}>{busy ? "添加中…" : "添加任务"}</Button>
          </div>
          {error && <p role="alert" className="text-danger">{error}</p>}
        </div>
      )}
      {saved && (
        <Link className="flex items-center gap-2 rounded-xl bg-success/10 p-3 text-success" href={"/m/daily/day/" + saved}>
          <Check size={16} />已加入 {saved}<span className="ml-auto">查看任务 →</span>
        </Link>
      )}
    </div>
  );
}
