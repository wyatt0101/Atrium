import { and, asc, desc, eq, gte, ne, isNull, lt, lte, sql } from "drizzle-orm";
import { db } from "@/core/db/client";
import {
  accountTypes,
  convert,
  currencies,
  kinds,
  ONE,
  rateAt,
  shanghai,
  validDate,
  type Account,
  type Category,
  type Currency,
  type DailyFinance,
  type Entry,
  type Options,
} from "@/core/finance/model";
import { accountPreferences, accounts, categories, transactions, rates, valuations, settings } from "./schema";
import { balances, type Ledger } from "./ledger";

const starter = [
  ["餐饮", "🍜", "#e99042", "早餐 午餐 晚餐 外卖 饮品 零食"],
  ["交通", "🚇", "#4288e9", "公交 地铁 打车 自驾 火车 机票"],
  ["购物", "🛍️", "#c168ba", "日用品 服饰 数码"],
  ["居住", "🏠", "#7168cf", "房租 水电 物业"],
  ["娱乐", "🎮", "#009c93", "游戏 电影 会员"],
  ["医疗", "💊", "#dc6478", "药品 门诊"],
  ["学习", "📚", "#7286a1", "书籍 课程"],
  ["其他", "🧾", "#848493", "人情 其他支出"],
  ["收入", "💼", "#16a477", "工资 奖金 兼职 其他收入"],
];

function initialize(uid: number) {
  if (db.select().from(settings).where(eq(settings.userId, uid)).get()) return;
  db.transaction((tx) => {
    if (!tx.insert(settings).values({ userId: uid }).onConflictDoNothing().run().changes) return;
    starter.forEach(([name, icon, color, children], position) => {
      const theme = {
        userId: uid,
        kind: name === "收入" ? ("income" as const) : ("expense" as const),
        icon,
        color,
      };
      const parent = tx
        .insert(categories)
        .values({ ...theme, name, position })
        .returning()
        .get();
      tx.insert(categories)
        .values(
          children.split(" ").map((child, i) => ({ ...theme, name: child, position: i, parentId: parent.id }))
        )
        .run();
    });
  });
}
const ownedAccount = (uid: number, id: number) => and(eq(accounts.userId, uid), eq(accounts.id, id));
const ownedCategory = (uid: number, id: number) => and(eq(categories.userId, uid), eq(categories.id, id));
const ownedEntry = (uid: number, id: number) => and(eq(transactions.userId, uid), eq(transactions.id, id));
const newest = [desc(transactions.date), desc(transactions.time), desc(transactions.id)];
// 老账本无需重建账户表。与主题设置一样，首次使用时补建偏好表。
let preferencesReady = false;
function ensurePreferences() {
  if (preferencesReady) return;
  db.$client.exec(`CREATE TABLE IF NOT EXISTS finance_account_preferences (
    account_id INTEGER PRIMARY KEY NOT NULL REFERENCES finance_accounts(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    default_expense INTEGER NOT NULL DEFAULT 0,
    default_income INTEGER NOT NULL DEFAULT 0
  )`);
  // 兼容已有单个默认账户的本地账本。
  if (db.$client.prepare("SELECT 1 FROM pragma_table_info('finance_account_preferences') WHERE name='is_default'").get()) {
    db.transaction(() => db.$client.exec(`
      ALTER TABLE finance_account_preferences RENAME COLUMN is_default TO default_expense;
      ALTER TABLE finance_account_preferences ADD COLUMN default_income INTEGER NOT NULL DEFAULT 0;
      UPDATE finance_account_preferences SET default_income = default_expense;
    `));
  }
  preferencesReady = true;
}

