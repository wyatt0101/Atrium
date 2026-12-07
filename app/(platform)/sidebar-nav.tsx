"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { cn } from "@/core/ui";

type Props = { href: string; children: ReactNode };

function LinkView({ href, children, active }: Props & { active: boolean }) {
  return (
    <Link
      href={href}
      className={cn(
        "flex shrink-0 items-center gap-3 rounded-lg px-3 py-2 text-sm transition",
        active ? "bg-primary/10 font-medium text-primary" : "text-foreground hover:bg-border/60",
      )}
    >
      {children}
    </Link>
  );
}

function ActiveLink({ href, children }: Props) {
  const pathname = usePathname();
  const active = href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
  return <LinkView href={href} active={active}>{children}</LinkView>;
}

// 读取当前 URL 需要放在 Suspense 里（Next 16 要求），先显示无高亮的版本
export function NavLink({ href, children }: Props) {
  return (
    <Suspense fallback={<LinkView href={href} active={false}>{children}</LinkView>}>
      <ActiveLink href={href}>{children}</ActiveLink>
    </Suspense>
  );
}
