"use client";

import { useId, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { Button, Card, cn } from "@/core/ui";
import { money, parseDecimal, type Entry } from "@/core/finance/model";
import { TransactionRow } from "@/core/finance/editor";
import { byDay, totals, type View } from "./ledger";
import { Empty, heading, type Drill } from "./charts";

type Edit = (e: Entry) => void;
export function Rows({ entries, book, edit }: { entries: Entry[]; book: View; edit: Edit }) {
  return entries.length ? (
    <div className="divide-y divide-border/60">
      {entries.map((e) => (
        <TransactionRow key={e.id} entry={e} options={book} edit={() => edit(e)} />
      ))}
    </div>
  ) : (
    <Empty>还没有流水</Empty>
  );
}

export function DaySection({
  date,
  entries,
  book,
  edit,
}: {
  date: string;
  entries: Entry[];
  book: View;
  edit: Edit;
}) {
  const t = totals(entries);
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <b className={heading}>{date}</b>
        <div className="flex flex-wrap gap-2 text-xs tabular-nums text-muted">
          <span>收 {money(t.income)}</span>
          <span>支 {money(t.expense)}</span>
          <span>余 {money(t.income - t.expense)}</span>
        </div>
      </div>
      <Rows {...{ book, entries, edit }} />
    </div>
  );
}

const presets = [
  ["不限", "", ""],
  ["≤ 50", "", "50"],
  ["50 – 200", "50", "200"],
  ["200 – 500", "200", "500"],
  ["≥ 500", "500", ""],
];
type Range = { min: string; max: string };
const all = { min: "", max: "" };
function bounds({ min, max }: Range) {
  const low = min ? parseDecimal(min, 2) : 0;
  const high = max ? parseDecimal(max, 2) : Infinity;
  const error = !(low >= 0 && high >= 0)
    ? "金额须为非负数，最多两位小数"
    : low > high
    ? "最低金额不能超过最高金额"
    : "";
  return { error, match: (e: Entry) => e.cny >= low && e.cny <= high };
}
function caption({ min, max }: Range) {
  if (min && max) return "¥" + min + " – " + max;
  if (min) return "≥ ¥" + min;
  if (max) return "≤ ¥" + max;
  return "金额范围";
}

export function Statement({
  book,
  filter,
  clear,
  edit,
}: {
  book: View;
  filter: Drill;
  clear: () => void;
  edit: Edit;
}) {
  const reduced = useReducedMotion();
  const id = useId(),
    trigger = useRef<HTMLButtonElement>(null);
  const [applied, apply] = useState(all);
  const [draft, setDraft] = useState(all);
  const [expanded, setExpanded] = useState(false);
  const account = book.accounts.find((a) => a.id === filter.account);
  const group = book.categories.find((c) => c.id === filter.group);
  const ids = new Set(
    book.categories.filter((c) => c.id === filter.group || c.parentId === filter.group).map((c) => c.id)
  );
  const base = book.entries.filter(
    (e) =>
      (!filter.date || e.date === filter.date) &&
      (!group || ids.has(e.categoryId!)) &&
      (!account || e.accountId === account.id || e.toId === account.id)
  );
  const entries = base.filter(bounds(applied).match);
  const days = byDay(entries);
  const { match, error } = bounds(draft);
  const restricted = !!(applied.min || applied.max);
  function close() {
    setExpanded(false);
    trigger.current?.focus({ preventScroll: true });
  }
  return (
    <div className="space-y-4">
      <Card className="p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            ref={trigger}
            aria-expanded={expanded}
            aria-controls={id}
            className={cn(
              "inline-flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium",
              expanded || restricted ? "bg-primary/10 text-primary" : "bg-surface-2 hover:text-primary"
            )}
            onClick={() => {
              setDraft(applied);
              setExpanded(!expanded);
            }}
          >
            <SlidersHorizontal size={16} />
            {caption(applied)}
            <ChevronDown size={15} className={cn("motion-safe:transition-transform", expanded && "rotate-180")} />
          </button>
          {restricted && (
            <button
              aria-label="清除金额筛选"
              className="rounded-full bg-surface-2 p-2 text-muted hover:text-primary"
              onClick={() => {
                apply(all);
                setDraft(all);
              }}
            >
              <X size={14} />
            </button>
          )}
          {(account || group || filter.date) && (
            <Button variant="soft" onClick={clear}>
              {account?.name ?? group?.name ?? filter.date}
              <X size={14} />
            </Button>
          )}
          <span aria-live="polite" className="ml-auto px-1 text-xs tabular-nums text-muted">
            共 <b className="text-foreground">{entries.length}</b> 笔
          </span>
        </div>
        <AnimatePresence initial={false}>
          {expanded && (
            <motion.div
              id={id}
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: reduced ? 0 : 0.2, ease: "easeOut" }}
              className="overflow-hidden"
            >
              <form
                onKeyDown={(e) => {
                  if (e.key === "Escape") close();
                }}
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!error) {
                    apply(draft);
                    close();
                  }
                }}
                className="mt-4 grid gap-4 border-t border-border px-1 pt-4 pb-1 lg:grid-cols-[1fr_auto] lg:items-end"
              >
                <div>
                  <div className="mb-4 flex flex-wrap gap-2">
                    {presets.map(([title, min, max]) => {
                      const chosen = draft.min === min && draft.max === max;
                      return (
                        <button
                          key={title}
                          type="button"
                          aria-pressed={chosen}
                          onClick={() => setDraft({ min, max })}
                          className={cn(
                            "rounded-full px-3 py-1.5 text-xs font-medium tabular-nums",
                            chosen ? "bg-primary text-white" : "bg-surface-2 hover:text-primary"
                          )}
                        >
                          {title}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex max-w-lg items-center gap-3 rounded-2xl border border-border bg-background/70 p-3 transition focus-within:border-primary/60 focus-within:ring-4 focus-within:ring-primary/10">
                    {(["min", "max"] as const).map((k) => (
                      <label
                        key={k}
                        className="min-w-0 flex-1 px-1 text-xs text-muted last:border-l last:border-border last:pl-4"
                      >
                        {k === "min" ? "最低金额" : "最高金额"}
                        <span className="mt-1 flex items-center gap-2 text-base font-medium text-foreground">
                          <span className="text-sm text-muted">¥</span>
                          <input
                            inputMode="decimal"
                            aria-label={k === "min" ? "最低金额" : "最高金额"}
                            autoComplete="off"
                            className="w-full min-w-0 bg-transparent tabular-nums outline-none"
                            placeholder={k === "min" ? "0.00" : "不限"}
                            value={draft[k]}
                            onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
                          />
                        </span>
                      </label>
                    ))}
                  </div>
                  <p className={cn("mt-2 text-xs", error ? "text-danger" : "text-muted")} role="status">
                    {error || "按交易时的人民币金额筛选，包含上下限"}
                  </p>
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={close}>
                    取消
                  </Button>
                  <Button type="submit" disabled={!!error}>
                    应用筛选{!error && " · " + base.filter(match).length + " 笔"}
                  </Button>
                </div>
              </form>
            </motion.div>
          )}
        </AnimatePresence>
      </Card>
      {!entries.length ? (
        <Empty>当前条件下没有账单</Empty>
      ) : (
        Object.entries(days).map(([date, rows]) => (
          <Card key={date}>
            <DaySection date={date} entries={rows} book={book} edit={edit} />
          </Card>
        ))
      )}
    </div>
  );
}
