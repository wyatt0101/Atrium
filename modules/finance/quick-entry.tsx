"use client";

import { useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { CalendarDays, Check, ChevronDown, Delete, PencilLine, X } from "lucide-react";
import { motion } from "motion/react";
import { AccountIcon } from "@/core/finance/account-picker";
import { request } from "@/core/finance/client";
import {
  decimal,
  digits,
  entryAmounts,
  initialAccountId,
  kinds,
  money,
  monthEnd,
  rateAt,
  shanghai,
  type AccountChoice as Account,
  type Category,
  type Kind,
} from "@/core/finance/model";
import { cn } from "@/core/ui";
import type { View } from "./ledger";
import { pressKey } from "./keypad";

type Panel = "main" | "source" | "target" | "details";
type Numeric = "amount" | "received" | "rate";

const groupButton =
  "flex min-w-0 items-center gap-1.5 rounded-xl border border-border/70 px-2 text-xs font-medium hover:bg-surface-2 aria-expanded:border-primary aria-expanded:text-primary";
const chip =
  "flex min-w-0 items-center justify-center gap-1 rounded-xl border border-transparent bg-surface-2 px-1 text-xs hover:border-primary/40 aria-pressed:border-primary/70 aria-pressed:bg-primary/10 aria-pressed:font-semibold aria-pressed:text-primary";

function Categories({
  book,
  kind,
  selected,
  choose,
}: {
  book: View;
  kind: Kind;
  selected?: Category;
  choose: (id: number) => void;
}) {
  const items = book.categories.filter((c) => c.kind === kind && !c.archived);
  const roots = items.filter((c) => !c.parentId);
  const root = selected?.parentId ?? selected?.id;
  const expanded = root ?? (roots.length === 1 ? roots[0].id : undefined);
  const shortcuts = expanded
    ? items.filter((c) => c.parentId === expanded)
    : Array.from(new Set(book.entries.filter((e) => e.kind === kind).map((e) => e.categoryId)))
        .map((id) => items.find((c) => c.id === id))
        .filter((c): c is Category => !!c && (!c.parentId || roots.some((r) => r.id === c.parentId)))
        .slice(0, 5);
  if (!roots.length)
    return (
      <Link className="grid h-full place-items-center text-sm text-primary" href="/m/finance/settings">
        前往设置添加{kinds[kind]}分类 →
      </Link>
    );
  return (
    <div className="flex h-full min-w-0 flex-col gap-2">
      <div
        role="group"
        aria-label="一级分类"
        className={cn(
          "thin-scroll grid min-h-0 flex-1 gap-1.5 overflow-y-auto",
          roots.length > 1 && "auto-rows-[calc(50%-3px)] grid-cols-4"
        )}
      >
        {roots.map((c) => (
          <button
            key={c.id}
            className={chip}
            aria-pressed={c.id === root}
            title={c.name}
            onClick={() => choose(c.id)}
          >
            <span aria-hidden="true" className="shrink-0 text-base">
              {c.icon}
            </span>
            <span className="truncate">{c.name}</span>
          </button>
        ))}
      </div>
      <div
        key={expanded ?? "recent"}
        className="thin-scroll flex h-9 shrink-0 items-stretch gap-1.5 overflow-x-auto"
        role="group"
        aria-label={expanded ? "子分类" : "最近使用"}
      >
        {!expanded && !!shortcuts.length && (
          <span className="self-center text-xs whitespace-nowrap text-muted">最近</span>
        )}
        {shortcuts.map((c) => (
          <button
            key={c.id}
            className={cn(chip, "shrink-0 px-3")}
            aria-pressed={selected?.id === c.id}
            onClick={() => choose(c.id === selected?.id && c.parentId ? c.parentId : c.id)}
          >
            {c.name}
          </button>
        ))}
        {!shortcuts.length && (
          <span className="self-center text-xs text-muted">
            {selected ? "已选 " + selected.name : "请选择分类"}
          </span>
        )}
      </div>
    </div>
  );
}

function Accounts({
  items,
  selected,
  choose,
}: {
  items: Account[];
  selected?: Account;
  choose: (a: Account) => void;
}) {
  return (
    <div className="thin-scroll grid h-full grid-cols-2 content-start gap-1.5 overflow-y-auto">
      {items.map((a) => (
        <button
          key={a.id}
          className={cn(chip, "justify-start px-2 py-1.5")}
          aria-pressed={selected?.id === a.id}
          onClick={() => choose(a)}
        >
          <AccountIcon {...a} small />
          <span className="min-w-0 text-left">
            <span className="block truncate">{a.name}</span>
            <span className="text-[11px] text-muted">{a.currency}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

function Keypad({
  press,
  save,
  busy,
  places,
}: {
  press: (key: string) => void;
  save: () => void;
  busy: boolean;
  places: number;
}) {
  return (
    <div
      role="group"
      aria-label="数字键盘"
      className="ledger-keys grid touch-manipulation auto-rows-[46px] grid-cols-4 gap-1.5 select-none"
    >
      {["1", "2", "3", "back", "4", "5", "6", "clear", "7", "8", "9", "save", "0", "."].map((key) =>
        key === "save" ? (
          <button
            key={key}
            onClick={save}
            className="row-span-2 flex flex-col items-center justify-center gap-1 rounded-2xl bg-primary text-sm font-medium text-primary-foreground shadow-sm hover:brightness-110 disabled:opacity-60"
          >
            <Check size={21} />
            {busy ? "保存中" : "保存"}
          </button>
        ) : (
          <button
            key={key}
            aria-label={key === "back" ? "退格" : key === "." ? "小数点" : undefined}
            disabled={key === "." && !places}
            onClick={() => press(key)}
            className={cn(
              "grid place-items-center rounded-xl font-medium tabular-nums active:bg-primary/20 disabled:opacity-35",
              key === "0" && "col-span-2",
              key === "back" || key === "clear"
                ? "bg-primary/10 text-sm text-primary hover:bg-primary/15"
                : "bg-surface-2 text-xl hover:bg-primary/10"
            )}
          >
            {key === "back" ? <Delete size={20} /> : key === "clear" ? "清空" : key}
          </button>
        )
      )}
    </div>
  );
}

export function QuickEntry({ book }: { book: View }) {
  const card = useRef<HTMLElement>(null);
  // 账本异步加载，路由首次处理锚点时卡片可能尚未挂载。
  useLayoutEffect(() => {
    if (window.location.hash === "#quick-entry") {
      card.current?.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }, []);

  const [kind, setKind] = useState<Kind>("expense");
  const [panel, setPanel] = useState<Panel>("main");
  const [numeric, setNumeric] = useState<Numeric>("amount");
  const [source, setSource] = useState<number>();
  const [to, setTo] = useState<number>();
  const [categoryId, setCategory] = useState<number>();
  const [amount, setAmount] = useState("");
  const [received, setReceived] = useState("");
  const [customRate, setRate] = useState<string>();
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ error?: boolean; message: string }>();

  const accounts = book.accounts.filter((a) => !a.archived);
  const account = accounts.find((a) => a.id === (source ?? initialAccountId(book, kind))) ?? accounts[0];
  const targets = accounts.filter((a) => a.id !== account.id);
  const target = targets.find((a) => a.id === to) ?? targets[0];
  const transfer = kind === "transfer";
  const different = transfer && target && target.currency !== account.currency;
  const selected = book.categories.find((c) => c.id === categoryId && c.kind === kind && !c.archived);
  const current = book.today.startsWith(book.month);
  const lastDay = current ? book.today : monthEnd(book.month);
  const day = date || lastDay;
  const fx = rateAt(book.rates, account.currency, day);
  const rate = customRate ?? (fx ? decimal(fx, 6).replace(/\.?0+$/, "") : "");
  const value = numeric === "rate" ? rate : numeric === "received" ? received : amount;
  const currency = numeric === "received" && target ? target.currency : account.currency;
  const places = numeric === "rate" ? 6 : digits(currency);
  const label =
    numeric === "rate"
      ? "本笔汇率"
      : numeric === "received"
      ? "实际到账金额"
      : transfer
      ? "转出金额"
      : "金额";

  function press(key: string) {
    const next = pressKey(value, key, places);
    if (numeric === "received") setReceived(next);
    else if (numeric === "rate") setRate(next);
    else setAmount(next);
  }
  function chooseAccount(a: Account) {
    setPanel("main");
    if (a.id === (panel === "target" ? target?.id : account.id)) return;
    if (panel === "target") setTo(a.id);
    else {
      if (a.currency !== account.currency) setAmount("");
      setSource(a.id);
      setRate(undefined);
    }
    setReceived("");
    setNumeric("amount");
  }
  async function save() {
    if (busy) return;
    setBusy(true);
    try {
      const now = shanghai();
      if (!day.startsWith(book.month) || day > lastDay) throw new Error("请选择当前账本月份内的有效日期");
      const values = entryAmounts({
        kind,
        account,
        target,
        categoryId: selected?.id,
        amount,
        received,
        rate,
      });
      await request("transactions", "POST", {
        ...values,
        date: day,
        time: time || now.time,
        note,
      });
      if (kind !== "transfer" && book.defaultAccounts[kind] !== null) {
        setSource(undefined);
        setTo(undefined);
      }
      setFeedback({ message: "已记" + kinds[kind] + " " + money(values.amount, account.currency) });
      setAmount("");
      setReceived("");
      setRate(undefined);
      setNote("");
      setTime("");
      setDate("");
      setCategory(undefined);
      setPanel("main");
      setNumeric("amount");
    } catch (e) {
      setFeedback({ error: true, message: e instanceof Error ? e.message : "保存失败，请重试" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      ref={card}
      id="quick-entry"
      aria-label="记一笔"
      className="ui-card ledger-entry scroll-mt-4 @container min-w-0 rounded-3xl border border-border/70 bg-surface p-3.5 shadow-card sm:p-5"
    >
      <fieldset
        disabled={busy}
        onClickCapture={() => setFeedback(undefined)}
        className="grid min-w-0 gap-2 @min-[660px]:grid-cols-[1.25fr_1fr] @min-[660px]:gap-6"
      >
        <div className="flex min-w-0 flex-col gap-2 @min-[660px]:gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold tracking-tight">记一笔</h2>
            <div className="segmented flex rounded-xl bg-surface-2 p-1" role="group" aria-label="流水类型">
              {(Object.keys(kinds) as Kind[]).map((k) => (
                <button
                  key={k}
                  aria-pressed={kind === k}
                  className="relative rounded-lg px-3 py-1.5 text-sm font-medium text-muted aria-pressed:text-primary"
                  onClick={() => {
                    if (kind !== k) {
                      const nextId = initialAccountId(book, k);
                      const next = accounts.find(a => a.id === nextId) ?? accounts[0];
                      if (next.currency !== account.currency) setAmount("");
                      setSource(undefined);
                      setRate(undefined);
                      setCategory(undefined);
                      setReceived("");
                    }
                    setKind(k);
                    setPanel("main");
                    setNumeric("amount");
                  }}
                >
                  {kind === k && (
                    <motion.span
                      layoutId="finance-quick-kind"
                      transition={{ type: "spring", stiffness: 460, damping: 36 }}
                      className="absolute inset-0 rounded-lg bg-surface shadow-card"
                    />
                  )}
                  <span className="relative">{kinds[k]}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="grid h-11 grid-cols-[minmax(0,1fr)_minmax(0,0.86fr)] gap-2">
            <button
              className={groupButton}
              aria-label={(transfer ? "转出账户 " : "账户 ") + account.name}
              aria-expanded={panel === "source"}
              onClick={() => setPanel(panel === "source" ? "main" : "source")}
            >
              <AccountIcon {...account} small />
              <span className="truncate">{account.name}</span>
              <ChevronDown size={14} className="ml-auto shrink-0" />
            </button>
            <button
              className={groupButton}
              aria-expanded={panel === "details"}
              aria-label="日期、时间和备注"
              onClick={() => setPanel(panel === "details" ? "main" : "details")}
            >
              <CalendarDays size={15} className="shrink-0 text-muted" />
              <span className="shrink-0">{day === book.today ? "今天" : day.slice(5)}</span>
              <span className="min-w-0 truncate text-muted">{note || "备注"}</span>
              {panel === "details" ? (
                <X size={15} className="ml-auto shrink-0" />
              ) : (
                <PencilLine size={14} className="ml-auto shrink-0 text-muted" />
              )}
            </button>
          </div>
          <div className="h-[132px] min-w-0 @min-[660px]:h-40">
            {panel === "source" || panel === "target" ? (
              <Accounts
                items={panel === "source" ? accounts : targets}
                selected={panel === "source" ? account : target}
                choose={chooseAccount}
              />
            ) : panel === "details" ? (
              <div className="grid h-full min-w-0 grid-cols-[1.4fr_1fr] content-center gap-2 text-xs text-muted">
                <label className="min-w-0">
                  日期
                  <input
                    type="date"
                    value={day}
                    min={book.month + "-01"}
                    max={lastDay}
                    onChange={(e) => {
                      setDate(e.target.value);
                      setRate(undefined);
                    }}
                    className="mt-1 block h-11 w-full min-w-0 rounded-xl bg-surface-2 px-2 text-base text-foreground [color-scheme:light_dark]"
                  />
                </label>
                <label className="min-w-0">
                  时间 · 北京
                  <input
                    type="time"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="mt-1 block h-11 w-full min-w-0 rounded-xl bg-surface-2 px-2 text-base text-foreground [color-scheme:light_dark]"
                  />
                </label>
                <div className="col-span-2 flex gap-2">
                  <input
                    className="h-11 min-w-0 flex-1 rounded-xl bg-surface-2 px-3 text-base text-foreground"
                    placeholder="备注（选填）"
                    aria-label="备注"
                    maxLength={500}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                  <button
                    onClick={() => setPanel("main")}
                    className="rounded-xl bg-primary/10 px-4 text-sm font-medium text-primary"
                  >
                    完成
                  </button>
                </div>
              </div>
            ) : transfer ? (
              target ? (
                <div className="flex h-full flex-col justify-center gap-2">
                  <button className={cn(groupButton, "h-12")} onClick={() => setPanel("target")}>
                    转入账户 <AccountIcon {...target} small />
                    <span className="truncate">{target.name}</span>
                    <span className="ml-auto text-muted">{target.currency}</span>
                    <ChevronDown size={14} />
                  </button>
                  {different && (
                    <div className="grid h-11 grid-cols-2 gap-2">
                      <button
                        className={chip}
                        aria-pressed={numeric === "amount"}
                        onClick={() => setNumeric("amount")}
                      >
                        转出 {account.currency} {amount || "—"}
                      </button>
                      <button
                        className={chip}
                        aria-pressed={numeric === "received"}
                        onClick={() => setNumeric("received")}
                      >
                        到账 {target.currency} {received || "—"}
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <Link
                  href="/m/finance/accounts"
                  className="grid h-full place-items-center text-sm text-primary"
                >
                  添加另一个账户后即可转账 →
                </Link>
              )
            ) : (
              <Categories book={book} kind={kind} selected={selected} choose={setCategory} />
            )}
          </div>
        </div>
        <div className="min-w-0">
          <div className="mb-2 flex h-14 flex-col justify-center gap-0.5">
            <div className="flex min-w-0 items-center justify-between gap-2">
              <output
                aria-label={label}
                className={cn(
                  "whitespace-nowrap font-semibold tracking-tight tabular-nums",
                  value.length > 9 ? "text-base @[320px]:text-xl" : "text-xl @[320px]:text-2xl"
                )}
              >
                <span className="mr-1 text-base text-muted">
                  {numeric === "rate" ? "汇率" : currency === "CNY" ? "¥" : currency}
                </span>
                {value || (places ? "0.00" : "0")}
              </output>
              {account.currency !== "CNY" && (
                <button
                  className="shrink-0 rounded-lg bg-primary/10 px-2 py-1.5 text-xs font-medium text-primary"
                  onClick={() => setNumeric(numeric === "rate" ? "amount" : "rate")}
                >
                  {numeric === "rate" ? (
                    "返回金额"
                  ) : (
                    <>
                      汇率{" "}
                      <span className={cn(value.length > 7 && "@max-[320px]:hidden")}>{rate || "待填"}</span>
                    </>
                  )}
                </button>
              )}
            </div>
            <div
              aria-live="polite"
              className={cn(
                "text-xs",
                feedback?.error ? "text-danger" : feedback ? "text-success" : "truncate text-muted"
              )}
            >
              {feedback?.message ??
                (numeric === "rate"
                  ? "1 " + account.currency + " 兑人民币"
                  : transfer
                  ? label
                  : selected?.name ?? "请选择分类")}
            </div>
          </div>
          <Keypad press={press} save={save} busy={busy} places={places} />
        </div>
      </fieldset>
    </section>
  );
}
