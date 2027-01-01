import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, BookOpen, Pencil } from "lucide-react";
import type { ModulePageContext } from "@/core/module-types";
import { NoteEditor } from "./editor";
import { formatMinutes } from "../daily/date";
import { MemoMarkdown } from "../daily/client/memo-markdown";
import { MemoGallery } from "../daily/client/memo-gallery";
import { directories, noteIndex, readNote } from "./data";
import { pathName } from "./model";
import { Tree } from "./tree";

const action = "inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-primary transition hover:bg-primary/10 active:scale-95";

export function Page({ user, slug }: ModulePageContext) {
  if (slug.length > 2 || (slug.length === 2 && slug[1] !== "edit")) notFound();
  const folders = directories(user.id);
  const notes = noteIndex(user.id);
  const note = notes.find(n => String(n.id) === slug[0]);
  const memo = note && readNote(user.id, note.id);
  const folderPath = pathName(folders, note?.folderId ?? null);
  const editing = slug[0] === "new" || (!!memo && slug[1] === "edit");
  const siblings = notes.filter(n => n.folderId === note?.folderId);
  const position = siblings.findIndex(n => n.id === note?.id);
  const source = "/m/notes/" + note?.id;
  const recent = [...notes].sort((a,b) => b.updatedAt - a.updatedAt).slice(0,5);
  return (
    <div className="notes-workspace mx-auto grid max-w-7xl items-start gap-5 lg:grid-cols-[minmax(18rem,32%)_minmax(0,1fr)]">
      <aside className={`min-w-0 lg:sticky lg:top-6 lg:block ${memo || editing ? "hidden" : ""}`}>
        <Tree folders={folders} notes={notes} active={note} uid={user.id}/>
      </aside>
      {editing ? (
        <NoteEditor key={memo?.id ?? "new"} note={memo} folderPath={folderPath}/>
      ) : memo && note ? (
        <article className="min-w-0 rounded-3xl border border-border/70 bg-surface px-5 py-6 shadow-card sm:p-9 xl:p-12">
          <div className="mx-auto max-w-[42rem]">
            <Link className={action + " -ml-3 mb-3 lg:hidden"} href="/m/notes"><ArrowLeft size={16}/>目录</Link>
            <div className="text-sm leading-relaxed text-primary wrap-anywhere">{folderPath}</div>
            <h1 className="mt-3 text-2xl leading-snug font-semibold tracking-tight wrap-anywhere sm:text-3xl">{memo.title}</h1>
            <div className="mt-4 mb-7 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-5">
              <span className="text-xs text-muted">{memo.date} · {formatMinutes(memo.minute)} · {Array.from(memo.content.replace(/\s/g,"")).length} 字</span>
              <div className="flex gap-1">
                <Link href={source + "/edit"} className={action + " bg-primary/8"}><Pencil size={14}/>编辑</Link>
              </div>
            </div>
            <MemoMarkdown content={memo.content} mentions={memo.mentions} className="text-base leading-[1.95]"/>
            <MemoGallery images={memo.images}/>
            {siblings.length > 1 && <nav className="mt-10 grid grid-cols-2 gap-4 border-t border-border pt-5">
              {[-1,1].map(step => {
                const next = siblings[position + step];
                return next ? <Link href={`/m/notes/${next.id}`} key={step}
                  className={`min-w-0 text-sm hover:text-primary ${step > 0 ? "col-start-2 text-right" : ""}`}>
                  <span className="mb-1 block text-xs text-muted">{step < 0 ? "← 上一篇" : "下一篇 →"}</span>
                  <span className="line-clamp-2 wrap-anywhere">{next.title}</span>
                </Link> : null;
              })}
            </nav>}
          </div>
        </article>
      ) : (
        <section className={`min-w-0 rounded-3xl border border-border/70 bg-surface p-6 shadow-card sm:p-9 ${!slug.length && !notes.length ? "hidden lg:block" : ""}`}>
          <div className="notes-heading mb-6 flex items-center gap-3">
            <span className="rounded-2xl bg-primary/10 p-3 text-primary"><BookOpen size={24}/></span>
            <h2 className="text-xl font-semibold">{slug.length ? "这篇笔记已移出或不存在" : notes.length ? "最近更新" : "写下第一篇笔记"}</h2>
          </div>
          {recent.map(n => <Link key={n.id} href={`/m/notes/${n.id}`} className="group flex items-center justify-between gap-4 border-t border-border py-4">
            <div className="min-w-0">
              <h3 className="font-medium wrap-anywhere group-hover:text-primary">{n.title}</h3>
              <p className="mt-1.5 truncate text-xs text-muted">{pathName(folders,n.folderId)}</p>
            </div>
            <ArrowRight size={16} className="shrink-0 text-muted transition group-hover:translate-x-1 group-hover:text-primary"/>
          </Link>)}
          {!notes.length && <p className="mb-5 text-sm leading-7 text-muted">点击「新建笔记」，选择或创建目录，按章节整理学习内容。</p>}

        </section>
      )}
    </div>
  );
}
