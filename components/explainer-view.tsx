import { ExternalLink, ShieldCheck } from "lucide-react";
import { Pill } from "@/components/kit";
import type { FeeExplainer } from "@/lib/schemas";

/** The fee explainer as numbered fact cards plus its official sources. */
export function ExplainerView({ explainer }: { explainer: FeeExplainer }) {
  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-heading text-xl font-semibold leading-snug text-ink">Understanding {explainer.fee_name}</h3>
        <p className="mt-2 text-sm italic leading-relaxed text-slate-600">Addresses: {explainer.addresses}</p>
      </div>
      <ol className="space-y-2">
        {explainer.bullets.map((b, i) => (
          <li key={b} className="flex gap-3 rounded-xl bg-slate-50 p-3 ring-1 ring-line">
            <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-indigo-50 font-mono text-xs font-medium text-agent-deep ring-1 ring-indigo-100">
              {i + 1}
            </span>
            <p className="text-sm leading-relaxed text-slate-700">{b}</p>
          </li>
        ))}
      </ol>
      <div className="rounded-xl bg-indigo-50/60 p-4 ring-1 ring-indigo-100">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.06em] text-slate-700">
            <ShieldCheck className="size-4 text-emerald-deep" aria-hidden /> Official sources
          </p>
          <Pill tone="emerald" mono>
            allow-list confirmed
          </Pill>
        </div>
        <ul className="space-y-1">
          {explainer.source_urls.map((u) => (
            <li key={u}>
              <a href={u} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between gap-2 break-all font-mono text-xs text-agent-deep hover:underline">
                {u}
                <ExternalLink className="size-3.5 shrink-0" aria-hidden />
              </a>
            </li>
          ))}
        </ul>
      </div>
      <p className="font-mono text-[11px] text-slate-500">Last checked: {explainer.last_checked} · neutral tone checked</p>
    </div>
  );
}
