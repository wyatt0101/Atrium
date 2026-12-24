"use client";

import { createContext, useContext, useLayoutEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { LockKeyhole, ShieldCheck } from "lucide-react";
import { Button, Card } from "@/core/ui";
import { request, refreshFinance } from "@/core/finance/client";
import { PinDialog, type Grant } from "@/core/finance/pin-ui";

export function useFinanceAccess(tab: string) {
  const [grant, setGrant] = useState<Grant>();
  useLayoutEffect(() => {
    function lock() {
      setGrant(undefined);
    }
    function hide() {
      if (document.hidden) lock();
    }
    function invalidate() {
      lock();
      refreshFinance();
    }
    const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel("finance-pin") : null;
    if (channel) channel.onmessage = invalidate;
    window.addEventListener("pagehide", lock);
    document.addEventListener("visibilitychange", hide);
    return () => {
      lock();
      channel?.close();
      window.removeEventListener("pagehide", lock);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [tab]);
  useLayoutEffect(() => {
    if (!grant) return;
    const timer = setTimeout(() => setGrant(undefined), grant.lifetime);
    return () => clearTimeout(timer);
  }, [grant]);
  return { token: grant?.token, unlock: setGrant, lock: () => setGrant(undefined) };
}

export const FinanceAccess = createContext<ReturnType<typeof useFinanceAccess> | null>(null);
export const useAccess = () => useContext(FinanceAccess)!;
export function useAccountRequest() {
  const { token } = useAccess();
  return (path: string, method: string, body?: unknown) => request(path, method, body, token);
}

const labels = { set: "设置密码", change: "修改密码", disable: "关闭密码" };
export function PinSettings({ enabled }: { enabled: boolean }) {
  const [action, setAction] = useState<keyof typeof labels>();
  const [message, setMessage] = useState("");
  const router = useRouter();
  function done() {
    setMessage(
      action === "disable" ? "密码保护已关闭" : action === "change" ? "密码已修改" : "密码保护已开启"
    );
    setAction(undefined);
    refreshFinance();
    router.refresh();
    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel("finance-pin");
      channel.postMessage("changed");
      channel.close();
    }
  }
  return (
    <Card className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
          {enabled ? <ShieldCheck size={21} /> : <LockKeyhole size={19} />}
        </span>
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            Finance 密码
            <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-normal text-muted">
              {enabled ? "已开启" : "未开启"}
            </span>
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            查看资产、管理账户或下载含余额的文件时，需要输入 6 位密码。记账和查看流水无需密码。
          </p>
          {enabled && (
            <p className="mt-1 text-xs leading-relaxed text-muted">
              离开页面、切到后台或解锁满 5 分钟后自动锁定。
            </p>
          )}
          {message && (
            <p role="status" className="mt-1 text-xs text-success">
              {message}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {enabled && (
          <Button variant="ghost" onClick={() => setAction("disable")}>
            关闭密码
          </Button>
        )}
        <Button variant="soft" onClick={() => setAction(enabled ? "change" : "set")}>
          {enabled ? "修改密码" : "设置密码"}
        </Button>
      </div>
      {action && (
        <PinDialog title={labels[action]} action={action} close={() => setAction(undefined)} done={done} />
      )}
    </Card>
  );
}
