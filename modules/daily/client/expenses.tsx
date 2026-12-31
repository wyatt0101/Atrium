"use client";
import { useState } from "react";
import { brief, EntryEditor, Sheet, TransactionRow } from "@/core/finance/editor";
import { money, type DailyExpenses, type Entry } from "@/core/finance/model";

export function ExpenseMarkers({ finance, pxPerMin }: { finance: DailyExpenses; pxPerMin: number }) {
  const [selected, set] = useState<number>();
  const [entry, edit] = useState<Entry>();
  // 每小时的消费放在左侧两个整点之间，避开整点文字和任务区。
  const hours = new Map<number, { entries: Entry[]; sum: number }>();
  for (const item of finance.items) {
    const hour = Number(item.time.split(":")[0]);
    const group = hours.get(hour) ?? { entries: [], sum: 0 };
    group.entries.push(item);
    group.sum += item.cny;
    hours.set(hour, group);
  }
  const group = selected === undefined ? undefined : hours.get(selected);
  const options = finance.options;
  if (!options) return null;
  return (
    <>
      {Array.from(hours, ([hour, { entries, sum }]) => {
        const value = finance.hidden ? "•••" : brief(sum);
        const label = `${hour}:00–${hour+1}:00 · ${entries.length}笔消费 · ${finance.hidden ? value : money(sum)}`;
        return (
          <button
            key={hour}
            style={{ top: (hour * 60 + 30) * pxPerMin }}
            type="button"
            onClick={() => set(hour)}
            title={label}
            aria-label={label}
            className="absolute left-0 z-10 grid h-10 w-11 -translate-y-1/2 place-items-center"
          >
            <span className="rounded-md bg-success/10 px-0.5 py-1 text-[10px] font-semibold tabular-nums text-success hover:bg-success/20">
              {value.length <= 7 ? value : entries.length + "笔"}
            </span>
          </button>
        );
      })}
      {group && (
        <Sheet title={selected + "点消费 · " + (finance.hidden ? "••••" : money(group.sum))} close={() => set(undefined)}>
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
