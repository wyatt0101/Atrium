"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useLayoutEffect, useRef, type ReactNode } from "react";
import { cn } from "@/core/ui";

type Props = { href: string; children: ReactNode };
/** exclude：这些地址（及其子页面）不算当前链接，即使它们以 href 开头 */
type NavProps = Props & { exclude?: string[] };
const within = (pathname: string, href: string) => pathname === href || pathname.startsWith(href + "/");

function LinkView({ href, children, active }: Props & { active: boolean }) {
  return (
    <Link
      aria-current={active ? "page" : undefined}
      href={href}
      className={cn(
        "flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-2 text-sm transition lg:gap-3 lg:px-3",
        href !== "/data" && "max-[475px]:flex-col max-[475px]:flex-1 max-[475px]:gap-1 max-[475px]:px-0 max-[475px]:text-xs max-[350px]:text-[11px]",
        active ? "bg-primary/10 font-medium text-primary" : "text-foreground hover:bg-border/60",
      )}
    >
      {children}
    </Link>
  );
}

function ActiveLink({ href, children, exclude = [] }: NavProps) {
  const pathname = usePathname();
  const active = href === "/" ? pathname === "/" : within(pathname, href) && !exclude.some((x) => within(pathname, x));
  return <LinkView href={href} active={active}>{children}</LinkView>;
}

// 读取当前 URL 需要放在 Suspense 里（Next 16 要求），先显示无高亮的版本
export function NavLink({ href, children, exclude }: NavProps) {
  return (
    <Suspense fallback={<LinkView href={href} active={false}>{children}</LinkView>}>
      <ActiveLink href={href} exclude={exclude}>{children}</ActiveLink>
    </Suspense>
  );
}

export function PlatformNav({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const nav = ref.current!;
    const root = document.documentElement;
    const measure = () => root.style.setProperty("--nav-height", nav.offsetHeight + "px");
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(nav, { box: "border-box" });
    return () => {
      observer.disconnect();
      root.style.removeProperty("--nav-height");
    };
  }, []);

  return (
    <aside ref={ref} className="platform-nav sticky top-(--safe-top) z-40 flex shrink-0 flex-col border-b border-border bg-surface lg:h-(--app-height) lg:w-60 lg:border-r lg:border-b-0">
      {children}
    </aside>
  );
}
