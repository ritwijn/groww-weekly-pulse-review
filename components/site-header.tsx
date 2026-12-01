import Link from "next/link";
import { Suspense } from "react";
import { AdminStatus } from "@/components/admin-status";
import { HeaderRunNow } from "@/components/header-run-now";
import { NavLinks, StaticNavLinks } from "@/components/nav-links";
import { PendingApprovalBadge } from "@/components/pending-approval-badge";
import { isAdmin } from "@/lib/auth/session";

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
    <header className="border-b border-line">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-8">
        <div className="flex items-center gap-5">
          <Link href="/" className="flex items-baseline gap-2" aria-label="Groww Weekly Pulse, home">
            <span className="wordmark text-[1.15rem] text-ink">Groww Weekly Pulse</span>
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
