"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const allLinks = [
  { href: "/", label: "Home" },
  { href: "/runs", label: "Runs", adminOnly: true },
  { href: "/approve", label: "Approval", badge: true, adminOnly: true },
  { href: "/pulse-log", label: "Pulse Log", adminOnly: true },
  { href: "/drafts", label: "Drafts", adminOnly: true },
  { href: "/reviews", label: "Reviews" },
  { href: "/about", label: "How it works" },
];
/** Visitors get a short menu; pages that show results ahead of a run are for admins. */
const linksFor = (admin: boolean) => allLinks.filter((l) => admin || !l.adminOnly);

const base =
  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function isActive(href: string, pathname: string) {
  if (href === "/") return pathname === "/";
  if (href === "/approve") return pathname === "/approve" || pathname.endsWith("/approve");
  if (href === "/runs") return pathname.startsWith("/runs") && !pathname.endsWith("/approve");
  return pathname.startsWith(href);
}

export function NavLinks({ badge, admin = false }: { badge?: ReactNode; admin?: boolean }) {
  const pathname = usePathname();
  const links = linksFor(admin);
  return (
    <nav aria-label="Main" className="hidden lg:block">
      <ul className="flex items-center gap-0.5">
        {links.map((l) => {
          const active = isActive(l.href, pathname);
          return (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={cn(base, active ? "bg-emerald-50 text-emerald-900" : "text-slate-600 hover:bg-black/[0.04] hover:text-ink")}
              >
                {l.label}
                {l.badge && badge}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Same links without the active highlight (no URL access), used as the Suspense fallback. */
export function StaticNavLinks({ admin = false }: { admin?: boolean }) {
  const links = linksFor(admin);
  return (
    <nav aria-label="Main" className="hidden lg:block">
      <ul className="flex items-center gap-0.5">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className={cn(base, "text-slate-600 hover:bg-slate-100 hover:text-ink")}>
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
