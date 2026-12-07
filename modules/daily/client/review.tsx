"use client";

import { useState } from "react";
import { Button } from "@/core/ui";
import { callApi } from "./api";

/** 一句话复盘 */
export function ReflectionForm({ date, initial }: { date: string; initial: string }) {
  const [text, setText] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const dirty = text !== saved;

  async function save() {
    setBusy(true);
    try {
      await callApi(`/review/${date}`, "PUT", { reflection: text });
      setSaved(text);
    } catch {
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        placeholder="今天过得怎么样？一句话就够了。"
        className="w-full resize-y rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
      />
      <div className="flex items-center justify-end gap-3">
        <span className="text-xs text-muted">{dirty ? "有未保存的修改" : saved ? "已保存" : ""}</span>
        <Button onClick={save} disabled={busy || !dirty}>
          保存复盘
        </Button>
      </div>
    </div>
  );
}
