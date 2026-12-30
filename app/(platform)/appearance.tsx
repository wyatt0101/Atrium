"use client";

import { Check, Palette, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { defaultTheme, isTheme, themes, type Theme } from "@/core/ui/themes";

export function Appearance({ initial }: { initial: Theme }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const reading = useRef<AbortController | null>(null);
  const saving = useRef(false);
  const [selected, setSelected] = useState(initial);
  const [status, setStatus] = useState<"idle" | "saving" | "failed">("idle");

  useEffect(() => {
    async function sync() {
      if (document.hidden || saving.current || reading.current) return;
      const controller = new AbortController();
      reading.current = controller;
      try {
        const res = await fetch("/api/theme", { cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]) });
        if (!res.ok) return;
        const { theme } = await res.json();
        if (!controller.signal.aborted && isTheme(theme)) setSelected(theme);
      } catch {
        // 网络恢复后下次自动同步，离线期间保留当前外观。
      } finally {
        if (reading.current === controller) reading.current = null;
      }
    }
    window.addEventListener("focus", sync);
    window.addEventListener("pageshow", sync);
    document.addEventListener("visibilitychange", sync);
    const timer = window.setInterval(sync, 15000);
    return () => {
      reading.current?.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", sync);
      window.removeEventListener("pageshow", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  // 从主题 CSS 读取实际背景，跟随外观切换、跨设备同步和系统深色模式。
  useEffect(() => {
    const scheme = window.matchMedia("(prefers-color-scheme: dark)");
    function updateColor() {
      const color = getComputedStyle(document.documentElement).getPropertyValue("--background").trim();
      for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
        if (color && window.matchMedia(meta.media).matches) meta.content = color;
      }
    }
    updateColor();
    scheme.addEventListener("change", updateColor);
    return () => scheme.removeEventListener("change", updateColor);
  }, [selected]);

  async function apply(theme: Theme) {
    if (saving.current || selected === theme) return;
    reading.current?.abort();
    saving.current = true;
    setSelected(theme);
    setStatus("saving");
    try {
      const res = await fetch("/api/theme", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ theme }),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) throw new Error();
      setStatus("idle");
    } catch {
      setSelected(selected);
      setStatus("failed");
    } finally {
      saving.current = false;
    }
  }

  return (
    <div data-theme={selected} className="theme-picker absolute top-3 right-[108px] md:right-[148px] lg:static lg:px-3">
      <button
        aria-label="外观"
        aria-haspopup="dialog"
        className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-sm hover:bg-border/60 lg:px-3"
        onClick={() => dialog.current?.showModal()}
      >
        <Palette className="size-4" /><span className="hidden lg:inline">外观</span>
      </button>
      <dialog
        ref={dialog}
        aria-label="外观主题"
        className="fixed inset-0 m-auto max-h-[90dvh] w-[min(92vw,480px)] rounded-2xl border border-border bg-surface p-4 text-foreground shadow-pop backdrop:bg-black/30 sm:p-5"
        onClick={event => {
          if (event.target !== event.currentTarget) return;
          const box = event.currentTarget.getBoundingClientRect();
          if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) {
            event.currentTarget.close();
          }
        }}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">外观主题</h2>
          <button aria-label="关闭" onClick={() => dialog.current?.close()} className="rounded-lg p-2 hover:bg-surface-2">
            <X size={17} />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {themes.map(theme => (
            <button
              key={theme.id}
              disabled={!theme.enabled || status === "saving"}
              aria-pressed={selected === theme.id}
              onClick={() => theme.enabled && apply(theme.id)}
              className="flex flex-col gap-2 rounded-xl border border-border p-3 text-left text-sm enabled:hover:bg-surface-2 disabled:cursor-not-allowed aria-pressed:border-primary aria-pressed:bg-primary/5 first:col-span-2"
            >
              <span className="flex w-full items-center justify-between">
                <span className="flex -space-x-0.5" aria-hidden>
                  {theme.colors.map(color => <span key={color} style={{ background: color }} className="size-3.5 rounded-full ring-1 ring-surface" />)}
                </span>
                {selected === theme.id && <Check size={16} className="text-primary" />}
                {!theme.enabled && <span className="text-[11px] text-muted">待开发</span>}
              </span>
              <span className={theme.enabled ? "font-medium" : "text-muted"}>
                <span className="mr-1.5 text-xs">{theme.id === defaultTheme ? "默认" : theme.id}</span>{theme.name}
              </span>
            </button>
          ))}
        </div>
        <p className="mt-4 text-xs text-muted" role="status">{status === "failed" ? "保存失败，请检查网络后重试。" :
            status === "saving" ? "正在保存…" : "同一账号自动同步，深浅色跟随系统。"}</p>
      </dialog>
    </div>
  );
}
