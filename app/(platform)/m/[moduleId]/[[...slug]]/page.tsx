// 通用页面入口：/m/<模块id>/... → 渲染对应模块的 Page
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireUser } from "@/core/auth/current-user";
import { getModule } from "@/modules.config";

async function ModulePage({ params, searchParams }: PageProps<"/m/[moduleId]/[[...slug]]">) {
  const { moduleId, slug = [] } = await params;
  const mod = getModule(moduleId);
  if (!mod) notFound();
  const user = await requireUser();
  return <mod.Page slug={slug} user={user} searchParams={searchParams} />;
}

export default function Page({ params, searchParams }: PageProps<"/m/[moduleId]/[[...slug]]">) {
  return (
    <Suspense fallback={<p className="text-sm text-muted">加载中…</p>}>
      <ModulePage params={params} searchParams={searchParams} />
    </Suspense>
  );
}
