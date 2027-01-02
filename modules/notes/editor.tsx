"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { formatMinutes } from "../daily/date";
import { MemoMarkdown } from "../daily/client/memo-markdown";
import { editableNote, noteLength } from "./inline-images";
import { ArrowLeft, FolderOpen, Pencil } from "lucide-react";
import { MemoEditor } from "../daily/client/memo-editor";
import { FolderPicker, notesApi } from "./controls";
import type { readNote } from "./data";

const action = "inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-primary transition hover:bg-primary/10 active:scale-95";

type NoteDetail = NonNullable<ReturnType<typeof readNote>>;
type EditorProps = {
  note?: NoteDetail;
  folderPath: string;
};
type PanelProps = EditorProps & { initialEditing: boolean; children: ReactNode };

export function NotePanel(props: PanelProps) {
  const { bfcacheId } = useRouter();
  return <NoteSession key={bfcacheId} {...props}/>;
}

function NoteSession({ note, folderPath, initialEditing, children }: PanelProps) {
  const router = useRouter();
  const [editing, setEditing] = useState(initialEditing);
  const [saved, setSaved] = useState<{ note: NoteDetail; path: string }>();
  // 先用保存接口返回的正文，后台刷新追上这个版本后再使用服务端页面数据。
  const local = saved && (!note || saved.note.updatedAt > note.updatedAt) ? saved : undefined;
  const current = local?.note ?? note;
  const path = local?.path ?? folderPath;

  if (editing || !current) return <NoteForm note={current} folderPath={path}
    cancel={() => {
      if (!current) router.replace("/m/notes");
      else {
        setEditing(false);
        if (initialEditing) router.replace("/m/notes/" + current.id);
      }
    }}
    saved={(updated, path) => {
      setSaved({ note: updated, path });
      setEditing(false);
      if (initialEditing) router.replace("/m/notes/" + updated.id);
      router.refresh();
    }}/>;

  return (
    <article className="min-w-0 rounded-3xl border border-border/70 bg-surface px-5 py-6 shadow-card sm:p-9 xl:p-12">
      <div className="mx-auto max-w-[42rem]">
        <Link className={action + " -ml-3 mb-3 lg:hidden"} href="/m/notes"><ArrowLeft size={16}/>目录</Link>
        <div className="text-sm leading-relaxed text-primary wrap-anywhere">{path}</div>
        <h1 className="mt-3 text-2xl leading-snug font-semibold tracking-tight wrap-anywhere sm:text-3xl">{current.title}</h1>
        <div className="mt-4 mb-7 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-5">
          <span className="text-xs text-muted">{current.date} · {formatMinutes(current.minute)} · {noteLength(current.content)} 字</span>
          <div className="flex gap-1">
            <button type="button" onClick={() => setEditing(true)} className={action + " bg-primary/8"}><Pencil size={14}/>编辑</button>
          </div>
        </div>
        <MemoMarkdown content={current.content} mentions={current.mentions}
          notePhotos={current.images.map(saved => ({ key: saved.id, saved }))} className="text-base leading-[1.95]"/>

        {current.folderId === note?.folderId && children}
      </div>
    </article>
  );
}

function NoteForm({ note, folderPath, cancel, saved }: EditorProps & {
  cancel: () => void;
  saved: (note: NoteDetail, path: string) => void;
}) {
  const [content, setContent] = useState(() => editableNote(note?.content ?? "", note?.images.length ?? 0));
  const [mentions, setMentions] = useState(note?.mentions ?? []);
  const [folder, setFolder] = useState({ id: note?.folderId ?? null, path: folderPath });
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState("");
  return <section className="min-w-0 rounded-3xl border border-border/70 bg-surface p-5 shadow-card sm:p-9 xl:p-12">
    <h1 className="mb-4 text-xl font-semibold">{note ? "编辑笔记" : "新建笔记"}</h1>
    <MemoEditor noteFolder={folder.id}
      folderControl={<button type="button" onClick={() => setPicking(true)}
        className="mb-2 flex items-center gap-2 rounded-xl bg-primary/8 px-3 py-3 text-left text-sm text-primary wrap-anywhere">
        <FolderOpen size={16} className="shrink-0"/>{folder.path || "选择或新建目录"}
      </button>}
      initialTitle={note?.title} content={content} mentions={mentions}
      onContentChange={(text, links) => { setContent(text); setMentions(links); }}
      images={note?.images} rows={12} placeholder="开始写笔记…" submitLabel="保存笔记"
      onCancel={cancel}
      onSubmit={async ({title, content, imageIds, mentions}) => {
        setError("");
        try {
          const updated = await notesApi<NoteDetail>({title, content, imageIds, mentions, action:"saveNote", id:note?.id, folderId:folder.id});
          saved(updated, folder.path);
        } catch (e) { setError(e instanceof Error ? e.message : "保存失败，请重试"); }
      }}/>
    {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
    {picking && <FolderPicker current={folder.id} close={() => setPicking(false)}
      choose={async (id,path) => setFolder({id,path})}/>}
  </section>;
}
