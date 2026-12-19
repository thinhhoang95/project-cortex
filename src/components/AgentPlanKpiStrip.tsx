"use client";

import { DELAY_BUCKET_COLORS } from "@/components/AgentPlanSpatialMap";
import { DELAY_BUCKETS } from "@/lib/agentPlanStats";

export interface PlanKpiTile {
  key: string;
  label: string;
  value: string;
  /** Second line under the value. */
  detail?: string;
  /** Explanation shown on hover. */
  title?: string;
  tone?: "default" | "good" | "warn";
}

interface AgentPlanKpiStripProps {
  tiles: PlanKpiTile[];
  /** Delayed flights per delay class, drawn as one stacked bar. */
  delayBuckets?: number[] | null;
  delayScopeLabel?: string;
  className?: string;
}

const TONE_CLASS: Record<NonNullable<PlanKpiTile["tone"]>, string> = {
  default: "text-white/90",
  good: "text-emerald-300",
  warn: "text-amber-300",
};

/** Headline figures of a regulation plan, with the delay distribution. */
export default function AgentPlanKpiStrip({
  tiles,
  delayBuckets = null,
  delayScopeLabel = "Delay per flight",
  className = "",
}: AgentPlanKpiStripProps) {
  const delayedTotal = delayBuckets ? delayBuckets.reduce((sum, count) => sum + count, 0) : 0;
  return (
    <div
      className={`grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5 ${className}`}
    >
      {tiles.map((tile) => (
        <div
          key={tile.key}
          title={tile.title}
          className="min-w-0 rounded-xl border border-white/10 bg-black/25 px-3 py-2"
        >
          <div className="truncate text-[10px] uppercase tracking-wide text-white/45">{tile.label}</div>
          <div className={`mt-0.5 truncate text-base font-semibold ${TONE_CLASS[tile.tone ?? "default"]}`}>
            {tile.value}
          </div>
          {tile.detail && <div className="truncate text-[11px] text-white/50">{tile.detail}</div>}
        </div>
      ))}
      {delayBuckets && delayedTotal > 0 && (
        <div className="min-w-0 rounded-xl border border-white/10 bg-black/25 px-3 py-2 col-span-2">
          <div className="truncate text-[10px] uppercase tracking-wide text-white/45">
            {delayScopeLabel} (min)
          </div>
          <div className="mt-2 flex h-2 w-full gap-[2px] overflow-hidden rounded-full">
            {DELAY_BUCKETS.map((bucket, index) =>
              delayBuckets[index] > 0 ? (
                <div
                  key={bucket.key}
                  title={`${delayBuckets[index]} flights · ${bucket.label} min`}
                  style={{ flexGrow: delayBuckets[index], backgroundColor: DELAY_BUCKET_COLORS[index] }}
                />
              ) : null,
            )}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-white/50">
            {DELAY_BUCKETS.map((bucket, index) => (
              <span key={bucket.key} className="flex items-center gap-1">
                <span
                  className="h-2 w-2 rounded-sm"
                  style={{ backgroundColor: DELAY_BUCKET_COLORS[index] }}
                />
                {bucket.label}
                <span className="font-semibold text-white/85">{delayBuckets[index]}</span>
                <span className="text-white/35">
                  {Math.round((delayBuckets[index] / delayedTotal) * 100)}%
                </span>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
