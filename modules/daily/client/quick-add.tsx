"use client";
// 点 “+” 展开成输入框：回车添加并继续输入下一条，Esc 或输入框为空时点外面收起
import { CornerDownLeft, Plus, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/core/ui";

export function QuickAdd({
  label = "添加任务",
  placeholder = "要做什么？",
  onAdd,
  hotkey,
  className,
}: {
  label?: string;
  placeholder?: string;
  onAdd: (title: string) => Promise<unknown>;
  /** 页面上按这个键直接展开，例如 "n" */
  hotkey?: string;
  className?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(0); // 添加成功时闪一下
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!hotkey) return;
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) return;
      if (e.key.toLowerCase() === hotkey && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setOpen(true);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hotkey]);

  async function submit() {
    const value = title.trim();
    if (!value || busy) return;
    setBusy(true);
    try {
      await onAdd(value);
      setTitle("");
      setFlash((n) => n + 1);
    } catch {
      // 错误已在 callApi 里提示
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  function close() {
    setOpen(false);
    setTitle("");
  }

  return (
    <div className={cn("relative", className)}>
      <AnimatePresence mode="popLayout" initial={false}>
        {open ? (
          <motion.form
            key="form"
            layoutId={id}
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
            transition={{ type: "spring", stiffness: 520, damping: 38 }}
            className="flex items-center gap-2 rounded-2xl border border-primary/50 bg-surface py-1.5 pr-1.5 pl-3 shadow-pop ring-4 ring-primary/10"
          >
            <motion.span key={flash} initial={{ rotate: flash ? -90 : 0, scale: flash ? 1.4 : 1 }} animate={{ rotate: 0, scale: 1 }} className="text-primary">
              <Plus className="size-4" />
            </motion.span>
            <input
              ref={inputRef}
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && close()}
              onBlur={() => !title.trim() && !busy && close()}
              placeholder={placeholder}
              className="h-8 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted/70"
            />
            <button
              type="submit"
              disabled={!title.trim() || busy}
              className="flex h-8 items-center gap-1 rounded-xl bg-primary px-3 text-xs font-medium text-primary-foreground transition active:scale-95 disabled:opacity-40"
            >
              <CornerDownLeft className="size-3.5" />
              添加
            </button>
            <button
              type="button"
              aria-label="收起"
              onMouseDown={(e) => e.preventDefault()}
              onClick={close}
              className="flex size-8 items-center justify-center rounded-xl text-muted transition hover:bg-surface-2"
            >
              <X className="size-4" />
            </button>
          </motion.form>
        ) : (
          <motion.button
            key="button"
            layoutId={id}
            type="button"
            onClick={() => setOpen(true)}
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.95 }}
            transition={{ type: "spring", stiffness: 520, damping: 38 }}
            className="group flex items-center gap-2 rounded-full bg-primary py-1.5 pr-4 pl-1.5 text-sm font-medium text-primary-foreground shadow-md shadow-primary/30"
          >
            <span className="flex size-6 items-center justify-center rounded-full bg-white/20 transition group-hover:rotate-90">
              <Plus className="size-4" />
            </span>
            {label}
            {hotkey && <kbd className="ml-1 rounded bg-white/20 px-1.5 text-[10px] font-normal uppercase">{hotkey}</kbd>}
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}
