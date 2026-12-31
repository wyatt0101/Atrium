"use client";

import { ArrowLeftRight, ChevronRight, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DAY_MINUTES, formatMinutes } from "../date";
import { STEP } from "../slots";
import type { TaskSlot } from "../schema";
import type { LinkedTitle } from "./task-title";

type Slot = TaskSlot & LinkedTitle;
export const interval = (start: number, duration: number) =>
  formatMinutes(start) + " – " + (start + duration === DAY_MINUTES ? "24:00" : formatMinutes(start + duration));

function Stepper({ label, value, min, max, update, text }: {
  label: string; value: number; min: number; max: number; update: (value: number) => void; text: string;
}) {
  const drag = useRef<{ x: number; value: number } | null>(null);
  const button = "min-h-12 rounded-xl bg-surface-2 text-sm font-medium text-primary active:bg-primary/15 disabled:opacity-30";
  return (
    <div>
      <p className="mb-1.5 text-xs text-muted">{label}</p>
      <div className="grid grid-cols-[3.5rem_1fr_3.5rem] gap-2 tabular-nums">
        <button type="button" aria-label={label+"减5分钟"} disabled={value-STEP < min} onClick={() => update(value-STEP)} className={button}>−5</button>
        <div role="slider" tabIndex={0} aria-label={label} aria-valuenow={value} aria-valuetext={text} aria-valuemin={min} aria-valuemax={max}
          className="flex min-h-12 touch-none items-center justify-center gap-2 rounded-xl bg-primary/10 text-base font-semibold text-primary select-none cursor-ew-resize"
          onPointerDown={e => {
            if (!e.isPrimary || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = {x:e.clientX, value};
          }}
          onLostPointerCapture={() => { drag.current = null; }}
          onPointerMove={e => {
            if (!drag.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const next = drag.current.value + Math.round((e.clientX-drag.current.x)/12)*STEP;
            update(Math.min(max, Math.max(min, next)));
          }}
          onKeyDown={e => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            e.preventDefault();
            update(Math.min(max, Math.max(min,value+(e.key==="ArrowRight"?STEP:-STEP))));
          }}>
          {text}<ArrowLeftRight size={15} className="opacity-60"/>
        </div>
        <button type="button" aria-label={label+"加5分钟"} disabled={value+STEP > max} onClick={() => update(value+STEP)} className={button}>+5</button>
      </div>
    </div>
  );
}

type Save = (slot: TaskSlot, start: number, duration: number) => Promise<boolean>;

function AdjustSlot({ slot, save, close }: { slot: Slot; save: Save; close: () => void }) {
  const [start, setStart] = useState(slot.scheduledStart);
  const [duration, setDuration] = useState(slot.durationMin);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return <form onSubmit={async e => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    if (await save(slot, start, duration)) close();
    else { setFailed(true); setBusy(false); }
  }}>
    <p className="truncate text-sm text-muted">{slot.title}{slot.remark && " · "+slot.remark}</p>
    <p className="mt-1 text-2xl font-semibold tabular-nums">{interval(start, duration)}</p>
    <fieldset disabled={busy} className="mt-5 min-w-0 space-y-4">
      <Stepper label="开始时间" value={start} text={formatMinutes(start)} min={0} max={DAY_MINUTES-duration} update={setStart}/>
      <Stepper label="时长" value={duration} text={duration+" 分"} min={STEP} max={DAY_MINUTES-start} update={setDuration}/>
      {failed && <p role="alert" className="text-sm text-danger">未能保存，请检查同一任务的时间段是否重叠。</p>}
      <button className="min-h-12 w-full rounded-xl bg-primary font-medium text-primary-foreground">保存</button>
    </fieldset>
  </form>;
}

export function TimeAdjuster({ slots, initial, save, close }: {
  slots: Slot[]; initial: number | null; save: Save; close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [id, select] = useState(initial);
  const slot = slots.find(s => s.id === id);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} aria-label="调整时间" onCancel={close} onKeyDown={e=>e.stopPropagation()}
    className="m-auto max-h-[88dvh] w-[min(92vw,24rem)] overflow-auto rounded-3xl bg-surface p-5 text-foreground shadow-pop backdrop:bg-black/30">
    <div className="mb-3 flex items-center justify-between">
      <h2 className="font-semibold">{slot ? "调整时间" : "选择时间段"}</h2>
      <button type="button" aria-label="关闭" className="grid size-11 place-items-center rounded-full bg-surface-2" onClick={close}><X size={18}/></button>
    </div>
    {slot ? <AdjustSlot slot={slot} save={save} close={close}/> :
      [...slots].sort((a,b)=>a.scheduledStart-b.scheduledStart).map(s =>
        <button type="button" key={s.id} onClick={()=>select(s.id)} className="flex min-h-14 w-full items-center gap-3 border-t border-border text-left text-sm">
          <span className="shrink-0 text-xs text-muted tabular-nums">{interval(s.scheduledStart,s.durationMin)}</span>
          <span className="min-w-0 flex-1 truncate">{s.title}{s.remark && " · "+s.remark}</span><ChevronRight size={16}/>
        </button>)}
  </dialog>;
}
