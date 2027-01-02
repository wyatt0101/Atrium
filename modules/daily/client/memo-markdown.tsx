"use client";

import type { MarkedToken, Token, Tokens } from "marked";
import { memoMarkup, type AccentToken } from "../memo-markup";
import { Fragment, memo, type ReactNode } from "react";
import type { Mention } from "@/core/data/mentions";
import { cn } from "@/core/ui";
import { NotePhoto } from "../../notes/note-photos";
import { imageMarker } from "../../notes/inline-images";
import type { Photo } from "./photo-picker";
import { MemoGallery } from "./memo-gallery";
import { WorkMention } from "./work-mention";
import styles from "./memo-markdown.module.css";

type Props = {
  content: string;
  mentions: Mention[];
  query?: string;
  passive?: boolean;
  notePhotos?: Photo[];
  className?: string;
};

// 先按原文的 UTF-16 位置保护作品名，避免标题里的 *、[] 和 | 被当作排版符号。
function protect(content: string, mentions: Mention[]) {
  let prefix = "\uE000";
  while (content.includes(prefix)) prefix += "\uE001";
  let start = 0;
  let source = "";
  for (const [i, link] of mentions.entries()) {
    if (link.start < start || !content.startsWith("@" + link.title, link.start)) continue;
    source += content.slice(start, link.start) + prefix + i + "\uE002";
    start = link.start + link.title.length + 1;
  }
  return { source: source + content.slice(start), prefix };
}

function highlight(text: string, query: string) {
  if (!query) return text;
  const parts: ReactNode[] = [];
  const lower = text.toLowerCase(), needle = query.toLowerCase();
  let pos = 0;
  for (let i = lower.indexOf(needle); i !== -1; i = lower.indexOf(needle, pos)) {
    parts.push(text.slice(pos, i), <mark key={i} className="rounded bg-accent/25 text-foreground">{text.slice(i, i + needle.length)}</mark>);
    pos = i + needle.length;
  }
  return [...parts, text.slice(pos)];
}

// 仅把明确支持的语法转成 React 元素。HTML 和远程图片语法按文字展示。
export const MemoMarkdown = memo(function MemoMarkdown({ content, mentions, query = "", passive, className, notePhotos }: Props) {
  const images = notePhotos?.flatMap(photo => photo.saved ? [photo.saved] : []) ?? [];
  const placed = new Set<string>();
  const { source, prefix } = protect(content, mentions);
  const marker = new RegExp(prefix + "(\\d+)\uE002", "g");
  function text(value: string, literal = false) {
    if (!value.includes(prefix)) return highlight(value, query);
    return value.split(marker).map((part, i) => {
      if (i % 2 === 0) return <Fragment key={i}>{highlight(part, query)}</Fragment>;
      const link = mentions[Number(part)];
      if (literal || passive) return <Fragment key={i}>{highlight("@" + link.title, query)}</Fragment>;
      const match = query && ("@" + link.title).toLowerCase().includes(query.toLowerCase());
      return <span key={i} className={match ? "rounded bg-accent/25" : undefined}><WorkMention mention={link} /></span>;
    });
  }

  // marked 将段落间的空行单独存放，列表项之间的空行则留在上一项末尾。
  function blankLines(raw: string) {
    return Math.max(0, (raw.match(/(?:\n[ \t]*)+$/)?.[0].split("\n").length ?? 1) - 2);
  }

  function render(tokens: Token[]): ReactNode {
    return tokens.map((token, i) => {
      const gap = token.type === "list_item" && i > 0 ? blankLines(tokens[i - 1].raw) : 0;
      return <Fragment key={i}>{node(token as MarkedToken | AccentToken, gap)}</Fragment>;
    });
  }

  function cell(c: Tokens.TableCell, i: number) {
    const Cell = c.header ? "th" : "td";
    return <Cell key={i} style={{ textAlign: c.align ?? "left" }}>{render(c.tokens)}</Cell>;
  }

  function node(t: MarkedToken | AccentToken, gap: number): ReactNode {
    switch (t.type) {
      case "space": {
        const lines = blankLines(t.raw);
        return lines ? <span aria-hidden="true" className={styles.blank} style={{ height: `${lines}lh` }} /> : null;
      }
      case "def": return null;
      case "text": return t.tokens ? render(t.tokens) : text(t.text);
      case "escape": return text(t.text);
      case "html": return text(t.raw, true);
      case "image": {
        const photo = notePhotos?.find((_, i) => t.raw === imageMarker(i));
        if (!photo) return text(t.raw, true);
        placed.add(photo.key);
        return <NotePhoto photo={photo} images={images}/>;
      }
      case "br": return <br />;
      case "hr": return <hr />;
      case "paragraph": return <p>{render(t.tokens)}</p>;
      case "heading": {
        const Heading = t.depth === 1 ? "h1" : t.depth === 2 ? "h2" : "h3";
        return <Heading>{render(t.tokens)}</Heading>;
      }
      case "enlarged": return <span className={styles.enlarged}>{render(t.tokens)}</span>;
      case "large": return <span className={styles.large}>{render(t.tokens)}</span>;
      case "highlight": return <mark className={styles.highlight}>{render(t.tokens)}</mark>;
      case "underline": return <u className={styles.underline}>{render(t.tokens)}</u>;
      case "strong": return <strong>{render(t.tokens)}</strong>;
      case "em": return <em>{render(t.tokens)}</em>;
      case "del": return <del>{render(t.tokens)}</del>;
      case "blockquote": return <blockquote>{render(t.tokens)}</blockquote>;
      case "codespan": return <code>{text(t.text, true)}</code>;
      case "code": return <pre><code>{text(t.text, true)}</code></pre>;
      case "link": {
        const label = render(t.tokens);
        if (passive || (notePhotos && t.raw.includes("![图片](图")) || t.raw.includes(prefix) || !/^(https?:\/\/|mailto:)/i.test(t.href)) return label;
        return <a href={t.href} title={t.title ?? undefined} target="_blank" rel="noopener noreferrer">{label}</a>;
      }
      case "list": return t.ordered
        ? <ol start={t.start || undefined}>{render(t.items)}</ol>
        : <ul>{render(t.items)}</ul>;
      case "list_item": return (
        <li className={t.task ? styles.task : undefined} style={gap ? { marginTop: `${gap}lh` } : undefined}>
          {render(t.tokens)}
        </li>
      );
      case "checkbox": return <span role="checkbox" aria-checked={t.checked} aria-disabled="true"
        aria-label={t.checked ? "已完成" : "未完成"} className={styles.box}>{t.checked ? "✓" : ""}</span>;
      case "table": return (
        <div className={styles.table}>
          <table>
            <thead><tr>{t.header.map(cell)}</tr></thead>
            <tbody>{t.rows.map((row, i) => <tr key={i}>{row.map(cell)}</tr>)}</tbody>
          </table>
        </div>
      );
    }
  }

  let body: ReactNode;
  try {
    body = render(memoMarkup.lexer(source));
  } catch {
    placed.clear();
    body = text(source);
  }
  const remaining = notePhotos?.filter(photo => !placed.has(photo.key));
  return <>
    <div className={cn(styles.body, className)}>{body}</div>
    {!!remaining?.length && <MemoGallery images={remaining.flatMap(p => p.saved ? [p.saved] : [])}/>}
    {remaining?.filter(photo => !photo.saved).map(photo =>
      <NotePhoto key={photo.key} photo={photo} images={images}/>)}
  </>;
});