export function options(uid: number): Options<Account> {
  initialize(uid);
  ensurePreferences();
  const rows = db.select({ account: accounts, expense: accountPreferences.defaultExpense, income: accountPreferences.defaultIncome })
    .from(accounts)
    .leftJoin(accountPreferences, eq(accounts.id, accountPreferences.accountId))
    .where(eq(accounts.userId, uid))
    .orderBy(isNull(accountPreferences.position), asc(accountPreferences.position), asc(accounts.id))
    .all();
  return {
    accounts: rows.map(row => row.account),
    defaultAccounts: {
      expense: rows.find(row => row.expense && !row.account.archived)?.account.id ?? null,
      income: rows.find(row => row.income && !row.account.archived)?.account.id ?? null,
    },
    categories: db
      .select()
      .from(categories)
      .where(eq(categories.userId, uid))
      .orderBy(asc(categories.position), asc(categories.id))
      .all(),
    rates: db.select().from(rates).where(eq(rates.userId, uid)).orderBy(desc(rates.date)).all(),
    recentId:
      db
        .select({ id: transactions.accountId })
        .from(transactions)
        .where(eq(transactions.userId, uid))
        .orderBy(desc(transactions.id))
        .get()?.id ?? null,
    hidden: db.select().from(settings).where(eq(settings.userId, uid)).get()!.hidden,
  };
}
export function ledger(uid: number): Ledger {
  const prefs = options(uid);
  const entries = db
    .select()
    .from(transactions)
    .where(eq(transactions.userId, uid))
    .orderBy(...newest)
    .all();
  return {
    ...prefs,
    entries,
    valuations: db
      .select()
      .from(valuations)
      .where(eq(valuations.userId, uid))
      .orderBy(desc(valuations.date))
      .all(),
  };
}
export function daily(uid: number, from: string, to: string): DailyFinance {
  const day = from === to;
  const prefs = db.select().from(settings).where(eq(settings.userId, uid)).get();
  const where = and(
    eq(transactions.userId, uid),
    gte(transactions.date, from),
    lte(transactions.date, to)
  );
  const rows = db
    .select({ date: transactions.date, value: sql<number>`sum(${transactions.cny})` })
    .from(transactions)
    .where(and(where, eq(transactions.kind, "expense")))
    .groupBy(transactions.date)
    .all();
  return {
    totals: Object.fromEntries(rows.map((r) => [r.date, r.value])),
    hidden: prefs?.hidden ?? false,
    items: day
      ? db.select().from(transactions)
          .where(and(where, ne(transactions.kind, "transfer")))
          .orderBy(asc(transactions.time), asc(transactions.id)).all()
      : [],
    options: day ? options(uid) : undefined,
  };
}

