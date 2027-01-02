"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export type NavItem = { href: string; label: string; icon: ReactNode; /** Path prefixes that also mark this item active. */ match?: string[]; /** New things to see there. */ count?: number };

export function NavLinks({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="flex flex-wrap gap-1.5 md:flex-col">
      {items.map((item) => {
        const active = [item.href, ...(item.match ?? [])].some((p) => path === p || path.startsWith(`${p}/`));
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={
              "flex h-11 flex-1 items-center gap-3 rounded px-3 text-[15px] font-semibold md:flex-none " +
              (active ? "bg-white text-sidebar" : "text-white hover:bg-sidebar-border")
            }
          >
            {item.icon}
            {item.label}
            {!!item.count && (
              <span className={`ml-auto min-w-6 rounded-full px-1.5 text-center text-[13px] leading-6 ${active ? "bg-brand text-white" : "bg-white text-sidebar"}`}>
                {item.count > 99 ? "99+" : item.count}
                <span className="sr-only"> new</span>
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
