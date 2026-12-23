"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { cn } from "@/core/ui";

export function Refresh() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => start(() => router.refresh())}
      className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-border/70 bg-surface px-3 text-sm font-medium whitespace-nowrap shadow-card transition hover:text-primary active:scale-95 disabled:opacity-60"
    >
      <RefreshCw size={15} className={cn(pending && "animate-spin")} />
      {pending ? "刷新中" : "刷新"}
    </button>
  );
}
