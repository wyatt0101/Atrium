"use client";

import { useCallback, useState } from "react";
import { MomentPhoto, Viewer } from "../daily/client/memo-gallery";
import { PhotoPreview, type Photo } from "../daily/client/photo-picker";
import type { MemoImage } from "../daily/image-model";

export function NotePhoto({ photo, images }: { photo: Photo; images: MemoImage[] }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const image = photo.saved;
  if (!image) return <span className="my-2 inline-block max-w-full align-middle">
    <PhotoPreview photo={photo} inline/>
  </span>;
  return <>
    <button type="button" aria-label={"查看原图 " + image.name} onClick={() => setOpen(true)}
      className="relative my-2 inline-block max-w-full cursor-zoom-in overflow-hidden rounded-xl align-middle"
      style={{ width: Math.min(image.width, 520 * image.width / image.height), aspectRatio: image.width + " / " + image.height }}>
      <MomentPhoto image={image} original contain/>
    </button>
    {open && <Viewer images={images} index={images.indexOf(image)} close={close}/>}
  </>;
}
