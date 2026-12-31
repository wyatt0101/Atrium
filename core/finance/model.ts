// Finance 和 Daily 共用的接口数据。金额用原币最小单位，汇率用百万分之一人民币。
export const currencies = [
  "CNY",
  "USD",
  "HKD",
  "EUR",
  "JPY",
  "GBP",
  "CAD",
  "AUD",
  "SGD",
  "TWD",
  "KRW",
  "CHF",
  "THB",
  "NZD",
  "MYR",
  "INR",
  "VND",
] as const;
export type Currency = (typeof currencies)[number];
export const accountTypes = {
  bank: "银行卡",
  wallet: "电子钱包",
  cash: "现金",
  investment: "投资账户",
  other: "其他",
};
export const kinds = { expense: "支出", income: "收入", transfer: "转账" };
export type Kind = keyof typeof kinds;
export type Flow = Exclude<Kind, "transfer">;
export type Appearance = { id: number; name: string; icon: string; color: string; archived: boolean };
export type Account = Appearance & {
  kind: keyof typeof accountTypes;
  currency: Currency;
  opening: number;
  opened: string;
};
export type Category = Appearance & { kind: Flow; parentId: number | null; position: number };
export type Rate = { currency: Currency; date: string; rate: number };
export type Entry = {
  id: number;
  kind: Kind;
  date: string;
  time: string;
  note: string;
  accountId: number;
  amount: number;
  rate: number;
  cny: number;
  categoryId: number | null;
  toId: number | null;
  received: number | null;
};
export type AccountChoice = Omit<Account, "opening">;
export type Options<A extends AccountChoice = AccountChoice> = {
  accounts: A[];
  categories: Category[];
  rates: Rate[];
  recentId: number | null;
  defaultAccounts: Record<Flow, number | null>;
  hidden: boolean;
};
export function initialAccountId(options: Options, kind: Kind) {
  return (kind === "transfer" ? null : options.defaultAccounts[kind]) ?? options.recentId;
}
export type DailyExpenses = { totals: Record<string, number>; items: Entry[]; options?: Options; hidden: boolean };
export const ONE = 1_000_000;
export const digits = (c: Currency) => (["JPY", "KRW", "VND"].includes(c) ? 0 : 2);
export function parseDecimal(raw: string, places: number) {
  const m = /^(-?)(\d+)(?:\.(\d*))?$/.exec(raw.trim());
  if (!m || (m[3]?.length ?? 0) > places) return NaN;
  const n = Number(m[1] + m[2] + (m[3] ?? "").padEnd(places, "0"));
  return Number.isSafeInteger(n) ? n : NaN;
}
// Dashboard 快速记账和完整编辑器共用金额、汇率与转账的换算和校验。
export function entryAmounts({
  kind,
  account,
  target,
  categoryId,
  amount,
  rate,
  received,
}: {
  kind: Kind;
  account: AccountChoice;
  target?: AccountChoice;
  categoryId?: number;
  amount: string;
  rate: string;
  received: string;
}) {
  const value = parseDecimal(amount, digits(account.currency));
  if (!(value > 0)) throw new Error("请输入大于零的金额，最多 " + digits(account.currency) + " 位小数");
  if (value > 1e10) throw new Error("金额超出范围");
  const transfer = kind === "transfer";
  if (transfer && (!target || target.id === account.id)) throw new Error("转账需要两个不同账户");
  if (!transfer && !categoryId) throw new Error("请选择分类");
  const fx = account.currency === "CNY" ? ONE : parseDecimal(rate, 6);
  if (!(fx > 0 && fx <= 1e9)) throw new Error("请填写有效汇率，最多 6 位小数");
  const arrival =
    transfer && target && account.currency !== target.currency
      ? parseDecimal(received, digits(target.currency))
      : value;
  if (!(arrival > 0 && arrival <= 1e10)) throw new Error("请填写实际到账金额");
  return {
    kind,
    accountId: account.id,
    amount: value,
    rate: fx,
    toId: transfer ? target?.id : undefined,
    received: transfer ? arrival : undefined,
    categoryId: transfer ? undefined : categoryId,
  };
}
export function decimal(n: number, places = 2) {
  const s = Math.abs(n)
    .toString()
    .padStart(places + 1, "0");
  return (n < 0 ? "-" : "") + (places ? s.slice(0, -places) + "." + s.slice(-places) : s);
}
export function money(n: number, c: Currency = "CNY") {
  const [a, b] = decimal(Math.abs(n), digits(c)).split(".");
  return (
    (n < 0 ? "−" : "") +
    (c === "CNY" ? "¥" : c + " ") +
    a.replace(/\B(?=(\d{3})+(?!\d))/g, ",") +
    (b ? "." + b : "")
  );
}
export const compact = (n: number) => (Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(1) + "万" : String(n / 100));
// 先用整数做乘法，再四舍五入到分，避免浮点数累积误差。
export function convert(amount: number, currency: Currency, rate: number) {
  const divisor = BigInt((10 ** digits(currency) * ONE) / 100);
  const value = (BigInt(Math.abs(amount)) * BigInt(rate) + divisor / BigInt(2)) / divisor;
  const n = Number(value);
  if (!Number.isSafeInteger(n)) throw new RangeError("折算金额超出范围");
  return amount < 0 ? -n : n;
}
export function rateAt(rates: Rate[], currency: Currency, date: string) {
  if (currency === "CNY") return ONE;
  return rates.find((r) => r.currency === currency && r.date <= date)?.rate;
}
export function shanghai() {
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts();
  const get = (s: string) => parts.find((p) => p.type === s)!.value;
  return { date: [get("year"), get("month"), get("day")].join("-"), time: get("hour") + ":" + get("minute") };
}
export function validDate(date: string) {
  return (
    /^(?:19|20)\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(date) &&
    new Date(date + "T00:00Z").toISOString().slice(0, 10) === date
  );
}
export function dateOffset(date: string, days: number) {
  const d = new Date(date + "T00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function monthOffset(month: string, offset: number) {
  const d = new Date(month + "-01T00:00Z");
  d.setUTCMonth(d.getUTCMonth() + offset);
  return d.toISOString().slice(0, 7);
}
export const monthEnd = (m: string) => dateOffset(monthOffset(m, 1) + "-01", -1);
export const weekday = (date: string) => (new Date(date + "T00:00Z").getUTCDay() + 6) % 7;
