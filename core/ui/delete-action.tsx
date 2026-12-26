"use client";

import { useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes } from "react";
import { createPortal } from "react-dom";
import { LoaderCircle, Trash2 } from "lucide-react";
import { Button } from "@/core/ui";

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick" | "type"> & {
  heading: string;
  subject: string;
  description?: string;
  onDelete: () => Promise<unknown>;
};

// 确认框放在编辑表单和拖拽列表之外。showModal 负责焦点限制和底层页面的交互隔离。
export function DeleteAction({
  heading,
  subject,
  description = "删除后无法恢复。",
  onDelete,
  ...trigger
}: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ref = useRef<HTMLDialogElement>(null);
  const inFlight = useRef(false);
  const id = useId();

  useLayoutEffect(() => {
    if (!open) return;
    const dialog = ref.current!;
    dialog.showModal();
    return () => {
      dialog.close();
      // Next 隐藏页面时也要清除确认状态。
      setOpen(false);
    };
  }, [open]);

  async function confirmDelete() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      await onDelete();
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "删除失败，请稍后重试。");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <button
        {...trigger}
        type="button"
        aria-haspopup="dialog"
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onClick={() => {
          setError("");
          setOpen(true);
        }}
      />
      {open && createPortal(
        <dialog
          ref={ref}
          role="alertdialog"
          aria-labelledby={id + "-title"}
          aria-describedby={id + "-detail"}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") {
              e.preventDefault();
              if (!inFlight.current) setOpen(false);
            }
          }}
          onPaste={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onCancel={(e) => {
            e.stopPropagation();
            e.preventDefault();
            if (!inFlight.current) setOpen(false);
          }}
          onClick={(e) => {
            e.stopPropagation();
            if (!busy && e.target === e.currentTarget) setOpen(false);
          }}
          className="delete-confirm fixed inset-0 m-auto max-h-[90dvh] w-[min(23rem,calc(100%-2rem))] max-w-none overflow-y-auto overscroll-contain rounded-[26px] border border-border/70 bg-surface p-0 text-foreground shadow-2xl backdrop:bg-slate-950/35 backdrop:backdrop-blur-[4px]"
        >
          <div className="px-5 pt-7 pb-5 text-center sm:px-6 sm:pb-6">
            <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-danger/10 text-danger ring-4 ring-danger/5">
              <Trash2 size={23} strokeWidth={1.9} aria-hidden />
            </div>
            <h2 id={id + "-title"} className="mt-5 text-lg font-semibold tracking-tight">{heading}</h2>
            <div id={id + "-detail"} className="mt-2 space-y-1 text-sm leading-relaxed wrap-anywhere">
              <p className="line-clamp-3 font-medium" title={subject}>{subject}</p>
              <p className="text-pretty text-muted">{description}</p>
            </div>
            {error && <p role="alert" className="mt-3 rounded-xl bg-danger/10 p-2 text-sm wrap-anywhere text-danger">{error}</p>}
            <div className="mt-6 grid grid-cols-2 gap-3">
              <Button variant="ghost" className="min-h-11 bg-surface-2 hover:brightness-95" disabled={busy} onClick={() => setOpen(false)}>
                取消
              </Button>
              <Button variant="danger" className="min-h-11 shadow-sm shadow-danger/20" disabled={busy} onClick={confirmDelete}>
                {busy && <LoaderCircle size={16} className="motion-safe:animate-spin" aria-hidden />}
                {busy ? "删除中…" : "确认删除"}
              </Button>
            </div>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}
