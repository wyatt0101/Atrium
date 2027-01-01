import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import { cache, type ReactNode } from "react";
import type { User, ModulePageContext } from "@/core/module-types";
import { NotePanel } from "./editor";
import { directories, noteIndex, readNote } from "./data";
import { pathName } from "./model";
import { Directory } from "./tree";

const indexFor = cache((uid: number) => ({ folders: directories(uid), notes: noteIndex(uid) }));

export function Layout({ user, children }: { user: User; children: ReactNode }) {
  const { folders, notes } = indexFor(user.id);
  return (
    <div className="notes-workspace mx-auto grid max-w-7xl items-start gap-5 lg:grid-cols-[minmax(18rem,32%)_minmax(0,1fr)]">
      <Directory folders={folders} notes={notes} uid={user.id}/>
      {children}
    </div>
  );
}

export function Page({ user, slug }: ModulePageContext) {
  if (slug.length > 2 || (slug.length === 2 && slug[1] !== "edit")) notFound();
  const { folders, notes } = indexFor(user.id);
  const note = notes.find(n => String(n.id) === slug[0]);
  const memo = note && readNote(user.id, note.id);
  const folderPath = pathName(folders, note?.folderId ?? null);
  const editing = slug[0] === "new" || (!!memo && slug[1] === "edit");
  const siblings = notes.filter(n => n.folderId === note?.folderId);
  const position = siblings.findIndex(n => n.id === note?.id);
  const recent = [...notes].sort((a,b) => b.updatedAt - a.updatedAt).slice(0,5);
  return editing || memo ? (
    <NotePanel key={memo?.id ?? "new"} note={memo} folderPath={folderPath} initialEditing={editing}>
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
    </NotePanel>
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
  );
}
