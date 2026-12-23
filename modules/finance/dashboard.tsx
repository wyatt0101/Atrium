"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Equal } from "lucide-react";
import { money, monthEnd, type Entry } from "@/core/finance/model";
import { Card, cn } from "@/core/ui";
import { AssetPanel } from "./asset-panel";
import { Breakdown, ChartSwitch, DailyBars, Heatmap, Trend, heading, type Open } from "./charts";
import { cumulativeTotals, type Totals, type View } from "./ledger";
import { QuickEntry } from "./quick-entry";
import { Rows } from "./statement";

const metrics = [
  { label: "收入", read: (v: Totals) => v.income, Icon: ArrowDownLeft, color: "text-success" },
  {
    label: "支出",
    expense: true,
    read: (v: Totals) => v.expense,
    Icon: ArrowUpRight,
    color: "text-orange-500",
  },
  { label: "结余", read: (v: Totals) => v.income - v.expense, Icon: Equal, color: "text-primary" },
];

function Sparkline({ values, label }: { values: number[]; label: string }) {
  const gradient = useId();
  const min = Math.min(...values);
  const range = Math.max(...values) - min;
  const y = (v: number) => (range ? 41 - (36 * (v - min)) / range : 23);
  const last = y(values[values.length - 1]);
  const line = values.map((v, i) => (i ? "L" : "M") + (i * 100) / (values.length - 1) + " " + y(v)).join(" ");
  return (
    <svg role="img" aria-label={label} viewBox="-4 0 108 48" className="w-full overflow-visible">
      <title>{label}</title>
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".24" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={line + " L100 48 H0 Z"} fill={"url(#" + gradient + ")"} />
      <path
        d={line}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="100" cy={last} r="3.5" fill="currentColor" stroke="var(--surface)" strokeWidth="1.5" />
    </svg>
  );
}

function Comparison({ value, previous, expense }: { value: number; previous: number; expense: boolean }) {
  const delta = value - previous;
  if (!delta) return <span>持平</span>;
  // 基数为零或负数时，直接比较金额，避免产生误导性的百分比。
  const favorable = expense ? delta < 0 : delta > 0;
  const percent = previous > 0 ? (Math.abs(delta) * 100) / previous : 0;
  const change = previous <= 0 ? money(Math.abs(delta)) : (percent < 0.1 ? "<0.1" : percent.toFixed(1)) + "%";
  return (
    <span
      className={cn(
        "font-medium tabular-nums",
        favorable
          ? "text-emerald-700 dark:text-emerald-400"
          : "text-orange-700 dark:text-orange-300"
      )}
    >
      {delta > 0 ? "↑ " : "↓ "}
      {change}
    </span>
  );
}

function MonthlyMetrics({ book }: { book: View }) {
  const current = book.today.startsWith(book.month);
  const period = current ? "本月" : Number(book.month.slice(5)) + " 月";
  const days = Number((current ? book.today : monthEnd(book.month)).slice(8));
  const points = cumulativeTotals(book.entries, days);
  return (
    <div className="@container">
      <div className="grid min-w-0 gap-2 @min-[640px]:grid-cols-3 @min-[640px]:gap-4">
        {metrics.map(({ label, read, Icon, color, expense = false }) => (
          <div
            key={label}
            className="relative flex min-w-0 items-center justify-between gap-2 rounded-2xl border border-border/60 bg-surface px-4 py-3 shadow-card @min-[640px]:p-4 @min-[940px]:p-5"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 @min-[640px]:flex-col @min-[640px]:items-start @min-[640px]:gap-2">
                <div className="flex items-center gap-2 text-sm text-muted">
                  <span
                    className={cn(
                      "grid size-7 place-items-center rounded-xl bg-current/10 @min-[640px]:size-8",
                      color
                    )}
                  >
                    <Icon size={17} />
                  </span>
                  {period + label}
                </div>
                <b className="text-lg font-semibold tracking-tight break-all tabular-nums @min-[640px]:text-xl @min-[940px]:text-2xl">
                  {money(read(book.monthly))}
                </b>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-x-1.5 text-xs text-muted">
                {book.previous ? (
                  <>
                    {current ? "较上月同期" : "较上月"}
                    <Comparison value={read(book.monthly)} previous={read(book.previous)} expense={expense} />
                  </>
                ) : current ? (
                  "上月同期暂无记录"
                ) : (
                  "上月暂无记录"
                )}
              </div>
            </div>
            <div
              className={cn(
                "w-[28%] max-w-28 shrink-0 @min-[640px]:@max-[940px]:absolute @min-[640px]:@max-[940px]:top-4 @min-[640px]:@max-[940px]:right-4",
                color
              )}
            >
              <Sparkline values={points.map(read)} label={period + "累计" + label + "趋势"} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function AnnualMetrics({ value }: { value: Totals }) {
  return (
    <div className="mt-4 grid min-w-0 gap-2 sm:grid-cols-3 xl:grid-cols-1">
      {metrics.map(({ label, read, Icon, color }) => (
        <div key={label} className="flex min-w-0 flex-wrap items-center gap-3 py-2">
          <span className={cn("grid size-8 shrink-0 place-items-center rounded-xl bg-current/10", color)}>
            <Icon size={18} />
          </span>
          <span className="text-sm text-muted">全年{label}</span>
          <b className="ml-auto text-lg font-semibold tracking-tight break-all tabular-nums sm:ml-0 sm:w-full xl:ml-auto xl:w-auto">
            {money(read(value))}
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
        <ChartSwitch labels={["最近流水", "大额支出"]} second={top} select={showTop} />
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
      <div className="flex min-w-0 flex-col gap-4 lg:flex-col-reverse">
        {book.accounts.some((a) => !a.archived) && <QuickEntry key={book.month} book={book} />}
        <MonthlyMetrics book={book} />
      </div>
      <div className="grid min-w-0 gap-4 xl:grid-cols-[1.45fr_1fr]">
        <DailyBars key={book.month} report={book} open={open} />
        <Breakdown key={"groups" + book.month} report={book} open={open} />
      </div>
      <Highlights book={book} edit={edit} />
      <div className="grid min-w-0 gap-4 xl:grid-cols-[1.45fr_1fr]">
        <Card className="min-w-0 rounded-3xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className={heading}>{book.year} 年 · 月度收支</h3>
          </div>
          <Trend key={book.month} report={book} />
        </Card>
        <Card className="min-w-0 rounded-3xl">
          <h3 className={heading}>{book.year} 年度累计</h3>
          <AnnualMetrics value={book.annual} />
        </Card>
      </div>
      <Heatmap key={book.year} report={book} open={open} />
      <AssetPanel key={book.month} book={book} openAccount={openAccount} />
    </div>
  );
}
