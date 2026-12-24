import { convert, monthEnd, monthOffset, rateAt, type Account, type Entry, type Options } from "@/core/finance/model";

export type Valuation = { id: number; accountId: number; date: string; value: number };
export type Ledger = Options<Account> & { entries: Entry[]; valuations: Valuation[] };

export type Totals = { income: number; expense: number };
export function totals(entries: Entry[]) {
  const out = { income: 0, expense: 0 };
  for (const t of entries) if (t.kind !== "transfer") out[t.kind] += t.cny;
  return out;
}
export function byDay(entries: Entry[]) {
  const days: Record<string, Entry[]> = {};
  for (const e of entries) (days[e.date] ??= []).push(e);
  return days;
}
// 当月按相同日期比较，已结束的月份按整月比较。上月较短时自然截止到月末。
export function previousTotals(entries: Entry[], month: string, today: string) {
  const previous = monthOffset(month, -1);
  const end = today.startsWith(month) ? previous + today.slice(7) : monthEnd(previous);
  const rows = entries.filter((e) => e.kind !== "transfer" && e.date.startsWith(previous) && e.date <= end);
  return rows.length ? totals(rows) : null;
}

export function cumulativeTotals(entries: Entry[], days: number) {
  const points: Totals[] = Array.from({ length: days + 1 }, () => ({ income: 0, expense: 0 }));
  for (const e of entries) {
    const day = Number(e.date.slice(8));
    if (day <= days && e.kind !== "transfer") points[day][e.kind] += e.cny;
  }
  for (let i = 1; i <= days; i++) {
    points[i].income += points[i - 1].income;
    points[i].expense += points[i - 1].expense;
  }
  return points;
}
// 估值是当日收盘后的绝对市值。之前的转账已经计入市值，仅叠加之后的资金变化。
export function balances(book: Ledger, date: string) {
  const list = book.accounts
    .filter((a) => a.opened <= date)
    .map((a) => {
      const v = book.valuations.find((v) => v.accountId === a.id && v.date <= date);
      return {
        account: a,
        net: a.opening,
        native: v?.value ?? a.opening,
        asOf: v?.date,
        base: 0,
        hasHistory: !!v,
      };
    });
  const lookup = new Map(list.map((b) => [b.account.id, b]));
  for (const e of book.entries) {
    if (e.date > date) continue;
    const from = lookup.get(e.accountId);
    if (from) {
      from.hasHistory = true;
      const delta = e.kind === "income" ? e.amount : -e.amount;
      from.net += delta;
      if (!from.asOf || e.date > from.asOf) from.native += delta;
    }
    const to = e.toId && lookup.get(e.toId);
    if (to) {
      to.hasHistory = true;
      to.net += e.received!;
      if (!to.asOf || e.date > to.asOf) to.native += e.received!;
    }
  }
  for (const b of list) {
    const c = b.account.currency;
    const fx = rateAt(book.rates, c, date);
    if (!fx) throw new Error("账户缺少期初汇率");
    b.base = convert(b.native, c, fx);
  }
  return { list, total: list.reduce((s, b) => s + b.base, 0) };
}
export function summary(book: Ledger, month: string, today: string) {
  const current = balances(book, today);
  const assets = monthEnd(month) < today ? balances(book, monthEnd(month)) : current;
  const trend = Array.from({ length: 12 }, (_, i) => {
    const key = monthOffset(month, i - 11);
    // 把每月的账户快照随曲线一起发送，图内切换月份无需再次请求。
    const snapshot = i === 11 ? assets : balances(book, monthEnd(key));
    const accounts = snapshot.list.map(({ account, native, base }) => ({ id: account.id, native, base }));
    return { key, total: snapshot.total, accounts };
  });
  return { ...activitySummary(book, month, today), assets, current, trend };
}

export function activitySummary(book: Ledger, month: string, today: string) {
  const year = month.slice(0, 4);
  const yearRows = book.entries.filter((t) => t.date.startsWith(year));
  const entries = yearRows.filter((t) => t.date.startsWith(month));
  const months = Array.from({ length: 12 }, (_, i) => {
    const key = year + "-" + String(i + 1).padStart(2, "0");
    return { key, ...totals(yearRows.filter((t) => t.date.startsWith(key))) };
  });
  const spending = new Map<number, number>();
  const ids = new Map(book.categories.map((c) => [c.id, c]));
  for (const e of entries) {
    if (e.kind !== "expense") continue;
    const category = ids.get(e.categoryId!)!;
    const root = category.parentId ?? category.id;
    spending.set(root, (spending.get(root) ?? 0) + e.cny);
  }
  const groups = Array.from(spending, ([id, value]) => ({ category: ids.get(id)!, value })).sort(
    (a, b) => b.value - a.value
  );
  // 只传所选月份的明细；热力图只需每天的合计。
  const yearExpenses: Record<string, number> = {};
  for (const row of yearRows)
    if (row.kind === "expense") yearExpenses[row.date] = (yearExpenses[row.date] ?? 0) + row.cny;
  return {
    today,
    month,
    year,
    months,
    entries,
    yearExpenses,
    annual: totals(yearRows),
    monthly: totals(entries),
    previous: previousTotals(book.entries, month, today),
    groups,
  };
}
export type Summary = ReturnType<typeof summary>;
export type ActivitySummary = ReturnType<typeof activitySummary>;
export type VisibleView = Summary & Omit<Ledger, "entries"> & { pinEnabled: boolean; locked: false };
export type View = VisibleView | (ActivitySummary & Options & { pinEnabled: true; locked: true });

// 总资产包含负余额，但分配图只分割正余额，避免出现负扇区或比例超过 100%。
export function allocation(snapshot: Summary["trend"][number]) {
  const positive = snapshot.accounts.reduce((sum, item) => sum + Math.max(0, item.base), 0);
  return snapshot.accounts
    .map((item) => ({
      ...item,
      share: positive > 0 ? Math.max(item.base, 0) / positive : 0,
    }))
    .sort((a, b) => b.base - a.base);
}
