// 首页：列出所有已启用的模块
import Link from "next/link";
import { Card, PageHeader } from "@/core/ui";
import { modules } from "@/modules.config";

export default function HomePage() {
  return (
    <>
      <PageHeader title="首页" description="已启用的功能模块" />
      {modules.length === 0 ? (
        <Card>
          <p className="font-medium">还没有启用任何模块</p>
          <p className="mt-2 text-sm text-muted">
            在终端运行 <code className="rounded bg-border/60 px-1.5 py-0.5">npm run new-module -- 模块id 显示名</code>
            创建第一个模块，详见 README.md。
          </p>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {modules.map((m) => (
            <Link key={m.id} href={`/m/${m.id}`}>
              <Card className="h-full transition hover:border-primary">
                <m.icon className="mb-3 size-6 text-primary" />
                <p className="font-medium">{m.name}</p>
                {m.description && <p className="mt-1 text-sm text-muted">{m.description}</p>}
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