export class Invalid extends Error {}
export function check(ok: unknown, message = "输入有误"): asserts ok {
  if (!ok) throw new Invalid(message);
}
function str(v: unknown, max = 36) {
  check(
    typeof v === "string" && v.trim().length > 0 && v.trim().length <= max,
    "请填写有效内容，最多 " + max + " 个字符"
  );
  return v.trim();
}
function int(v: unknown, min = 1, max = 1e13) {
  check(typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max, "金额、汇率或编号超出范围");
  return v;
}
function dateOf(v: unknown) {
  check(typeof v === "string" && validDate(v) && v <= shanghai().date, "请选择有效日期，不能晚于今天");
  return v;
}
function currencyOf(v: unknown): Currency {
  check(
    currencies.some((c) => c === v),
    "币种无效"
  );
  return v as Currency;
}
type Fields = Record<string, unknown>;
function appearance(b: Fields) {
  const color = str(b.color, 7);
  check(/^#[0-9a-f]{6}$/i.test(color), "颜色无效");
  check(typeof b.archived === "boolean");
  return { name: str(b.name), icon: str(b.icon, 12), color, archived: b.archived };
}
function account(uid: number, id: number) {
  const a = db.select().from(accounts).where(ownedAccount(uid, id)).get();
  check(a, "找不到账户");
  return a;
}
function category(uid: number, id: number) {
  const c = db.select().from(categories).where(ownedCategory(uid, id)).get();
  check(c, "找不到分类");
  return c;
}
function setRate(uid: number, currency: Currency, date: string, rate: number) {
  check(currency !== "CNY", "人民币是统计主币种");
  db.insert(rates)
    .values({ userId: uid, currency, date, rate })
    .onConflictDoUpdate({ target: [rates.userId, rates.currency, rates.date], set: { rate } })
    .run();
}
function hasHistory(uid: number, id: number, before?: string) {
  const linked = and(
    eq(transactions.userId, uid),
    sql`(${transactions.accountId}=${id} or ${transactions.toId}=${id})`,
    before ? lt(transactions.date, before) : undefined
  );
  if (db.select().from(transactions).where(linked).get()) return true;
  return !!db
    .select({ id: valuations.id })
    .from(valuations)
    .where(
      and(
        eq(valuations.userId, uid),
        eq(valuations.accountId, id),
        before ? lt(valuations.date, before) : undefined
      )
    )
    .get();
}
// 界面按类型渲染线条图标。保留旧账本的图标字段，供数据导出使用。
const accountSymbols = { bank: "💳", wallet: "👛", cash: "💵", investment: "📈", other: "🗂️" };
function saveAccount(uid: number, b: Fields, id?: number) {
  const opening = int(b.opening, -1e10, 1e10);
  const opened = dateOf(b.opened);
  const currency = currencyOf(b.currency);
  const kind = b.kind as Account["kind"];
  check(typeof kind === "string" && Object.hasOwn(accountTypes, kind));
  const previous = id ? account(uid, id) : undefined;
  const style = appearance({ ...b, icon: previous?.kind === kind ? previous.icon : accountSymbols[kind] });
  if (id && previous) {
    if (previous.kind !== kind || previous.currency !== currency) {
      check(!hasHistory(uid, id), "已有记录的账户不能修改类型或币种");
    }
    if (opened > previous.opened) {
      check(!hasHistory(uid, id, opened), "开始日期晚于已有流水或估值");
    }
  }
  if (currency !== "CNY") {
    const fx = db
      .select()
      .from(rates)
      .where(and(eq(rates.userId, uid), eq(rates.currency, currency), lte(rates.date, opened)))
      .get();
    if (!fx) setRate(uid, currency, opened, int(b.rate, 1, 1e9));
  }
  if (id && style.archived) {
    db.update(accountPreferences).set({ defaultExpense: false, defaultIncome: false }).where(eq(accountPreferences.accountId, id)).run();
  }
  const values = { ...style, kind, currency, opening, opened };
  return id
    ? db.update(accounts).set(values).where(ownedAccount(uid, id)).returning().get()
    : db
        .insert(accounts)
        .values({ userId: uid, ...values })
        .returning()
        .get();
}
function saveAccountPreferences(uid: number, { ids, defaultAccounts }: Fields) {
  const rows = db.select({ id: accounts.id, archived: accounts.archived })
    .from(accounts).where(eq(accounts.userId, uid)).all();
  const expected = new Set(rows.map(a => a.id));
  check(Array.isArray(ids) && ids.length === rows.length && ids.every(id => expected.delete(id)),
    "账户有变化，请刷新后重新排序");
  check(defaultAccounts && typeof defaultAccounts === "object" && "expense" in defaultAccounts && "income" in defaultAccounts);
  const { expense, income } = defaultAccounts;
  for (const id of [expense, income]) {
    check(id === null || rows.some(a => !a.archived && a.id === id), "请选择未归档的默认账户");
  }
  ids.forEach((accountId, position) => {
    const prefs = { position, defaultExpense: accountId === expense, defaultIncome: accountId === income };
    db.insert(accountPreferences).values({ accountId, ...prefs })
      .onConflictDoUpdate({ target: accountPreferences.accountId, set: prefs }).run();
  });
}

function siblings(uid: number, kind: Category["kind"], parentId: number | null) {
  return and(
    eq(categories.userId, uid),
    eq(categories.kind, kind),
    parentId === null ? isNull(categories.parentId) : eq(categories.parentId, parentId)
  );
}

function reorderCategories(uid: number, ids: unknown) {
  check(Array.isArray(ids) && ids.length > 0);
  const first = category(uid, int(ids[0]));
  const rows = db
    .select({ id: categories.id })
    .from(categories)
    .where(siblings(uid, first.kind, first.parentId))
    .all();
  const expected = new Set(rows.map((row) => row.id));
  check(ids.length === rows.length && ids.every((id) => expected.delete(id)), "分类有变化，请刷新后再排序");
  ids.forEach((id, position) => {
    db.update(categories).set({ position }).where(ownedCategory(uid, id)).run();
  });
}

function saveCategory(uid: number, b: Fields, id?: number) {
  const kind = b.kind;
  check(kind === "income" || kind === "expense");
  const parentId = b.parentId == null ? null : int(b.parentId);
  const style = appearance(b);
  if (id) {
    const old = category(uid, id);
    check(old.kind === kind && old.parentId === parentId, "已有分类不能更改层级或收支类型");
  }
  if (parentId) {
    const p = category(uid, parentId);
    check(!p.parentId && p.kind === kind && (!p.archived || id), "请选择同类型的一级分类");
  }
  if (id) return db.update(categories).set(style).where(ownedCategory(uid, id)).returning().get();
  const last = db
    .select({ position: categories.position })
    .from(categories)
    .where(siblings(uid, kind, parentId))
    .orderBy(desc(categories.position))
    .get();
  return db
    .insert(categories)
    .values({ userId: uid, ...style, parentId, kind, position: (last?.position ?? -1) + 1 })
    .returning()
    .get();
}
function saveEntry(uid: number, b: Fields, id?: number) {
  const old = id ? db.select().from(transactions).where(ownedEntry(uid, id)).get() : null;
  check(!id || old, "找不到账单");
  const kind = b.kind as Entry["kind"];
  check(typeof kind === "string" && Object.hasOwn(kinds, kind));
  const date = dateOf(b.date);
  const time = str(b.time, 5);
  check(/^([01]\d|2[0-3]):[0-5]\d$/.test(time), "时间无效");
  check(typeof b.note === "string" && b.note.length <= 500, "备注最多 500 字");
  const a = account(uid, int(b.accountId));
  check(!a.archived || old?.accountId === a.id, "账户已归档");
  check(date >= a.opened, "不能早于账户的开始日期，请在编辑账户时修正记账起点");
  const amount = int(b.amount, 1, 1e10);
  const rate = a.currency === "CNY" ? ONE : int(b.rate, 1, 1e9);
  const cny = convert(amount, a.currency, rate);
  let toId = null,
    received = null,
    categoryId = null;
  if (kind === "transfer") {
    const target = account(uid, int(b.toId));
    check(target.id !== a.id, "请选择不同的账户");
    check(!target.archived || old?.toId === target.id, "转入账户已归档");
    check(date >= target.opened, "不能早于转入账户的开始日期");
    toId = target.id;
    received = a.currency === target.currency ? amount : int(b.received, 1, 1e10);
  } else {
    const cat = category(uid, int(b.categoryId));
    const parent = cat.parentId ? category(uid, cat.parentId) : null;
    check(
      cat.kind === kind && ((!cat.archived && !parent?.archived) || old?.categoryId === cat.id),
      "请选择可用分类"
    );
    categoryId = cat.id;
  }
  const values = {
    kind,
    date,
    time,
    note: b.note.trim(),
    accountId: a.id,
    amount,
    rate,
    cny,
    categoryId,
    toId,
    received,
  };
  return id
    ? db.update(transactions).set(values).where(ownedEntry(uid, id)).returning().get()
    : db
        .insert(transactions)
        .values({ ...values, userId: uid })
        .returning()
        .get();
}
// 在同一事务内核对余额、按需创建分类并写入普通流水，避免两台设备重复调整。
function reconcileBalance(uid: number, b: Fields) {
  const a = account(uid, int(b.accountId));
  check(!a.archived && a.kind !== "investment", "请选择未归档的普通账户");
  const now = shanghai();
  const date = dateOf(b.date);
  check(date >= a.opened, "对账日期不能早于账户的开始日期");
  const book = ledger(uid);
  const balance = balances(book, date).list.find((row) => row.account.id === a.id);
  check(balance && balance.native === b.before && a.currency === b.currency, "余额或币种已变化，请重新打开对账");
  const delta = int(b.actual, -1e10, 1e10) - balance.native;
  if (!delta) return { ok: true };
  const kind = delta > 0 ? "income" : "expense";
  const name = "对账差额";
  const existing = book.categories.find((c) => c.kind === kind && !c.parentId && c.name === name && !c.archived);
  const cat =
    existing ??
    saveCategory(uid, {
      name,
      kind,
      icon: "⚖️",
      color: "#64748b",
      archived: false,
    });
  return saveEntry(uid, {
    kind,
    date,
    time: date === now.date ? now.time : "23:59",
    accountId: a.id,
    categoryId: cat.id,
    amount: Math.abs(delta),
    rate: rateAt(book.rates, a.currency, date),
    note: b.note ?? "",
  });
}
export function save(uid: number, resource: string, b: Fields, id?: number) {
  if (resource === "accounts" || resource === "account-preferences") ensurePreferences();
  return db.transaction(() => {
    switch (resource) {
      case "accounts":
        return saveAccount(uid, b, id);
      case "categories":
        return saveCategory(uid, b, id);
      case "transactions":
        return saveEntry(uid, b, id);
    }
    check(!id, "不支持此操作");
    if (resource === "account-preferences") {
      saveAccountPreferences(uid, b);
    } else if (resource === "category-order") {
      reorderCategories(uid, b.ids);
    } else if (resource === "settings") {
      check(typeof b.hidden === "boolean");
      initialize(uid);
      db.update(settings).set({ hidden: b.hidden }).where(eq(settings.userId, uid)).run();
    } else if (resource === "rates") {
      setRate(uid, currencyOf(b.currency), dateOf(b.date), int(b.rate, 1, 1e9));
    } else if (resource === "reconcile") {
      return reconcileBalance(uid, b);
    } else if (resource === "valuations") {
      const a = account(uid, int(b.accountId));
      const date = dateOf(b.date);
      check(a.kind === "investment" && !a.archived && a.opened <= date, "请选择有效的投资账户及日期");
      const value = int(b.value, 0, 1e10);
      db.insert(valuations)
        .values({ userId: uid, accountId: a.id, date, value })
        .onConflictDoUpdate({
          target: [valuations.userId, valuations.accountId, valuations.date],
          set: { value },
        })
        .run();
    } else throw new Invalid("未知资源");
    return { ok: true };
  });
}
export function remove(uid: number, resource: string, id: number) {
  if (resource === "categories")
    return db.transaction(() => {
      const child = db.select().from(categories).where(ownedCategory(uid, id)).get();
      if (!child) return 0;
      check(child.parentId !== null, "一级分类只能归档");
      const parent = category(uid, child.parentId);
      check(parent.kind === child.kind && parent.parentId === null, "一级分类无效");
      // 先把所有月份的流水归回一级分类，再删除子分类。任一步失败都回滚。
      db.update(transactions)
        .set({ categoryId: parent.id })
        .where(and(eq(transactions.userId, uid), eq(transactions.categoryId, id)))
        .run();
      return db.delete(categories).where(ownedCategory(uid, id)).run().changes;
    });
  if (resource === "accounts")
    return db.transaction(() => {
      if (!db.select().from(accounts).where(ownedAccount(uid, id)).get()) return 0;
      check(!hasHistory(uid, id), "账户已有流水或估值，请改用归档");
      return db.delete(accounts).where(ownedAccount(uid, id)).run().changes;
    });
  if (resource === "transactions") return db.delete(transactions).where(ownedEntry(uid, id)).run().changes;
  if (resource === "valuations")
    return db
      .delete(valuations)
      .where(and(eq(valuations.userId, uid), eq(valuations.id, id)))
      .run().changes;
  return 0;
}
