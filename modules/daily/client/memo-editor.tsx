"use client";
// 随手记的输入区：时间 + 多行文本。⌘/Ctrl + Enter 保存，Esc 取消。
// 在三个地方复用：当天页的弹出卡、时刻表标记的编辑、总览页。
import { CornerDownLeft } from "lucide-react";
import { useState } from "react";
import { cn } from "@/core/ui";
import { formatMinutes, parseTime } from "../date";

export type MemoDraft = { content: string; minute: number };

export function MemoEditor({
  content,
  onContentChange,
  minute,
  onMinuteChange,
  dateLabel,
  onSubmit,
  onCancel,
  submitLabel = "记下来",
  placeholder = "此刻在想什么？",
  autoFocus,
  rows = 4,
  className,
}: {
  content: string;
  onContentChange: (v: string) => void;
  minute: number;
  onMinuteChange: (v: number) => void;
  /** 时间前面显示的日期，例如“12月13日 周六” */
  dateLabel?: string;
  onSubmit: (draft: MemoDraft) => Promise<unknown>;
  onCancel?: () => void;
  submitLabel?: string;
  placeholder?: string;
  autoFocus?: boolean;
  rows?: number;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const canSubmit = content.trim().length > 0 && !busy;

  async function submit() {
    if (!canSubmit) return;
    setBusy(true);
    try {
      await onSubmit({ content: content.trim(), minute });
    } catch {
      // 错误已在 callApi 里提示
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className={cn("flex flex-col gap-2", className)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          void submit();
        } else if (e.key === "Escape" && onCancel) {
          // 阻止当天页面的“Esc 返回日历”
          e.preventDefault();
          e.stopPropagation();
          onCancel();
        }
      }}
    >
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        {dateLabel && <span className="font-medium text-foreground/80">{dateLabel}</span>}
        <input
          type="time"
          aria-label="时间"
          value={formatMinutes(minute)}
          onChange={(e) => {
            const v = parseTime(e.target.value);
            if (v !== null) onMinuteChange(v);
          }}
          className="min-w-0 rounded-lg bg-surface-2 px-2 py-1.5 text-base [color-scheme:light_dark] sm:py-0.5 sm:text-xs text-foreground tabular-nums outline-none focus:ring-2 focus:ring-primary/25"
        />
      </div>
      <textarea
        autoFocus={autoFocus}
        value={content}
        onChange={(e) => onContentChange(e.target.value)}
        rows={rows}
        placeholder={placeholder}
        className="w-full min-w-0 resize-none bg-transparent text-base sm:text-sm leading-relaxed outline-none placeholder:text-muted/60"
      />
      <div className="flex items-center justify-between gap-2">
        <span className="hidden text-[11px] text-muted/80 sm:pointer-fine:inline">
          <kbd className="font-sans">⌘</kbd> + <kbd className="font-sans">Enter</kbd> 保存{onCancel && " · Esc 取消"}
        </span>
        <div className="ml-auto flex items-center gap-1.5">
          {onCancel && (
            <button type="button" onClick={onCancel} className="rounded-lg px-2.5 py-2.5 text-sm sm:py-1 sm:text-xs text-muted transition hover:bg-surface-2 hover:text-foreground">
              取消
            </button>
          )}
          <button
            type="button"
            onClick={() => void submit()}
            disabled={!canSubmit}
            className="flex items-center gap-1 rounded-lg bg-primary px-3 py-2.5 text-sm sm:py-1 sm:text-xs font-medium text-primary-foreground shadow-sm shadow-primary/30 transition active:scale-95 disabled:opacity-40"
          >
            <CornerDownLeft className="size-3.5" />
            {submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/** 随手记统一的渐变色（和计时面板同一套：主色 → 粉色） */
export const MEMO_GRADIENT = "bg-gradient-to-br from-primary to-[color-mix(in_oklab,var(--primary),#ec4899_55%)]";
