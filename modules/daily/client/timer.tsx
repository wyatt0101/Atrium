"use client";

import { Play, Square, Timer as TimerIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/core/ui";
import type { ActiveTimer } from "../data";
import { formatClock, POMODORO_MINUTES } from "../date";
import { callApi } from "./api";

const POMODORO_MS = POMODORO_MINUTES * 60 * 1000;

/** 当前计时卡片：秒表显示已用时间，番茄钟显示剩余时间，到点弹通知 */
export function TimerPanel({ timer }: { timer: ActiveTimer | null }) {
  if (!timer) {
    return (
      <p className="text-sm text-muted">
        没有正在计时的任务。点任务右边的 <Play className="inline size-3.5" /> 开始计时，或点 <TimerIcon className="inline size-3.5" /> 开始 {POMODORO_MINUTES} 分钟番茄钟。
      </p>
    );
  }
  // key 保证换了计时后状态重新开始
  return <RunningTimer key={timer.id} timer={timer} />;
}

function RunningTimer({ timer }: { timer: ActiveTimer }) {
  const router = useRouter();
  const [now, setNow] = useState(timer.startedAt);
  const notified = useRef(false);
  const isPomodoro = timer.mode === "pomodoro";

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);

  const elapsed = now - timer.startedAt;
  const remaining = POMODORO_MS - elapsed;

  useEffect(() => {
    if (!isPomodoro || remaining > 0 || notified.current) return;
    notified.current = true;
    if ("Notification" in window && Notification.permission === "granted") {
      new Notification("番茄钟结束 🍅", { body: `「${timer.taskTitle}」专注了 ${POMODORO_MINUTES} 分钟，休息一下吧` });
    } else {
      alert(`番茄钟结束：「${timer.taskTitle}」`);
    }
    router.refresh(); // 服务端会自动把到点的番茄钟记为结束
  }, [isPomodoro, remaining, router, timer.taskTitle]);

  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="text-xs text-muted">{isPomodoro ? "番茄钟 · 剩余" : "计时中"}</p>
        <p className="font-mono text-3xl font-semibold tabular-nums text-primary">
          {formatClock(isPomodoro ? remaining : elapsed)}
        </p>
        <p className="mt-1 truncate text-sm">{timer.taskTitle}</p>
      </div>
      <Button variant="ghost" onClick={() => callApi("/timer/stop", "POST").then(() => router.refresh(), () => {})}>
        <Square className="size-4" />
        停止
      </Button>
    </div>
  );
}
