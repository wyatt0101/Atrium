"use client";

import { useRouter } from "next/navigation";
import { callApi } from "./api";
import { QuickAdd } from "./quick-add";

/** 添加任务（点 “+” 展开输入框）。plannedDate 为 null 表示放进任务池 */
/** 当天页面的「添加任务」：输入卡在按钮下方弹出，不挤压旁边的按钮 */
export function AddTaskForm({ plannedDate, placeholder, hotkey }: { plannedDate: string | null; placeholder: string; hotkey?: string }) {
  const router = useRouter();
  return (
    <QuickAdd
      placeholder={placeholder}
      hotkey={hotkey}
      popover
      closeOnAdd
      onAdd={async (title, mentions) => {
        await callApi("/tasks", "POST", { title, mentions, plannedDate });
        router.refresh();
      }}
    />
  );
}
