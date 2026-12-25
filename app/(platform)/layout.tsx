// 平台外壳：左侧导航（根据 modules.config.ts 自动生成）+ 右侧内容区
import { Database, House, LogOut, UserRound } from "lucide-react";
import { Fragment, Suspense } from "react";
import { getCurrentUser } from "@/core/auth/current-user";
import { modules } from "@/modules.config";
import { NavLink } from "./sidebar-nav";

async function UserBadge() {
  const user = await getCurrentUser();
  return (
    <span className="flex min-w-0 items-center gap-2 text-sm text-muted">
      <UserRound className="size-4 shrink-0" />
      <span className="truncate">{user?.username ?? "未登录"}</span>
    </span>
  );
}

export default function PlatformLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="flex shrink-0 flex-col border-b border-border bg-surface md:sticky md:top-0 md:h-screen md:w-60 md:border-r md:border-b-0">
        <div className="flex items-center justify-between px-5 py-4">
          <span className="text-lg font-semibold">Atrium</span>
          <div className="-my-1 -mr-2 md:hidden">
            <NavLink href="/data"><Database className="size-4" />数据管理</NavLink>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-1 md:flex-col md:overflow-y-auto">
          <NavLink href="/">
            <House className="size-4" />
            Home
          </NavLink>
          {modules.map((m) => {
            const entries = (m.entries ?? []).map((e) => ({ ...e, href: `/m/${m.id}/${e.path}` }));
            return (
              <Fragment key={m.id}>
                {/* 额外入口的地址不算在模块本身里，避免两个同时高亮 */}
                <NavLink href={`/m/${m.id}`} exclude={entries.map((e) => e.href)}>
                  <m.icon className="size-4" />
                  {m.name}
                </NavLink>
                {entries.map((e) => (
                  <NavLink key={e.href} href={e.href}>
                    <e.icon className="size-4" />
                    {e.name}
                  </NavLink>
                ))}
              </Fragment>
            );
          })}
        </nav>
        <div className="hidden px-3 pb-3 md:block">
          <NavLink href="/data"><Database className="size-4" />数据管理</NavLink>
        </div>
        <div className="hidden items-center justify-between gap-2 border-t border-border px-4 py-3 md:flex">
          <Suspense fallback={<span className="text-sm text-muted">…</span>}>
            <UserBadge />
          </Suspense>
          <form action="/api/auth/logout" method="post">
            <button type="submit" title="退出登录" className="rounded-md p-1.5 text-muted hover:bg-border/60 hover:text-foreground">
              <LogOut className="size-4" />
            </button>
          </form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 md:px-10 md:py-8">{children}</main>
    </div>
  );
}
