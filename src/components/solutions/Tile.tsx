import { TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";

import { LESS, MORE } from "@/components/dynamic-rad/SlotCharts";
import { IconText, MUTED } from "@/components/dynamic-rad/ui";

/** One figure with its name and a line that says what it means. `change`: marks it as more or less than before. */
export default function Tile({ icon, label, value, note, change }: { icon: LucideIcon; label: string; value: string; note: string; change?: number | null }) {
  return (
    <div className="rounded-xl border border-white/10 bg-slate-900/40 px-4 py-3">
      <dt className={`text-xs ${MUTED}`}>
        <IconText icon={icon}>{label}</IconText>
      </dt>
      <dd className="flex items-center gap-2 text-2xl font-semibold tabular-nums">
        {value}
        {!!change && (
          <span className="rounded p-0.5" style={{ backgroundColor: `${change > 0 ? MORE : LESS}59` }} title={change > 0 ? "More than before" : "Less than before"}>
            {change > 0 ? <TrendingUp aria-hidden="true" className="h-4 w-4" /> : <TrendingDown aria-hidden="true" className="h-4 w-4" />}
          </span>
        )}
      </dd>
      <dd className={`text-xs ${MUTED}`}>{note}</dd>
    </div>
  );
}
