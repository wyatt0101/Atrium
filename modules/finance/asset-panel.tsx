"use client";
import { useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, ArrowRight, Eye, EyeOff, LockKeyhole, RotateCcw } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { money } from "@/core/finance/model";
import { Card, cn } from "@/core/ui";
import { PinDialog } from "@/core/finance/pin-ui";
import { useAccess } from "./privacy";
import { allocation, type View, type VisibleView } from "./ledger";
import { Trend, heading, Empty } from "./charts";

function AssetCard({
  title,
  caption,
  action,
  children,
}: {
  title: string;
  caption: string;
  action: ReactNode;
  children: ReactNode;
}) {
  const { token, lock } = useAccess();
  const [shown, setVisible] = useState(false);
  const visible = !!token || shown;
  const label = (visible ? "隐藏" : "显示") + title;

  // Next.js 会保留离开页面前的状态，返回时需要重新隐藏资产。
  useLayoutEffect(() => {
    return () => setVisible(false);
  }, []);

  return (
    <Card className="min-w-0 rounded-3xl">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <h3 className={heading}>
            {title}
            <span className="block text-xs font-normal text-muted sm:ml-2 sm:inline">{caption}</span>
          </h3>
          <button
            type="button"
            aria-label={label}
            title={label}
            onClick={token ? lock : () => setVisible((shown) => !shown)}
            className="grid size-9 place-items-center rounded-xl bg-surface-2 text-muted hover:bg-primary/10 hover:text-primary"
          >
            {visible ? <Eye size={17} /> : <EyeOff size={17} />}
          </button>
        </div>
        {action}
      </div>
      <div
        inert={!visible}
        className={cn(
          "flow-root",
          visible
            ? "motion-safe:transition-[filter,opacity] motion-safe:duration-200"
            : "pointer-events-none opacity-60 blur-md select-none"
        )}
      >
        {children}
      </div>
    </Card>
  );
}

export function AssetPanel({
  book,
  openAccount,
}: {
  book: View;
  openAccount: (month: string, id: number) => void;
}) {
  const { token, unlock } = useAccess();
  const [prompt, setPrompt] = useState(false);
  if (book.locked || (book.pinEnabled && !token)) {
    return (
      <div className="grid min-w-0 gap-4 xl:grid-cols-[1.45fr_1fr]">
        {[book.today.startsWith(book.month) ? "当前总资产" : "月末总资产", "账户分布"].map((title) => (
          <Card key={title} className="min-w-0 rounded-3xl">
            <div className="flex items-center justify-between gap-2">
              <h3 className={heading}>{title}</h3>
              {title === "账户分布" && (
                <Link
                  href="/m/finance/accounts"
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary"
                >
                  管理账户 <ArrowRight size={14} />
                </Link>
              )}
            </div>
            <button
              type="button"
              aria-label={"解锁" + title}
              onClick={() => setPrompt(true)}
              className="group mt-4 grid min-h-36 w-full place-content-center justify-items-center gap-2 rounded-2xl bg-gradient-to-b from-surface-2/60 to-primary/5 text-sm font-medium text-muted hover:text-primary"
            >
              <span className="grid size-10 place-items-center rounded-2xl bg-surface text-primary shadow-card transition-transform group-hover:scale-105">
                <LockKeyhole size={18} />
              </span>
              输入密码查看
            </button>
          </Card>
        ))}
        {prompt && (
          <PinDialog
            title="解锁资产与账户分布"
            action="unlock"
            scope="assets"
            close={() => setPrompt(false)}
            done={(grant) => {
              setPrompt(false);
              unlock(grant);
            }}
          />
        )}
      </div>
    );
  }
  return <VisibleAssets book={book} openAccount={openAccount} />;
}

