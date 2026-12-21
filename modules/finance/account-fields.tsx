"use client";

import { useState } from "react";
import { Check, ChevronDown, Pipette } from "lucide-react";
import { AccountIcon, Choice } from "@/core/finance/account-picker";
import { accountTypes, currencies, type Account, type Currency } from "@/core/finance/model";
import { cn } from "@/core/ui";

const palette = [
  ["靛蓝", "#5b5bd6"],
  ["天蓝", "#3285e4"],
  ["青绿", "#0d9e92"],
  ["松绿", "#22a369"],
  ["琥珀", "#db901d"],
  ["珊瑚", "#ec674d"],
  ["玫瑰", "#db5089"],
  ["紫罗兰", "#9059d8"],
];
export function nextColor(accounts: Account[]) {
  const used = new Set(accounts.map((a) => a.color.toLowerCase()));
  return (palette.find(([, color]) => !used.has(color)) ?? palette[accounts.length % palette.length])[1];
}

const legend = "mb-2 text-xs font-medium text-muted";
export function AccountTypeChoices({
  kind,
  color,
  choose,
}: {
  kind: Account["kind"];
  color: string;
  choose: (kind: Account["kind"]) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className={legend}>账户类型</legend>
      <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
        {(Object.keys(accountTypes) as Account["kind"][]).map((k) => (
          <Choice
            key={k}
            name="kind"
            value={k}
            checked={k === kind}
            choose={() => choose(k)}
            className="flex-col justify-center gap-1 py-2 text-[11px] font-medium sm:text-xs"
          >
            <AccountIcon kind={k} color={k === kind ? color : "#8791a6"} small />
            {accountTypes[k]}
          </Choice>
        ))}
      </div>
    </fieldset>
  );
}

export function ColorChoices({ color, choose }: { color: string; choose: (color: string) => void }) {
  const custom = !palette.some(([, value]) => value === color);
  const dot =
    "grid aspect-square w-full max-w-8 place-items-center rounded-full text-white motion-safe:transition-transform motion-safe:hover:scale-110 motion-safe:active:scale-95";
  return (
    <fieldset className="min-w-0">
      <legend className="text-xs font-medium text-muted">账户颜色</legend>
      <div className="flex justify-between">
        {palette.map(([label, value]) => (
          <label
            key={value}
            title={label}
            className="relative grid h-11 w-[11%] cursor-pointer place-items-center p-1"
          >
            <input
              type="radio"
              className="peer sr-only"
              name="color"
              aria-label={label}
              value={value}
              checked={color === value}
              onChange={() => choose(value)}
            />
            <span
              className={cn(
                dot,
                "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-primary"
              )}
              style={{
                backgroundColor: value,
                boxShadow: color === value ? "0 0 0 2px var(--surface), 0 0 0 4px " + value : undefined,
              }}
            >
              {color === value && <Check size={15} strokeWidth={3} />}
            </span>
          </label>
        ))}
        <label title="自定义颜色" className="relative grid h-11 w-[11%] place-items-center p-1">
          <input
            type="color"
            value={color}
            aria-label="自定义颜色"
            onChange={(e) => choose(e.target.value)}
            className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0"
          />
          <span
            className={cn(
              dot,
              "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-primary"
            )}
            style={
              custom
                ? { background: color, boxShadow: "0 0 0 2px var(--surface), 0 0 0 4px " + color }
                : { background: "conic-gradient(#db5089, #9059d8, #3285e4, #0d9e92, #f5ad31, #db5089)" }
            }
          >
            {custom ? <Check size={15} strokeWidth={3} className="drop-shadow-sm" /> : <Pipette size={15} />}
          </span>
        </label>
      </div>
    </fieldset>
  );
}

export function CurrencyChoices({ currency, choose }: { currency: Currency; choose: (c: Currency) => void }) {
  const [expanded, setExpanded] = useState(false);
  const main = currencies.slice(0, 4);
  if (!main.includes(currency)) main[3] = currency;
  const option = (c: Currency) => (
    <Choice
      key={c}
      name="currency"
      value={c}
      checked={c === currency}
      choose={() => {
        choose(c);
        setExpanded(false);
      }}
      className="justify-center py-2.5 text-xs font-medium"
    >
      {c}
    </Choice>
  );
  return (
    <fieldset className="min-w-0">
      <legend className={legend}>币种</legend>
      <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
        {main.map(option)}
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
          className="flex items-center justify-center gap-0.5 rounded-xl bg-surface-2 text-xs text-muted hover:text-primary"
        >
          {expanded ? "收起" : "更多"}
          <ChevronDown size={13} className={cn("motion-safe:transition-transform", expanded && "rotate-180")} />
        </button>
        {expanded && currencies.filter((c) => !main.includes(c)).map(option)}
      </div>
    </fieldset>
  );
}
