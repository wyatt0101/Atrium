"use client";
import { useState } from "react";
import { Download, History, Pencil, Plus, Scale, Trash2 } from "lucide-react";
import { Button, Card, Input, cn } from "@/core/ui";
import { AccountIcon } from "@/core/finance/account-picker";
import { AccountTypeChoices, ColorChoices, CurrencyChoices, nextColor } from "./account-fields";
import { request } from "@/core/finance/client";
import { Field, field, IconTile, Sheet } from "@/core/finance/editor";
import {
  accountTypes,
  decimal,
  digits,
  money,
  parseDecimal,
  rateAt,
  type Account,
  type Category,
  type Currency,
  type Flow,
} from "@/core/finance/model";
import { ReconciliationEditor } from "./reconciliation";
import { type View } from "./ledger";
import { Empty, heading } from "./charts";

type Props = { book: View; today: string };
type Close = { close: () => void };
const parse = (form: FormData, name: string, places: number, desc: string) => {
  const n = parseDecimal(String(form.get(name)), places);
  if (!Number.isFinite(n)) throw new Error(desc + "格式有误，请填写数字，最多 " + places + " 位小数");
  return n;
};
function Archive({ item }: { item: Account | Category }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" name="archived" defaultChecked={item.archived} />
      归档，保留历史记录和余额
    </label>
  );
}
function CategoryTheme({ item, icon, color }: { item?: Category; icon: string; color: string }) {
  return (
    <>
      <Field title="名称">
        <Input name="name" required maxLength={36} defaultValue={item?.name} placeholder="填写名称" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field title="图标 · 表情或文字">
          <Input name="icon" required maxLength={12} defaultValue={item?.icon ?? icon} />
        </Field>
        <Field title="颜色">
          <input
            className="h-10 w-full cursor-pointer rounded-xl bg-surface-2 p-1"
            type="color"
            name="color"
            defaultValue={item?.color ?? color}
          />
        </Field>
      </div>
      {item && <Archive item={item} />}
    </>
  );
}
const theme = (form: FormData) => ({
  name: form.get("name"),
  color: form.get("color"),
  icon: form.get("icon"),
  archived: form.has("archived"),
});
function AccountEditor({ book, today, a, close }: Props & Close & { a?: Account }) {
  const [kind, setKind] = useState<Account["kind"]>(a?.kind ?? "bank");
  const [color, setColor] = useState(() => a?.color.toLowerCase() ?? nextColor(book.accounts));
  const [currency, setCurrency] = useState<Currency>(a?.currency ?? "CNY");
  const [date, setDate] = useState(a?.opened ?? today);
  const [deleting, setDeleting] = useState(false);
  const used = a && book.current.list.find((row) => row.account.id === a.id)?.hasHistory;
  const [history, setHistory] = useState(false);
  const starting = history || !!used;
  const fx = rateAt(book.rates, currency, date);
  function save(form: FormData) {
    const rate = currency !== "CNY" && !fx ? parse(form, "rate", 6, "汇率") : fx;
    return request(a ? "accounts/" + a.id : "accounts", a ? "PATCH" : "POST", {
      name: form.get("name"),
      archived: form.has("archived"),
      color,
      kind,
      opened: date,
      currency,
      opening: parse(form, "opening", digits(currency), starting ? "起始余额" : "当前余额"),
      rate,
    });
  }
  if (deleting && a)
    return (
      <Sheet
        key="delete"
        title="删除账户"
        close={close}
        button="确认删除账户"
        submit={() => request("accounts/" + a.id, "DELETE")}
      >
        <p className="text-sm leading-relaxed break-all">
          确定永久删除「{a.name}」吗？余额将从总资产中移除，此操作无法撤销。
        </p>
        <Button variant="ghost" onClick={close}>
          取消
        </Button>
      </Sheet>
    );
  return (
    <Sheet title={a ? "编辑账户" : "添加账户"} close={close} submit={save}>
      <Field title="账户名称">
        <span className="flex items-center gap-3">
          <AccountIcon kind={kind} color={color} />
          <Input
            name="name"
            required
            maxLength={36}
            defaultValue={a?.name}
            placeholder="例如 招商银行、微信钱包"
          />
        </span>
      </Field>
      {used ? (
        <p className="text-xs text-muted">
          {accountTypes[kind]} · {currency} · 已有记录，类型和币种已锁定
        </p>
      ) : (
        <AccountTypeChoices kind={kind} color={color} choose={setKind} />
      )}
      <ColorChoices color={color} choose={setColor} />
      {!used && <CurrencyChoices currency={currency} choose={setCurrency} />}
      {used && (
        <p className="rounded-xl bg-surface-2 px-3 py-2.5 text-xs leading-relaxed text-muted">
          {kind === "investment" ? "请在账户卡片上更新估值。" : "要调整当前余额，请在账户卡片上选择「对账」。"}
        </p>
      )}
      {(!used || history) && (
        <Field title={(starting ? "起始余额" : "当前余额") + " · " + currency}>
          <Input
            name="opening"
            required
            inputMode="decimal"
            defaultValue={a ? decimal(a.opening, digits(a.currency)) : "0"}
          />
        </Field>
      )}
      {used && !history && <input type="hidden" name="opening" value={decimal(a.opening, digits(a.currency))} />}
      <div className="space-y-2 text-xs text-muted">
        <button
          type="button"
          className="font-medium text-primary"
          aria-expanded={history}
          onClick={() => {
            setHistory(!history);
            if (history) setDate(a?.opened ?? today);
          }}
        >
          {history ? "收起开始日期" : used ? "修正记账起点" : "从 " + date + " 开始记账 · 修改日期"}
        </button>
        {history && (
          <>
            <Field title="开始记账日期">
              <input
                className={field}
                type="date"
                max={today}
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </Field>
            <p className="leading-relaxed">请填写该日第一笔流水之前的余额。修正起点会影响历史余额。</p>
          </>
        )}
        {!used && !history && <p>这笔余额不计入收入。若要补记已包含在余额里的消费，请改用消费前的起始余额。</p>}
      </div>
      {currency !== "CNY" &&
        (fx ? (
          <p className="text-xs text-muted">
            期初汇率 1 {currency} = ¥{decimal(fx, 6)}，可在汇率管理中更新。
          </p>
        ) : (
          <Field title={"期初汇率 · 1 " + currency + " 兑人民币"}>
            <Input inputMode="decimal" required name="rate" placeholder="例如 7.15" />
          </Field>
        ))}
      {a && (
        <div className="space-y-3 border-t border-border pt-4">
          <Archive item={a} />
          {used ? (
            <p className="text-xs text-muted">已有流水或估值，无法直接删除。归档后不再用于新账单。</p>
          ) : (
            <Button variant="danger" className="w-full" onClick={() => setDeleting(true)}>
              <Trash2 size={15} />
              删除账户
            </Button>
          )}
        </div>
      )}
    </Sheet>
  );
}
function RateEditor({ book, close, today, currency }: Props & Close & { currency: Currency }) {
  const history = book.rates.filter((r) => r.currency === currency);
  const [day, setDay] = useState(today);
  return (
    <Sheet
      title={currency + " 汇率"}
      close={close}
      submit={(form) => request("rates", "POST", { currency, date: day, rate: parse(form, "rate", 6, "汇率") })}
    >
      <Field title="生效日期">
        <input
          type="date"
          className={field}
          required
          max={today}
          value={day}
          onChange={(e) => setDay(e.target.value)}
        />
      </Field>
      <Field title={"1 " + currency + " 兑人民币"}>
        <Input
          key={day}
          name="rate"
          required
          inputMode="decimal"
          defaultValue={decimal(rateAt(book.rates, currency, day) ?? 0, 6)}
        />
      </Field>
      <p className="text-xs text-muted">
        同一天再次保存将替换当天汇率。用于资产折算与新账单，不改动已保存的收支金额。
      </p>
      <div className="max-h-48 overflow-auto">
        {history.map((r) => (
          <button
            type="button"
            key={r.date}
            className="flex w-full justify-between py-2 text-sm hover:text-primary"
            onClick={() => setDay(r.date)}
          >
            {r.date}
            <span>¥{decimal(r.rate, 6)}</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}
function ValuationEditor({ book, a, today, close }: Props & Close & { a: Account }) {
  const [day, setDay] = useState(today);
  const [error, setError] = useState("");
  const history = book.valuations.filter((v) => v.accountId === a.id);
  const current = history.find((v) => v.date === day);
  return (
    <Sheet
      title={a.name + " · 更新估值"}
      close={close}
      submit={(form) =>
        request("valuations", "POST", {
          accountId: a.id,
          date: day,
          value: parse(form, "value", digits(a.currency), "市值"),
        })
      }
    >
      <Field title="估值日期">
        <input
          type="date"
          className={field}
          required
          min={a.opened}
          max={today}
          value={day}
          onChange={(e) => setDay(e.target.value)}
        />
      </Field>
      <Field title={"当日结束时的账户总市值 · " + a.currency}>
        <Input
          key={day}
          name="value"
          required
          inputMode="decimal"
          defaultValue={current ? decimal(current.value, digits(a.currency)) : ""}
        />
      </Field>
      <p className="text-xs leading-relaxed text-muted">
        市值应包含当天所有资金变动，不计入收支。同一天再次保存将替换原估值，之后的转入、转出会继续累计。
      </p>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="max-h-48 overflow-auto">
        {history.map((v) => (
          <div key={v.id} className="flex items-center gap-4 text-sm">
            <button
              type="button"
              className="flex flex-1 justify-between py-2 hover:text-primary"
              onClick={() => setDay(v.date)}
            >
              {v.date}
              <span>{money(v.value, a.currency)}</span>
            </button>
            <button
              type="button"
              className="text-muted hover:text-danger"
              aria-label={"删除 " + v.date + " 估值"}
              onClick={() => {
                if (confirm("确认删除这条估值？"))
                  request("valuations/" + v.id, "DELETE").catch((e) => setError(e.message));
              }}
            >
              <Trash2 size={15} />
            </button>
          </div>
        ))}
      </div>
    </Sheet>
  );
}
type AccountDialog =
  | { type: "account"; a?: Account }
  | { type: "reconcile"; a: Account }
  | { type: "valuation"; a: Account }
  | { type: "rate"; currency: Currency };
export function Accounts({ book, today, open }: Props & { open: (accountId: number, month?: string) => void }) {
  const [dialog, set] = useState<AccountDialog>();
  const { list, total } = book.current;
  const props = { book, today, close: () => set(undefined) };
  const foreign = [...new Set(book.accounts.map((a) => a.currency))].filter((c) => c !== "CNY");
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs text-muted">当前总资产 · 人民币</p>
          <h2 className="mt-1 text-2xl font-semibold tabular-nums">{money(total)}</h2>
        </div>
        <Button onClick={() => set({ type: "account" })}>
          <Plus size={16} />
          添加账户
        </Button>
      </div>
      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        {list.map(({ account: a, native, base, asOf, net }) => {
          return (
            <Card key={a.id} className={cn("flex min-w-0 flex-col", a.archived && "opacity-70")}>
              <div className="flex items-center gap-3">
                <AccountIcon kind={a.kind} color={a.color} />
                <div className="min-w-0 flex-1">
                  <h3 className="truncate font-semibold">{a.name}</h3>
                  <p className="text-xs text-muted">
                    {accountTypes[a.kind]} · {a.currency}
                    {a.archived && " · 已归档"}
                  </p>
                </div>
                <Button variant="ghost" aria-label={"编辑" + a.name} onClick={() => set({ type: "account", a })}>
                  <Pencil size={15} /> 编辑
                </Button>
              </div>
              <p className="mt-5 text-2xl font-semibold break-all tabular-nums">{money(native, a.currency)}</p>
              {a.currency !== "CNY" && <p className="text-sm text-muted">≈ {money(base)}</p>}
              {a.kind === "investment" && (
                <p className="mt-2 text-xs text-muted">
                  累计估值变动 {money(native - net, a.currency)} · {asOf ?? "尚未估值"}
                </p>
              )}
              <div className="mt-auto flex flex-wrap gap-2 pt-4">
                <Button variant="soft" onClick={() => open(a.id)}>
                  <History size={15} />
                  账户流水
                </Button>
                {a.kind !== "investment" && !a.archived && (
                  <Button variant="ghost" onClick={() => set({ type: "reconcile", a })}>
                    <Scale size={15} />
                    对账
                  </Button>
                )}
                {a.kind === "investment" && !a.archived && (
                  <Button variant="ghost" onClick={() => set({ type: "valuation", a })}>
                    更新估值
                  </Button>
                )}
              </div>
            </Card>
          );
        })}
      </div>
      {foreign.length > 0 && (
        <Card>
          <h3 className={heading}>汇率管理</h3>
          {foreign.map((c) => (
            <button
              className="mt-3 flex w-full justify-between text-sm hover:text-primary"
              key={c}
              onClick={() => set({ type: "rate", currency: c })}
            >
              1 {c} = ¥{decimal(rateAt(book.rates, c, today)!, 6)}
              <span>历史与更新 →</span>
            </button>
          ))}
        </Card>
      )}
      {dialog?.type === "account" && <AccountEditor {...props} a={dialog.a} />}
      {dialog?.type === "reconcile" && (
        <ReconciliationEditor
          book={book}
          account={dialog.a}
          close={props.close}
          review={(month) => {
            props.close();
            open(dialog.a.id, month);
          }}
        />
      )}
      {dialog?.type === "valuation" && <ValuationEditor {...props} a={dialog.a} />}
      {dialog?.type === "rate" && <RateEditor {...props} currency={dialog.currency} />}
    </div>
  );
}
export function Settings({ book }: { book: View }) {
  const [kind, setKind] = useState<Flow>("expense");
  const [edit, set] = useState<{ c?: Category; parent?: Category }>();
  const roots = book.categories.filter((c) => c.kind === kind && !c.parentId);
  const c = edit?.c,
    p = edit?.parent;
  function save(form: FormData) {
    return request(c ? "categories/" + c.id : "categories", c ? "PATCH" : "POST", {
      ...theme(form),
      kind,
      parentId: p?.id ?? null,
      position: Number(form.get("position")),
    });
  }
  return (
    <div className="space-y-5">
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className={heading}>导出 Finance 数据</h3>
          <p className="mt-1 text-xs text-muted">包含个人账户、分类、所有流水、历史汇率、估值和偏好设置。</p>
        </div>
        <a
          href="/api/m/finance/export"
          download
          className="inline-flex items-center gap-2 rounded-xl bg-primary/10 px-4 py-2 text-sm font-medium text-primary"
        >
          <Download size={16} />
          下载 JSON
        </a>
      </Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          {(["expense", "income"] as const).map((k) => (
            <Button key={k} variant={k === kind ? "soft" : "ghost"} onClick={() => setKind(k)}>
              {k === "expense" ? "支出分类" : "收入分类"}
            </Button>
          ))}
        </div>
        <Button onClick={() => set({})}>
          <Plus size={16} />
          一级分类
        </Button>
      </div>
      {!roots.length && <Empty>请添加一个分类</Empty>}
      <div className="grid gap-3 lg:grid-cols-2">
        {roots.map((root) => (
          <Card key={root.id}>
            <div className="flex items-center justify-between gap-2">
              <button
                onClick={() => set({ c: root })}
                className="flex min-w-0 items-center gap-3 text-sm font-medium hover:text-primary"
              >
                <IconTile item={root} />
                <span className="truncate">
                  {root.name}
                  {root.archived && "（已归档）"}
                </span>
                <Pencil size={14} />
              </button>
              {!root.archived && (
                <Button variant="ghost" className="shrink-0 px-2" onClick={() => set({ parent: root })}>
                  <Plus size={15} />
                  子分类
                </Button>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {book.categories
                .filter((child) => child.parentId === root.id)
                .map((child) => (
                  <button
                    key={child.id}
                    onClick={() => set({ c: child, parent: root })}
                    className="rounded-xl px-3 py-2 text-xs hover:ring-1 hover:ring-primary"
                    style={{ background: child.color + "17" }}
                  >
                    {child.icon} {child.name}
                    {child.archived && " · 已归档"}
                  </button>
                ))}
            </div>
          </Card>
        ))}
      </div>
      {edit && (
        <Sheet
          title={(c ? "编辑" : "添加") + (p ? p.name + " · 子分类" : "一级分类")}
          close={() => set(undefined)}
          submit={save}
        >
          <CategoryTheme item={c} icon={p?.icon ?? "🏷️"} color={p?.color ?? "#5b5bd6"} />
          <Field title="排序 · 数字小的排在前面">
            <Input
              name="position"
              type="number"
              min={0}
              max={9999}
              required
              defaultValue={
                c?.position ??
                book.categories.filter((item) => item.kind === kind && item.parentId === (p?.id ?? null)).length
              }
            />
          </Field>
        </Sheet>
      )}
    </div>
  );
}
