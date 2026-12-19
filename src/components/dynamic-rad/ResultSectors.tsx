"use client";

import { ChartNoAxesCombined, ChevronDown, ChevronRight, Clock } from "lucide-react";
import { Fragment, useMemo, useState } from "react";

import { SortHead } from "@/components/dynamic-rad/ResultRoutes";
import SlotCharts from "@/components/dynamic-rad/SlotCharts";
import { BUTTON, IconText, metricIcon, MUTED, SearchBox, Segmented, Select } from "@/components/dynamic-rad/ui";
import {
  cellValue,
  filterSectorRows,
  formatCount,
  formatLevels,
  formatPercent,
  formatSigned,
  percentChange,
  sectorRows,
  sortSectorRows,
  type CountView,
  type ResultPayload,
  type SectorFilter,
  type SectorRow,
  type SectorSort,
} from "@/lib/dynamicRad";
import { sumSectors } from "@/lib/dynamicRadFlights";

const PAGE = 100;

const VIEWS: { value: CountView; label: string }[] = [
  { value: "delta", label: "Change" },
  { value: "percent", label: "Change in %" },
  { value: "base", label: "Before" },
  { value: "edited", label: "After" },
];

function show(value: number | null, view: CountView): string {
  if (view === "percent") return formatPercent(value);
  if (view === "delta") return value === 0 ? "0" : formatSigned(value);
  return formatCount(value ?? 0);
}

/** Orange for more, blue for less, nothing for no change. The sign is in the text, so colour only helps to scan. */
function tint(delta: number, largest: number): string | undefined {
  if (!delta || !largest) return undefined;
  const strength = 0.12 + 0.5 * Math.sqrt(Math.abs(delta) / largest);
  return delta > 0 ? `rgba(231, 102, 36, ${strength})` : `rgba(51, 140, 237, ${strength})`;
}

