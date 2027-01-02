"use client";

import { useEffect, useRef, useState, useId, type ReactNode } from "react";
import Image from "next/image";
import { Camera, ImagePlus, GripVertical, X, Check, RotateCw, ImageIcon } from "lucide-react";
import {
  DndContext,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { cn } from "@/core/ui";
import { CHUNK_BYTES, MAX_IMAGES, MAX_IMAGE_BYTES, imageURL, type MemoImage } from "../image-model";

export type Photo = { key: string; file?: File; saved?: MemoImage; progress?: number; error?: string };
export function localPhoto(file: File): Photo {
  return { key: crypto.randomUUID(), file };
}
const endpoint = "/api/m/daily/memo-images";
export async function upload(
  file: File,
  progress: (pct: number) => void,
  signal: AbortSignal,
): Promise<MemoImage> {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: file.name, bytes: file.size }),
    signal,
  });
  const init = await response.json().catch(() => null);
  if (!response.ok || !init?.id) throw new Error(init?.error ?? "无法创建上传，请重试");
  for (let start = 0; start < file.size; start += CHUNK_BYTES) {
    signal.throwIfAborted();
    const chunk = file.slice(start, start + CHUNK_BYTES);
    // 小于一个分块的照片也显示实际上传进度。
    const image = await new Promise<MemoImage | undefined>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const abort = () => xhr.abort();
      xhr.open("PUT", endpoint + "/" + init.id + "?offset=" + start);
      xhr.responseType = "json";
      xhr.timeout = 120000;
      xhr.setRequestHeader("Content-Type", "application/octet-stream");
      xhr.upload.onprogress = (e) => progress(Math.floor((100 * (start + e.loaded)) / file.size));
      xhr.onabort = xhr.onerror = xhr.ontimeout = () => reject(new Error("上传中断，请重试"));
      xhr.onload = () => {
        if (xhr.status !== 200 || !xhr.response) reject(new Error(xhr.response?.error ?? "上传失败，请重试"));
        else resolve(xhr.response.image);
      };
      xhr.onloadend = () => signal.removeEventListener("abort", abort);
      signal.addEventListener("abort", abort, { once: true });
      xhr.send(chunk);
    });
    if (image) return image;
  }
  throw new Error("图片未完整上传");
}

export function checkFiles(files: File[], count: number) {
  if (count + files.length > MAX_IMAGES) return "每条 Moment 最多 9 张图片";
  if (files.some((f) => !f.size || f.size > MAX_IMAGE_BYTES)) return "每张图片须在 50 MB 以内";
  if (files.some((f) => !/[.](jpe?g|png|webp|avif|heic|heif)$/i.test(f.name)))
    return "请选择 JPEG、PNG、WebP、AVIF 或 HEIC 图片";
}

export function PickPhotos({
  add,
  disabled,
  short = false,
}: {
  add: (files: File[]) => void;
  disabled?: boolean;
  short?: boolean;
}) {
  function picker(camera: boolean, child: ReactNode) {
    return (
      <label
        className={cn(
          "relative grid size-10 shrink-0 cursor-pointer place-items-center rounded-xl text-muted transition hover:bg-primary/10 hover:text-primary active:scale-95 focus-within:ring-2 focus-within:ring-primary",
          camera && "sm:pointer-fine:hidden",
          disabled && "pointer-events-none opacity-40",
        )}
      >
        {child}
        <input
          type="file"
          aria-label={camera ? "拍照" : "添加图片"}
          disabled={disabled}
          multiple={!camera}
          capture={camera ? "environment" : undefined}
          accept={
            camera ? "image/*" : "image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif,.heic,.heif"
          }
          className="sr-only"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            if (files.length) add(files);
          }}
        />
      </label>
    );
  }
  return (
    <div className="flex items-center">
      {picker(false, <ImagePlus size={19} />)}
      {!short && picker(true, <Camera size={19} />)}
    </div>
  );
}

// 每次只解码一张，关闭编辑器或移除照片时释放 Worker 和位图。
let previews = Promise.resolve();
function HeicPreview({ file }: { file: File }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    previews = previews
      .then(
        () =>
          new Promise<void>((resolve) => {
            if (controller.signal.aborted) return resolve();
            const worker = new Worker(new URL("./heic.worker.ts", import.meta.url));
            const finish = () => {
              worker.terminate();
              resolve();
            };
            controller.signal.addEventListener("abort", finish, { once: true });
            worker.onerror = () => {
              setFailed(true);
              finish();
            };
            worker.onmessage = async (event: MessageEvent<Blob | null>) => {
              try {
                if (!event.data) throw new Error();
                const bitmap = await createImageBitmap(event.data);
                const el = canvas.current;
                if (el) {
                  el.width = bitmap.width;
                  el.height = bitmap.height;
                  el.getContext("2d")?.drawImage(bitmap, 0, 0);
                }
                bitmap.close();
              } catch {
                setFailed(true);
              } finally {
                finish();
              }
            };
            worker.postMessage(file);
          }),
      )
      .catch(() => setFailed(true));
    return () => controller.abort();
  }, [file]);
  return failed ? (
    <span className="text-xs text-muted">HEIC</span>
  ) : (
    <canvas ref={canvas} aria-label={file.name} className="size-full object-cover" />
  );
}

