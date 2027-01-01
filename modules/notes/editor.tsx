"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FolderOpen } from "lucide-react";
import { MemoEditor } from "../daily/client/memo-editor";
import { FolderPicker, notesApi } from "./controls";
import type { readNote } from "./data";

type EditorProps = {
  note?: ReturnType<typeof readNote>;
  folderPath: string;
};

export function NoteEditor(props: EditorProps) {
  // 每次从目录进入都开启独立草稿，创建目录触发的 refresh 仍保留输入。
  const { bfcacheId } = useRouter();
  return <NoteForm key={bfcacheId} {...props}/>;
}

function NoteForm({ note, folderPath }: EditorProps) {
  const router = useRouter();
  const [content, setContent] = useState(note?.content ?? "");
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
      onCancel={() => router.replace(note ? "/m/notes/"+note.id : "/m/notes")}
      onSubmit={async ({title, content, imageIds, mentions}) => {
        setError("");
        try {
          const saved = await notesApi<{id:number}>({title, content, imageIds, mentions, action:"saveNote", id:note?.id, folderId:folder.id});
          router.replace("/m/notes/"+saved.id);
          router.refresh();
        } catch (e) { setError(e instanceof Error ? e.message : "保存失败，请重试"); }
      }}/>
    {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
    {picking && <FolderPicker current={folder.id} close={() => setPicking(false)}
      choose={async (id,path) => setFolder({id,path})}/>}
  </section>;
}
