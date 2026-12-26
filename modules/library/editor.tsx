import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Camera, ChevronDown, ChevronRight, Feather, Pencil, Trash2 } from "lucide-react";
import { AddToDaily } from "./add-to-daily";
import { RatingControl } from "./rating";
import { downloadBookCover } from "./books";
import { Button, cn } from "@/core/ui";
import { DeleteAction } from "@/core/ui/delete-action";
import { kinds, labels, statuses, transition, type Item, type Result } from "./model";
import { chip, field, Poster, preview, Sheet, url } from "./ui";

export type Draft = { row: Result | Item; warning?: string; quick?: boolean };
type Props = {
  draft: Draft;
  close: () => void;
  save: (body: FormData) => Promise<void>;
  remove: () => Promise<void>;
};
function Field({ name, children }: { name: string; children: ReactNode }) {
  return (
    <label className="block min-w-0 space-y-1.5">
      <span className="block text-xs font-medium text-muted">{name}</span>
      {children}
    </label>
  );
}
export function Editor({ draft, close, save, remove }: Props) {
  const old = "id" in draft.row ? draft.row : null;
  const [v, set] = useState<Result>(() => ({ poster: "", ...draft.row }));
  const [file, upload] = useState<File>();
  const [local, setLocal] = useState("");
  const [clear, setClear] = useState(false);
  const [busy, lock] = useState(false),
    [error, setError] = useState("");
  const [editing, setEditing] = useState(!old);
  const book = v.kind === "book",
    movie = v.kind === "movie";
  const unit = book ? "页数" : "集数";
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);
  const remote = book ? "" : preview(v);
  const bookPoster = book && !old && !clear && !file ? v.poster : "";
  const downloading = !!bookPoster && !failed;
  const src = local || (!clear && (old ? url(old) : remote && remote + (retry ? "&retry=" + retry : ""))) || "";
  useEffect(() => {
    if (!bookPoster) return;
    const controller = new AbortController();
    downloadBookCover(bookPoster, v.alternatePoster, controller.signal).then(
      (image) => {
        if (controller.signal.aborted) return;
        upload(image);
        setLocal(URL.createObjectURL(image));
      },
      () => {
        if (!controller.signal.aborted) setFailed(true);
      },
    );
    return () => controller.abort();
  }, [bookPoster, v.alternatePoster, retry]);
  useEffect(
    () => () => {
      if (local) URL.revokeObjectURL(local);
    },
    [local],
  );
  function patch(changes: Partial<Result>) {
    set((current) => {
      const next = { ...current, ...changes };
      if (
        changes.progress !== undefined &&
        !changes.status &&
        ((next.progress > 0 && current.status === "wish") ||
          (current.status === "done" && next.total && next.progress < next.total))
      )
        return { ...next, ...transition(next, "active") };
      return next;
    });
    setError("");
  }
  function text(key: "title" | "creator" | "publisher" | "isbn" | "cast", name: string) {
    return (
      <Field name={name}>
        <input
          className={field}
          value={v[key]}
          maxLength={key === "title" ? 240 : key === "isbn" ? 32 : 500}
          onChange={(e) => patch({ [key]: e.target.value })}
        />
      </Field>
    );
  }
  function number(key: "year" | "runtime" | "progress" | "total", name: string) {
    return (
      <Field name={name}>
        <input
          inputMode="numeric"
          className={field}
          value={v[key] || ""}
          placeholder={key === "total" ? "未知" : key === "progress" ? "0" : ""}
          maxLength={key === "year" ? 4 : 6}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const s = e.target.value;
            if (/^\d*$/.test(s)) patch({ [key]: s ? Number(s) : key === "progress" ? 0 : null });
          }}
        />
      </Field>
    );
  }
  async function submit() {
    if (busy || bookPoster) return;
    lock(true);
    setError("");
    try {
      if (!v.title.trim()) throw new Error("请填写作品名称");
      if (v.total && v.progress > v.total) throw new Error("当前进度超过了总数");
      let data = v;
      if (
        v.total &&
        v.progress === v.total &&
        v.status === "active" &&
        window.confirm("已经到达最后一" + (book ? "页" : "集") + "，标记为" + labels(v.kind).done + "吗？")
      )
        data = { ...v, ...transition(v, "done") };
      const body = new FormData();
      // 书籍只上传已下载的文件，避免服务器根据封面编号再次请求外网。
      body.set("entry", JSON.stringify({
        ...data,
        ...(book && { poster: undefined, alternatePoster: undefined, edition: undefined }),
        removeCover: clear,
      }));
      if (file) body.set("cover", file);
      await save(body);
    } catch (e) {
      setError((e as Error).message);
      lock(false);
    }
  }
  if (draft.quick && old) {
    return (
      <Sheet title="更新阅读进度" close={close} busy={busy}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          className="space-y-4 px-5 pb-6 overflow-y-auto"
        >
          <div className="flex items-center gap-4">
            <Poster kind="book" title={v.title} src={src} className="w-14 text-[10px]" />
            <div className="min-w-0">
              <h3 className="truncate font-semibold">{v.title}</h3>
              <p className="mt-1 text-sm text-muted">
                上次读到第 {old.progress} 页{v.total ? " · 共 " + v.total + " 页" : ""}
              </p>
            </div>
          </div>
          {number("progress", "当前页数")}
          <div className="flex gap-2">
            {[1, 5, 10, 20].map((n) => (
              <button
                type="button"
                className={cn(chip, "flex-1 bg-surface-2 px-1! hover:text-primary")}
                key={n}
                disabled={!!v.total && v.progress >= v.total}
                onClick={() => patch({ progress: Math.min(v.total ?? 999999, v.progress + n) })}
              >
                +{n} 页
              </button>
            ))}
          </div>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full py-3" disabled={busy}>
            保存
          </Button>
        </form>
      </Sheet>
    );
  }
  const details = (
    <div className="grid grid-cols-2 gap-3">
      {number("year", book ? "出版年份" : "发行年份")}
      {movie ? number("runtime", "时长（分钟）") : null}
      <div className="col-span-2">{text("creator", book ? "作者" : "导演")}</div>
      {book ? (
        <>
          {text("publisher", "出版社")}
          {text("isbn", "ISBN")}
        </>
      ) : (
        <div className="col-span-2">{text("cast", "主演")}</div>
      )}
      <div className="col-span-2">
        <Field name="简介">
          <textarea
            rows={4}
            maxLength={10000}
            value={v.description}
            onChange={(e) => patch({ description: e.target.value })}
            className={field}
          />
        </Field>
      </div>
    </div>
  );
  return (
    <Sheet title={old ? "作品详情" : "添加" + kinds[v.kind]} close={close} busy={busy}>
      <form
        className="min-h-0 flex flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="min-h-0 overflow-y-auto overscroll-contain thin-scroll space-y-4 px-5 pb-5 sm:px-6 sm:space-y-5">
          {draft.warning && <p className="text-sm text-muted">{draft.warning}</p>}
          <div
            className={cn(
              "relative isolate flex items-start gap-4 rounded-2xl sm:gap-5",
              !editing && "bg-gradient-to-br from-primary/[.08] via-background to-background p-3 sm:p-4",
            )}
          >
            <div className="w-[30%] max-w-28 shrink-0 space-y-1.5">
              <label className="relative block cursor-pointer">
                <Poster
                  key={src}
                  className="w-full rounded-[10px] shadow-md text-xs"
                  kind={v.kind}
                  title={v.title}
                  src={src}
                  onFailure={() => setFailed(true)}
                />
                {editing && (
                  <span className="absolute bottom-1.5 right-1.5 grid size-8 place-items-center bg-black/55 backdrop-blur-md rounded-full text-white">
                    <Camera size={16} />
                  </span>
                )}
                <input
                  type="file"
                  aria-label="选择封面"
                  className="sr-only"
                  accept="image/jpeg,image/png,image/webp,image/avif"
                  onChange={(e) => {
                    const image = e.target.files?.[0];
                    e.target.value = "";
                    if (!image) return;
                    if (image.size > 8 * 1024 * 1024) {
                      setError("请选择 8 MB 以内的图片");
                      return;
                    }
                    setFailed(false);
                    upload(image);
                    setLocal(URL.createObjectURL(image));
                    setClear(false);
                    setError("");
                  }}
                />
              </label>
              {downloading && <p role="status" className="text-center text-xs text-muted">下载封面中…</p>}
              {failed && bookPoster && (
                <p role="alert" className="text-center text-xs text-danger">封面下载失败</p>
              )}
              {failed && (remote || bookPoster) && !file && (
                <button
                  type="button"
                  className="w-full text-xs text-primary"
                  onClick={() => {
                    setFailed(false);
                    setRetry((n) => n + 1);
                  }}
                >
                  重试加载
                </button>
              )}
              {(src || bookPoster) && editing && (
                <button
                  type="button"
                  className="w-full text-xs text-muted"
                  onClick={() => {
                    upload(undefined);
                    setLocal("");
                    setClear(true);
                    setFailed(false);
                    patch({ poster: "" });
                  }}
                >
                  {failed || downloading ? "不使用封面" : "移除封面"}
                </button>
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-2 self-center">
              <p className="text-xs text-primary font-medium tracking-wide">
                {[kinds[v.kind], v.year, v.runtime && v.runtime + " 分钟"].filter(Boolean).join(" · ")}
              </p>
              {editing ? (
                text("title", "作品名称")
              ) : (
                <h3 className="font-semibold text-[19px] sm:text-[22px] leading-snug break-words">
                  {v.title}
                </h3>
              )}
              {!editing && (
                <>
                  <div className="space-y-1 text-[13px] leading-5 text-muted break-words">
                    {v.creator && (
                      <p>
                        {book ? "作者" : "导演"}　{v.creator}
                      </p>
                    )}
                    {v.cast && <p className="line-clamp-3">主演　{v.cast}</p>}
                    {v.publisher && <p>{v.publisher}</p>}
                    {v.isbn && <p>ISBN　{v.isbn}</p>}
                  </div>
                  <button
                    type="button"
                    className="flex items-center gap-1.5 py-1 text-xs font-medium text-primary hover:underline"
                    onClick={() => setEditing(true)}
                  >
                    <Pencil size={12} />
                    编辑资料
                  </button>
                </>
              )}
              {editing && !src && <p className="text-xs text-muted">点左侧上传封面，最大 8 MB</p>}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-1 rounded-2xl bg-surface-2 p-1">
            {statuses.map((s) => (
              <button
                type="button"
                className={cn(
                  chip,
                  "px-0! rounded-xl!",
                  s === v.status
                    ? "bg-surface text-primary shadow-card ring-1 ring-border/50"
                    : "text-muted",
                )}
                key={s}
                aria-pressed={s === v.status}
                onClick={() => patch(transition(v, s))}
              >
                {labels(v.kind)[s]}
              </button>
            ))}
          </div>
          {!movie && (
            <div className="grid grid-cols-2 gap-3">
              {number("progress", "当前" + unit)}
              {number("total", "总" + unit)}
            </div>
          )}
          <RatingControl rating={v.rating} onChange={(rating) => patch({ rating })} />
          {!editing && v.description && (
            <details className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between py-1 text-sm font-medium">
                作品简介
                <ChevronDown size={16} className="text-muted transition group-open:rotate-180" />
              </summary>
              <p className="text-sm text-muted leading-6 mt-2 whitespace-pre-line break-words">
                {v.description}
              </p>
            </details>
          )}
          {old && !editing && <AddToDaily key={old.id} item={old} />}
          {old && !editing && (
            <Link
              href={"/m/daily/memos?item=" + old.id}
              className="flex items-center gap-2 py-1 text-sm text-primary hover:underline"
            >
              <Feather size={16} />
              查看相关 Moments
              <ChevronRight size={16} className="ml-auto" />
            </Link>
          )}
          {editing && (
            <details open={!!old} className="pb-1">
              <summary className="flex cursor-pointer list-none items-center justify-between text-sm text-muted pb-3">
                更多资料
                <ChevronDown size={17} />
              </summary>
              {details}
            </details>
          )}
        </div>
        <div className="border-t border-border/70 px-5 pt-4 sm:px-6 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {error && (
            <p className="mb-2 text-sm text-danger" role="alert">
              {error}
            </p>
          )}
          <div className="flex items-center gap-2">
            {old && (
              <DeleteAction
                aria-label="删除作品"
                disabled={busy}
                className="grid size-11 place-items-center rounded-xl text-muted transition hover:bg-danger/10 hover:text-danger"
                heading="删除作品？"
                subject={`《${old.title}》`}
                description="封面、进度和评分会一并删除。Daily 任务和 Moments 中的原文会保留，作品链接将失效。"
                onDelete={remove}
              >
                <Trash2 size={17} />
              </DeleteAction>
            )}
            <Button
              disabled={busy}
              variant="soft"
              className="min-h-11 px-5"
              onClick={close}
            >
              取消
            </Button>
            <Button
              type="submit"
              disabled={busy || !!bookPoster}
              className="min-h-11 flex-1"
            >
              {busy ? "处理中…" : downloading ? "正在下载封面…" : old ? "保存" : "加入收藏"}
            </Button>
          </div>
        </div>
      </form>
    </Sheet>
  );
}
