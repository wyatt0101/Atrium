import type { Mention } from "@/core/data/mentions";

// 编号对应笔记附件顺序，上传前后都可使用，不把临时 URL 写入正文。
export const imageMarker = (index: number) => `![图片](图${index + 1})`;
const markers = /!\[图片\]\(图([1-9])\)/g;

export function noteLength(content: string) {
  return Array.from(content.replace(markers, "").replace(/\s/g, "")).length;
}

export function insertImages(content: string, cursor: number, indices: number[]) {
  const before = content.slice(0, cursor);
  const after = content.slice(cursor);
  const prefix = before && !before.endsWith("\n") ? "\n" : "";
  const block = prefix + indices.map(imageMarker).join("\n") + (after.startsWith("\n") ? "" : "\n");
  return {
    text: before + block + after,
    cursor: cursor + block.length + (after.startsWith("\n") ? 1 : 0),
  };
}

// 移除附件时同步移除它的标记，后续编号前移，保留其他图片和作品关联的位置。
export function removeImage(content: string, mentions: Mention[], index: number) {
  const removed: number[] = [];
  const text = content.replace(markers, (raw, number, start) => {
    const i = Number(number) - 1;
    if (i === index) {
      removed.push(start);
      return "";
    }
    return i > index ? imageMarker(i - 1) : raw;
  });
  const length = imageMarker(index).length;
  const links = mentions.map(link => ({
    ...link, start: link.start - removed.filter(pos => pos < link.start).length * length,
  }));
  return { text, links };
}
