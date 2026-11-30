import Link from "next/link";
import { Suspense } from "react";
import { AdminStatus } from "@/components/admin-status";
import { HeaderRunNow } from "@/components/header-run-now";
import { NavLinks, StaticNavLinks } from "@/components/nav-links";
import { PendingApprovalBadge } from "@/components/pending-approval-badge";
import { isAdmin } from "@/lib/auth/session";

function LogoMark() {
  return (
    <span aria-hidden className="grid size-9 place-items-center rounded-full bg-emerald-50 ring-1 ring-emerald-200">
      <svg viewBox="0 0 24 24" className="size-5 text-emerald-deep" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 12h4l2.5-6 4 12 3-8 1.5 2H22" />
      </svg>
    </span>
  );
}

async function MainNav() {
  const admin = await isAdmin();
  return (
    <NavLinks
      admin={admin}
      badge={
        admin ? (
          <Suspense fallback={null}>
            <PendingApprovalBadge />
          </Suspense>
        ) : null
      }
    />
  );
}

export function SiteHeader() {
  return (
    <header>
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-8">
        <div className="flex items-center gap-5">
          <Link href="/" className="flex items-center gap-2.5">
            <LogoMark />
            <span className="font-heading text-lg font-bold tracking-tight text-ink">Groww Pulse</span>
          </Link>
          {/* Reads the session (admin menu) and the URL (active page), so it streams in; plain links render instantly. */}
          <Suspense fallback={<StaticNavLinks />}>
            <MainNav />
          </Suspense>
        </div>
        <div className="flex items-center gap-3">
          <Suspense fallback={null}>
            <HeaderRunNow />
          </Suspense>
          {/* Reads the session cookie, so it streams in behind a boundary. */}
          <Suspense fallback={<span className="text-xs text-slate-500">…</span>}>
            <AdminStatus />
          </Suspense>
        </div>
      </div>
    </header>
  );
}
