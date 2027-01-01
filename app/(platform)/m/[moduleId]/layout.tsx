import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requireUser } from "@/core/auth/current-user";
import { getModule } from "@/modules.config";

type Props = LayoutProps<"/m/[moduleId]">;

async function ModuleLayout({ children, params }: Props) {
  const { moduleId } = await params;
  const mod = getModule(moduleId);
  if (!mod) notFound();
  if (!mod.Layout) return children;
  return <mod.Layout user={await requireUser()}>{children}</mod.Layout>;
}

// 同一模块的子页面共用加载边界，切换时保留已显示的内容。
export default function Layout(props: Props) {
  return (
    <Suspense fallback={<p className="text-sm text-muted">加载中…</p>}>
      <ModuleLayout {...props} />
    </Suspense>
  );
}
