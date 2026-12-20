"use client";

import { ChevronDown, Layers } from "lucide-react";
import { useMemo, useState } from "react";

import SlotCharts from "@/components/dynamic-rad/SlotCharts";
import { BUTTON, MUTED, SearchBox, Select } from "@/components/dynamic-rad/ui";
import { formatCount, formatLevels, type Metric, type SectorCounts, type Slot } from "@/lib/dynamicRad";

const PAGE = 40;
const ALL = "*";

/** The counts of all sectors added up, slot by slot. Open sectors do not overlap, so no aircraft is counted twice. */
function together(sectors: SectorCounts[], slots: number, metrics: number): SectorCounts {
  const add = (pick: (sector: SectorCounts) => number[][] | undefined) =>
    Array.from({ length: slots }, (_, slot) =>
      Array.from({ length: metrics }, (_, m) => sectors.reduce((sum, sector) => sum + (pick(sector)?.[slot]?.[m] ?? 0), 0)),
    );
  const compared = sectors.some((sector) => sector.edited);
  return {
    sector_id: ALL,
    open_samples: Array.from({ length: slots }, (_, slot) => Math.max(0, ...sectors.map((sector) => sector.open_samples[slot]))),
    base: add((sector) => sector.base),
    edited: compared ? add((sector) => sector.edited ?? sector.base) : undefined,
    min_fl: null,
    max_fl: null,
  };
}

type Props = {
  /** Null when the plan has no counts for these sectors. */
  data: { metrics: Metric[]; slots: Slot[]; sectors: SectorCounts[] } | null;
  countsReady: boolean;
  /** What the sectors lie under, as the texts name it. */
  where?: string;
};

/** The nine complexity counts of the collapsed sectors under an airspace: together or one by one, with the values at the clock. */
export default function SectorComplexity({ data, countsReady, where = "the airspace" }: Props) {
  const [chosen, setChosen] = useState(ALL);
  const [metric, setMetric] = useState("0");
  const [text, setText] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const all = useMemo(() => data && together(data.sectors, data.slots.length, data.metrics.length), [data]);
  const m = Number(metric);
  const rows = useMemo(() => {
    const sum = (counts: number[][] | undefined) => (counts ?? []).reduce((total, slot) => total + slot[m], 0);
    return (data?.sectors ?? [])
      .map((sector) => ({ sector, count: sum(sector.edited ?? sector.base), was: sum(sector.base) }))
      .sort((a, b) => b.count - a.count || a.sector.sector_id.localeCompare(b.sector.sector_id));
  }, [data, m]);

  if (!data || !all) {
    return (
      <p className={`py-4 text-sm ${MUTED}`}>
        {countsReady ? `There are no complexity counts for ${where}.` : "The complexity counts of this plan have not been made yet."}
      </p>
    );
  }
  if (!data.sectors.length) {
    return <p className={`py-4 text-sm ${MUTED}`}>No collapsed sector of this day overlaps {where}.</p>;
  }
  const shown = chosen === ALL ? all : (data.sectors.find((sector) => sector.sector_id === chosen) ?? all);
  const found = rows.filter(({ sector }) => sector.sector_id.toUpperCase().includes(text.trim().toUpperCase()));
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">
          {chosen === ALL ? `All ${data.sectors.length} sectors of ${where}` : `Sector ${chosen}`}
        </h3>
        {chosen !== ALL && (
          <button type="button" className={`${BUTTON} !py-0.5`} onClick={() => setChosen(ALL)}>
            <Layers aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            All sectors
          </button>
        )}
      </div>
      <SlotCharts metrics={data.metrics} slots={data.slots} base={shown.base} edited={shown.edited} open={shown.open_samples} />
      <p className={`text-[11px] ${MUTED}`}>
        Every 2 minutes the aircraft in each open sector are counted; a number adds these up. Every chart has its own scale.
        Collapsed sectors with at least a tenth of their area in {where} are included in full.
      </p>
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <SearchBox value={text} onChange={setText} placeholder="Search sectors" />
        </div>
        <Select
          label="Count shown in the list"
          value={metric}
          onChange={setMetric}
          options={data.metrics.map((item, i) => ({ value: String(i), label: item.short }))}
        />
      </div>
      <ul className="divide-y divide-white/10">
        {found.slice(0, limit).map(({ sector, count, was }) => (
          <li key={sector.sector_id}>
            <button
              type="button"
              aria-pressed={sector.sector_id === chosen}
              onClick={() => setChosen(sector.sector_id === chosen ? ALL : sector.sector_id)}
              className={`flex w-full items-baseline gap-2 rounded-lg px-2 py-1.5 text-left text-xs hover:bg-white/10 ${
                sector.sector_id === chosen ? "bg-white/15" : ""
              }`}
            >
              <span className="font-mono font-semibold">{sector.sector_id}</span>
              <span className={`min-w-0 flex-1 truncate ${MUTED}`}>
                {formatLevels(sector.min_fl, sector.max_fl)}
                {sector.inside !== undefined && `, ${Math.round(100 * sector.inside)}% inside`}
              </span>
              <span className="tabular-nums">
                {count !== was && <span className={MUTED}>{formatCount(was)} → </span>}
                {formatCount(count)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {found.length > limit && (
        <button type="button" className={`${BUTTON} w-full`} onClick={() => setLimit(limit + PAGE)}>
          <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          Show {Math.min(PAGE, found.length - limit)} more
        </button>
      )}
    </div>
  );
}
