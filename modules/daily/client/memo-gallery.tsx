"use client";

import { useEffect, useState, useCallback } from "react";
import Image from "next/image";
import "photoswipe/style.css";
import type PhotoSwipe from "photoswipe";
import { cn } from "@/core/ui";
import { imageURL, type MemoImage } from "../image-model";

export function Viewer({ images, index, close }: { images: Pick<MemoImage,"id"|"name"|"width"|"height">[]; index: number; close: () => void }) {
  useEffect(() => {
    let cancelled = false;
    let viewer: PhotoSwipe | undefined;
    let closing = false;
    // PhotoSwipe 尚在入场动画时会忽略 close()，记下此时的 Esc。
    function dismiss(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      closing = true;
      viewer?.close();
    }
    window.addEventListener("keydown", dismiss, true);
    const overflow = document.body.style.overflow;
    void import("photoswipe")
      .then(({ default: PhotoSwipe }) => {
        if (cancelled) return;
        const box = new PhotoSwipe({
          index,
          loop: false,
          secondaryZoomLevel: (level) => level.fit * 2.5,
          maxZoomLevel: (level) => Math.max(1, level.fit * 5),
          bgOpacity: 1,
          showHideAnimationType: "fade",
          showAnimationDuration: 160,
          hideAnimationDuration: 140,
          preload: [0, 1],
          closeTitle: "关闭",
          zoomTitle: "缩放",
          arrowPrevTitle: "上一张",
          arrowNextTitle: "下一张",
          errorMsg: "图片加载失败，请关闭后重试",
          dataSource: images.map((image) => ({
            src: imageURL(image.id, "view"),
            msrc: imageURL(image.id, "thumb"),
            width: image.width,
            height: image.height,
            alt: image.name,
          })),
        });
        viewer = box;
        box.on("openingAnimationEnd", () => {
          if (closing || cancelled) queueMicrotask(() => box.close());
        });
        box.on("uiRegister", () =>
          box.ui?.registerElement({
            name: "download",
            order: 8,
            tagName: "a",
            isButton: true,
            title: "下载原图",
            ariaLabel: "下载原图",
            html: '<svg class="pswp__icn" viewBox="0 0 32 32" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path fill="none" d="M16 5v14m-6-6 6 6 6-6M6 19v6h20v-6"/></svg>',
            onInit(element, pswp) {
              element.style.color = "white";
              element.setAttribute("download", "");
              const update = () =>
                element.setAttribute("href", imageURL(images[pswp.currIndex].id, "download"));
              pswp.on("change", update);
              update();
            },
          }),
        );
        document.body.style.overflow = "hidden";
        box.on("destroy", () => {
          document.body.style.overflow = overflow;
          if (!cancelled) close();
        });
        box.init();
      })
      .catch(() => {
        if (!cancelled) {
          close();
          alert("无法打开图片，请重试");
        }
      });
    return () => {
      cancelled = true;
      window.removeEventListener("keydown", dismiss, true);
      viewer?.destroy();
      document.body.style.overflow = overflow;
    };
  }, [images, index, close]);
  return null;
}

// view 对普通图片直接返回原文件。支持 HEIC 的浏览器优先显示原文件，
// 不支持或解码失败时使用现有的高清兼容预览。
export function MomentPhoto({
  image,
  original,
  contain = false,
}: {
  image: MemoImage;
  original: boolean;
  contain?: boolean;
}) {
  const [heicFailed, setHeicFailed] = useState(false);
  const nativeHeic = original && image.format === "heic" && !heicFailed;
  return (
    <picture className="absolute inset-0">
      {nativeHeic && <source type="image/heic" srcSet={imageURL(image.id, "original")} />}
      <Image
        unoptimized
        loading="lazy"
        src={imageURL(image.id, original ? "view" : "thumb")}
        alt={image.name}
        width={image.width}
        height={image.height}
        onError={nativeHeic ? () => setHeicFailed(true) : undefined}
        className={cn(
          "block size-full motion-safe:transition-transform motion-safe:duration-300 motion-safe:pointer-fine:group-hover/photo:scale-[1.025]",
          contain ? "object-contain" : "object-cover",
        )}
      />
    </picture>
  );
}

export function MemoGallery({ images, compact = false, strip = false }: { images: MemoImage[]; compact?: boolean; strip?: boolean }) {
  const [view, setView] = useState<number>();
  const close = useCallback(() => setView(undefined), []);
  const single = images.length === 1;
  const maxHeight = compact ? 160 : 420;
  if (!images.length) return null;
  return (
    <>
      <div
        className={strip ? "mt-1.5 flex gap-1.5" : cn(
          "mt-3 grid w-full gap-1.5",
          compact ? "max-w-64" : "max-w-[480px]",
          single ? "grid-cols-1" : images.length === 2 || images.length === 4 ? "grid-cols-2" : "grid-cols-3",
        )}
      >
        {(strip ? images.slice(0, 4) : images).map((image, i) => (
          <button
            key={image.id}
            type="button"
            aria-label={`查看第 ${i + 1} 张图片`}
            onClick={() => setView(i)}
            // 按照片比例提前预留位置。手机地址栏伸缩改变可视高度时不重新缩放。
            style={
              single && !strip
                ? {
                    width: Math.min(image.width, (maxHeight * image.width) / image.height),
                    aspectRatio: image.width + " / " + image.height,
                  }
                : undefined
            }
            className={cn(
              "group/photo relative block cursor-zoom-in overflow-hidden bg-surface-2 focus-visible:ring-2 focus-visible:ring-primary",
              strip ? "aspect-square w-[22%] max-w-16 rounded-lg" : single ? "max-w-full rounded-2xl" : "aspect-square rounded-xl",
            )}
          >
            <MomentPhoto image={image} original={!compact && !strip} contain={single && !strip} />
            {strip && i === 3 && images.length > 4 && (
              <span className="absolute inset-0 grid place-items-center bg-black/45 text-sm font-semibold text-white">
                +{images.length - 4}
              </span>
            )}
          </button>
        ))}
      </div>
      {view !== undefined && <Viewer images={images} index={view} close={close} />}
    </>
  );
}
