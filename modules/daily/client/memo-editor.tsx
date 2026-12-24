"use client";
// 随手记的输入区：时间 + 多行文本。⌘/Ctrl + Enter 保存，Esc 取消。

import type { Mention } from "@/core/data/mentions";
import { useMentionInput } from "./mentions";
import { CornerDownLeft } from "lucide-react";
import { useState, useRef, useEffect } from "react";
import { cn } from "@/core/ui";
import { formatMinutes, parseTime } from "../date";

import { PhotoTray, PickPhotos, upload, checkFiles, localPhoto, type Photo } from "./photo-picker";
import { MAX_IMAGES, type MemoImage } from "../image-model";

export type MemoDraft = { content: string; minute: number; mentions: Mention[]; imageIds?: string[] };

export function MemoEditor({
  content,
  mentions,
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
  images = [],
  files = [],
  className,
}: {
  content: string;
  mentions: Mention[];
  onContentChange: (v: string, mentions: Mention[]) => void;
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
  images?: MemoImage[];
  files?: File[];
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const mention = useMentionInput(area, content, mentions, onContentChange, busy);
  const [photos, setPhotos] = useState<Photo[]>(() => [
    ...images.map((saved) => ({ key: saved.id, saved })),
    ...files.map(localPhoto),
  ]);
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const canSubmit = (content.trim().length > 0 || photos.length > 0) && !busy;
  function add(selected: File[]) {
    if (busy) return;
    const problem = checkFiles(selected, photos.length);
    setMessage(problem ?? "");
    if (!problem) setPhotos((list) => [...list, ...selected.map(localPhoto)]);
  }
  function patch(key: string, changes: Partial<Photo>) {
    setPhotos((list) => list.map((row) => (row.key === key ? { ...row, ...changes } : row)));
  }
  async function submit(retry?: Photo) {
    if (!canSubmit || controller.current) return;
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true);
    setMessage("");
    try {
      const ids: string[] = [];
      for (const [i, photo] of photos.entries()) {
        if (retry && retry !== photo) continue;
        if (photo.saved) {
          ids.push(photo.saved.id);
          continue;
        }
        setStatus(`上传 ${i + 1}/${photos.length}`);
        patch(photo.key, { progress: 0, error: undefined });
        try {
          const saved = await upload(photo.file!, (progress) => patch(photo.key, { progress }), abort.signal);
          ids.push(saved.id);
          patch(photo.key, { saved, progress: undefined });
        } catch (error) {
          patch(photo.key, {
            progress: undefined,
            error:
              error instanceof Error && !(error instanceof TypeError)
                ? error.message
                : "上传失败，请检查网络后重试",
          });
          return;
        }
      }
      if (retry || abort.signal.aborted) return;
      setStatus("保存中…");
      const trim = content.length - content.trimStart().length;
      await onSubmit({
        content: content.trim(),
        minute,
        imageIds: ids,
        mentions: mentions.map((m) => ({ ...m, start: m.start - trim })),
      });
    } catch {
      // 文本提交失败时保留已上传的图片，callApi 会显示服务端错误。
    } finally {
      controller.current = null;
      setBusy(false);
      setStatus("");
    }
  }

  return (
    <div
      className={cn("flex flex-col gap-2", className)}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        add(Array.from(e.dataTransfer.files));
      }}
      onPaste={(e) => {
        if (e.clipboardData.files.length) {
          e.preventDefault();
          add(Array.from(e.clipboardData.files));
        }
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && mention.panel) {
          e.preventDefault();
          e.stopPropagation();
          mention.close();
          return;
        }
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          void submit();
        } else if (e.key === "Escape" && onCancel) {
          // 阻止当天页面的“Esc 返回日历”
          e.preventDefault();
          e.stopPropagation();
          if (!busy) onCancel();
        }
      }}
    >
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        {dateLabel && <span className="font-medium text-foreground/80">{dateLabel}</span>}
        <input
          disabled={busy}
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
        ref={area}
        disabled={busy}
        autoFocus={autoFocus}
        value={content}
        onChange={(e) => mention.update(e.target.value, e.target.selectionStart)}
        onClick={mention.close}
        rows={rows}
        placeholder={placeholder}
        className="w-full min-w-0 resize-none bg-transparent text-base sm:text-sm leading-relaxed outline-none placeholder:text-muted/60"
      />
      {mention.panel}
      {photos.length > 0 && (
        <>
          <PhotoTray photos={photos} change={setPhotos} busy={busy} retry={(photo) => void submit(photo)} />
          <div className="flex justify-between text-xs text-muted">
            <span>
              原图 · {photos.length}/{MAX_IMAGES}
            </span>
            <span>长按拖动排序</span>
          </div>
        </>
      )}
      {message && (
        <p role="alert" className="text-xs text-danger">
          {message}
        </p>
      )}
      {photos
        .filter((p) => p.error)
        .map((p) => (
          <p key={p.key} role="alert" className="text-xs wrap-anywhere text-danger">
            {p.file?.name} · {p.error}
          </p>
        ))}
      <div className="flex flex-wrap items-center justify-between gap-1">
        <PickPhotos add={add} disabled={busy || photos.length >= MAX_IMAGES} />
        {mention.button}
        <span className="hidden text-[11px] text-muted/80 lg:pointer-fine:inline">
          <kbd className="font-sans">⌘</kbd> + <kbd className="font-sans">Enter</kbd> 保存
          {onCancel && " · Esc 取消"}
        </span>
        <div className="ml-auto flex items-center gap-1.5">
          {onCancel && (
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              className="rounded-lg px-2.5 py-2.5 text-sm sm:py-1 sm:text-xs text-muted transition hover:bg-surface-2 hover:text-foreground"
            >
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
            <span aria-live="polite">{busy ? status : submitLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/** 随手记统一的渐变色 */
export const MEMO_GRADIENT =
  "bg-gradient-to-br from-primary to-[color-mix(in_oklab,var(--primary),#ec4899_55%)]";
