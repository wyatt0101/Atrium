"use client";
import { useId, useState } from "react";
import { motion } from "motion/react";
import { Card, cn } from "@/core/ui";
import { compact, dateOffset, money, monthEnd, weekday } from "@/core/finance/model";
import { byDay, totals, type ActivitySummary, type Summary } from "./ledger";
import { treemap } from "./treemap";
import styles from "./finance.module.css";

export type Drill = { date?: string; group?: number; account?: number };
export type Open = (filter: Drill) => void;
const each = (count: number) => Array.from({ length: count }, (_, i) => i);
const pad = (i: number) => String(i).padStart(2, "0");
export const heading = "text-sm font-semibold tracking-tight";
export function Empty({ children }: { children: string }) {
  return <div className="grid min-h-28 place-items-center text-center text-sm text-muted">{children}</div>;
}
type TrendProps = { report: ActivitySummary } & (
  | {
      report: Summary;
      assets: true;
      selected: number;
      pin: (index: number) => void;
      peek: (index?: number) => void;
    }
  | { assets?: false }
);

export function Trend(props: TrendProps) {
  const r = props.report;
  const gradient = useId();
  const [pinned, pin] = useState(Number(r.month.slice(5)) - 1);
  const [preview, peek] = useState<number>();
  const selected = props.assets ? props.selected : preview ?? pinned;
  const previewPoint = props.assets ? props.peek : peek;
  const select = props.assets ? props.pin : pin;
  const keys = (props.assets ? props.report.trend : r.months).map((m) => m.key);
  const count = keys.filter((k) => k <= r.today.slice(0, 7)).length;
  const series = props.assets
    ? [props.report.trend.map((m) => m.total)]
    : [r.months.map((m) => m.income), r.months.map((m) => m.expense)];
  const colors = props.assets ? ["var(--primary)"] : ["var(--success)", "var(--primary)"];
  const values = series.flat();
  const min = Math.min(...values, props.assets ? Infinity : 0),
    max = Math.max(...values, props.assets ? -Infinity : 1);
  const x = (i: number) => (i + 0.5) * 40;
  const y = (n: number) => (max === min ? 55 : 102 - (92 * (n - min)) / (max - min));
  const points = (s: number[]) =>
    s
      .slice(0, count)
      .map((n, i) => x(i) + "," + y(n))
      .join(" ");
  const hint = (i: number) =>
    keys[i] +
    " · " +
    (props.assets
      ? "总资产 " + money(series[0][i])
      : "收入 " + money(series[0][i]) + " · 支出 " + money(series[1][i]));
  const left = ((selected + 0.5) / 12) * 100 + "%";
  return (
    <div className="mt-3">
      {!props.assets && (
        <div className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums">
          <span className="text-muted">{keys[selected]}</span>
          {series.map((s, k) => (
            <span key={k} style={{ color: colors[k] }}>
              {k ? "支出 " : "收入 "}
              {money(s[selected])}
            </span>
          ))}
        </div>
      )}
      <div className="relative h-40" onMouseLeave={() => previewPoint(undefined)}>
        <div className="pointer-events-none absolute inset-x-0 top-0 bottom-7">
          <svg
            aria-hidden="true"
            viewBox="0 0 480 114"
            preserveAspectRatio="none"
            className="size-full overflow-visible"
          >
            <defs>
              <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                <stop stopColor={colors[0]} stopOpacity=".18" />
                <stop offset="1" stopColor={colors[0]} stopOpacity="0" />
              </linearGradient>
            </defs>
            {[10, 56, 102].map((h) => (
              <path key={h} d={"M0 " + h + " H480"} stroke="var(--border)" strokeDasharray="3 5" />
            ))}
            {props.assets && (
              <polygon points={"20,114 " + points(series[0]) + " 460,114"} fill={"url(#" + gradient + ")"} />
            )}
            {series.map((s, k) => (
              <polyline
                key={k}
                points={points(s)}
                strokeWidth="2.5"
                vectorEffect="non-scaling-stroke"
                strokeLinecap="round"
                strokeLinejoin="round"
                stroke={colors[k]}
                fill="none"
              />
            ))}
          </svg>
          <div
            className="absolute inset-y-0 border-l border-dashed border-muted motion-safe:transition-[left] motion-safe:duration-200"
            style={{ left }}
          />
          {series.map((s, k) => (
            <span
              key={k}
              className="absolute size-3 -translate-1/2 rounded-full border-2 shadow-md motion-safe:transition-[top,left] motion-safe:duration-200 motion-safe:ease-out"
              style={{
                left,
                top: (y(s[selected]) / 114) * 100 + "%",
                backgroundColor: colors[k],
                borderColor: "var(--surface)",
                boxShadow: "0 0 0 5px color-mix(in oklab, " + colors[k] + " 20%, transparent)",
              }}
            />
          ))}
        </div>
        <div
          className="absolute inset-0 grid grid-cols-12"
          role="group"
          aria-label={props.assets ? "资产月份" : "收支月份"}
        >
          {keys.map((key, i) => (
            <button
              key={key}
              disabled={i >= count}
              aria-label={hint(i)}
              aria-pressed={i === selected}
              onPointerMove={(e) => {
                if (e.pointerType === "mouse" && window.matchMedia("(hover: hover)").matches) previewPoint(i);
              }}
              onClick={() => {
                select(i);
                previewPoint(undefined);
              }}
              onKeyDown={(e) => {
                if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                e.preventDefault();
                const next = Math.min(count - 1, Math.max(0, i + (e.key === "ArrowLeft" ? -1 : 1)));
                previewPoint(undefined);
                select(next);
                e.currentTarget.parentElement
                  ?.querySelectorAll("button")
                  [next]?.focus({ preventScroll: true });
              }}
              className={cn(
                "flex min-w-0 items-end justify-center rounded-lg pb-1 text-[10px] tabular-nums disabled:opacity-35 sm:text-xs",
                i === selected ? "font-bold text-primary" : "text-muted"
              )}
            >
              <span
                className={cn(
                  "rounded-full py-0.5 transition-colors sm:px-1.5",
                  i === selected && "bg-primary/10"
                )}
              >
                {Number(key.slice(5))}月
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
export function DailyBars({ report: r, open }: { report: ActivitySummary; open: Open }) {
  const [hover, setHover] = useState<string>();
  const days = each(Number(monthEnd(r.month).slice(8))).map((i) => r.month + "-" + pad(i + 1));
  const amounts = days.map((d) => r.yearExpenses[d] ?? 0);
  const max = Math.max(1, ...amounts);
  const index = hover && days.includes(hover) ? days.indexOf(hover) : amounts.indexOf(Math.max(...amounts));
  return (
    <Card className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className={heading}>每日支出</h3>
        <span className="text-xs text-muted">
          {days[index].slice(5)} · <b className="text-foreground">{money(amounts[index])}</b>
        </span>
      </div>
      <div className="relative mt-5 flex h-44 items-end gap-0.5 border-b border-border pb-0.5">
        {days.map((d, i) => (
          <button
            key={d}
            aria-label={d + " 支出 " + money(amounts[i])}
            title={d + " " + money(amounts[i])}
            onFocus={() => setHover(d)}
            onMouseEnter={() => setHover(d)}
            disabled={d > r.today}
            onClick={() => open({ date: d })}
            className="relative flex h-full min-w-0 flex-1 items-end justify-center"
          >
            <span
              className={cn(
                "w-[78%] rounded-t-md motion-safe:transition-[height,background-color] motion-safe:duration-300",
                amounts[i] ? (index === i ? "bg-primary" : "bg-primary/40 hover:bg-primary/70") : "bg-border"
              )}
              style={{ height: Math.max(1, (100 * amounts[i]) / max) + "%" }}
            />
            {i % 5 === 0 && <span className="absolute top-full mt-2 text-[10px] text-muted">{i + 1}</span>}
          </button>
        ))}
      </div>
      <div className="h-5" />
    </Card>
  );
}
export function ChartSwitch({
  labels,
  second,
  select,
}: {
  labels: [string, string];
  second: boolean;
  select: (second: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex gap-1 rounded-xl bg-surface-2 p-1">
      {labels.map((label, i) => {
        const selected = second === !!i;
        return (
          <button
            key={label}
            type="button"
            aria-pressed={selected}
            onClick={() => select(!!i)}
            className={cn("relative rounded-lg px-3 py-2 text-xs font-medium", !selected && "text-muted")}
          >
            {selected && (
              <motion.span
                layoutId={id}
                transition={{ type: "spring", stiffness: 460, damping: 36 }}
                className="absolute inset-0 rounded-lg bg-surface shadow-card"
              />
            )}
            <span className="relative">{label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Breakdown({ report: r, open }: { report: ActivitySummary; open: Open }) {
  const [ring, showRing] = useState(false);
  const [active, setActive] = useState(0);
  const sum = r.monthly.expense;
  const groups = r.groups.filter((item) => item.value > 0);
  const g = groups[active] ?? groups[0];
  const share = (value: number) => (value / sum < 0.001 ? "<0.1%" : ((value / sum) * 100).toFixed(1) + "%");
  const tiles = ring ? [] : treemap(groups.map((item) => item.value));
  const slices: string[] = [];
  let offset = 0;
  for (const { value, category } of groups) {
    const start = offset;
    offset += value;
    slices.push(category.color + " " + (100 * start) / sum + "% " + (100 * offset) / sum + "%");
  }
  return (
    <Card className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h3 className={heading}>支出构成</h3>
        <ChartSwitch labels={["矩形树图", "环形图"]} second={ring} select={showRing} />
      </div>
      {!sum ? (
        <Empty>这个月还没有支出</Empty>
      ) : !ring ? (
        <div className="finance-enter mt-3">
          <div className="relative -mx-0.5 h-48 sm:h-40" role="group" aria-label="分类支出矩形树图">
            {tiles.map(({ left, top, width, height }, i) => {
              const { category, value } = groups[i];
              const hint = [category.name, money(value), share(value)].join(" · ");
              return (
                <button
                  key={category.id}
                  type="button"
                  aria-label={hint}
                  title={hint}
                  onMouseEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onClick={() => open({ group: category.id })}
                  className="absolute overflow-hidden rounded-xl p-0.5 hover:brightness-110 focus-visible:z-10"
                  style={{ left: left + "%", top: top + "%", width: width + "%", height: height + "%" }}
                >
                  <span
                    className={cn(
                      styles.tile,
                      "flex size-full flex-col items-center justify-center overflow-hidden rounded-[10px] text-xs text-white"
                    )}
                    style={{ backgroundColor: category.color }}
                  >
                    <span className={cn(styles.tileName, "max-w-full truncate px-0.5 font-medium")}>
                      {category.name}
                    </span>
                    <b className={cn(styles.tileShare, "font-semibold tabular-nums")}>{share(value)}</b>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs tabular-nums">
            <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: g.category.color }} />
            <span className="truncate">{g.category.name}</span>
            <b className="ml-auto">{money(g.value)}</b>
            <span className="text-muted">{share(g.value)}</span>
          </div>
        </div>
      ) : (
        <div className="finance-enter mt-3 flex min-h-44 flex-wrap items-center justify-around gap-5">
          <button
            onClick={() => open({ group: g.category.id })}
            aria-label={"查看" + g.category.name + "流水"}
            className="grid size-32 shrink-0 place-items-center rounded-full"
            style={{ background: "conic-gradient(" + slices.join(",") + ")" }}
          >
            <span className="flex size-[74%] flex-col items-center justify-center rounded-full bg-surface">
              <span className="max-w-20 truncate text-xs text-muted">{g.category.name}</span>
              <b className="text-lg">{share(g.value)}</b>
            </span>
          </button>
          <div className="thin-scroll max-h-48 min-w-44 flex-1 overflow-auto">
            {groups.map(({ category: c, value }, i) => (
              <button
                key={c.id}
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onClick={() => open({ group: c.id })}
                className="flex w-full items-center gap-2 rounded-lg px-1 py-2 text-sm hover:bg-surface-2"
              >
                <span className="size-2 shrink-0 rounded-full" style={{ background: c.color }} />
                <span className="truncate">{c.name}</span>
                <span className="ml-auto text-xs tabular-nums">{money(value)}</span>
                <span className="w-11 shrink-0 text-right text-xs tabular-nums text-muted">
                  {share(value)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
export function Heatmap({ report: r, open }: { report: ActivitySummary; open: Open }) {
  const [hover, set] = useState("");
  const start = r.year + "-01-01";
  const dates = each(Number(r.year) % 4 === 0 ? 366 : 365)
    .map((i) => dateOffset(start, i))
    .filter((d) => d.startsWith(r.year));
  const values = dates.map((d) => r.yearExpenses[d] ?? 0);
  const max = Math.max(1, ...values);
  return (
    <Card className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className={heading}>{r.year} 年消费热力图</h3>
        <span className="text-xs text-muted">{hover || "颜色越深，当日支出越多"}</span>
      </div>
      <div className="thin-scroll mt-5 overflow-auto pb-2">
        <div className="min-w-[710px]">
          <div className="mb-2 grid grid-cols-12 text-xs text-muted">
            {each(12).map((i) => (
              <span key={i}>{i + 1}月</span>
            ))}
          </div>
          <div className="grid grid-flow-col grid-rows-7 gap-1" style={{ gridAutoColumns: "1fr" }}>
            {dates.map((d, i) => {
              const hint = d + " · " + money(values[i]);
              return (
                <button
                  key={d}
                  title={hint}
                  aria-label={hint}
                  onMouseEnter={() => set(hint)}
                  onFocus={() => set(hint)}
                  disabled={d > r.today}
                  onClick={() => open({ date: d })}
                  className="aspect-square w-full rounded-[3px] bg-surface-2 hover:ring-2 hover:ring-primary"
                  style={{
                    gridRowStart: i === 0 ? weekday(d) + 1 : undefined,
                    backgroundColor: values[i]
                      ? "color-mix(in oklab, var(--primary) " +
                        (20 + 80 * Math.sqrt(values[i] / max)) +
                        "%, var(--surface))"
                      : undefined,
                  }}
                />
              );
            })}
          </div>
        </div>
      </div>
    </Card>
  );
}
export function MonthGrid({
  report: r,
  today,
  selected,
  pick,
}: {
  report: ActivitySummary;
  today: string;
  selected: string;
  pick: (d: string) => void;
}) {
  const first = r.month + "-01",
    offset = weekday(first);
  const rows = byDay(r.entries);
  const max = Math.max(1, ...Object.values(rows).map((e) => totals(e).expense));
  return (
    <Card className="min-w-0 self-start p-2 sm:p-4">
      <div className="grid grid-cols-7 gap-1 sm:gap-2">
        {"一二三四五六日".split("").map((w) => (
          <span className="py-2 text-center text-xs text-muted" key={w}>
            {w}
          </span>
        ))}
        {each(42).map((i) => {
          const d = dateOffset(first, i - offset);
          const s = totals(rows[d] ?? []);
          const date = Number(d.slice(8));
          if (!d.startsWith(r.month))
            return (
              <span key={d} className="p-1 text-xs text-muted/40">
                {date}
              </span>
            );
          return (
            <button
              key={d}
              disabled={d > today}
              onClick={() => pick(d)}
              aria-label={d + " 收入 " + money(s.income) + " 支出 " + money(s.expense)}
              className={cn(
                "flex h-20 min-w-0 flex-col items-center gap-1 overflow-hidden rounded-xl border border-transparent bg-surface-2 py-2 text-[10px] tabular-nums hover:border-primary/60 sm:h-24 sm:text-xs",
                d === selected && "ring-2 ring-primary"
              )}
              style={{
                backgroundColor: s.expense
                  ? "color-mix(in oklab,var(--primary) " + (7 + (22 * s.expense) / max) + "%, var(--surface))"
                  : undefined,
              }}
            >
              <b
                className={cn(
                  "grid size-6 place-items-center rounded-full text-xs",
                  d === today && "bg-primary text-white"
                )}
              >
                {date}
              </b>
              {s.income > 0 && <span className="text-success">+{compact(s.income)}</span>}
              {s.expense > 0 && <span>−{compact(s.expense)}</span>}
              {rows[d] && !s.income && !s.expense && <span className="text-primary">⇄</span>}
            </button>
          );
        })}
      </div>
    </Card>
  );
}
