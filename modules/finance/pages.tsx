import { notFound } from "next/navigation";
import type { ModuleContext } from "@/core/module-types";
import { Finance } from "./client";
const sections = ["overview", "transactions", "calendar", "accounts", "analytics", "settings"];
export function Page({ slug }: ModuleContext) {
  const tab = slug[0] ?? "overview";
  if (slug.length > 1 || !sections.includes(tab)) notFound();
  // 保留历史分析页书签和查询参数。
  return <Finance initialTab={tab === "analytics" ? "overview" : tab} />;
}
