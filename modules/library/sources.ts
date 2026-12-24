import { blank, LibraryError, validSource, type Kind, type Result } from "./model";

type Person = { name: string; job?: string };
type Film = {
  id: number;
  title?: string;
  name?: string;
  release_date?: string;
  first_air_date?: string;
  overview?: string;
  poster_path?: string;
  runtime?: number;
  number_of_episodes?: number;
  created_by?: Person[];
  credits?: { crew?: Person[]; cast?: Person[] };
};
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
export type Match = Result & { edition?: string };

const unavailable = () => new LibraryError("资料源暂时不可用，请稍后重试或手动添加", 502);
async function get<T>(url: string, token?: string): Promise<T> {
  try {
    const res = await fetch(url, {
      headers: token ? { Authorization: "Bearer " + token } : { "User-Agent": "Atrium/1.0 (personal library)" },
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
      redirect: "error",
    });
    if (token && res.status === 401) throw new LibraryError("TMDB 令牌无效，请检查服务器配置", 503);
    if (!res.ok) throw unavailable();
    return (await res.json()) as T;
  } catch (e) {
    if (e instanceof LibraryError) throw e;
    throw unavailable();
  }
}

function tmdb<T>(path: string) {
  const token = process.env.TMDB_READ_TOKEN?.trim();
  if (!token) throw new LibraryError("尚未配置 TMDB 读取令牌，仍可手动添加影视作品", 503);
  return get<T>("https://api.themoviedb.org/3/" + path + "&language=zh-CN", token);
}
function film(kind: "movie" | "tv", f: Film): Match {
  const creator =
    f.credits?.crew
      ?.filter((p) => p.job === "Director")
      .map((p) => p.name)
      .join("、") ||
    f.created_by?.map((p) => p.name).join("、") ||
    "";
  return {
    ...blank(kind),
    title: f.title || f.name || "",
    year: Number((f.release_date || f.first_air_date)?.slice(0, 4)) || null,
    creator: creator.slice(0, 500),
    cast:
      f.credits?.cast
        ?.slice(0, 8)
        .map((p) => p.name)
        .join("、")
        .slice(0, 500) || "",
    externalId: String(f.id),
    poster: f.poster_path || "",
    description: f.overview?.slice(0, 10000) || "",
    runtime: f.runtime || null,
    total: f.number_of_episodes || null,
  };
}
export async function search(kind: Kind, q: string): Promise<Match[]> {
  if (!q || q.length > 150) throw new LibraryError("请输入 1 至 150 个字符");
  if (kind !== "book") {
    const data = await tmdb<{ results?: Film[] }>("search/" + kind + "?query=" + encodeURIComponent(q));
    if (!Array.isArray(data.results)) throw unavailable();
    return data.results
      .slice(0, 12)
      .map((f) => film(kind, f))
      .filter((f) => f.title);
  }
  const params = new URLSearchParams({
    // Open Library 拒绝不足三个字符的普通查询。短书名按标题精确检索。
    q: Array.from(q).length < 3 ? "title:" + JSON.stringify(q) : q,
    limit: "12",
    lang: "zh",
    fields:
      "key,title,author_name,cover_i,first_publish_year,editions,editions.key,editions.title,editions.cover_i",
  });
  const data = await get<{ docs?: Work[] }>("https://openlibrary.org/search.json?" + params);
  if (!Array.isArray(data.docs)) throw unavailable();
  return data.docs.flatMap((w) => {
    const externalId = w.key?.split("/").pop();
    if (!externalId || !validSource(kind, externalId)) return [];
    const edition = w.editions?.docs?.[0];
    const ids = [...new Set([edition?.cover_i, w.cover_i].filter((n) => n && n > 0))].map(String);
    return [
      {
        ...blank(kind),
        externalId,
        edition: edition?.key.split("/").pop(),
        title: edition?.title || w.title,
        creator: w.author_name?.join("、").slice(0, 500) || "",
        year: w.first_publish_year || null,
        poster: ids[0] || "",
        alternatePoster: ids[1],
      },
    ];
  });
}
export async function details(kind: Kind, id: string, edition: string): Promise<Partial<Result>> {
  if (!validSource(kind, id)) throw new LibraryError("作品编号有误");
  if (kind !== "book") return film(kind, await tmdb<Film>(kind + "/" + id + "?append_to_response=credits"));
  const hasEdition = /^OL\d{1,14}M$/.test(edition);
  const book = await get<Edition>(
    "https://openlibrary.org/" + (hasEdition ? "books/" + edition : "works/" + id) + ".json",
  );
  const editionCover = book.covers?.find((n) => n > 0);
  const work =
    hasEdition && (!book.description || !editionCover)
      ? await get<Edition>("https://openlibrary.org/works/" + id + ".json").catch(() => undefined)
      : undefined;
  const summary = book.description || work?.description;
  const cover = editionCover || work?.covers?.find((n) => n > 0);
  return {
    total: book.number_of_pages || null,
    description: (typeof summary === "string" ? summary : summary?.value || "").slice(0, 10000),
    publisher: book.publishers?.[0] || "",
    isbn: book.isbn_13?.[0] || book.isbn_10?.[0] || "",
    ...(cover ? { poster: String(cover) } : {}),
  };
}

// 客户端只传资料源的封面编号，服务端限定图片域名和路径。
export function posterURL(kind: Kind, poster: string, size: "L" | "M" = "L") {
  if (kind === "book" && /^[1-9]\d{0,12}$/.test(poster))
    return "https://covers.openlibrary.org/b/id/" + poster + "-" + size + ".jpg?default=false";
  if (kind !== "book" && /^\/[A-Za-z0-9_-]{1,100}\.(jpg|png|webp)$/.test(poster))
    return "https://image.tmdb.org/t/p/w500" + poster;
  throw new LibraryError("封面编号有误");
}
