import { index, integer, sqliteTable, text, uniqueIndex, type AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import { users } from "../../core/db/schema";
import type { Currency, Kind, Flow, Account } from "../../core/finance/model";

const owner = () =>
  integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" });
const id = () => integer("id").primaryKey({ autoIncrement: true });
const theme = () => ({
  name: text("name").notNull(),
  icon: text("icon").notNull(),
  color: text("color").notNull(),
  archived: integer("archived", { mode: "boolean" }).notNull().default(false),
});

export const accounts = sqliteTable("finance_accounts", {
  id: id(),
  userId: owner(),
  ...theme(),
  kind: text("kind").$type<Account["kind"]>().notNull(),
  currency: text("currency").$type<Currency>().notNull(),
  opening: integer("opening").notNull(),
  opened: text("opened").notNull(),
});
export const accountPreferences = sqliteTable("finance_account_preferences", {
  accountId: integer("account_id").primaryKey().references(() => accounts.id, { onDelete: "cascade" }),
  position: integer("position").notNull(),
  defaultExpense: integer("default_expense", { mode: "boolean" }).notNull().default(false),
  defaultIncome: integer("default_income", { mode: "boolean" }).notNull().default(false),
});
export const categories = sqliteTable("finance_categories", {
  id: id(),
  userId: owner(),
  ...theme(),
  kind: text("kind").$type<Flow>().notNull(),
  parentId: integer("parent_id").references((): AnySQLiteColumn => categories.id),
  position: integer("position").notNull(),
});
export const transactions = sqliteTable(
  "finance_transactions",
  {
    id: id(),
    userId: owner(),
    kind: text("kind").$type<Kind>().notNull(),
    date: text("date").notNull(),
    time: text("time").notNull(),
    note: text("note").notNull(),
    accountId: integer("account_id")
      .notNull()
      .references(() => accounts.id),
    categoryId: integer("category_id").references(() => categories.id),
    amount: integer("amount").notNull(),
    rate: integer("rate").notNull(),
    cny: integer("cny").notNull(),
    toId: integer("to_id").references(() => accounts.id),
    received: integer("received"),
  },
  (t) => [index("finance_by_date").on(t.userId, t.date, t.time)]
);
export const rates = sqliteTable(
  "finance_exchange_rates",
  {
    id: id(),
    userId: owner(),
    currency: text("currency").$type<Currency>().notNull(),
    date: text("date").notNull(),
    rate: integer("rate").notNull(),
  },
  (t) => [uniqueIndex("finance_currency_day").on(t.userId, t.currency, t.date)]
);
export const valuations = sqliteTable(
  "finance_valuations",
  {
    id: id(),
    userId: owner(),
    accountId: integer("account_id")
      .notNull()
      .references(() => accounts.id),
    date: text("date").notNull(),
    value: integer("value").notNull(),
  },
  (t) => [uniqueIndex("finance_value_day").on(t.userId, t.accountId, t.date)]
);
export const settings = sqliteTable("finance_settings", {
  userId: owner().primaryKey(),
  hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
});

// 和偏好设置分开存储，避免被常规账本查询和 JSON 导出带出。
export const pins = sqliteTable("finance_pins", {
  userId: owner().primaryKey(),
  hash: text("hash").notNull(),
  failures: integer("failures").notNull().default(0),
  blockedUntil: integer("blocked_until").notNull().default(0),
});
