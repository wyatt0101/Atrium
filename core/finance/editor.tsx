"use client";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRightLeft, Check, Eye, EyeOff, Trash2, X } from "lucide-react";
import { Button, cn, Input } from "@/core/ui";
import { DeleteAction } from "@/core/ui/delete-action";
import {
  compact,
  initialAccountId,
  decimal,
  digits,
  kinds,
  money,
  entryAmounts,
  rateAt,
  shanghai,
  type Category,
  type Entry,
  type Kind,
  type Options,
} from "./model";
import { request } from "./client";
import { AccountPicker } from "./account-picker";

export const field =
  "h-11 w-full min-w-0 rounded-xl border border-border bg-surface px-3 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15";
export function Field({ title, children }: { title: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-muted">
      {title}
      {children}
    </label>
  );
}
export function IconTile({ item }: { item: { icon: string; color: string } }) {
  return (
    <span
      className="inline-grid size-10 shrink-0 place-items-center rounded-2xl text-lg"
      style={{ backgroundColor: item.color + "1a", color: item.color }}
    >
      {item.icon}
    </span>
  );
}
export function Visibility({ hidden }: { hidden: boolean }) {
  return (
    <button
      type="button"
      className="inline-grid size-9 shrink-0 place-items-center rounded-xl text-muted hover:bg-surface-2"
      title={hidden ? "显示 Daily 金额" : "隐藏 Daily 金额"}
      aria-label={hidden ? "显示 Daily 金额" : "隐藏 Daily 金额"}
      onClick={() => request("settings", "POST", { hidden: !hidden }).catch((e) => alert(e.message))}
    >
      {hidden ? <EyeOff size={17} /> : <Eye size={17} />}
    </button>
  );
}
export function Sheet({
  title,
  close,
  children,
  submit,
  remove,
  button = "保存",
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  submit?: (data: FormData) => Promise<unknown>;
  remove?: { subject: string; run: () => Promise<unknown> };
  button?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  async function run(fn: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败");
      setBusy(false);
    }
  }
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    if (submit) void run(() => submit(data));
  }
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onKeyDown={(e) => e.stopPropagation()}
      className="fixed inset-auto bottom-0 left-0 m-0 max-h-[94dvh] w-full max-w-none overflow-auto rounded-t-3xl bg-surface text-foreground shadow-pop backdrop:bg-slate-950/35 backdrop:backdrop-blur-[3px] sm:inset-0 sm:m-auto sm:max-w-[470px] sm:rounded-3xl"
    >
      <form
        onSubmit={save}
        className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] [color-scheme:light_dark] sm:p-6"
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button
            aria-label="关闭"
            type="button"
            onClick={close}
            disabled={busy}
            className="rounded-full bg-surface-2 p-2 text-muted"
          >
            <X size={16} />
          </button>
        </div>
        <fieldset className="grid w-full min-w-0 grid-cols-1 gap-4" disabled={busy}>
          {children}
        </fieldset>
        {error && (
          <p role="alert" className="mt-3 text-sm text-danger">
            {error}
          </p>
        )}
        {submit && (
          <div className="mt-5 flex items-center gap-3">
            {remove && (
              <DeleteAction
                aria-label="删除"
                heading="删除这笔流水？"
                subject={remove.subject}
                description="账户余额和收支统计将同步更新，删除后无法恢复。"
                className="grid size-11 place-items-center rounded-xl bg-danger/10 text-danger transition hover:bg-danger/20 active:scale-95"
                disabled={busy}
                onDelete={async () => {
                  await remove.run();
                  close();
                }}
              >
                <Trash2 size={17} />
              </DeleteAction>
            )}
            <Button type="submit" className="h-11 flex-1" disabled={busy}>
              {busy ? "保存中…" : button}
            </Button>
          </div>
        )}
      </form>
    </dialog>
  );
}
function Picker({
  list,
  selected,
  choose,
}: {
  list: Category[];
  selected?: number;
  choose: (id: number) => void;
}) {
  return (
    <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
      {list.map((c) => (
        <button
          key={c.id}
          type="button"
          aria-pressed={c.id === selected}
          className={cn(
            "grid min-w-0 justify-items-center gap-1 rounded-xl border py-2 text-xs",
            c.id === selected
              ? "border-primary bg-primary/5 text-primary"
              : "border-transparent bg-surface-2 hover:border-border"
          )}
          onClick={() => choose(c.id)}
        >
          <span className="text-xl" style={{ color: c.color }}>
            {c.icon}
          </span>
          <span className="w-full truncate px-1">{c.name}</span>
        </button>
      ))}
    </div>
  );
}
export function EntryEditor({
  options: o,
  date: initialDate,
  entry,
  close,
  accountId,
}: {
  options: Options;
  date: string;
  entry?: Entry;
  close: () => void;
  accountId?: number;
}) {
  const now = shanghai();
  const [kind, setKind] = useState<Kind>(entry?.kind ?? "expense");
  const [date, setDate] = useState(initialDate);
  const accounts = o.accounts.filter((a) => !a.archived || entry?.accountId === a.id);
  const [source, setSource] = useState(entry?.accountId ?? accountId ?? initialAccountId(o, kind));
  const [to, setTo] = useState(entry?.toId);
  const [category, setCategory] = useState(entry?.categoryId);
  const [amount, setAmount] = useState(
    entry ? decimal(entry.amount, digits(accounts.find((a) => a.id === entry.accountId)!.currency)) : ""
  );
  const a = accounts.find((a) => a.id === source) ?? accounts[0];
  const targets = o.accounts.filter((t) => t.id !== a?.id && (!t.archived || t.id === entry?.toId));
  const target = targets.find((t) => t.id === to) ?? targets[0];
  const different = target && a.currency !== target.currency;
  const categories = o.categories.filter(
    (c) =>
      c.kind === kind &&
      (!c.archived ||
        entry?.categoryId === c.id ||
        o.categories.find((s) => s.id === entry?.categoryId)?.parentId === c.id)
  );
  const roots = categories.filter((c) => !c.parentId);
  const cat = categories.find((c) => c.id === category);
  const root = cat?.parentId ?? cat?.id;
  const children = categories.filter((c) => c.parentId === root);
  const fx =
    entry && entry.accountId === a?.id && date === entry.date
      ? entry.rate
      : a && rateAt(o.rates, a.currency, date);
  if (!a)
    return (
      <Sheet title="记一笔" close={close}>
        <p className="text-sm text-muted">请先添加一个可用账户，设置币种和期初余额。</p>
        <Link className="text-primary" href="/m/finance/accounts" onClick={close}>
          前往账户管理 →
        </Link>
      </Sheet>
    );
  const transfer = kind === "transfer";
  async function save(form: FormData) {
    const values = entryAmounts({
      kind,
      account: a,
      target,
      categoryId: cat?.id,
      amount,
      rate: String(form.get("rate") ?? ""),
      received: String(form.get("received") ?? ""),
    });
    await request(entry ? "transactions/" + entry.id : "transactions", entry ? "PATCH" : "POST", {
      ...values,
      date,
      time: form.get("time"),
      note: form.get("note"),
    });
  }
  return (
    <Sheet
      title={entry ? "编辑账单" : "记一笔"}
      close={close}
      submit={save}
      remove={entry ? {
        subject: `${entry.date} · ${kinds[entry.kind]} ${money(entry.amount, accounts.find((v) => v.id === entry.accountId)!.currency)}`,
        run: () => request("transactions/" + entry.id, "DELETE"),
      } : undefined}
    >
      <div className="flex rounded-xl bg-surface-2 p-1">
        {(Object.keys(kinds) as Kind[]).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => {
              if (kind === k) return;
              if (!entry && !accountId) {
                const nextId = initialAccountId(o, k);
                const next = accounts.find(item => item.id === nextId) ?? accounts[0];
                if (next.currency !== a.currency) setAmount("");
                setSource(nextId);
              }
              setKind(k);
            }}
            className={cn(
              "flex-1 rounded-lg py-2 text-sm font-medium",
              k === kind ? "bg-surface text-primary shadow-card" : "text-muted"
            )}
          >
            {kinds[k]}
          </button>
        ))}
      </div>
      <label className="flex items-baseline gap-3 border-b border-border pb-3">
        <span className="font-medium text-muted">{a.currency}</span>
        <input
          autoFocus
          aria-label="金额"
          inputMode="decimal"
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0.00"
          className="min-w-0 flex-1 bg-transparent text-4xl font-semibold tracking-tight tabular-nums outline-none"
        />
      </label>
      {!transfer && (
        <>
          <Picker list={roots} selected={root} choose={setCategory} />
          {children.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {children.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategory(c.id)}
                  className={cn(
                    "rounded-full px-3 py-1.5 text-xs",
                    category === c.id ? "bg-primary text-white" : "bg-surface-2"
                  )}
                >
                  {category === c.id && <Check size={12} className="mr-1 inline" />}
                  {c.name}
                </button>
              ))}
            </div>
          )}
          {!roots.length && (
            <Link className="text-sm text-primary" href="/m/finance/settings" onClick={close}>
              请先添加或启用分类 →
            </Link>
          )}
        </>
      )}
      <AccountPicker title={transfer ? "转出账户" : "账户"} accounts={accounts} selected={a} choose={setSource} />
      {transfer &&
        (target ? (
          <AccountPicker title="转入账户" accounts={targets} selected={target} choose={setTo} />
        ) : (
          <Link href="/m/finance/accounts" onClick={close} className="text-sm text-primary">
            还需要一个账户才能转账，前往添加 →
          </Link>
        ))}
      {transfer && different && (
        <Field title={"实际到账金额 · " + target.currency}>
          <Input
            key={target.id}
            name="received"
            inputMode="decimal"
            required
            defaultValue={
              entry?.toId === target.id && entry.received ? decimal(entry.received, digits(target.currency)) : ""
            }
          />
        </Field>
      )}
      {a.currency !== "CNY" && (
        <Field title={"本笔汇率 · 1 " + a.currency + " 兑人民币"}>
          <Input
            name="rate"
            key={a.id + date}
            inputMode="decimal"
            required
            defaultValue={fx ? decimal(fx, 6) : ""}
          />
        </Field>
      )}
      <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-3">
        <Field title="日期">
          <input
            type="date"
            className={field}
            value={date}
            max={now.date}
            required
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
        <Field title="时间 · 北京">
          <input className={field} type="time" name="time" defaultValue={entry?.time ?? now.time} required />
        </Field>
      </div>
      <Input name="note" placeholder="备注（选填）" maxLength={500} defaultValue={entry?.note} />
    </Sheet>
  );
}