/** What the edits did to the nine complexity counts: of the listed sectors together, and of each one. */
export default function ResultSectors({ result }: { result: ResultPayload }) {
  const last = result.slots.length - 1;
  const [filter, setFilter] = useState<SectorFilter>({ text: "", onlyChanged: true, direction: "any", metric: null });
  const [span, setSpan] = useState<[number, number]>([0, last]);
  const [view, setView] = useState<CountView>("delta");
  const [sort, setSort] = useState<SectorSort>({ by: 0, descending: true });
  const [limit, setLimit] = useState(PAGE);
  const [opened, setOpened] = useState<string | null>(null);
  const [together, setTogether] = useState(true);

  const all = useMemo(() => sectorRows(result, span[0], span[1]), [result, span]);
  const rows = useMemo(() => sortSectorRows(filterSectorRows(all, filter), sort, view), [all, filter, sort, view]);
  const largest = useMemo(
    () => result.metrics.map((_, m) => all.reduce((most, row) => Math.max(most, Math.abs(row.delta[m])), 0)),
    [all, result.metrics],
  );
  const total = useMemo(() => {
    const add = (pick: (row: SectorRow) => number[]) => result.metrics.map((_, m) => rows.reduce((sum, row) => sum + pick(row)[m], 0));
    return { base: add((row) => row.base), edited: add((row) => row.edited), delta: add((row) => row.delta) };
  }, [result.metrics, rows]);
  // the course over the day does not depend on the order of the rows
  const listed = useMemo(() => filterSectorRows(all, filter), [all, filter]);
  const sum = useMemo(
    () => (together ? sumSectors(listed.map((row) => row.sector), result.slots.length, result.metrics.length) : null),
    [listed, result.metrics.length, result.slots.length, together],
  );
  const by = (column: SectorSort["by"]) => () =>
    setSort(sort.by === column ? { by: column, descending: !sort.descending } : { by: column, descending: column !== "sector" });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="w-60">
          <SearchBox value={filter.text} onChange={(text) => setFilter({ ...filter, text })} placeholder="Search sectors, e.g. EDYY LFE" />
        </div>
        <Select
          label="Direction of the change"
          value={filter.direction}
          onChange={(direction) => setFilter({ ...filter, direction })}
          options={[
            { value: "any", label: "Up or down" },
            { value: "up", label: "Going up" },
            { value: "down", label: "Going down" },
          ]}
        />
        <Select
          label="Count that has to change"
          value={filter.metric === null ? "any" : String(filter.metric)}
          onChange={(metric) => setFilter({ ...filter, metric: metric === "any" ? null : Number(metric) })}
          options={[{ value: "any", label: "in any count" }, ...result.metrics.map((metric, i) => ({ value: String(i), label: `in ${metric.short}` }))]}
        />
        <label className="flex items-center gap-1.5 text-xs text-white/80">
          <input
            type="checkbox"
            checked={filter.onlyChanged}
            disabled={filter.direction !== "any"}
            onChange={(event) => setFilter({ ...filter, onlyChanged: event.target.checked })}
          />
          Only sectors with a change
        </label>
      </div>

      <section className="rounded-xl border border-white/10 bg-slate-900/40">
        <button type="button" aria-expanded={together} onClick={() => setTogether(!together)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-semibold hover:bg-white/5">
          <ChevronRight aria-hidden="true" className={`h-4 w-4 shrink-0 text-white/60 transition-transform ${together ? "rotate-90" : ""}`} />
          <ChartNoAxesCombined aria-hidden="true" className="h-4 w-4 shrink-0 opacity-75" />
          The {formatCount(listed.length)} listed sectors together, over the day
          <span className={`ml-2 text-xs font-normal ${MUTED}`}>Drag along a chart to read the values before and after at that time.</span>
        </button>
        {together && sum && (
          <div className="border-t border-white/10 p-4">
            {listed.length ? (
              <SlotCharts
                metrics={result.metrics}
                slots={result.slots}
                base={sum.base}
                edited={sum.edited ?? sum.base}
                open={sum.open_samples}
                columns="grid-cols-1 md:grid-cols-2 xl:grid-cols-3"
                size="large"
              />
            ) : (
              <p className={`text-sm ${MUTED}`}>No sector matches.</p>
            )}
          </div>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <p className={`min-w-0 flex-1 basis-96 text-xs ${MUTED}`}>
          {formatCount(rows.length)} of {formatCount(all.length)} sectors. Every 2 minutes the aircraft in each open sector are counted; a
          number adds these counts up over the chosen time. The nine counts measure different things and are not combined. Click a
          sector for its course over the day.
        </p>
        <IconText icon={Clock} className={`text-xs ${MUTED}`}>
          From
        </IconText>
        <Select
          label="From"
          value={String(span[0])}
          onChange={(value) => setSpan([Number(value), Math.max(Number(value), span[1])])}
          options={result.slots.map((slot) => ({ value: String(slot.index), label: slot.label.split("-")[0] }))}
        />
        <span className={`text-xs ${MUTED}`}>to</span>
        <Select
          label="To"
          value={String(span[1])}
          onChange={(value) => setSpan([Math.min(Number(value), span[0]), Number(value)])}
          options={result.slots.map((slot) => ({ value: String(slot.index), label: slot.label.split("-")[1] }))}
        />
        <Segmented label="Values" value={view} onChange={setView} options={VIEWS} />
      </div>
      <div className="modal-scrollbar overflow-x-auto rounded-xl border border-white/10">
        <table className="w-full min-w-[1080px] text-right text-xs tabular-nums">
          <thead className="bg-slate-800">
            <tr>
              <SortHead left active={sort.by === "sector"} descending={sort.descending} onSort={by("sector")}>
                Sector
              </SortHead>
              {result.metrics.map((metric, m) => {
                const Icon = metricIcon(metric.key);
                return (
                  <SortHead key={metric.key} title={`${metric.label}: ${metric.counts}`} active={sort.by === m} descending={sort.descending} onSort={by(m)}>
                    <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0 opacity-75" />
                    {metric.short}
                  </SortHead>
                );
              })}
              <SortHead
                title="In how many of the nine counts the sector changes"
                active={sort.by === "total_change"}
                descending={sort.descending}
                onSort={by("total_change")}
              >
                Counts changed
              </SortHead>
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-white/15 bg-white/5 font-semibold">
              <th className="px-2 py-2 text-left font-semibold">All {formatCount(rows.length)} listed</th>
              {result.metrics.map((metric, m) => (
                <td key={metric.key} className="px-2 py-2">
                  {show(view === "percent" ? percentChange(total.base[m], total.edited[m]) : total[view][m], view)}
                </td>
              ))}
              <td />
            </tr>
            {rows.slice(0, limit).map((row) => {
              const id = row.sector.sector_id;
              return (
                <Fragment key={id}>
                  <tr className={`border-t border-white/10 ${opened === id ? "bg-white/10" : "hover:bg-white/5"}`}>
                    <th className="px-2 py-1.5 text-left font-normal">
                      <button type="button" aria-expanded={opened === id} onClick={() => setOpened(opened === id ? null : id)} className="text-left hover:underline">
                        <ChevronRight aria-hidden="true" className={`mr-1 inline h-3.5 w-3.5 text-white/60 transition-transform ${opened === id ? "rotate-90" : ""}`} />
                        <span className="font-mono font-semibold">{id}</span>
                        <span className={`ml-2 ${MUTED}`}>{formatLevels(row.sector.min_fl, row.sector.max_fl)}</span>
                      </button>
                    </th>
                    {result.metrics.map((metric, m) => {
                      const shown = view === "delta" || view === "percent";
                      return (
                        <td
                          key={metric.key}
                          title={`${metric.label}: ${formatCount(row.base[m])} before, ${formatCount(row.edited[m])} after`}
                          className={`px-2 py-1.5 ${shown && !row.delta[m] ? "text-white/40" : ""}`}
                          style={{ backgroundColor: shown ? tint(row.delta[m], largest[m]) : undefined }}
                        >
                          {show(cellValue(row, m, view), view)}
                        </td>
                      );
                    })}
                    <td className={`px-2 py-1.5 ${MUTED}`}>{row.delta.filter((value) => value !== 0).length}</td>
                  </tr>
                  {opened === id && (
                    <tr>
                      <td colSpan={result.metrics.length + 2} className="bg-slate-900/50 p-4 text-left">
                        <SlotCharts
                          metrics={result.metrics}
                          slots={result.slots}
                          base={row.sector.base}
                          edited={row.sector.edited ?? row.sector.base}
                          open={row.sector.open_samples}
                          columns="grid-cols-1 md:grid-cols-2 xl:grid-cols-3"
                          size="large"
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {!rows.length && <p className={`py-4 text-center text-sm ${MUTED}`}>No sector matches.</p>}
      {rows.length > limit && (
        <button type="button" className={`${BUTTON} w-full`} onClick={() => setLimit(limit + PAGE)}>
          <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          Show {Math.min(PAGE, rows.length - limit)} more
        </button>
      )}
    </div>
  );
}
