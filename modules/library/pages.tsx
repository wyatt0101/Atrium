import { notFound } from "next/navigation";
import type { ModulePageContext } from "@/core/module-types";
import { list } from "./api";
import { Library } from "./client";
export async function Page({ slug, user, searchParams }: ModulePageContext) {
  if (slug.length) notFound();
  const id = (await searchParams).item;
  const initial = list(user.id);
  const selected = initial.find((i) => i.id === id);
  if (id && !selected) notFound();
  return (
    <Library
      key={selected?.id}
      selected={selected}
      initial={initial}
      filmSearchEnabled={!!process.env.TMDB_READ_TOKEN?.trim()}
    />
  );
}
