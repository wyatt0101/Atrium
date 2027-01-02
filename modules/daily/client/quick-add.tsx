"use client";
// 点 “+” 打开输入框：回车添加，Esc 关闭。
// 两种打开方式：
//   inline（默认）：按钮原地变形成输入框
//   popover：按钮不动，输入卡在按钮下方弹出，不挤压旁边的内容（当天页面用）
import { CornerDownLeft, Plus, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useEffectEvent, useId, useRef, useState, type FormEvent } from "react";
import { type AddTask, useTaskTitle } from "./task-title";
import { cn } from "@/core/ui";

export function QuickAdd({
  label = "添加任务",
  placeholder = "要做什么？",
  onAdd,
  hotkey,
  popover = false,
  closeOnAdd = false,
  className,
}: {
  label?: string;
  placeholder?: string;
  onAdd: AddTask;
  /** 页面上按这个键直接打开，例如 "n" */
  hotkey?: string;
  /** 输入卡在按钮下方弹出，而不是原地变形 */
  popover?: boolean;
  closeOnAdd?: boolean;
  className?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState(0); // 添加成功时闪一下
  const { title, inputRef, input, picker, links, reset } = useTaskTitle(busy);
  const rootRef = useRef<HTMLDivElement>(null);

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

  const dismiss = useEffectEvent(() => close());

  // 打开时：确保光标在输入框里；Esc 一律关闭（不管焦点在哪），并阻止当天页面的“Esc 返回日历”
  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => inputRef.current?.focus());
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      dismiss();
    }
    window.addEventListener("keydown", onKey, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open, inputRef]);

  // 弹出模式：点外面关闭
  useEffect(() => {
    if (!open || !popover) return;
    function onDown(e: PointerEvent) {
      if (rootRef.current?.contains(e.target as Node)) return;
      dismiss();
    }
    window.addEventListener("pointerdown", onDown);
    return () => window.removeEventListener("pointerdown", onDown);
  }, [open, popover]);

  async function submit() {
    const value = title.trim();
    if (!value || busy) return;
    setBusy(true);
    try {
      await onAdd(value, links);
      if (closeOnAdd) {
        inputRef.current?.blur();
        close();
        return;
      }
      reset();
      setFlash((n) => n + 1);
      inputRef.current?.focus();
    } catch {
      inputRef.current?.focus();
    } finally {
      setBusy(false);
    }
  }

  function close() {
    setOpen(false);
    reset();
  }

  const fields = (
    <>
      <motion.span key={flash} initial={{ rotate: flash ? -90 : 0, scale: flash ? 1.4 : 1 }} animate={{ rotate: 0, scale: 1 }} className="text-primary">
        <Plus className="size-4" />
      </motion.span>
      <input
        {...input}
        autoFocus
        enterKeyHint={closeOnAdd ? "done" : undefined}
        onBlur={popover ? undefined : () => !title.trim() && !busy && close()}
        placeholder={placeholder}
        className="h-8 min-w-0 flex-1 bg-transparent text-base sm:text-sm outline-none placeholder:text-muted/70"
      />
      {picker.button}
      <button
        type="submit"
        disabled={!title.trim() || busy}
        className="flex h-10 shrink-0 items-center gap-1 sm:h-8 rounded-xl bg-primary px-3 text-xs font-medium text-primary-foreground transition active:scale-95 disabled:opacity-40"
      >
        <CornerDownLeft className="hidden size-3.5 sm:block" />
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
      {picker.panel && <div className="basis-full">{picker.panel}</div>}
    </>
  );

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit();
  };

  const button = (extra: object) => (
    <motion.button
      type="button"
      whileHover={{ scale: 1.03 }}
      whileTap={{ scale: 0.95 }}
      transition={{ type: "spring", stiffness: 520, damping: 38 }}
      className="quick-task-button group flex items-center gap-1.5 rounded-full bg-primary py-2 pr-3 pl-1.5 sm:gap-2 sm:py-1.5 sm:pr-4 text-sm font-medium text-primary-foreground shadow-md shadow-primary/30"
      {...extra}
    >
      <span className={cn("flex size-6 items-center justify-center rounded-full bg-white/20 transition group-hover:rotate-90", popover && open && "rotate-45 group-hover:rotate-45")}>
        <Plus className="size-4" />
      </span>
      {label}
      {hotkey && <kbd className="ml-1 hidden sm:pointer-fine:inline rounded bg-white/20 px-1.5 text-[10px] font-normal uppercase">{hotkey}</kbd>}
    </motion.button>
  );

  if (popover) {
    return (
      <div ref={rootRef} className={cn("lg:relative", className)}>
        {button({ onClick: () => (open ? close() : setOpen(true)) })}
        <AnimatePresence>
          {open && (
            <motion.form
              onSubmit={onSubmit}
              initial={{ opacity: 0, scale: 0.9, y: -8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: -8 }}
              transition={{ type: "spring", stiffness: 520, damping: 36 }}
              style={{ transformOrigin: "top left" }}
              className="absolute top-full left-0 z-30 mt-2 flex w-full max-w-md lg:w-md flex-wrap items-center gap-2 rounded-2xl border border-primary/50 bg-surface py-1.5 pr-1.5 pl-3 shadow-pop ring-4 ring-primary/10"
            >
              {fields}
            </motion.form>
          )}
        </AnimatePresence>
      </div>
    );
  }

  return (
    <div ref={rootRef} className={cn("relative", className)}>
      <AnimatePresence mode="popLayout" initial={false}>
        {open ? (
          <motion.form
            key="form"
            layoutId={id}
            onSubmit={onSubmit}
            transition={{ type: "spring", stiffness: 520, damping: 38 }}
            className="flex flex-wrap items-center gap-2 rounded-2xl border border-primary/50 bg-surface py-1.5 pr-1.5 pl-3 shadow-pop ring-4 ring-primary/10"
          >
            {fields}
          </motion.form>
        ) : (
          <motion.div key="button" layoutId={id}>
            {button({ onClick: () => setOpen(true) })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
