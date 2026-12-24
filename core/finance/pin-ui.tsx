"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Delete, LockKeyhole } from "lucide-react";
import { cn } from "@/core/ui";
import { request } from "./client";
import { Sheet } from "./editor";

export type Grant = { token: string; lifetime: number };
type Props =
  | { action: "set" | "change" | "disable"; done: () => void }
  | { action: "unlock"; scope: "assets" | "accounts" | "download"; done: (grant: Grant) => void };

export function PinPad(props: Props) {
  const { action } = props;
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [digits, setDigits] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pad = useRef<HTMLDivElement>(null);
  const active = useRef(true);
  const creating = action === "set" || (action === "change" && !!current);
  const prompt = creating
    ? next
      ? "再次输入新密码"
      : "设置 6 位数字密码"
    : action === "unlock"
    ? "请输入 6 位 Finance 密码"
    : "请输入当前 Finance 密码";

  async function enter(value: string) {
    if (busy || !/^\d{0,6}$/.test(value)) return;
    setDigits(value);
    setError("");
    if (value.length < 6) return;
    if (action === "change" && !current) {
      setCurrent(value);
      setDigits("");
      return;
    }
    if (creating && !next) {
      setNext(value);
      setDigits("");
      return;
    }
    if (creating && value !== next) {
      setError("两次输入不一致，请重新设置新密码");
      setNext("");
      setDigits("");
      return;
    }
    setBusy(true);
    try {
      if (props.action === "unlock") {
        const grant = await request<Grant>("pin", "POST", { action, pin: value, scope: props.scope });
        if (active.current && !document.hidden) props.done(grant);
      } else {
        await request("pin", "POST", {
          action,
          pin: current || (action === "disable" ? value : undefined),
          next: next || undefined,
        });
        props.done();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作失败，请重试");
    } finally {
      setBusy(false);
      setCurrent("");
      setNext("");
      setDigits("");
    }
  }
  useEffect(() => {
    active.current = true;
    function clear() {
      if (!document.hidden) return;
      setDigits("");
      setNext("");
      setCurrent("");
    }
    document.addEventListener("visibilitychange", clear);
    return () => {
      active.current = false;
      document.removeEventListener("visibilitychange", clear);
    };
  }, []);
  // 实体键盘与屏幕数字键共用同一条输入路径，不唤起手机键盘。
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
      if (event.target instanceof HTMLElement && event.target.closest("input,textarea,[contenteditable]"))
        return;
      if (document.querySelector("dialog[open]") && !pad.current?.closest("dialog[open]")) return;
      if (/^\d$/.test(event.key)) void enter(digits + event.key);
      else if (event.key === "Backspace") void enter(digits.slice(0, -1));
      else return;
      event.preventDefault();
    }
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });
  return (
    <div ref={pad} className="mx-auto w-full max-w-[330px] text-center">
      <div className="flex items-center justify-center gap-2 text-sm font-medium" aria-live="polite">
        <LockKeyhole size={16} className="text-primary" />
        {prompt}
      </div>
      <div role="img" aria-label={`已输入 ${digits.length} 位`} className="mt-5 flex justify-center gap-4">
        {Array.from({ length: 6 }, (_, i) => (
          <span
            key={i}
            className={cn(
              "size-3 rounded-full border transition-all",
              i < digits.length ? "scale-110 border-primary bg-primary" : "border-muted/40 bg-surface-2"
            )}
          />
        ))}
      </div>
      <div className="my-3 min-h-5 text-xs text-muted" aria-live="polite">
        {error ? (
          <p role="alert" className="text-danger">
            {error}
          </p>
        ) : busy ? (
          "处理中…"
        ) : action === "disable" ? (
          "验证后将关闭密码保护"
        ) : (
          "输入满 6 位后自动确认"
        )}
      </div>
      <div className="grid touch-manipulation grid-cols-3 gap-2.5">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "清空", "0", "退格"].map((key) => (
          <button
            key={key}
            type="button"
            disabled={busy}
            aria-label={key}
            onClick={() =>
              void enter(key === "清空" ? "" : key === "退格" ? digits.slice(0, -1) : digits + key)
            }
            className={cn(
              "grid h-[clamp(44px,7dvh,58px)] cursor-pointer place-items-center rounded-2xl font-medium tabular-nums transition select-none hover:bg-primary/10 active:scale-95 active:bg-primary/15 disabled:opacity-50",
              key.length === 1 ? "bg-surface-2 text-xl" : "text-sm text-muted"
            )}
          >
            {key === "退格" ? <Delete size={21} /> : key}
          </button>
        ))}
      </div>
    </div>
  );
}

export function PinDialog({ title, close, ...props }: Props & { title: string; close: () => void }) {
  return (
    <Sheet title={title} close={close}>
      <PinPad {...props} />
    </Sheet>
  );
}

// 保持浏览器原生下载和流式传输，不把密码或短期凭证写到 URL 中。
export function FinanceDownload({
  href,
  enabled,
  children,
  className,
  label,
  title,
}: {
  href: string;
  enabled: boolean;
  children: ReactNode;
  className: string;
  label?: string;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  if (!enabled && href === "/api/data/backup") {
    return (
      <form method="get" action={href} className="shrink-0">
        <button type="submit" className={className}>
          {children}
        </button>
      </form>
    );
  }
  if (!enabled)
    return (
      <a download href={href} className={className} aria-label={label} title={title}>
        {children}
      </a>
    );
  function download({ token }: Grant) {
    const form = document.createElement("form");
    form.method = "post";
    form.action = href;
    const field = document.createElement("input");
    field.type = "hidden";
    field.name = "grant";
    field.value = token;
    form.append(field);
    document.body.append(form);
    form.submit();
    form.remove();
    setOpen(false);
  }
  return (
    <>
      <button
        type="button"
        aria-label={label}
        title={title}
        className={className}
        onClick={() => setOpen(true)}
      >
        {children}
      </button>
      {open && (
        <PinDialog
          title="验证后下载"
          close={() => setOpen(false)}
          action="unlock"
          scope="download"
          done={download}
        />
      )}
    </>
  );
}
