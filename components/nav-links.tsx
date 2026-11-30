"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const links = [
  { href: "/", label: "Dashboard" },
  { href: "/runs", label: "Runs & Workflows" },
  { href: "/approve", label: "Approval Gate", badge: true },
  { href: "/pulse-log", label: "Pulse Log" },
  { href: "/drafts", label: "Email Drafts" },
  { href: "/reviews", label: "Reviews Data" },
  { href: "/about", label: "How it works" },
];

const base =
  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold tracking-[0.02em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function isActive(href: string, pathname: string) {
  if (href === "/") return pathname === "/";
  if (href === "/approve") return pathname === "/approve" || pathname.endsWith("/approve");
  if (href === "/runs") return pathname.startsWith("/runs") && !pathname.endsWith("/approve");
  return pathname.startsWith(href);
}

export function NavLinks({ badge }: { badge?: ReactNode }) {
  const pathname = usePathname();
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
                className={cn(base, active ? "bg-indigo-50 text-ink shadow-sm ring-1 ring-indigo-100" : "text-slate-600 hover:bg-slate-100 hover:text-ink")}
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
export function StaticNavLinks() {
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
