/**
 * Small presentational building blocks for the "Groww Pulse & Agentic Clarifier" design system:
 * white panels on a slate canvas, pill badges (emerald = verified, indigo = agent, amber = gate),
 * uppercase section labels, metric cards and a dark JSON viewer for MCP payloads.
 */
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Panel({ className, children, as: Tag = "section", ...rest }: { className?: string; children: ReactNode; as?: "section" | "div" | "article" } & React.HTMLAttributes<HTMLElement>) {
  return (
    <Tag className={cn("rounded-[22px] bg-white shadow-card ring-1 ring-black/[0.04]", className)} {...rest}>
      {children}
    </Tag>
  );
}

export type PillTone = "emerald" | "indigo" | "amber" | "red" | "slate";

const pillTone: Record<PillTone, string> = {
  emerald: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  indigo: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  red: "bg-red-50 text-red-700 ring-red-200",
  slate: "bg-slate-100 text-slate-700 ring-slate-200",
};
const dotTone: Record<PillTone, string> = {
  emerald: "bg-emerald-brand",
  indigo: "bg-agent",
  amber: "bg-gate",
  red: "bg-red-500",
  slate: "bg-slate-400",
};

export function Pill({ tone = "slate", dot, pulse, mono, className, children }: { tone?: PillTone; dot?: boolean; pulse?: boolean; mono?: boolean; className?: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-wide ring-1 ring-inset",
        mono && "font-mono font-medium",
        pillTone[tone],
        className,
      )}
    >
      {dot && <span aria-hidden className={cn("size-1.5 rounded-full", dotTone[tone], pulse && "animate-pulse-dot")} />}
      {children}
    </span>
  );
}

export function SectionLabel({ tone = "slate", children, className }: { tone?: PillTone; children: ReactNode; className?: string }) {
  return (
    <h3 className={cn("flex items-center gap-2 font-sans text-xs font-semibold uppercase tracking-[0.06em] text-slate-700", className)}>
      <span aria-hidden className={cn("size-1.5 rounded-full", dotTone[tone])} />
      {children}
    </h3>
  );
}

export function MetricCard({ label, value, hint, icon, tone = "slate" }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode; tone?: PillTone }) {
  return (
    <Panel as="div" className="p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">{label}</p>
        {icon && <span className={cn("text-slate-400", tone === "emerald" && "text-emerald-deep", tone === "indigo" && "text-agent", tone === "amber" && "text-gate-deep")}>{icon}</span>}
      </div>
      <p className="mt-3 font-mono text-lg font-medium text-ink">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </Panel>
  );
}

/** Dark, syntax-tinted JSON viewer for MCP payloads (React escapes all text). */
export function JsonBlock({ value, className, maxHeight = "max-h-96" }: { value: unknown; className?: string; maxHeight?: string }) {
  const json = JSON.stringify(value, null, 2) ?? "null";
  const tokens = json.split(/("(?:\\.|[^"\\])*"(?:\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?)/g);
  return (
    <pre className={cn("overflow-auto rounded-xl border border-white/10 bg-ink p-4 font-mono text-xs leading-relaxed text-slate-300", maxHeight, className)}>
      {tokens.map((t, i) => {
        if (/^".*":$/.test(t.replace(/\s/g, ""))) return <span key={i} className="text-sky-400">{t}</span>;
        if (t.startsWith('"')) return <span key={i} className="text-emerald-300">{t}</span>;
        if (/^(true|false|null)$/.test(t)) return <span key={i} className="text-amber-300">{t}</span>;
        if (/^-?\d/.test(t)) return <span key={i} className="text-violet-300">{t}</span>;
        return <span key={i}>{t}</span>;
      })}
    </pre>
  );
}

export function PageTitle({ eyebrow, title, description, actions }: { eyebrow?: ReactNode; title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-3xl">
        {eyebrow && <div className="mb-2">{eyebrow}</div>}
        <h1 className="font-heading text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[32px]">{title}</h1>
        {description && <p className="mt-2 text-sm leading-relaxed text-slate-600 sm:text-base">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function ShareBar({ pct, tone = "emerald" }: { pct: number; tone?: PillTone }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100" role="presentation">
      <div className={cn("h-full rounded-full", dotTone[tone])} style={{ width: `${Math.max(2, Math.min(100, pct))}%` }} />
    </div>
  );
}
