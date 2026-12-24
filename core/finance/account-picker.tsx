"use client";

import { useId, useState, type ReactNode } from "react";
import { Banknote, ChartNoAxesCombined, Check, ChevronDown, CreditCard, Layers, Wallet } from "lucide-react";
import { cn } from "@/core/ui";
import { accountTypes, type AccountChoice as Account } from "./model";

const icons = {
  bank: CreditCard,
  wallet: Wallet,
  cash: Banknote,
  investment: ChartNoAxesCombined,
  other: Layers,
};

export function AccountIcon({
  kind,
  color,
  small = false,
}: Pick<Account, "kind" | "color"> & { small?: boolean }) {
  const Icon = icons[kind];
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-grid shrink-0 place-items-center",
        small ? "size-8 rounded-xl" : "size-10 rounded-2xl"
      )}
      style={{ backgroundColor: color + "1a", color: "color-mix(in srgb, " + color + " 80%, var(--foreground))" }}
    >
      <Icon size={small ? 17 : 21} />
    </span>
  );
}

export function Choice({
  name,
  value,
  checked,
  choose,
  className,
  children,
}: {
  name: string;
  value: string | number;
  checked: boolean;
  choose: () => void;
  className: string;
  children: ReactNode;
}) {
  return (
    <label className="relative min-w-0 cursor-pointer">
      <input className="peer sr-only" type="radio" name={name} value={value} checked={checked} onChange={choose} />
      <span
        className={cn(
          "flex h-full items-center rounded-xl border peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-surface motion-safe:transition motion-safe:active:scale-[0.97]",
          checked ? "border-primary bg-primary/5 text-primary" : "border-border/80 hover:bg-surface-2",
          className
        )}
      >
        {children}
      </span>
    </label>
  );
}

export function AccountPicker({
  title,
  accounts,
  selected,
  choose,
}: {
  title: string;
  accounts: Account[];
  selected: Account;
  choose: (id: number) => void;
}) {
  const name = useId();
  const [expanded, setExpanded] = useState(false);
  const first = accounts.slice(0, 4);
  // 折叠时也要显示上次记账或编辑账单时选中的账户。
  const visible = expanded ? accounts : first.includes(selected) ? first : [...first.slice(0, 3), selected];
  return (
    <div role="group" aria-label={title} className="min-w-0">
      <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-muted">
        {title}
        {accounts.length > 4 && (
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={name}
            onClick={() => setExpanded(!expanded)}
            className="inline-flex items-center gap-1 py-1 text-primary"
          >
            {expanded ? "收起" : "全部 " + accounts.length + " 个"}
            <ChevronDown size={14} className={cn("motion-safe:transition-transform", expanded && "rotate-180")} />
          </button>
        )}
      </div>
      <div id={name} className="grid grid-cols-2 gap-2">
        {visible.map((a) => (
          <Choice
            key={a.id}
            name={name}
            value={a.id}
            checked={selected.id === a.id}
            choose={() => choose(a.id)}
            className="relative gap-2 p-2"
          >
            <AccountIcon kind={a.kind} color={a.color} small />
            <span className="min-w-0">
              <span className="block break-all text-sm font-medium">{a.name}</span>
              <span className="block text-[11px] text-muted">
                {a.currency} · {a.archived ? "已归档" : accountTypes[a.kind]}
              </span>
            </span>
            {selected.id === a.id && (
              <span className="absolute -top-1 -right-1 rounded-full bg-primary p-0.5 text-primary-foreground">
                <Check size={11} strokeWidth={3} />
              </span>
            )}
          </Choice>
        ))}
      </div>
    </div>
  );
}
