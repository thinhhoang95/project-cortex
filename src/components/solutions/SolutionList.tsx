"use client";

import { MUTED, Problem, Waiting } from "@/components/dynamic-rad/ui";
import { formatCount, formatNm, formatSigned } from "@/lib/dynamicRad";
import { partsText, trafficText, type SolutionListItem } from "@/lib/solutions";

/** The stored network solutions, newest first, each with its parts and what it does to the excess. */
export default function SolutionList({ items, error, onRetry, selected, onSelect }: {
  items: SolutionListItem[] | null;
  error: string | null;
  onRetry: () => void;
  selected?: string | null;
  onSelect: (solution: string) => void;
}) {
  if (error) return <Problem onRetry={onRetry}>{error}</Problem>;
  if (!items) return <p className="text-sm"><Waiting>Loading the solutions…</Waiting></p>;
  if (!items.length) return <p className={`rounded-xl border border-white/10 bg-white/5 p-4 text-sm ${MUTED}`}>No network solution is stored for this day yet.</p>;
  return (
    <ul className="space-y-2">
      {items.map((item) => {
        const h = item.headline;
        const change = h.excess_before !== null && h.excess_after !== null ? h.excess_after - h.excess_before : null;
        return (
          <li key={item.run_id}>
            <button
              type="button"
              onClick={() => onSelect(item.run_id)}
              aria-pressed={item.run_id === selected}
              className={`w-full rounded-xl border px-4 py-3 text-left transition-colors ${item.run_id === selected ? "border-blue-400/60 bg-blue-500/15" : "border-white/10 bg-white/5 hover:bg-white/10"}`}
            >
              <span className="flex items-start justify-between gap-3">
                <span className="min-w-0 break-words text-sm font-semibold">{item.label}</span>
                {change !== null && (
                  <span className="shrink-0 text-right text-sm font-semibold tabular-nums">
                    {formatSigned(change, formatCount)}
                    <span className={`block text-[10px] font-normal ${MUTED}`}>excess</span>
                  </span>
                )}
              </span>
              <span className={`mt-1 block text-xs ${MUTED}`}>
                {partsText(item.parts)}, {trafficText(item.traffic)}
              </span>
              <span className={`mt-1 block text-[11px] tabular-nums ${MUTED}`}>
                {[
                  h.new_routes !== null ? `${formatCount(h.new_routes)} new routes, ${formatSigned(h.extra_nm, formatNm)} NM` : "",
                  h.delay_min !== null ? `${formatCount(h.delayed ?? 0)} flights delayed, ${formatCount(h.delay_min)} min` : "",
                ]
                  .filter(Boolean)
                  .join("; ")}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
