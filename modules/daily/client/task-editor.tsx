import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button, cn } from "@/core/ui";
import { type LinkedTitle, useTaskTitle } from "./task-title";
import { callApi } from "./api";

type Target = LinkedTitle & { id: number; date?: string; split?: {date: string; slotId?: number} };
const EditTask = createContext<(target: Target) => void>(() => {});

export function AddRemarkButton({ task, dismiss }: { task: Target; dismiss: () => void }) {
  const edit = useContext(EditTask);
  return <button type="button" aria-haspopup="dialog"
    className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary/10 px-3 text-xs font-semibold whitespace-nowrap text-primary transition hover:bg-primary/15 active:scale-95"
    onClick={() => { edit(task); dismiss(); }}><Pencil size={14}/>添加备注</button>;
}

export function EditTaskButton({ task, date, className }: {
  task: Target;
  date?: string;
  className?: string;
}) {
  const edit = useContext(EditTask);
  return (
    <button
      type="button"
      title="编辑任务"
      aria-label={"编辑任务 " + task.title}
      aria-haspopup="dialog"
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        edit({ ...task, date });
      }}
      className={cn("grid shrink-0 place-items-center rounded-lg text-muted transition hover:bg-primary/10 hover:text-primary", className)}
    >
      <Pencil size={14} />
    </button>
  );
}

// 每个页面共用一个编辑框，放在可拖动元素和日期链接之外。
export function TaskEditor({ children, onRename }: {
  children: ReactNode;
  onRename?: (task: Target, request: Promise<LinkedTitle>) => Promise<void>;
}) {
  const [target, setTarget] = useState<Target | null>(null);
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const draft = useTaskTitle(busy);
  const [error, setError] = useState("");
  useLayoutEffect(() => {
    if (!target) return;
    const el = dialog.current!;
    el.showModal();
    if (target.quickId != null) {
      const remark = el.querySelector<HTMLInputElement>('[name="remark"]')!;
      remark.focus();
      remark.setSelectionRange(remark.value.length, remark.value.length);
    } else {
      el.querySelector("input")?.select();
    }
    return () => {
      el.close();
      setTarget(null);
    };
  }, [target]);

  async function save(title: string, remark?: string) {
    if (!target || !title || busy) return;
    setBusy(true);
    setError("");
    try {
      if (target.split) {
        if (remark?.trim()) {
          await callApi("/slots", "POST", {
            action: "separate", taskId: target.id, quickId: target.quickId, ...target.split, remark,
          }, { inlineError: true });
          router.refresh();
        }
        setTarget(null);
        return;
      }
      const patch = target.quickId != null ? { remark } : { title, remark, mentions: draft.links };
      const request = callApi<LinkedTitle>(`/tasks/${target.id}`, "PATCH", patch, { inlineError: true });
      if (onRename) await onRename(target, request);
      else {
        await request;
        router.refresh();
      }
      setTarget(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "保存失败，请重试");
    } finally {
      setBusy(false);
    }
  }

  return (
    <EditTask.Provider value={(task) => { setError(""); draft.reset(task); setTarget(task); }}>
      {children}
      {target && (
        <dialog
          ref={dialog}
          className="m-auto w-[min(26rem,92vw)] rounded-3xl border border-border bg-surface p-5 text-foreground shadow-pop backdrop:bg-black/30 backdrop:backdrop-blur-sm"
          aria-label={target.quickId != null ? "编辑本次备注" : "编辑任务"}
          onKeyDown={(e) => e.stopPropagation()}
          onCancel={(e) => {
            e.preventDefault();
            if (!busy) setTarget(null);
          }}
        >
          <form onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            void save(data.get("title")?.toString().trim() ?? target.title, data.get("remark")?.toString());
          }}>
            {target.quickId != null ? (
              <h2 className="font-semibold wrap-anywhere">{target.title}</h2>
            ) : <label className="block font-semibold">
              编辑任务
              <input
                aria-label="任务名称"
                name="title"
                required
                pattern={".*\\S.*"}
                {...draft.input}
                className="mt-4 block w-full rounded-xl border border-border bg-background px-3 py-2.5 text-base font-normal outline-none focus:border-primary focus:ring-4 focus:ring-primary/10"
              />
            </label>}
            {target.quickId == null && draft.picker.panel}
            {(target.quickId != null || target.remark) && <label className="mt-4 block text-sm text-muted">
              {target.split ? "本次备注（保存后单独成项）" : "本次备注"}
              <input name="remark" defaultValue={target.remark ?? ""} maxLength={120} disabled={busy}
                className="mt-2 block w-full rounded-xl border border-border bg-background px-3 py-2.5 text-base text-foreground outline-none focus:border-primary" />
            </label>}
            {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
            <div className="mt-5 flex justify-end gap-2">
              {target.quickId == null && <div className="mr-auto">{draft.picker.button}</div>}
              <Button type="button" variant="ghost" disabled={busy} onClick={() => setTarget(null)}>取消</Button>
              <Button type="submit" disabled={busy}>{busy ? "保存中…" : "保存"}</Button>
            </div>
          </form>
        </dialog>
      )}
    </EditTask.Provider>
  );
}
