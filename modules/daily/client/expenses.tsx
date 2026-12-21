"use client";
import { Wallet } from "lucide-react";
import { useState } from "react";
import { brief, EntryEditor, Sheet, TransactionRow, Visibility } from "@/core/finance/editor";
import { money, shanghai, type DailyExpenses, type Entry } from "@/core/finance/model";
import { Button } from "@/core/ui";

export function ExpenseDock({ date, finance }: { date: string; finance: DailyExpenses }) {
  const [open, setOpen] = useState(false);
  if (!finance.options) return null;
  return (
    <>
      {date <= shanghai().date && (
        <Button className="h-9 rounded-full bg-teal-600 px-3 text-white" onClick={() => setOpen(true)}>
          <Wallet size={15} />
          记一笔
        </Button>
      )}
      <Visibility hidden={finance.hidden} />
      {open && <EntryEditor options={finance.options} date={date} close={() => setOpen(false)} />}
    </>
  );
}

export function ExpenseMarkers({ finance, pxPerMin }: { finance: DailyExpenses; pxPerMin: number }) {
  const [selected, set] = useState<number>();
  const [entry, edit] = useState<Entry>();
  const clusters: { top: number; entries: Entry[]; sum: number }[] = [];
  for (const item of finance.items) {
    const [h, m] = item.time.split(":").map(Number);
    const top = Math.max(13, Math.min((h * 60 + m) * pxPerMin, 1440 * pxPerMin - 13));
    const previous = clusters.at(-1);
    if (previous && top - previous.top < 28) {
      previous.entries.push(item);
      previous.sum += item.cny;
    } else clusters.push({ top, entries: [item], sum: item.cny });
  }
  const group = clusters.find((c) => c.entries[0].id === selected);
  const options = finance.options;
  if (!options) return null;
  return (
    <>
      {clusters.map((c) => {
        const first = c.entries[0],
          value = finance.hidden ? "•••" : brief(c.sum);
        return (
          <button
            key={first.id}
            style={{ top: c.top }}
            type="button"
            onClick={() => set(first.id)}
            aria-label={first.time + " 消费 " + value}
            className="absolute right-1 z-10 h-6 w-16 -translate-y-1/2 truncate rounded-lg bg-teal-500/15 px-1 text-[11px] font-semibold tabular-nums text-teal-700 hover:bg-teal-500/25 dark:text-teal-300"
          >
            {c.entries.length > 1 ? c.entries.length + "笔 · " : ""}
            {value}
          </button>
        );
      })}
      {group && (
        <Sheet title={"消费 · " + (finance.hidden ? "••••" : money(group.sum))} close={() => set(undefined)}>
          {group.entries.map((e) => (
            <TransactionRow
              key={e.id}
              entry={e}
              options={options}
              hidden={finance.hidden}
              edit={() => {
                set(undefined);
                edit(e);
              }}
            />
          ))}
        </Sheet>
      )}
      {entry && <EntryEditor options={options} date={entry.date} entry={entry} close={() => edit(undefined)} />}
    </>
  );
}
