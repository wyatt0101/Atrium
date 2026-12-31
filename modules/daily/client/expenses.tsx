"use client";
import { useState } from "react";
import { brief, EntryEditor, Sheet, TransactionRow } from "@/core/finance/editor";
import { kinds, money, type Flow, type DailyFinance, type Entry } from "@/core/finance/model";

type Hour = { entries: Entry[]; sums: Partial<Record<Flow, number>> };

export function FinanceMarkers({ finance, pxPerMin }: { finance: DailyFinance; pxPerMin: number }) {
  const [selected, set] = useState<number>();
  const [entry, edit] = useState<Entry>();
  // 左侧刻度栏每小时一个入口，收支分别汇总，避免相互抵消。
  const hours = new Map<number, Hour>();
  for (const item of finance.items) {
    if (item.kind === "transfer") continue;
    const hour = Number(item.time.split(":")[0]);
    const group: Hour = hours.get(hour) ?? { entries: [], sums: {} };
    group.entries.push(item);
    group.sums[item.kind] = (group.sums[item.kind] ?? 0) + item.cny;
    hours.set(hour, group);
  }
  const group = selected === undefined ? undefined : hours.get(selected);
  const options = finance.options;
  if (!options) return null;
  function amounts(sums: Hour["sums"], full = false) {
    return (["income", "expense"] as const).flatMap(kind => {
      const sum = sums[kind];
      if (sum === undefined) return [];
      const sign = kind === "income" ? "+" : "−";
      const value = finance.hidden ? "•••" : full ? money(sum) : brief(sum);
      // 刻度栏优先保留分，较长时省略货币符号，明细里始终显示完整金额。
      const text = !full && value.length > 6 ? value.slice(1) : value;
      return [{ kind, text: sign + text }];
    });
  }
  return (
    <>
      {Array.from(hours, ([hour, { entries, sums }]) => {
        const detail = amounts(sums, true).map(({kind, text}) => kinds[kind] + " " + text).join("，");
        const label = `${hour}:00–${hour+1}:00 · ${entries.length}笔 · ${detail}`;
        return (
          <button
            key={hour}
            style={{ top: (hour * 60 + 30) * pxPerMin }}
            type="button"
            onClick={() => set(hour)}
            title={label}
            aria-label={label}
            className="absolute left-0 z-10 flex h-10 w-11 -translate-y-1/2 flex-col items-center justify-center gap-0.5"
          >
            {amounts(sums).map(({kind, text}) => (
              <span key={kind} className={`rounded-md px-0.5 py-0.5 ${text.length > 7 ? "text-[9px]" : "text-[10px]"} leading-3 font-semibold tracking-tight tabular-nums ${kind === "income"
                ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}>
                {text}
              </span>
            ))}
          </button>
        );
      })}
      {group && (
        <Sheet title={selected + "点收支"} close={() => set(undefined)}>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium tabular-nums">
            {amounts(group.sums, true).map(({kind, text}) =>
              <span key={kind} className={kind === "income" ? "text-success" : "text-danger"}>{kinds[kind]} {text}</span>
            )}
          </div>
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
