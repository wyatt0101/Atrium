import { blank, LibraryError, validSource, type Result } from "./model";

type Work = {
  key: string;
  title: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
  editions?: { docs?: { key: string; title?: string; cover_i?: number }[] };
};
type Edition = {
  number_of_pages?: number;
  publishers?: string[];
  isbn_13?: string[];
  isbn_10?: string[];
  covers?: number[];
  description?: string | { value?: string };
};

const unavailable = () => new LibraryError("书籍查询暂时不可用，请检查网络或手动添加。", 502);
const network = { credentials: "omit", referrerPolicy: "no-referrer" } as const;
const validCover = (id: string) => /^[1-9]\d{0,12}$/.test(id);

function deadline(signal?: AbortSignal) {
  const limit = AbortSignal.timeout(12000);
  return signal && AbortSignal.any ? AbortSignal.any([signal, limit]) : limit;
}

async function get<T>(url: string, signal?: AbortSignal): Promise<T> {
  try {
    const response = await fetch(url, { ...network, signal: deadline(signal) });
    if (response.status === 429) throw new LibraryError("查询过于频繁，请稍后重试。", 429);
    if (!response.ok) throw unavailable();
    return await response.json();
  } catch (e) {
    if (e instanceof LibraryError || signal?.aborted) throw e;
    throw unavailable();
  }
}

export async function searchBooks(q: string, signal?: AbortSignal) {
  if (!q || q.length > 150) throw new LibraryError("请输入 1 至 150 个字符");
  const params = new URLSearchParams({
    // Open Library 拒绝不足三个字符的普通查询。短书名按标题精确检索。
    q: Array.from(q).length < 3 ? "title:" + JSON.stringify(q) : q,
    limit: "12",
    lang: "zh",
    fields:
      "key,title,author_name,cover_i,first_publish_year,editions,editions.key,editions.title,editions.cover_i",
  });
  const data = await get<{ docs?: Work[] }>("https://openlibrary.org/search.json?" + params, signal);
  if (!Array.isArray(data.docs)) throw unavailable();
  return data.docs.flatMap((w) => {
    const externalId = w.key?.split("/").pop();
    if (!externalId || !validSource("book", externalId)) return [];
    const edition = w.editions?.docs?.[0];
    const ids = [...new Set([edition?.cover_i, w.cover_i].map(String).filter(validCover))];
    return [
      {
        ...blank("book"),
        externalId,
        edition: edition?.key?.split("/").pop(),
        title: edition?.title || w.title,
        creator: w.author_name?.join("、").slice(0, 500) || "",
        year: w.first_publish_year || null,
        poster: ids[0] || "",
        alternatePoster: ids[1],
      },
    ];
  });
}

export async function bookDetails(id: string, edition: string, signal?: AbortSignal): Promise<Partial<Result>> {
  if (!validSource("book", id)) throw new LibraryError("作品编号有误");
  const hasEdition = /^OL\d{1,14}M$/.test(edition);
  const book = await get<Edition>(
    "https://openlibrary.org/" + (hasEdition ? "books/" + edition : "works/" + id) + ".json",
    signal,
  );
  const editionCover = book.covers?.find((n) => n > 0);
  const work =
    hasEdition && (!book.description || !editionCover)
      ? await get<Edition>("https://openlibrary.org/works/" + id + ".json", signal).catch(() => undefined)
      : undefined;
  const summary = book.description || work?.description;
  const cover = editionCover || work?.covers?.find((n) => n > 0);
  return {
    total: book.number_of_pages || null,
    description: (typeof summary === "string" ? summary : summary?.value || "").slice(0, 10000),
    publisher: book.publishers?.[0] || "",
    isbn: book.isbn_13?.[0] || book.isbn_10?.[0] || "",
    ...(validCover(String(cover)) ? { poster: String(cover) } : {}),
  };
}

export function bookCoverURL(id: string, size: "L" | "M" = "L") {
  if (!validCover(id)) throw new LibraryError("封面编号有误");
  return "https://covers.openlibrary.org/b/id/" + id + "-" + size + ".jpg?default=false";
}

// 只下载选中作品的大图。版本封面不可用时尝试作品封面和中图。
export async function downloadBookCover(id: string, alternate: string | undefined, signal: AbortSignal) {
  const urls = [bookCoverURL(id)];
  if (alternate && alternate !== id) urls.push(bookCoverURL(alternate));
  urls.push(bookCoverURL(id, "M"));
  for (const url of urls) {
    signal.throwIfAborted();
    try {
      const res = await fetch(url, { ...network, signal: deadline(signal) });
      if (res.status === 429) break;
      if (!res.ok || !/^image\/(jpeg|png|webp|avif)\b/i.test(res.headers.get("content-type") ?? "")) continue;
      const limit = 8 * 1024 * 1024;
      if (Number(res.headers.get("content-length")) > limit) continue;
      const blob = await res.blob();
      if (blob.size && blob.size <= limit)
        return new File([blob], "cover." + blob.type.split("/")[1], { type: blob.type });
    } catch {
      if (signal.aborted) throw signal.reason;
    }
  }
  throw new LibraryError("封面下载失败");
}
