"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Equal } from "lucide-react";
import { motion } from "motion/react";
import { money, type Entry } from "@/core/finance/model";
import { Card, cn } from "@/core/ui";
import { AssetPanel } from "./asset-panel";
import { Breakdown, DailyBars, Heatmap, Trend, heading, type Open } from "./charts";
import type { Totals, View } from "./ledger";
import { Rows } from "./statement";

function Metrics({ value, period, vertical = false }: { value: Totals; period: string; vertical?: boolean }) {
  const metrics = [
    [period + "收入", value.income, ArrowDownLeft, "text-success bg-success/10"],
    [period + "支出", value.expense, ArrowUpRight, "text-orange-500 bg-orange-500/10"],
    [period + "结余", value.income - value.expense, Equal, "text-primary bg-primary/10"],
  ] as const;
  return (
    <div
      className={cn("grid min-w-0 gap-2", vertical ? "sm:grid-cols-3 xl:grid-cols-1" : "sm:grid-cols-3 sm:gap-4")}
    >
      {metrics.map(([title, n, Icon, color]) => (
        <div
          key={title}
          className={cn(
            "flex min-w-0 items-center gap-3",
            vertical
              ? "flex-wrap py-2"
              : "rounded-2xl border border-border/60 bg-surface px-4 py-3 shadow-card sm:flex-wrap sm:p-5"
          )}
        >
          <span className={cn("grid size-8 shrink-0 place-items-center rounded-xl", color)}>
            <Icon size={18} />
          </span>
          <span className="text-sm text-muted">{title}</span>
          <b
            className={cn(
              "ml-auto text-lg font-semibold tracking-tight break-all tabular-nums",
              vertical ? "sm:ml-0 sm:w-full xl:ml-auto xl:w-auto" : "sm:ml-0 sm:w-full sm:text-2xl"
            )}
          >
            {money(n)}
          </b>
        </div>
      ))}
    </div>
  );
}

function Highlights({ book, edit }: { book: View; edit: (entry: Entry) => void }) {
  const [top, showTop] = useState(false);
  const entries = top
    ? book.entries.filter((e) => e.kind === "expense").sort((a, b) => b.cny - a.cny)
    : book.entries;
  return (
    <Card className="min-w-0 rounded-3xl">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex gap-1 rounded-xl bg-surface-2 p-1">
          {["最近流水", "大额支出"].map((label, i) => {
            const selected = top === !!i;
            return (
              <button
                key={label}
                aria-pressed={selected}
                onClick={() => showTop(!!i)}
                className={cn("relative rounded-lg px-3 py-2 text-xs font-medium", !selected && "text-muted")}
              >
                {selected && (
                  <motion.span
                    layoutId="finance-highlights"
                    transition={{ type: "spring", stiffness: 460, damping: 36 }}
                    className="absolute inset-0 rounded-lg bg-surface shadow-card"
                  />
                )}
                <span className="relative">{label}</span>
              </button>
            );
          })}
        </div>
        <Link
          className="inline-flex items-center gap-1 text-xs text-primary"
          href={"/m/finance/transactions?month=" + book.month}
        >
          全部流水
          <ArrowRight size={14} />
        </Link>
      </div>
      <div className="finance-enter" key={Number(top)}>
        <Rows entries={entries.slice(0, 5)} book={book} edit={edit} />
      </div>
    </Card>
  );
}
export function Dashboard({
  book,
  open,
  edit,
  openAccount,
}: {
  book: View;
  open: Open;
  edit: (entry: Entry) => void;
  openAccount: (month: string, id: number) => void;
}) {
  return (
    <div className="grid min-w-0 gap-4">
      <Metrics
        value={book.monthly}
        period={book.month === book.today.slice(0, 7) ? "本月" : Number(book.month.slice(5)) + " 月"}
      />
      <AssetPanel key={book.month} book={book} openAccount={openAccount} />
      <div className="grid min-w-0 gap-4 xl:grid-cols-[1.45fr_1fr]">
        <DailyBars key={book.month} report={book} open={open} />
        <Breakdown key={"groups" + book.month} report={book} open={open} />
      </div>
      <Heatmap key={book.year} report={book} open={open} />
      <div className="grid min-w-0 gap-4 xl:grid-cols-[1.45fr_1fr]">
        <Card className="min-w-0 rounded-3xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className={heading}>{book.year} 年 · 月度收支</h3>
          </div>
          <Trend key={book.month} report={book} />
        </Card>
        <Card className="min-w-0 rounded-3xl">
          <h3 className={heading}>{book.year} 年度累计</h3>
          <div className="mt-4">
            <Metrics value={book.annual} period="全年" vertical />
          </div>
        </Card>
      </div>
      <Highlights book={book} edit={edit} />
    </div>
  );
}
