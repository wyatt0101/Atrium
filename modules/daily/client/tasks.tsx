"use client";

import { CalendarPlus, Check, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { Button, cn, Input } from "@/core/ui";
import { formatDateLabel, today } from "../date";
import type { Task } from "../schema";
import { callApi } from "./api";

/** 添加任务。plannedDate 为 null 表示放进任务池 */
export function AddTaskForm({ plannedDate, placeholder }: { plannedDate: string | null; placeholder: string }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    try {
      await callApi("/tasks", "POST", { title, plannedDate });
      setTitle("");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex gap-2">
      <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={placeholder} />
      <Button type="submit" disabled={busy || !title.trim()}>
        添加
      </Button>
    </form>
  );
}

function IconButton({ title, onClick, children, className }: { title: string; onClick: () => void; children: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className={cn("rounded-md p-1.5 text-muted transition hover:bg-border/60 hover:text-foreground", className)}
    >
      {children}
    </button>
  );
}

function useTaskActions() {
  const router = useRouter();
  const run = (fn: () => Promise<unknown>) => fn().then(() => router.refresh(), () => {});
  return {
    patch: (id: number, body: object) => run(() => callApi(`/tasks/${id}`, "PATCH", body)),
    remove: (id: number) => {
      if (confirm("确定删除这个任务吗？计时记录也会一起删除。")) run(() => callApi(`/tasks/${id}`, "DELETE"));
    },
  };
}

function Checkbox({ done, onToggle }: { done: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={done ? "标记为未完成" : "标记为完成"}
      className={cn(
        "flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition",
        done ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary",
      )}
    >
      {done && <Check className="size-3" strokeWidth={3} />}
    </button>
  );
}

/** 任务池列表：加入今天、直接完成、删除；showDate 用于“已安排到以后”的任务 */
export function InboxTaskList({ tasks, showDate = false, empty }: { tasks: Task[]; showDate?: boolean; empty: string }) {
  const a = useTaskActions();
  if (tasks.length === 0) return <p className="py-2 text-sm text-muted">{empty}</p>;

  return (
    <ul className="divide-y divide-border">
      {tasks.map((task) => (
        <li key={task.id} className="flex items-center gap-3 py-2.5">
          <Checkbox done={false} onToggle={() => a.patch(task.id, { status: "done" })} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm">{task.title}</p>
            {showDate && task.plannedDate && <p className="mt-0.5 text-xs text-muted">安排在 {formatDateLabel(task.plannedDate)}</p>}
          </div>
          <Button variant="ghost" className="shrink-0 px-2 py-1 text-xs" onClick={() => a.patch(task.id, { plannedDate: today() })}>
            <CalendarPlus className="size-3.5" />
            加入今天
          </Button>
          <IconButton title="删除" onClick={() => a.remove(task.id)} className="hover:text-danger">
            <Trash2 className="size-4" />
          </IconButton>
        </li>
      ))}
    </ul>
  );
}
