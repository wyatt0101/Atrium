import type { libraryItems } from "./schema";
export const kinds = { movie: "电影", tv: "电视剧", book: "书籍" };
export type Kind = keyof typeof kinds;
export function isKind(k: unknown): k is Kind {
  return typeof k === "string" && Object.hasOwn(kinds, k);
}
export const statuses = ["done", "active", "wish"] as const;
export type Status = (typeof statuses)[number];
export function labels(kind: Kind) {
  return kind === "book"
    ? { done: "已读", active: "在读", wish: "想读" }
    : { done: "已看", active: "在看", wish: "想看" };
}
export type Item = Omit<typeof libraryItems.$inferSelect, "userId" | "started" | "finished" | "status"> & {
  status: Status;
};
export type Entry = Omit<Item, "id" | "cover" | "createdAt" | "updatedAt">;
export type Result = Entry & { poster: string; alternatePoster?: string };
export const base = "/api/m/library";
export function url(row: Pick<Item, "cover" | "id">) {
  return row.cover ? base + "/covers/" + row.id + "?v=" + row.cover : "";
}
export function progressLabel(row: Item) {
  if (row.kind === "movie") return row.runtime ? row.runtime + " 分钟" : "电影";
  return row.progress + (row.total ? " / " + row.total : "") + (row.kind === "tv" ? " 集" : " 页");
}
export function blank(kind: Kind): Result {
  return {
    kind,
    title: "",
    year: null,
    creator: "",
    description: "",
    cast: "",
    runtime: null,
    isbn: "",
    publisher: "",
    externalId: null,
    poster: "",
    status: "wish",
    progress: 0,
    total: null,
    rating: null,
  };
}
export function transition(item: Entry, status: Status): Entry {
  return {
    ...item,
    status,
    progress: status === "done" && item.total ? item.total : item.progress,
  };
}
export function validSource(kind: Kind, id: string) {
  return (kind === "book" ? /^OL\d{1,14}W$/ : /^[1-9]\d{0,11}$/).test(id);
}
export class LibraryError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}
export function parseEntry(raw: unknown): Entry {
  if (!raw || typeof raw !== "object") throw new LibraryError("无效的作品资料");
  const v = raw as Record<string, unknown>;
  const kind = v.kind;
  if (!isKind(kind)) throw new LibraryError("请选择作品类型");
  function field(key: string, max = 500) {
    const value = v[key] ?? "";
    if (typeof value !== "string" || value.trim().length > max)
      throw new LibraryError("资料格式有误或文字过长");
    return value.trim();
  }
  function number(key: string, min: number, max: number) {
    const value = v[key];
    if (value == null) return null;
    if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max)
      throw new LibraryError("请检查年份和进度范围");
    return value;
  }
  const rating = v.rating ?? null;
  if (
    rating !== null &&
    (typeof rating !== "number" || !Number.isInteger(rating * 2) || rating < 0.5 || rating > 5)
  )
    throw new LibraryError("评分应为 0.5 到 5 星，步长为半星");
  const title = field("title", 240),
    externalId = field("externalId", 20) || null;
  if (!title) throw new LibraryError("请填写作品名称");
  if (externalId && !validSource(kind, externalId)) throw new LibraryError("作品来源有误");
  const status = statuses.find((s) => s === v.status);
  if (!status) throw new LibraryError("请选择收藏状态");
  const total = kind === "movie" ? null : number("total", 1, 999999);
  const progress = kind === "movie" ? 0 : number("progress", 0, 999999) ?? 0;
  if (total && progress > total) throw new LibraryError("当前进度超过了总数");
  return {
    kind,
    externalId,
    title,
    year: number("year", 1, 9999),
    description: field("description", 10000),
    creator: field("creator"),
    cast: kind === "book" ? "" : field("cast"),
    runtime: kind === "movie" ? number("runtime", 1, 99999) : null,
    publisher: kind === "book" ? field("publisher") : "",
    isbn: kind === "book" ? field("isbn", 32) : "",
    status,
    progress: status === "done" && total ? total : progress,
    total,
    rating,
  };
}