export function TransactionRow({
  entry: e,
  options: o,
  edit,
  hidden = false,
}: {
  entry: Entry;
  options: Options;
  edit: () => void;
  hidden?: boolean;
}) {
  const a = o.accounts.find((a) => a.id === e.accountId)!;
  const to = o.accounts.find((a) => a.id === e.toId);
  const cat = o.categories.find((c) => c.id === e.categoryId);
  const parent = cat?.parentId ? o.categories.find((c) => c.id === cat.parentId) : null;
  return (
    <button
      type="button"
      onClick={edit}
      className="flex w-full min-w-0 items-center gap-3 rounded-xl py-3 text-left hover:bg-surface-2"
    >
      {cat ? (
        <IconTile item={cat} />
      ) : (
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
          <ArrowRightLeft size={18} />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">
          {to ? a.name + " → " + to.name : (parent ? parent.name + " / " : "") + cat?.name}
          {e.note && <span className="ml-2 font-normal text-muted">{e.note}</span>}
        </span>
        <span className="block truncate text-xs text-muted">
          {e.date.slice(5)} {e.time} · {to ? "内部转账" : a.name}
        </span>
      </span>
      <span
        className={cn(
          "text-right text-sm font-semibold tabular-nums",
          e.kind === "income" ? "text-success" : to ? "text-primary" : ""
        )}
      >
        {hidden ? (
          "••••"
        ) : (
          <>
            {e.kind === "income" ? "+" : to ? "" : "−"}
            {money(e.amount, a.currency)}
            {to && to.currency !== a.currency ? (
              <small className="block">→ {money(e.received!, to.currency)}</small>
            ) : (
              a.currency !== "CNY" && <small className="block text-muted">≈ {money(e.cny)}</small>
            )}
          </>
        )}
      </span>
    </button>
  );
}
export const brief = (n: number) => "¥" + compact(n);
