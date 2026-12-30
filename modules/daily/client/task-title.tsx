import { WorkMention } from "./work-mention";
import { useRef, useState, type ReactNode } from "react";
import type { Mention } from "@/core/data/mentions";
import { useMentionInput } from "./mentions";

export type LinkedTitle = { remark?: string | null; quickId?: number | null; occurrence?: number | null; title: string; mentions?: Mention[] };
export type AddTask = (title: string, mentions: Mention[]) => Promise<unknown>;

export function useTaskTitle(busy: boolean, initial?: LinkedTitle) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [mentions, setMentions] = useState<Mention[]>(initial?.mentions ?? []);
  function change(value: string, links: Mention[]) {
    setTitle(value);
    setMentions(links);
  }
  const picker = useMentionInput(inputRef, title, mentions, change, busy, true);
  function reset(task?: LinkedTitle) {
    picker.close();
    change(task?.title ?? "", task?.mentions ?? []);
  }
  const offset = title.length - title.trimStart().length;
  return {
    inputRef, title, reset, picker,
    input: {
      ref: inputRef, value: title, readOnly: busy,
      onChange: ({ currentTarget: el }: React.ChangeEvent<HTMLInputElement>) =>
        picker.update(el.value, el.selectionStart ?? el.value.length),
    },
    links: offset ? mentions.map((m) => ({ ...m, start: m.start - offset })) : mentions,
  };
}

export function TaskTitle({ task, hideOccurrence }: { task: LinkedTitle; hideOccurrence?: boolean }) {
  return <>
    {!hideOccurrence && task.occurrence != null && <span className="mr-1.5 shrink-0 whitespace-nowrap text-[0.86em] font-medium tabular-nums opacity-75">第 {task.occurrence} 次</span>}
    <LinkedText text={task.title} mentions={task.mentions} />
    {task.remark && <span className="opacity-80"> · {task.remark}</span>}
  </>;
}

export function LinkedText({ text, mentions }: { text: string; mentions?: Mention[] }) {
  if (!mentions?.length) return text;
  const parts: ReactNode[] = [];
  let pos = 0;
  for (const m of mentions) {
    if (m.start > pos) parts.push(<span key={"t" + pos}>{text.slice(pos, m.start)}</span>);
    parts.push(<WorkMention key={m.start} mention={m} />);
    pos = m.start + m.title.length + 1;
  }
  return (
    <span className="contents [.truncate_&]:flex [.truncate_&]:items-center [.truncate_&]:gap-0.5 [.truncate_&>span]:truncate">
      {parts}
      {pos < text.length && <span>{text.slice(pos)}</span>}
    </span>
  );
}
