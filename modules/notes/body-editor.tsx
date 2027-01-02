"use client";

import { Fragment, useImperativeHandle, useLayoutEffect, useRef, type Ref } from "react";
import { X } from "lucide-react";
import type { Photo } from "../daily/client/photo-picker";
import { NotePhoto } from "./note-photos";
import { editBlock, noteBlocks } from "./inline-images";
import type { InputCursor } from "../daily/client/mentions";

function TextBlock({ value, start, rows, placeholder, busy, change, activate }: {
  value: string; start: number; rows: number; placeholder?: string; busy: boolean;
  change: (text: string, caret: number) => void;
  activate: (el: HTMLTextAreaElement) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    if (CSS.supports("field-sizing", "content")) return;
    function resize() {
      el.style.height = "auto";
      el.style.height = el.scrollHeight + "px";
    }
    let width = el.clientWidth;
    resize();
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      resize();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [value, rows]);
  return <textarea ref={ref} data-start={start} aria-label="笔记正文" value={value}
    disabled={busy} rows={rows} placeholder={placeholder} style={{minHeight: rows + "lh"}}
    onFocus={e => activate(e.currentTarget)}
    onChange={e => change(e.target.value, e.target.selectionStart)}
    className="block field-sizing-content w-full resize-none overflow-y-hidden bg-transparent text-base leading-relaxed outline-none placeholder:text-muted/60 sm:text-sm"/>;
}

export function NoteBody({ content, photos, busy, rows, placeholder, cursor, update, close, remove, retry }: {
  content: string; photos: Photo[]; busy: boolean; rows: number; placeholder: string;
  cursor: Ref<InputCursor>; update: (text: string, caret: number) => void;
  close: () => void; remove: (index: number) => void; retry: (photo: Photo) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const active = useRef<HTMLTextAreaElement | null>(null);
  const blocks = noteBlocks(content, photos.length);
  const images = photos.flatMap(photo => photo.saved ? [photo.saved] : []);
  useImperativeHandle(cursor, () => ({
    selection() {
      const el = active.current;
      if (!el || !root.current?.contains(el)) return { start: content.length, end: content.length };
      const offset = Number(el.dataset.start);
      return { start: offset + el.selectionStart, end: offset + el.selectionEnd };
    },
    focus(pos) {
      const fields = root.current!.querySelectorAll("textarea");
      const i = blocks.findIndex(block => pos <= block.end);
      const el = fields[i < 0 ? fields.length - 1 : i];
      const local = Math.max(0, pos - Number(el.dataset.start));
      el.focus({ preventScroll: true });
      el.setSelectionRange(local, local);
    },
  }));
  return <div ref={root} className="min-w-0" onClick={close} onKeyDown={e => {
    const el = e.target;
    if (!(el instanceof HTMLTextAreaElement) || e.shiftKey || el.selectionStart !== el.selectionEnd) return;
    const fields = Array.from(root.current!.querySelectorAll("textarea"));
    const i = fields.indexOf(el);
    if (e.key === "ArrowLeft" && !el.selectionStart && i > 0) {
      e.preventDefault();
      const prev = fields[i - 1];
      prev.focus();
      prev.setSelectionRange(prev.value.length, prev.value.length);
    } else if (e.key === "ArrowRight" && el.selectionEnd === el.value.length && fields[i + 1]) {
      e.preventDefault();
      fields[i + 1].focus();
      fields[i + 1].setSelectionRange(0, 0);
    }
  }}>
    {blocks.map((block, i) => {
      const index = block.image;
      const photo = index === undefined ? undefined : photos[index];
      return <Fragment key={i}>
        <TextBlock start={block.start} value={content.slice(block.start, block.end)}
          rows={!photos.length ? rows : photo ? 1 : 3}
          placeholder={!photos.length ? placeholder : !photo && !content.slice(block.start) ? "继续写笔记…" : undefined}
          busy={busy} activate={el => { active.current = el; }}
          change={(value, caret) => {
            const {text, cursor} = editBlock(content, block, value, caret);
            update(text, cursor);
          }}/>
        {photo && index !== undefined && <div className="relative w-fit max-w-full">
          <NotePhoto photo={photo} images={images}/>
          <button type="button" disabled={busy} aria-label={`移除第 ${index + 1} 张图片`}
            className="absolute top-3 right-1 grid size-9 place-items-center rounded-full bg-black/55 text-white hover:bg-black/75"
            onClick={() => remove(index)}><X size={17}/></button>
          {photo.progress !== undefined && <span className="absolute bottom-4 left-2 rounded-lg bg-black/60 px-2 py-1 text-xs text-white">{photo.progress}%</span>}
          {photo.error && <button type="button" disabled={busy} onClick={() => retry(photo)}
            className="absolute bottom-4 left-2 rounded-lg bg-black/70 px-3 py-2 text-xs text-white">重试上传</button>}
        </div>}
      </Fragment>;
    })}
  </div>;
}
