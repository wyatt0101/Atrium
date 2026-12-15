// 首页：列出所有已启用的模块（模块的额外入口也各占一个方块）
import Link from "next/link";
import { Card, PageHeader } from "@/core/ui";
import { modules } from "@/modules.config";

export default function HomePage() {
  const tiles = modules.flatMap((m) => [
    { href: `/m/${m.id}`, name: m.name, icon: m.icon, description: m.description },
    ...(m.entries ?? []).map((e) => ({ href: `/m/${m.id}/${e.path}`, name: e.name, icon: e.icon, description: e.description })),
  ]);
  return (
    <>
      <PageHeader title="首页" description="已启用的功能模块" />
      {tiles.length === 0 ? (
        <Card>
          <p className="font-medium">还没有启用任何模块</p>
          <p className="mt-2 text-sm text-muted">
            在终端运行 <code className="rounded bg-border/60 px-1.5 py-0.5">npm run new-module -- 模块id 显示名</code>
            创建第一个模块，详见 README.md。
          </p>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tiles.map((t) => (
            <Link key={t.href} href={t.href}>
              <Card className="h-full transition hover:border-primary">
                <t.icon className="mb-3 size-6 text-primary" />
                <p className="font-medium">{t.name}</p>
                {t.description && <p className="mt-1 text-sm text-muted">{t.description}</p>}
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
