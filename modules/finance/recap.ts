import { and, eq, ne, gte, lte, sql } from "drizzle-orm";
import { db } from "@/core/db/client";
import { addDays } from "@/modules/daily/date";
import { categories, settings, transactions as tx } from "./schema";

// 首页只需要收支，避免调用包含账户、余额或估值的完整账本。
export function financialRecap(uid: number, date: string) {
  const hidden =
    db.select({ hidden: settings.hidden }).from(settings).where(eq(settings.userId, uid)).get()?.hidden ??
    false;
  const items = db
    .select({
      id: tx.id,
      time: tx.time,
      kind: tx.kind,
      category: categories.name,
      note: tx.note,
      amount: hidden ? sql<null>`null` : tx.cny,
    })
    .from(tx)
    .leftJoin(categories, and(eq(tx.categoryId, categories.id), eq(categories.userId, uid)))
    .where(and(eq(tx.userId, uid), eq(tx.date, date), ne(tx.kind, "transfer")))
    .orderBy(tx.time, tx.id)
    .all();
  const total = (kind: "income" | "expense") =>
    hidden ? null : items.reduce((n, e) => n + (e.kind === kind ? e.amount ?? 0 : 0), 0);
  const trend = hidden
    ? []
    : db
        .select({ date: tx.date, total: sql<number>`sum(${tx.cny})` })
        .from(tx)
        .where(
          and(eq(tx.userId, uid), eq(tx.kind, "expense"), gte(tx.date, addDays(date, -6)), lte(tx.date, date)),
        )
        .groupBy(tx.date)
        .all();
  return {
    items,
    income: total("income"),
    expense: total("expense"),
    trend: hidden
      ? []
      : Array.from({ length: 7 }, (_, i) => trend.find((d) => d.date === addDays(date, i - 6))?.total ?? 0),
  };
}