function VisibleAssets({
  book,
  openAccount,
}: {
  book: VisibleView;
  openAccount: (month: string, id: number) => void;
}) {
  const [pinned, pin] = useState(11);
  const [preview, peek] = useState<number>();
  const [highlight, highlightAccount] = useState<number>();
  const reduced = useReducedMotion();
  const i = preview ?? pinned;
  const point = book.trend[i];
  const previous = book.trend[i - 1];
  const change = previous ? point.total - previous.total : 0;
  const current = point.key === book.today.slice(0, 7);
  // 按创建顺序分配色位，避免切换月份、余额变化或手动排序时换色。
  const byId = useMemo(() => {
    const ordered = [...book.accounts].sort((a, b) => a.id - b.id);
    return new Map(ordered.map((account, index) => {
      // 经典主题保留用户选色。长列表用不同明度扩展主题色板。
      const swatch = `var(--asset-${index % 10 + 1}, ${account.color})`;
      const tint = Math.floor(index / 10);
      const color = tint === 0 ? swatch :
        `color-mix(in srgb, ${swatch} ${Math.max(50, 80 - Math.floor((tint - 1) / 2) * 10)}%, ${tint % 2 ? "white" : "black"})`;
      return [account.id, { account, color }];
    }));
  }, [book.accounts]);
  const accounts = allocation(point)
    .map((row) => ({
      ...row,
      ...byId.get(row.id)!,
    }))
    .filter((row) => !row.account.archived || row.native !== 0);
  const positive = accounts.filter((a) => a.base > 0);
  const percent = (s: number) => (s > 0 && s < 0.001 ? "<0.1%" : (s * 100).toFixed(1) + "%");
  function select(index: number) {
    pin(index);
    peek(undefined);
  }
  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-[1.45fr_1fr]">
      <AssetCard
        title={current ? "当前总资产" : "月末总资产"}
        caption={point.key + " · CNY"}
        action={
          <button
            className="inline-flex h-7 items-center gap-1 rounded-full bg-primary/10 px-2 text-primary enabled:hover:bg-primary/15 disabled:bg-transparent disabled:px-0 disabled:text-muted"
            disabled={pinned === 11}
            onClick={() => select(11)}
          >
            {pinned === 11 ? (
              "近 12 个月"
            ) : (
              <>
                <RotateCcw size={12} />
                归位
              </>
            )}
          </button>
        }
      >
        <div className="mt-2 text-3xl font-semibold tracking-tight break-all tabular-nums sm:text-4xl">
          {money(point.total)}
        </div>
        <div className="mt-2 flex min-h-6 items-center gap-2 text-xs text-muted">
          {previous ? (
            <>
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-1 font-medium tabular-nums",
                  change >= 0
                    ? "bg-success/10 text-emerald-700 dark:text-emerald-300"
                    : "bg-orange-500/10 text-orange-700 dark:text-orange-300"
                )}
              >
                {change > 0 ? <ArrowUpRight size={14} /> : change < 0 ? <ArrowDownRight size={14} /> : null}
                {money(Math.abs(change))}
              </span>
              较上月末
            </>
          ) : (
            "区间起点"
          )}
        </div>
        <Trend report={book} assets selected={i} pin={select} peek={peek} />
      </AssetCard>
      <AssetCard
        title="账户分布"
        caption={point.key}
        action={
          <Link
            className="inline-flex items-center gap-1 text-xs font-medium text-primary"
            href={"/m/finance/accounts?month=" + point.key}
          >
            管理账户 <ArrowRight size={14} />
          </Link>
        }
      >
        {positive.length > 0 && (
          <div
            className="mt-5 flex h-3 overflow-hidden rounded-full bg-surface-2"
            role="img"
            aria-label={positive.map((a) => a.account.name + " " + percent(a.share)).join("，")}
          >
            {positive.map((a) => (
              <motion.span
                key={a.id}
                className="not-first:shadow-[inset_1px_0_var(--surface)]"
                initial={false}
                animate={{
                  width: a.share * 100 + "%",
                  opacity: highlight !== undefined && highlight !== a.id ? 0.5 : 1,
                }}
                transition={{ duration: reduced ? 0 : 0.23, ease: "easeOut" }}
                style={{ backgroundColor: a.color }}
              />
            ))}
          </div>
        )}
        <div
          className="thin-scroll mt-3 max-h-52 overflow-auto"
          onMouseLeave={() => highlightAccount(undefined)}
        >
          {!accounts.length && <Empty>该月还没有账户</Empty>}
          {accounts.map(({ id, account, color, share, native, base }) => (
            <button
              key={id}
              className="flex w-full items-center gap-2.5 rounded-xl px-1 py-2.5 text-left text-sm hover:bg-surface-2"
              onMouseEnter={() => highlightAccount(id)}
              onFocus={() => highlightAccount(id)}
              onBlur={() => highlightAccount(undefined)}
              onClick={() => openAccount(point.key, id)}
            >
              <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{account.name}</span>
                {account.currency !== "CNY" && (
                  <span className="block truncate text-xs text-muted">{money(native, account.currency)}</span>
                )}
              </span>
              <span className="font-medium tabular-nums">{money(base)}</span>
              <span className="w-14 shrink-0 text-right text-xs tabular-nums text-muted">
                {base < 0 || !positive.length ? "—" : percent(share)}
              </span>
            </button>
          ))}
        </div>
        {accounts.some((a) => a.base < 0) && (
          <p className="mt-2 text-xs text-muted">占比按正余额计算，负余额已扣入总资产。</p>
        )}
      </AssetCard>
    </div>
  );
}
