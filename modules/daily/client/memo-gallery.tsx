"use client";

import { useEffect, useState, useCallback } from "react";
import Image from "next/image";
import "photoswipe/style.css";
import type PhotoSwipe from "photoswipe";
import { cn } from "@/core/ui";
import { imageURL, type MemoImage } from "../image-model";

export function Viewer({ images, index, close }: { images: MemoImage[]; index: number; close: () => void }) {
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

export function MemoGallery({ images, compact = false }: { images: MemoImage[]; compact?: boolean }) {
  const [view, setView] = useState<number>();
  const close = useCallback(() => setView(undefined), []);
  const single = images.length === 1;
  if (!images.length) return null;
  return (
    <>
      <div
        className={cn(
          "mt-3 grid w-full gap-1.5",
          compact ? "max-w-64" : "max-w-[480px]",
          single ? "grid-cols-1" : images.length === 2 || images.length === 4 ? "grid-cols-2" : "grid-cols-3",
        )}
      >
        {images.map(({ id, name, width, height }, i) => (
          <button
            key={id}
            type="button"
            aria-label={`查看第 ${i + 1} 张图片`}
            onClick={() => setView(i)}
            className={cn(
              "group/photo relative block cursor-zoom-in overflow-hidden bg-surface-2 transition active:scale-[.98] focus-visible:ring-2 focus-visible:ring-primary",
              single ? "w-fit max-w-full rounded-2xl" : "aspect-square rounded-xl",
            )}
          >
            <Image
              unoptimized
              src={imageURL(id, "thumb")}
              alt={name}
              width={width}
              height={height}
              className={cn(
                "block motion-safe:transition-transform motion-safe:duration-300 group-hover/photo:scale-[1.025]",
                single
                  ? cn(
                      "h-auto w-auto max-w-full object-contain",
                      compact ? "max-h-40" : "max-h-[min(56dvh,420px)]",
                    )
                  : "size-full object-cover",
              )}
            />
          </button>
        ))}
      </div>
      {view !== undefined && <Viewer images={images} index={view} close={close} />}
    </>
  );
}
