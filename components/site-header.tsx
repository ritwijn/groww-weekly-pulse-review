import { Clock } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { AdminStatus } from "@/components/admin-status";
import { HeaderRunNow } from "@/components/header-run-now";
import { NavLinks, StaticNavLinks } from "@/components/nav-links";
import { PendingApprovalBadge } from "@/components/pending-approval-badge";
import { appConfig } from "@/config/app";

function LogoMark() {
  return (
    <span aria-hidden className="grid size-9 place-items-center rounded-xl bg-emerald-50 ring-1 ring-emerald-200">
      <svg viewBox="0 0 24 24" className="size-5 text-emerald-deep" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 12h4l2.5-6 4 12 3-8 1.5 2H22" />
      </svg>
    </span>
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
            <span className="hidden rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-indigo-800 sm:inline">
              Agentic AI
            </span>
          </Link>
          {/* The active-page highlight reads the URL, so it streams in; plain links render instantly. */}
          <Suspense fallback={<StaticNavLinks />}>
            <NavLinks
              badge={
                <Suspense fallback={null}>
                  <PendingApprovalBadge />
                </Suspense>
              }
            />
          </Suspense>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 font-mono text-[11px] text-slate-600 2xl:flex">
            <Clock className="size-3.5 text-gate-deep" aria-hidden />
            Next run: {appConfig.schedule.label.replace("Mondays, ", "Mon ")}
          </span>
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
