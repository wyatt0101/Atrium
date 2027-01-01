"use client";

import { DndContext, MouseSensor, TouchSensor, closestCenter, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { BookOpen, ChevronRight, Ellipsis, FileText, FolderClosed, FolderOpen, FolderPlus, GripVertical, MoveRight, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/core/ui";
import { DeleteAction } from "@/core/ui/delete-action";
import { FolderForm, FolderPicker, Panel, btn, notesApi } from "./controls";
import { pathName, trail, type Folder, type Note } from "./model";

type Item = Folder | Note;
type Props = { folders: Folder[]; notes: Note[]; active?: Note; uid: number };
type Mode = "menu" | "create" | "rename" | "move";
const label = (item: Item) => "name" in item ? item.name : item.title;
const key = (item: Item) => ("name" in item ? "folder-" : "note-") + item.id;

function Row({ item, active, menu, children }: { item: Item; active: boolean; menu: () => void; children: ReactNode }) {
  const id = key(item);
  const { setNodeRef: draggable, transform: delta, isDragging, attributes, listeners } = useDraggable({ id, data: { item } });
  const { setNodeRef: droppable, isOver } = useDroppable({ id, data: { item } });
  return <div ref={droppable} className={cn("rounded-xl", isOver && !isDragging && "ring-2 ring-primary/50")}>
    <div ref={draggable} style={delta ? { transform: `translateY(${delta.y}px)` } : undefined}
      className={cn("group relative flex items-center rounded-xl text-sm transition-colors hover:bg-surface-2",
        "parentId" in item && item.parentId === null && "bg-primary/6 hover:bg-primary/10",
        active && "bg-primary/10 text-primary", isDragging && "z-20 bg-surface shadow-pop")}>
      <button {...attributes} {...listeners} aria-label={`排序 ${label(item)}`} title="长按拖动同级排序"
        className="grid min-h-10 w-5 shrink-0 touch-none cursor-grab place-items-center text-muted/40 transition-opacity hover:text-primary pointer-fine:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100">
        <GripVertical size={14}/>
      </button>
      {children}
      <button className="grid size-9 shrink-0 place-items-center rounded-xl text-muted hover:text-primary"
        aria-label={`管理 ${label(item)}`} onClick={menu}><Ellipsis size={17}/></button>
    </div>
  </div>;
}

export function Directory(props: Omit<Props, "active">) {
  const path = usePathname();
  const id = path.split("/")[3];
  const active = props.notes.find(note => String(note.id) === id);
  return (
    <aside className={cn("min-w-0 lg:sticky lg:top-6 lg:block", path !== "/m/notes" && "hidden")}>
      <Tree {...props} active={active}/>
    </aside>
  );
}

function Tree({ folders, notes, active, uid }: Props) {
  const router = useRouter();
  const storage = "notes:closed:" + uid;
  const [closed, setClosed] = useState<number[]>([]);
  const [modal, setModal] = useState<{ mode: Mode; item?: Item }>();
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ q: string; ids: number[] }>();
  const [searchError, setSearchError] = useState("");
  const q = query.trim();
  const item = modal?.item;
  const folder = item && "name" in item ? item : undefined;
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }));

  useEffect(() => {
    const path = trail(folders, active?.folderId ?? null);
    try {
      const saved: number[] = JSON.parse(localStorage.getItem(storage) ?? "[]");
      const ids = saved.filter(id => !path.some(f => f.id === id));
      const frame = requestAnimationFrame(() => setClosed(ids));
      return () => cancelAnimationFrame(frame);
    } catch { /* 禁用本地存储时，仍可浏览目录 */ }
  }, [storage, active, folders]);

  useEffect(() => {
    if (!q) return;
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/m/notes?q=" + encodeURIComponent(q), { signal: abort.signal });
        if (!res.ok) throw new Error();
        const ids: number[] = await res.json();
        if (!abort.signal.aborted) setResults({ q, ids });
      } catch {
        if (!abort.signal.aborted) setSearchError("搜索失败，请重试");
      }
    }, 200);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [q, notes]);

  function remember(ids: number[]) {
    setClosed(ids);
    try { localStorage.setItem(storage, JSON.stringify(ids)); } catch {}
  }
  function close() { setModal(undefined); }
  async function apply(body: object, exit = false) {
    await notesApi(body);
    close();
    if (exit) router.replace("/m/notes");
    router.refresh();
  }
  const foldersByParent = new Map<number | null, Folder[]>();
  const notesByParent = new Map<number, Note[]>();
  for (const f of folders) {
    if (!foldersByParent.has(f.parentId)) foldersByParent.set(f.parentId, []);
    foldersByParent.get(f.parentId)!.push(f);
  }
  for (const n of notes) {
    if (!notesByParent.has(n.folderId)) notesByParent.set(n.folderId, []);
    notesByParent.get(n.folderId)!.push(n);
  }
  const counts = new Map<number, number>();
  for (const [id, rows] of notesByParent) {
    for (const f of trail(folders, id)) counts.set(f.id, (counts.get(f.id) ?? 0) + rows.length);
  }
  const children = (parent: number | null) => foldersByParent.get(parent) ?? [];
  const pages = (parent: number | null) => parent ? notesByParent.get(parent) ?? [] : [];

  function sort({ active, over }: DragEndEvent) {
    const a: Item | undefined = active.data.current?.item;
    const b: Item | undefined = over?.data.current?.item;
    if (!a || !b || key(a) === key(b)) return;
    const isFolder = "name" in a;
    const parentId = isFolder ? a.parentId : a.folderId;
    const siblings = isFolder ? children(parentId) : pages(parentId);
    const to = siblings.findIndex(s => key(s) === key(b));
    if (to < 0) {
      setError("拖动用于同级排序。跨目录请在「…」中选择移动。");
      return;
    }
    const order = siblings.map(s => s.id);
    order.splice(order.indexOf(a.id), 1);
    order.splice(to, 0, a.id);
    setError("");
    void apply({ action: "sort", kind: isFolder ? "folder" : "note", parentId, order }).catch(e => setError(e.message));
  }

  function branch(parent: number | null, depth = 0): ReactNode {
    const dirs = children(parent);
    const entries = pages(parent);
    const root = depth === 0;
    return <ul className={cn(
      root ? "space-y-3" : "mt-1 space-y-0.5",
      !root && depth < 6 && "ml-3 border-l border-border/80 pl-1",
    )}>
      {dirs.map(f => {
        const open = !closed.includes(f.id);
        const Icon = root ? BookOpen : open ? FolderOpen : FolderClosed;
        return <li key={f.id}>
          <Row item={f} active={false} menu={() => setModal({ mode: "menu", item: f })}>
            <button aria-expanded={open} title={f.name} className={cn(
              "flex min-w-0 flex-1 items-center gap-1.5 text-left",
              root ? "folder-title py-3 text-base leading-snug font-semibold" :
              depth === 1 ? "py-2.5 text-sm font-medium" : "py-2 text-[13px] font-medium text-foreground/80",
            )}
              onClick={() => remember(open ? [...closed, f.id] : closed.filter(id => id !== f.id))}>
              <ChevronRight size={13} className={cn("shrink-0 text-muted transition-transform", root && "order-last", open && "rotate-90")}/>
              <Icon size={root ? 19 : depth === 1 ? 16 : 14} className={cn("shrink-0", root ? "mr-1 text-primary" : depth === 1 ? "text-primary/75" : "text-muted")}/>
              <span className="flex-1 wrap-anywhere">{f.name}</span>
              <span className={cn("text-[11px] font-normal tabular-nums", root ? "rounded-md bg-surface px-1.5 py-0.5 text-primary" : "text-muted")}>
                {counts.get(f.id) ?? 0}
              </span>
            </button>
          </Row>
          {open && branch(f.id, depth + 1)}
        </li>;
      })}
      {entries.map(n => <li key={key(n)}>
        <Row item={n} active={active?.id === n.id} menu={() => setModal({ mode: "menu", item: n })}>
          <Link href={`/m/notes/${n.id}`} aria-current={active?.id === n.id ? "page" : undefined}
            className="flex min-w-0 flex-1 items-start gap-2 py-2.5 pl-1 text-[13px] leading-5 text-foreground/75 wrap-anywhere hover:text-primary aria-[current=page]:font-medium aria-[current=page]:text-primary">
            <FileText size={14} className="mt-0.5 shrink-0 opacity-60"/>{n.title}
          </Link>
        </Row>
      </li>)}
      {parent && !dirs.length && !entries.length ? <li className="py-2 pl-6 text-xs text-muted">空目录</li> : null}
    </ul>;
  }

  const matches = new Set(results?.ids);
  const found = q ? notes.filter(n => matches.has(n.id)) : [];
  const menuClass = btn + " w-full justify-start py-3";
  return (
    <section className="notes-tree rounded-3xl border border-border/70 bg-surface p-4 shadow-card">
      <div className="directory-heading flex items-center justify-between">
        <Link href="/m/notes" className="module-title text-xl font-semibold tracking-tight">Notes</Link>
        <button className={btn} onClick={() => setModal({ mode: "create" })}>
          <FolderPlus size={16}/>新建目录
        </button>
      </div>
      <Link href="/m/notes/new" className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition hover:brightness-105 active:scale-[0.98]">
        <Plus size={18} aria-hidden="true"/>新建笔记
      </Link>
      <div className="relative mt-3">
        <Search size={16} className="absolute top-3.5 left-3 text-muted"/>
        <input placeholder="搜索标题或正文" value={query} onChange={e => {setQuery(e.target.value); setSearchError("");}}
          className="h-11 w-full rounded-xl bg-surface-2 px-9 text-base outline-none focus:ring-2 focus:ring-primary/20 lg:text-sm"/>
        {query && <button className="absolute top-3 right-3" aria-label="清除搜索" onClick={() => setQuery("")}><X size={18}/></button>}
      </div>
      {error && <p role="alert" className="my-2 text-xs text-danger">{error}</p>}
      <div className="mt-5 mb-2 flex justify-between px-1 text-xs text-muted">
        <span>{q ? "搜索结果" : "我的目录"}</span><span>{notes.length} 篇笔记</span>
      </div>
      <div className="thin-scroll lg:max-h-[calc(100dvh-14rem)] lg:overflow-y-auto">
        {q ? searchError || (q !== results?.q ? "正在搜索…" : !found.length ? "没有找到笔记" :
          found.map(n => <Link key={n.id} href={`/m/notes/${n.id}`} className="block rounded-xl px-2 py-3 text-sm hover:bg-surface-2">
            <p className="wrap-anywhere">{n.title}</p>
            <p className="mt-1 truncate text-xs text-muted">{pathName(folders,n.folderId)}</p>
          </Link>)) :
          <DndContext id="notes-tree" sensors={sensors} collisionDetection={closestCenter} onDragEnd={sort}>{branch(null)}</DndContext>}
        {!notes.length && !q && <p className="rounded-xl bg-background p-4 text-sm leading-6 text-muted">新建笔记时可以直接创建目录。</p>}
      </div>

      {modal?.mode === "menu" && item && <Panel title="管理" close={close}>
        <p className="mb-3 border-b border-border pb-4 text-sm font-medium wrap-anywhere">{label(item)}</p>
        {folder && <>
          <button className={menuClass} onClick={() => setModal({ mode: "create", item })}><FolderPlus size={16}/>新建子目录</button>
          <button className={menuClass} onClick={() => setModal({ mode: "rename", item })}><Pencil size={16}/>重命名</button>
        </>}
        <button className={menuClass} onClick={() => setModal({ mode: "move", item })}><MoveRight size={16}/>移动到…</button>
        <DeleteAction className={menuClass + " text-danger"} heading={folder ? "删除目录？" : "删除这篇笔记？"}
          confirmLabel="确认删除"
          subject={label(item)} description={folder ? "仅能删除空目录。" : "正文和图片将一起移除，无法在应用内恢复。"}
          onDelete={() => folder ? apply({ action: "remove", id: folder.id },
            trail(folders, active?.folderId ?? null).some(f => f.id === folder.id))
            : apply({ action: "deleteNote", id: item.id }, active?.id === item.id)}>
          <Trash2 size={16}/>{folder ? "删除目录" : "删除笔记"}
        </DeleteAction>
      </Panel>}
      {(modal?.mode === "create" || modal?.mode === "rename") &&
        <Panel title={modal.mode === "rename" ? "重命名" : folder ? "新建子目录" : "新建目录"} close={close}>
          {folder && <p className="mb-3 text-xs text-muted wrap-anywhere">{pathName(folders, folder.id)}</p>}
          <FolderForm initial={modal.mode === "rename" ? folder?.name : ""} save={async name => {
            await apply(modal.mode === "rename" ? { action: "rename", id: folder?.id, name } :
              { action: "create", parentId: folder?.id ?? null, name });
            setQuery("");
            if (folder) remember(closed.filter(id => id !== folder.id));
          }}/>
        </Panel>}
      {modal?.mode === "move" && item && <FolderPicker current={"name" in item ? item.parentId : item.folderId}
        moving={folder?.id} close={close} choose={async parentId => {
          await apply({ action: "move", kind: folder ? "folder" : "note", id: item.id, parentId });
          remember(closed.filter(id => !trail(folders, parentId).some(f => f.id === id)));
        }}/>}
    </section>
  );
}
