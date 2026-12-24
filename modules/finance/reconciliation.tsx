"use client";

import { useState } from "react";
import { ArrowDownLeft, ArrowUpRight, CheckCircle2 } from "lucide-react";
import { Input, cn } from "@/core/ui";
import { useAccountRequest } from "./privacy";
import { Field, Sheet } from "@/core/finance/editor";
import { digits, money, monthEnd, parseDecimal, type Account } from "@/core/finance/model";
import type { VisibleView as View } from "./ledger";

function periods(book: View, id: number) {
  const current = book.current.list.find((b) => b.account.id === id);
  const previous = book.trend.at(-2)!;
  const last = previous.accounts.find((a) => a.id === id);
  return [
    { label: "今天", date: book.today, before: current?.native },
    { label: "上月末", date: monthEnd(previous.key), before: last?.native },
  ].filter((p): p is typeof p & { before: number } => p.before !== undefined);
}

export function ReconciliationEditor({
  book,
  account,
  close,
  review,
}: {
  book: View;
  account: Account;
  close: () => void;
  review: (month: string) => void;
}) {
  const { currency, id } = account;
  // 冻结打开窗口时的账面余额，防止另一台设备记账后悄悄改变差额。
  const request = useAccountRequest();
  const [choices] = useState(() => periods(book, id));
  const [period, select] = useState(choices[0]);
  const [raw, setRaw] = useState("");
  const { date, before } = period;
  const actual = parseDecimal(raw, digits(currency));
  const valid = Number.isFinite(actual) && Math.abs(actual) <= 1e10;
  const delta = actual - before;
  const income = delta > 0;
  const action = income ? "收入" : "支出";
  const Icon = income ? ArrowDownLeft : ArrowUpRight;
  const format = (value: number) => money(value, currency);
  const stale =
    !periods(book, id).some((p) => p.date === date && p.before === before) ||
    !book.accounts.some((a) => a.id === id && !a.archived && a.currency === currency && a.kind !== "investment");
  async function submit(form: FormData) {
    if (!valid) throw new Error("请输入有效余额，最多 " + digits(currency) + " 位小数");
    await request("reconcile", "POST", { accountId: id, currency, date, before, actual, note: form.get("note") });
  }
  return (
    <Sheet
      title={account.name + " · 对账"}
      close={close}
      submit={stale ? undefined : submit}
      button={!valid ? "确认对账" : !delta ? "余额一致，完成" : "确认记一笔" + action}
    >
      {stale ? (
        <p role="alert" className="text-sm text-danger">
          账户或余额已变化，请重新打开对账。
        </p>
      ) : (
        <>
          {choices.length > 1 && (
            <div className="flex rounded-xl bg-surface-2 p-1">
              {choices.map((p) => (
                <button
                  key={p.date}
                  type="button"
                  aria-pressed={p === period}
                  className={cn(
                    "flex-1 rounded-lg py-2 text-sm font-medium",
                    p === period ? "bg-surface text-primary shadow-card" : "text-muted"
                  )}
                  onClick={() => {
                    if (p !== period) {
                      select(p);
                      setRaw("");
                    }
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}
          <div className="rounded-2xl bg-surface-2 p-4">
            <div className="flex items-center justify-between text-xs text-muted">
              账面余额 · {date}
              <button type="button" className="text-primary" onClick={() => review(date.slice(0, 7))}>
                核对流水 →
              </button>
            </div>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{format(before)}</p>
          </div>
          <Field title={period.label + "实际余额 · " + currency}>
            <Input
              autoFocus
              required
              inputMode="decimal"
              value={raw}
              onChange={(e) => setRaw(e.target.value)}
              placeholder="输入银行或钱包显示的余额"
            />
          </Field>
          <div role="status" className="space-y-2 text-xs leading-relaxed text-muted">
            {valid && (
              <div
                className={cn(
                  "flex items-center gap-2 rounded-xl p-3 text-sm font-medium",
                  income || !delta
                    ? "bg-success/10 text-emerald-700 dark:text-emerald-300"
                    : "bg-orange-500/10 text-orange-700 dark:text-orange-300"
                )}
              >
                {delta ? (
                  <>
                    <Icon size={17} />
                    对账差额 · {action}
                    <b className="ml-auto tabular-nums">{format(Math.abs(delta))}</b>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={17} />
                    余额一致，不生成流水
                  </>
                )}
              </div>
            )}
            {(!valid || !!delta) && (
              <p>
                差额会记为「对账差额」流水，计入{date === book.today ? "本月" : "上月"}
                收支。之后想起明细时，直接编辑这笔流水即可。
              </p>
            )}
          </div>
          {(!valid || !!delta) && <Input key={date} name="note" maxLength={500} placeholder="流水备注（选填）" />}
        </>
      )}
    </Sheet>
  );
}
