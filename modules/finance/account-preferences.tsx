"use client";

import { useState } from "react";
import { GripVertical } from "lucide-react";
import { Reorder, useDragControls } from "motion/react";
import { AccountIcon } from "@/core/finance/account-picker";
import { Sheet } from "@/core/finance/editor";
import { kinds, type Account, type Flow, type Options } from "@/core/finance/model";
import { cn } from "@/core/ui";
import { useAccountRequest } from "./privacy";
import type { VisibleView } from "./ledger";

function AccountRow({ account, selected, choose, move }: {
  account: Account;
  selected: Options["defaultAccounts"];
  choose: (kind: Flow) => void;
  move: (delta: number) => void;
}) {
  const controls = useDragControls();
  return (
    <Reorder.Item value={account} dragListener={false} dragControls={controls}
      whileDrag={{ scale: 1.015, boxShadow: "var(--shadow-pop)" }}
      className="relative flex items-center gap-2 rounded-xl border border-border bg-surface p-1.5">
      <button type="button" aria-label={"排序" + account.name} title="拖动排序，或用上下方向键移动"
        onPointerDown={e => controls.start(e)}
        onKeyDown={e => {
          if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
          e.preventDefault();
          move(e.key === "ArrowUp" ? -1 : 1);
        }}
        className="grid h-11 w-8 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-muted select-none hover:bg-surface-2 active:cursor-grabbing">
        <GripVertical size={18} />
      </button>
      <AccountIcon {...account} small />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{account.name}</p>
        <p className="text-xs text-muted">{account.currency}{account.archived && " · 已归档"}</p>
      </div>
      {!account.archived && (
        <div className="flex shrink-0 gap-1">
          {(["expense","income"] as const).map(kind => (
            <button type="button" key={kind} aria-pressed={selected[kind] === account.id}
              aria-label={kinds[kind] + "默认账户 " + account.name}
              onClick={() => choose(kind)}
              className={cn("min-h-10 min-w-11 rounded-lg border border-border px-1 text-xs font-medium text-muted transition active:scale-95",
                selected[kind] === account.id && "border-primary bg-primary text-primary-foreground")}>
              {kinds[kind]}
            </button>
          ))}
        </div>
      )}
    </Reorder.Item>
  );
}

export function AccountPreferences({ book, close }: { book: VisibleView; close: () => void }) {
  const request = useAccountRequest();
  const [order, setOrder] = useState(book.accounts);
  const [preferred, setPreferred] = useState(book.defaultAccounts);
  function move(index: number, delta: number) {
    const next = index + delta;
    if (next < 0 || next >= order.length) return;
    const items = [...order];
    [items[next], items[index]] = [items[index], items[next]];
    setOrder(items);
  }
  return (
    <Sheet title="账户排序与默认账户" close={close} submit={() => request("account-preferences", "POST", {
      ids: order.map(a => a.id), defaultAccounts: preferred,
    })}>
      <p className="text-sm leading-relaxed text-muted">
        拖动左侧手柄排序。点「支出」或「收入」设置默认账户，再点一次取消。
      </p>
      <Reorder.Group axis="y" values={order} onReorder={setOrder} layoutScroll
        className="thin-scroll max-h-[52dvh] space-y-2 overflow-y-auto overscroll-contain p-1">
        {order.map((account, i) => (
          <AccountRow key={account.id} account={account} selected={preferred}
            choose={kind => setPreferred(prev => ({ ...prev, [kind]: prev[kind] === account.id ? null : account.id }))}
            move={delta => move(i, delta)} />
        ))}
      </Reorder.Group>
    </Sheet>
  );
}
