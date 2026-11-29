import Link from "next/link";
import { Suspense } from "react";
import { AdminStatus } from "@/components/admin-status";
import { NavLinks } from "@/components/nav-links";

export function SiteHeader() {
  return (
    <header className="border-b">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
        <Link href="/" className="font-heading text-base font-semibold tracking-tight">
          Groww Weekly Pulse
        </Link>
        <NavLinks />
        <div className="ml-auto">
          {/* Reads the session cookie, so it streams in behind a boundary. */}
          <Suspense fallback={<span className="text-xs text-muted-foreground">Checking access…</span>}>
            <AdminStatus />
          </Suspense>
        </div>
      </div>
    </header>
  );
}
