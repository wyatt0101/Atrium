// 平台外壳：左侧导航（根据 modules.config.ts 自动生成）+ 右侧内容区
import { Database, House, LogOut, UserRound } from "lucide-react";
import { Suspense } from "react";
import { getCurrentUser } from "@/core/auth/current-user";
import { modules } from "@/modules.config";
import { getTheme } from "@/core/db/theme";
import { Brand } from "@/core/ui/brand";
import { Appearance } from "./appearance";
import { NavLink } from "./sidebar-nav";

// Moments 是 Daily 的子入口，展开后单独排序。未指定的入口按注册顺序排在最后。
const order = ["/m/daily", "/m/finance", "/m/daily/memos", "/m/notes", "/m/library"];
const rank = new Map(order.map((href, i) => [href, i]));
const navigation = modules.flatMap(({ id, name, icon, entries = [] }) => {
  const href = `/m/${id}`;
  const children = entries.map(e => ({ ...e, href: `${href}/${e.path}`, exclude: [] as string[] }));
  return [{ name, icon, href, exclude: children.map(e => e.href) }, ...children];
}).sort((a, b) => (rank.get(a.href) ?? order.length) - (rank.get(b.href) ?? order.length));

async function ThemePicker() {
  const user = await getCurrentUser();
  return user && <Appearance key={user.id} initial={getTheme(user.id)} />;
}

function Logout() {
  return (
    <form action="/api/auth/logout" method="post">
      <button type="submit" title="退出登录" className="rounded-md p-1.5 text-muted hover:bg-border/60 hover:text-foreground">
        <LogOut className="size-4" />
      </button>
    </form>
  );
}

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
    <div className="flex min-h-(--app-height) flex-col lg:flex-row">
      <aside className="platform-nav relative flex shrink-0 flex-col border-b border-border bg-surface lg:sticky lg:top-(--safe-top) lg:h-(--app-height) lg:w-60 lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between px-5 py-4">
          <Brand />
          <div className="-my-1 -mr-2 flex items-center gap-2 lg:hidden">
            <NavLink href="/data"><Database className="size-4" />数据管理</NavLink>
            <div className="hidden md:block"><Logout /></div>
          </div>
        </div>
        <nav className="flex gap-1 md:max-lg:justify-evenly overflow-x-auto px-3 pb-3 lg:flex-1 lg:flex-col lg:overflow-y-auto">
          <NavLink href="/">
            <House className="size-4" />
            Home
          </NavLink>
          {navigation.map(({ href, exclude, icon: Icon, name }) => (
            <NavLink key={href} href={href} exclude={exclude}>
              <Icon className="size-4" />
              {name}
            </NavLink>
          ))}
        </nav>
        <Suspense fallback={null}>
          <ThemePicker />
        </Suspense>
        <div className="hidden px-3 pb-3 lg:block">
          <NavLink href="/data"><Database className="size-4" />数据管理</NavLink>
        </div>
        <div className="hidden items-center justify-between gap-2 border-t border-border px-4 py-3 lg:flex">
          <Suspense fallback={<span className="text-sm text-muted">…</span>}>
            <UserBadge />
          </Suspense>
          <Logout />
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 md:px-10 md:py-8">{children}</main>
    </div>
  );
}