export function PhotoPreview({ photo, inline = false }: { photo: Photo; inline?: boolean }) {
  const local = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!photo.file || !local.current) return;
    const object = URL.createObjectURL(photo.file);
    local.current.src = object;
    return () => URL.revokeObjectURL(object);
  }, [photo.file]);
  if (failed && photo.file && /\.hei[cf]$/i.test(photo.file.name)) return <HeicPreview file={photo.file} />;
  if (failed)
    return (
      <span className="grid justify-items-center gap-1 text-xs text-muted">
        <ImageIcon size={18} />
        {photo.file?.name.split(".").at(-1)?.toUpperCase()}
      </span>
    );
  // 本地 File 的 blob URL 直接绑定到元素，组件卸载时释放。
  if (photo.file)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        ref={local}
        alt={photo.file.name}
        draggable={false}
        className={inline ? "max-h-[420px] max-w-full rounded-xl object-contain" : "size-full object-cover"}
        onError={() => setFailed(true)}
      />
    );
  return (
    <Image
      unoptimized
      fill
      sizes="120px"
      src={imageURL(photo.saved!.id, "thumb")}
      alt={photo.saved!.name}
      draggable={false}
      className="object-cover"
      onError={() => setFailed(true)}
    />
  );
}

function Tile({
  photo,
  index,
  insert,
  move,
  remove,
  busy,
  retry,
}: {
  photo: Photo;
  index: number;
  insert?: () => void;
  move: (i: number, j: number) => void;
  remove: () => void;
  busy: boolean;
  retry: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: photo.key,
    disabled: busy || !!insert,
  });
  const { setNodeRef: target, isOver } = useDroppable({ id: photo.key });
  const style = transform ? { transform: `translate3d(${transform.x}px,${transform.y}px,0)` } : undefined;
  return (
    <div
      ref={target}
      className={cn(
        "relative aspect-square rounded-xl",
        isOver && !isDragging && "ring-2 ring-primary",
        isDragging && "z-10",
      )}
    >
      <div
        ref={setNodeRef}
        style={style}
        className={cn(
          "relative grid size-full place-items-center overflow-hidden rounded-xl bg-surface-2",
          isDragging && "opacity-80 shadow-pop",
        )}
      >
        <PhotoPreview photo={photo} />
        {insert ? <button type="button" disabled={busy} onClick={insert}
          aria-label={`在光标处插入图${index + 1}`}
          className="absolute inset-0 flex cursor-pointer items-end p-1 text-white hover:bg-black/10">
          <span className="rounded-md bg-black/60 px-1.5 py-1 text-xs">图{index + 1} · 插入</span>
        </button> : <button
          {...attributes}
          {...listeners}
          type="button"
          aria-label={`移动第 ${index + 1} 张图片`}
          disabled={busy}
          className="absolute inset-0 cursor-grab touch-manipulation text-white select-none active:cursor-grabbing"
          onKeyDown={(e) => {
            const delta = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
            if (delta) {
              e.preventDefault();
              move(index, index + delta);
            }
          }}
        >
          <span className="absolute bottom-1 left-1 flex items-center rounded-md bg-black/45 px-1 py-0.5 text-xs">
            <GripVertical size={12} />
            {index + 1}
          </span>
        </button>}
        <button
          type="button"
          className="absolute top-0 right-0 grid size-8 cursor-pointer place-items-center text-white"
          disabled={busy}
          aria-label={`移除第 ${index + 1} 张图片`}
          onClick={remove}
        >
          <X className="rounded-full bg-black/55 p-1" size={22} />
        </button>
        {photo.saved && photo.file && (
          <Check size={18} className="absolute right-1 bottom-1 rounded-full bg-emerald-600 p-0.5 text-white" />
        )}
        {photo.progress !== undefined && (
          <span className="absolute inset-0 grid place-items-center bg-black/55 text-xs text-white">
            {photo.progress === 100 ? "处理中…" : photo.progress + "%"}
          </span>
        )}
        {photo.error && (
          <button
            type="button"
            disabled={busy}
            onClick={retry}
            className="absolute inset-x-0 bottom-0 flex items-center justify-center gap-1 bg-black/75 py-2 text-xs text-white"
          >
            <RotateCw size={13} />
            重试
          </button>
        )}
      </div>
    </div>
  );
}

export function PhotoTray({
  photos,
  insert,
  change,
  busy,
  retry,
}: {
  photos: Photo[];
  insert?: (index: number) => void;
  change: (photos: Photo[]) => void;
  busy: boolean;
  retry: (photo: Photo) => void;
}) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 240, tolerance: 8 } }),
  );
  const id = useId();
  function move(i: number, j: number) {
    if (busy || i === j || i < 0 || j < 0 || j >= photos.length) return;
    const next = photos.slice();
    next.splice(j, 0, ...next.splice(i, 1));
    change(next);
  }
  return (
    <DndContext
      id={id}
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={({ active, over }) =>
        move(
          photos.findIndex((p) => p.key === active.id),
          photos.findIndex((p) => p.key === over?.id),
        )
      }
    >
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {photos.map((p, i) => (
          <Tile
            key={p.key}
            photo={p}
            index={i}
            insert={insert ? () => insert(i) : undefined}
            busy={busy}
            move={move}
            retry={() => retry(p)}
            remove={() => change(photos.filter((row) => row !== p))}
          />
        ))}
      </div>
    </DndContext>
  );
}
