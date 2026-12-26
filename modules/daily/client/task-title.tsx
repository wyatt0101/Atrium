import { WorkMention } from "./work-mention";
import { useRef, useState, type ReactNode } from "react";
import type { Mention } from "@/core/data/mentions";
import { useMentionInput } from "./mentions";

export type LinkedTitle = { title: string; mentions?: Mention[] };
export type AddTask = (title: string, mentions: Mention[]) => Promise<unknown>;

export function useTaskTitle(busy: boolean) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [mentions, setMentions] = useState<Mention[]>([]);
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

export function TaskTitle({ task }: { task: LinkedTitle }) {
  return <LinkedText text={task.title} mentions={task.mentions} />;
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
