"use client";
// 当天页面右下角的“随手记”按钮：点它或按 M 弹出输入卡，写完收起，时刻表上出现一个标记。
import { Feather } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/core/ui";
import { formatDateLabel, nowMinute } from "../date";
import type { MemoEntry } from "../data";
import { callApi } from "./api";
import { MEMO_GRADIENT, MemoEditor } from "./memo-editor";

/** 保存成功后广播，时刻表收到后滚到新标记并让它闪一下 */
export const MEMO_SAVED_EVENT = "daily:memo-saved";

export function MemoDock({ date, isToday }: { date: string; isToday: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [content, setContent] = useState(""); // 关掉没保存时草稿保留
  const [minute, setMinute] = useState(0);
  const [timeTouched, setTimeTouched] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  function show() {
    // 没手动改过时间的话，每次打开都用“现在”
    if (!timeTouched) setMinute(nowMinute());
    setOpen(true);
  }

  // 快捷键 M（正在输入时不触发）
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) return;
      if (e.key.toLowerCase() === "m" && !e.metaKey && !e.ctrlKey && !e.altKey && !open) {
        e.preventDefault();
        show();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // 打开时：Esc 关闭（抢在“Esc 返回日历”之前），点卡片外面关闭
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setOpen(false);
    }
    function onDown(e: PointerEvent) {
      const target = e.target as Node;
      if (cardRef.current?.contains(target) || (target as HTMLElement).closest?.("[data-memo-dock-button]")) return;
      setOpen(false);
    }
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  async function save({ content, minute }: { content: string; minute: number }) {
    const memo = await callApi<MemoEntry>("/memos", "POST", { content, date, minute });
    setContent("");
    setTimeTouched(false);
    setOpen(false);
    router.refresh();
    window.dispatchEvent(new CustomEvent(MEMO_SAVED_EVENT, { detail: { id: memo.id, minute: memo.minute } }));
  }

  return (
    <div className="fixed right-6 bottom-6 z-40 flex flex-col items-end gap-3">
      <AnimatePresence>
        {open && (
          <motion.div
            ref={cardRef}
            initial={{ opacity: 0, scale: 0.6, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.6, y: 16 }}
            transition={{ type: "spring", stiffness: 520, damping: 36 }}
            style={{ transformOrigin: "bottom right" }}
            className="w-[min(24rem,calc(100vw-3rem))] overflow-hidden rounded-2xl border border-border/70 bg-surface shadow-pop"
          >
            <div className={cn("h-1", MEMO_GRADIENT)} />
            <div className="p-4">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-medium">
                <Feather className="size-4 text-primary" />
                {isToday ? "随手记" : "补记一条"}
              </p>
              <MemoEditor
                autoFocus
                content={content}
                onContentChange={setContent}
                minute={minute}
                onMinuteChange={(m) => {
                  setMinute(m);
                  setTimeTouched(true);
                }}
                dateLabel={formatDateLabel(date)}
                placeholder={isToday ? "此刻在想什么？" : "那天想到了什么？"}
                onSubmit={save}
                onCancel={() => setOpen(false)}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.button
        type="button"
        data-memo-dock-button
        onClick={() => (open ? setOpen(false) : show())}
        whileHover={{ scale: 1.08 }}
        whileTap={{ scale: 0.92 }}
        title="随手记（M）"
        aria-label="随手记"
        className={cn(
          "group relative flex size-12 items-center justify-center rounded-full text-white shadow-lg shadow-primary/40 transition-shadow hover:shadow-xl hover:shadow-primary/40",
          MEMO_GRADIENT,
        )}
      >
        <motion.span animate={{ rotate: open ? -20 : 0 }} transition={{ type: "spring", stiffness: 400, damping: 20 }}>
          <Feather className="size-5" />
        </motion.span>
        {content.trim() && !open && (
          // 有没保存的草稿：右上角一个小点
          <span className="absolute top-0.5 right-0.5 size-2.5 rounded-full border-2 border-surface bg-accent" />
        )}
        <span className="pointer-events-none absolute right-full mr-3 rounded-lg bg-foreground px-2 py-1 text-xs whitespace-nowrap text-background opacity-0 transition group-hover:opacity-100">
          随手记 <kbd className="ml-1 rounded bg-background/20 px-1 font-sans">M</kbd>
        </span>
      </motion.button>
    </div>
  );
}
