import { ArrowUpRight, Check, FileText, Mail } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export interface Destination {
  label: string;
  detail: string;
  href: string;
  kind: "app-doc" | "google-doc" | "app-mail" | "gmail";
}

const ICON: Record<Destination["kind"], { icon: typeof FileText; cls: string }> = {
  "app-doc": { icon: FileText, cls: "bg-emerald-50 text-emerald-deep" },
  "google-doc": { icon: FileText, cls: "bg-[#e8f0fe] text-[#1a73e8]" },
  "app-mail": { icon: Mail, cls: "bg-indigo-50 text-agent-deep" },
  gmail: { icon: Mail, cls: "bg-[#fce8e6] text-[#d93025]" },
};

/** Where an approved action's output landed, as clickable destinations. */
export function SavedTo({ title, destinations, className }: { title: string; destinations: Destination[]; className?: string }) {
  if (destinations.length === 0) return null;
  return (
    <div className={cn("rounded-2xl bg-emerald-50/60 p-4 ring-1 ring-emerald-200", className)}>
      <p className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
        <span className="pop-in grid size-5 place-items-center rounded-full bg-emerald-deep text-white">
          <Check className="size-3" aria-hidden />
        </span>
        {title}
      </p>
      <ul className={cn("mt-3 grid gap-2 sm:grid-cols-2", destinations.length > 2 && "lg:grid-cols-4")}>
        {destinations.map((d) => {
          const { icon: Icon, cls } = ICON[d.kind];
          const external = d.href.startsWith("http");
          const body = (
            <>
              <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", cls)}>
                <Icon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-ink">{d.label}</span>
                <span className="block truncate text-xs text-slate-500">{d.detail}</span>
              </span>
              <ArrowUpRight className="size-4 shrink-0 text-slate-400 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-ink" aria-hidden />
            </>
          );
          const cardCls = "group flex items-center gap-3 rounded-xl bg-white p-3 ring-1 ring-black/[0.05] transition hover:shadow-raised";
          return (
            <li key={d.label}>
              {external ? (
                <a href={d.href} target="_blank" rel="noreferrer" className={cardCls}>
                  {body}
                </a>
              ) : (
                <Link href={d.href} className={cardCls}>
                  {body}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The destinations for a run's doc entry and email draft. */
export function docDestinations(doc: { weekOf: string; externalUrl: string | null } | null): Destination[] {
  if (!doc) return [];
  return [
    { label: "Pulse Log", detail: `Week of ${doc.weekOf}`, href: `/pulse-log#week-${doc.weekOf}`, kind: "app-doc" },
    ...(doc.externalUrl ? [{ label: "Google Doc", detail: "Appended to the end of the doc", href: doc.externalUrl, kind: "google-doc" as const }] : []),
  ];
}

export function draftDestinations(draft: { id: string; subject: string; externalUrl: string | null } | null): Destination[] {
  if (!draft) return [];
  return [
    { label: "Email draft", detail: draft.subject, href: `/drafts/${draft.id}`, kind: "app-mail" },
    ...(draft.externalUrl ? [{ label: "Gmail", detail: "In your Drafts folder", href: draft.externalUrl, kind: "gmail" as const }] : []),
  ];
}
