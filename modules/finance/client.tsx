"use client";
import { useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Wallet,
  LockKeyhole,
  LayoutDashboard,
  ArrowRightLeft,
  CalendarDays,
  Settings2,
} from "lucide-react";
import { MotionConfig } from "motion/react";
import { Button, Card, cn } from "@/core/ui";
import { useFinance } from "@/core/finance/client";
import { EntryEditor } from "@/core/finance/editor";
import { monthEnd, monthOffset, shanghai, validDate, type Entry } from "@/core/finance/model";
import type { View } from "./ledger";
import { MonthGrid, type Drill } from "./charts";
import { Statement, DaySection } from "./statement";
import { Dashboard } from "./dashboard";
import styles from "./finance.module.css";
import { PinPad } from "@/core/finance/pin-ui";
import { FinanceAccess, useFinanceAccess } from "./privacy";
import { Accounts, Settings } from "./manage";

const tabs = {
  overview: ["Dashboard", LayoutDashboard],
  transactions: ["流水", ArrowRightLeft],
  calendar: ["日历", CalendarDays],
  accounts: ["账户", Wallet],
  settings: ["设置", Settings2],
} as const;

export function Finance({ initialTab }: { initialTab: string }) {
  const nav = useRef<HTMLElement>(null);
  const query = useSearchParams();
  const section = usePathname().split("/")[3] || "overview";
  const tab = Object.hasOwn(tabs, section) ? section : initialTab;
  const today = shanghai().date,
    current = today.slice(0, 7);
  const raw = query.get("month") ?? current;
  const month = validDate(raw + "-01") && raw <= current && raw >= "1900-01" ? raw : current;
  const day = query.get("date");
  const date =
    day && day.startsWith(month) && validDate(day) && day <= today
      ? day
      : month === current
      ? today
      : month + "-01";
  const filter = {
    account: Number(query.get("account")) || undefined,
    group: Number(query.get("group")) || undefined,
    date: day === date ? date : undefined,
  };
  const access = useFinanceAccess(tab);
  const [editor, setEditor] = useState<{ entry?: Entry; date: string }>();
  const {
    data: book,
    error,
    pending,
  } = useFinance<View>("summary?month=" + (tab === "accounts" ? current : month), true, access.token);
  if (error)
    return (
      <Card>
        <p role="alert">无法加载财务数据 · {error}</p>
        <Button className="mt-4" onClick={() => location.reload()}>
          重试
        </Button>
      </Card>
    );
  if (!book)
    return (
      <p className="p-4 text-sm text-muted" role="status">
        正在整理账本…
      </p>
    );
  const link = (section: string, m = month, f: Drill = {}) => {
    const params = new URLSearchParams({ month: m });
    for (const [k, v] of Object.entries(f)) if (v) params.set(k, String(v));
    return "/m/finance" + (section === "overview" ? "" : "/" + section) + "?" + params;
  };
  const go = (section: string, m = month, f: Drill = {}) => {
    const href = link(section, m, f);
    if (href !== window.location.pathname + window.location.search) {
      window.history.pushState(null, "", href);
      // 从页面底部的图表进入流水时，让筛选结果从头显示。
      if (section !== tab && nav.current && nav.current.getBoundingClientRect().bottom < 0) {
        nav.current.scrollIntoView({ block: "start" });
      }
    }
  };
  const open = (f: Drill) => go("transactions", f.date?.slice(0, 7) ?? month, f);
  const shift = (m: string) => go(tab, m, { account: filter.account, group: filter.group });
  const edit = (entry: Entry) => setEditor({ date: entry.date, entry });
  const add = (d: string) => setEditor({ date: d });
  const active = book.accounts.some((a) => !a.archived);
  const monthly = tab !== "settings" && tab !== "accounts";
  return (
    <FinanceAccess value={access}>
      <MotionConfig reducedMotion="user">
        <div className={cn(styles.finance, "finance-workspace mx-auto min-w-0 max-w-[1440px] space-y-4 sm:space-y-5")}>
          <div className="module-toolbar flex flex-wrap items-center justify-between gap-3">
            <h1 className="module-title text-3xl font-semibold tracking-tight max-[360px]:text-2xl">Finance</h1>
            <div className="contents sm:flex sm:items-center sm:gap-3">
              {monthly && (
                <div
                  className="flex items-center gap-3 max-sm:order-last max-sm:w-full"
                >
                  {month !== current && (
                    <Button
                      variant="ghost"
                      className="px-2 text-xs max-sm:order-last"
                      onClick={() => shift(current)}
                    >
                      本月
                    </Button>
                  )}
                  <div className="flex items-center rounded-xl max-sm:flex-1 max-sm:justify-between border border-border/70 bg-surface p-1 text-sm shadow-card">
                    <button
                      aria-label="上个月"
                      disabled={month === "1900-01"}
                      className="rounded-lg p-1.5 hover:bg-surface-2"
                      onClick={() => shift(monthOffset(month, -1))}
                    >
                      <ChevronLeft size={17} />
                    </button>
                    <label className="relative cursor-pointer px-2 font-medium tabular-nums">
                      {month.slice(0, 4)} 年 {Number(month.slice(5))} 月
                      <input
                        type="month"
                        aria-label="选择月份"
                        min="1900-01"
                        max={current}
                        className="absolute inset-0 w-full cursor-pointer opacity-0"
                        value={month}
                        onClick={(e) => e.currentTarget.showPicker?.()}
                        onChange={(e) => {
                          if (e.target.value && e.target.value <= current) shift(e.target.value);
                        }}
                      />
                    </label>
                    <button
                      aria-label="下个月"
                      className="rounded-lg p-1.5 hover:bg-surface-2 disabled:opacity-30"
                      disabled={month === current}
                      onClick={() => shift(monthOffset(month, 1))}
                    >
                      <ChevronRight size={17} />
                    </button>
                  </div>
                </div>
              )}
              {tab === "accounts" && book.pinEnabled && !book.locked && access.token && (
                <Button variant="soft" onClick={access.lock}>
                  <LockKeyhole size={15} />
                  锁定
                </Button>
              )}
              {tab !== "overview" && active && date <= today && (
                <Button
                  className="h-10 px-4 shadow-card sm:h-11 sm:px-5"
                  onClick={() => add(filter.date ?? (monthly && month !== current ? monthEnd(month) : today))}
                >
                  <Plus size={18} />
                  记一笔
                </Button>
              )}
            </div>
          </div>
          <nav
            ref={nav}
            aria-label="Finance 导航"
            className="segmented thin-scroll flex w-fit max-w-full items-center gap-0.5 max-sm:w-full max-sm:justify-between overflow-x-auto rounded-2xl border border-border/60 bg-surface p-1 shadow-card sm:gap-1"
          >
            {Object.entries(tabs).map(([k, [v, Icon]]) => (
              <Link
                key={k}
                href={link(k)}
                prefetch={false}
                onNavigate={(event) => {
                  event.preventDefault();
                  go(k);
                }}
                aria-current={k === tab ? "page" : undefined}
                className={cn(
                  "flex shrink-0 items-center gap-2 rounded-xl px-2 py-2 text-[13px] font-medium sm:px-4 sm:py-2.5 sm:text-sm",
                  k === tab
                    ? "bg-primary/10 text-primary"
                    : "text-muted hover:bg-surface-2 hover:text-foreground"
                )}
              >
                <Icon size={16} className="hidden sm:block" />
                {v}
              </Link>
            ))}
          </nav>
          {!active && tab !== "accounts" && tab !== "settings" && (
            <Card className="flex flex-wrap items-center gap-4 border-primary/20 bg-primary/5">
              <Wallet className="text-primary" />
              <div className="flex-1">
                <h2 className="font-semibold">从一个账户开始</h2>
                <p className="mt-1 text-sm text-muted">填写当前余额，之后每笔收支都会更新账户余额。</p>
              </div>
              <Button onClick={() => go("accounts")}>管理账户 →</Button>
            </Card>
          )}
          <div
            key={tab}
            className={cn(styles.content, pending && "pointer-events-none opacity-70")}
            aria-busy={pending}
            inert={!!pending}
          >
            {tab === "overview" && (
              <Dashboard
                book={book}
                open={open}
                edit={edit}
                openAccount={(m, id) => go("transactions", m, { account: id })}
              />
            )}
            {tab === "transactions" && <Statement {...{ book, filter, edit }} clear={() => open({})} />}
            {tab === "calendar" && (
              <div className="grid min-w-0 gap-4 xl:grid-cols-[1.5fr_1fr]">
                <MonthGrid
                  report={book}
                  today={today}
                  selected={date}
                  pick={(d) => go("calendar", month, { date: d })}
                />
                <Card className="min-w-0 self-start">
                  <DaySection
                    date={date}
                    entries={book.entries.filter((e) => e.date === date)}
                    book={book}
                    edit={edit}
                  />
                  {date <= today && active && (
                    <Button className="mt-3 w-full" variant="soft" onClick={() => add(date)}>
                      ＋ 在这一天记账
                    </Button>
                  )}
                </Card>
              </div>
            )}
            {tab === "accounts" &&
              (book.locked || (book.pinEnabled && !access.token) ? (
                <Card className="mx-auto max-w-md rounded-3xl sm:p-8">
                  <h2 className="mb-5 text-center text-lg font-semibold">解锁账户管理</h2>
                  <PinPad action="unlock" scope="accounts" done={access.unlock} />
                </Card>
              ) : (
                <Accounts
                  book={book}
                  today={today}
                  open={(account, m = month) => go("transactions", m, { account })}
                />
              ))}
            {tab === "settings" && <Settings book={book} />}
          </div>
          {editor && (
            <EntryEditor
              options={book}
              {...editor}
              close={() => setEditor(undefined)}
              accountId={filter.account}
            />
          )}
        </div>
      </MotionConfig>
    </FinanceAccess>
  );
}
