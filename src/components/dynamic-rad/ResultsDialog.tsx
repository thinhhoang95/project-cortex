"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { Fragment, useMemo, useState, type ReactNode } from "react";

import ModalDialog from "@/components/ModalDialog";
import { clock } from "@/components/dynamic-rad/ComputeDialog";
import SlotCharts from "@/components/dynamic-rad/SlotCharts";
import { BUTTON, MUTED, Notes, Problem, SearchBox, Segmented, Select } from "@/components/dynamic-rad/ui";
import {
  cellValue,
  EDIT_LABELS,
  filterFlights,
  filterSectorRows,
  flightDelta,
  formatCount,
  formatLevels,
  formatNm,
  formatPercent,
  formatSigned,
  GROUP_REASONS,
  percentChange,
  sectorRows,
  sortFlights,
  sortSectorRows,
  type CountView,
  type FlightSort,
  type ResultPayload,
  type SectorFilter,
  type SectorRow,
  type SectorSort,
} from "@/lib/dynamicRad";

const SECTOR_PAGE = 100;
const FLIGHT_PAGE = 200;

type Props = {
  open: boolean;
  onClose: () => void;
  result: ResultPayload | null;
  error: string | null;
  onRetry: () => void;
  callsigns: Map<string, string>;
  onShowFlight: (flightId: string) => void;
};

/** What an edit did: to the nine complexity counts of every sector, and to the flights. */
export default function ResultsDialog({ open, onClose, result, error, onRetry, callsigns, onShowFlight }: Props) {
  const [tab, setTab] = useState<"sectors" | "flights">("sectors");
  const meta = result?.meta;
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={meta ? `Effect of the edits${meta.label ? `: ${meta.label}` : ""}` : "Effect of the edits"}
      description={
        meta &&
        `${meta.edits.map((edit) => `${edit.rule_id} (${EDIT_LABELS[edit.op].toLowerCase()})`).join(", ")}. Compared with the base plan for the traffic of ${meta.traffic_day}.`
      }
      width="w-[min(1480px,97vw)]"
      height="h-[94vh]"
    >
      <div className="space-y-4 p-6">
        {error && <Problem onRetry={onRetry}>{error}</Problem>}
        {!result && !error && <p className={`text-sm ${MUTED}`}>Loading the comparison…</p>}
        {result && meta && (
          <>
            <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Tile label="Flights planned again" value={formatCount(meta.flights_affected)} note={meta.flights ? `of ${formatCount(meta.flights)} in the traffic of the day` : ""} />
              <Tile
                label="Flights with a new route"
                value={formatCount(meta.flights_new_route)}
                note={
                  [
                    meta.flights_lost_route ? `${formatCount(meta.flights_lost_route)} found no route any more` : "",
                    meta.flights_gained_route ? `${formatCount(meta.flights_gained_route)} found one for the first time` : "",
                  ]
                    .filter(Boolean)
                    .join(", ") || "all others keep theirs"
                }
              />
              <Tile label="Distance of these flights" value={`${formatSigned(meta.distance_delta_nm, formatNm)} NM`} note="those with a route before and after" />
              <Tile
                label="Sectors with a change"
                value={formatCount(meta.sectors_with_a_change)}
                note={`of ${formatCount(meta.sectors_with_traffic)} with traffic`}
              />
            </dl>
            <Notes items={meta.warnings} />
            <div className="w-72">
              <Segmented
                label="Show"
                value={tab}
                onChange={setTab}
                options={[
                  { value: "sectors", label: "Airspace complexity" },
                  { value: "flights", label: "Flights" },
                ]}
              />
            </div>
            {tab === "sectors" ? (
              <Sectors key={meta.plan} result={result} />
            ) : (
              <Flights key={meta.plan} result={result} callsigns={callsigns} onShowFlight={onShowFlight} />
            )}
          </>
        )}
      </div>
    </ModalDialog>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-slate-900/40 px-4 py-3">
      <dt className={`text-xs ${MUTED}`}>{label}</dt>
      <dd className="text-2xl font-semibold">{value}</dd>
      <dd className={`text-xs ${MUTED}`}>{note}</dd>
    </div>
  );
}

function SortHead({
  active,
  descending,
  onSort,
  title,
  children,
  left = false,
}: {
  active: boolean;
  descending: boolean;
  onSort: () => void;
  title?: string;
  children: ReactNode;
  left?: boolean;
}) {
  const Arrow = descending ? ArrowDown : ArrowUp;
  return (
    <th aria-sort={active ? (descending ? "descending" : "ascending") : "none"} className={`px-2 py-2 align-bottom font-medium ${left ? "text-left" : "text-right"}`}>
      <button type="button" title={title} onClick={onSort} className={`inline-flex items-end gap-1 hover:text-white ${active ? "text-white" : "text-white/70"}`}>
        {children}
        <Arrow aria-hidden="true" className={`h-3 w-3 shrink-0 ${active ? "" : "opacity-0"}`} />
      </button>
    </th>
  );
}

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

/** Red for more, blue for less, nothing for no change. The sign is in the text, so colour only helps to scan. */
function tint(delta: number, largest: number): string | undefined {
  if (!delta || !largest) return undefined;
  const strength = 0.12 + 0.5 * Math.sqrt(Math.abs(delta) / largest);
  return delta > 0 ? `rgba(220, 60, 61, ${strength})` : `rgba(51, 140, 237, ${strength})`;
}

function Sectors({ result }: { result: ResultPayload }) {
  const last = result.slots.length - 1;
  const [filter, setFilter] = useState<SectorFilter>({ text: "", onlyChanged: true, direction: "any", metric: null });
  const [span, setSpan] = useState<[number, number]>([0, last]);
  const [view, setView] = useState<CountView>("delta");
  const [sort, setSort] = useState<SectorSort>({ by: 0, descending: true });
  const [limit, setLimit] = useState(SECTOR_PAGE);
  const [opened, setOpened] = useState<string | null>(null);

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
        <span className="flex-1" />
        <span className={`text-xs ${MUTED}`}>From</span>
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
      <p className={`text-xs ${MUTED}`}>
        {formatCount(rows.length)} of {formatCount(all.length)} sectors. Every 2 minutes the aircraft in each open sector are
        counted; a number adds these counts up over the chosen time. The nine counts measure different things and are not
        combined. Click a sector for its course over the day.
      </p>
      <div className="modal-scrollbar overflow-x-auto rounded-xl border border-white/10">
        <table className="w-full min-w-[1080px] text-right text-xs tabular-nums">
          <thead className="bg-slate-800">
            <tr>
              <SortHead left active={sort.by === "sector"} descending={sort.descending} onSort={by("sector")}>
                Sector
              </SortHead>
              {result.metrics.map((metric, m) => (
                <SortHead key={metric.key} title={`${metric.label}: ${metric.counts}`} active={sort.by === m} descending={sort.descending} onSort={by(m)}>
                  {metric.short}
                </SortHead>
              ))}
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
                          columns="grid-cols-3 xl:grid-cols-5"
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
        <button type="button" className={`${BUTTON} w-full`} onClick={() => setLimit(limit + SECTOR_PAGE)}>
          Show {Math.min(SECTOR_PAGE, rows.length - limit)} more
        </button>
      )}
    </div>
  );
}

const FLIGHT_COLUMNS: { by: FlightSort["by"]; label: string; left?: boolean }[] = [
  { by: "flight_id", label: "Flight", left: true },
  { by: "pair", label: "From and to", left: true },
  { by: "eobt", label: "Off block", left: true },
  { by: "base_nm", label: "Before" },
  { by: "edited_nm", label: "After" },
  { by: "delta", label: "Change" },
];

function Flights({ result, callsigns, onShowFlight }: { result: ResultPayload } & Pick<Props, "callsigns" | "onShowFlight">) {
  const [text, setText] = useState("");
  const [onlyNew, setOnlyNew] = useState(true);
  const [sort, setSort] = useState<FlightSort>({ by: "delta", descending: false });
  const [limit, setLimit] = useState(FLIGHT_PAGE);
  const rows = useMemo(
    () => sortFlights(filterFlights(result.flights, text, onlyNew, callsigns), sort),
    [callsigns, onlyNew, result.flights, sort, text],
  );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-80">
          <SearchBox value={text} onChange={setText} placeholder="Search flight, callsign, aerodrome or rule" />
        </div>
        <label className="flex items-center gap-1.5 text-xs text-white/80">
          <input type="checkbox" checked={onlyNew} onChange={(event) => setOnlyNew(event.target.checked)} />
          Only flights with a new route
        </label>
        <span className={`text-xs ${MUTED}`}>
          {formatCount(rows.length)} of {formatCount(result.flights.length)} flights that were planned again
        </span>
      </div>
      <div className="modal-scrollbar overflow-x-auto rounded-xl border border-white/10">
        <table className="w-full min-w-[900px] text-right text-xs tabular-nums">
          <thead className="bg-slate-800">
            <tr>
              {FLIGHT_COLUMNS.map((column) => (
                <SortHead
                  key={column.by}
                  left={column.left}
                  active={sort.by === column.by}
                  descending={sort.descending}
                  onSort={() => setSort({ by: column.by, descending: sort.by === column.by && !sort.descending })}
                >
                  {column.label}
                </SortHead>
              ))}
              <th className="px-2 py-2 text-left font-medium text-white/70">Planned again because</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, limit).map((flight) => {
              const delta = flightDelta(flight);
              return (
                <tr key={flight.flight_id} className="border-t border-white/10 hover:bg-white/5">
                  <td className="px-2 py-1.5 text-left font-mono">
                    {callsigns.get(flight.flight_id) ?? flight.flight_id}
                    {callsigns.has(flight.flight_id) && <span className={`ml-2 ${MUTED}`}>{flight.flight_id}</span>}
                  </td>
                  <td className="px-2 py-1.5 text-left">
                    {flight.origin} to {flight.destination}
                  </td>
                  <td className="px-2 py-1.5 text-left">{clock(flight.eobt)}</td>
                  <td className="px-2 py-1.5">{flight.base_nm === null ? "no route" : `${formatNm(flight.base_nm)} NM`}</td>
                  <td className="px-2 py-1.5">{flight.edited_nm === null ? "no route" : `${formatNm(flight.edited_nm)} NM`}</td>
                  <td className="px-2 py-1.5">{delta === null ? "–" : flight.new_route ? `${formatSigned(delta, formatNm)} NM` : "same route"}</td>
                  <td className="px-2 py-1.5 text-left">
                    <span className="font-mono">{flight.rules.join(", ")}</span>
                    <span className={`ml-2 ${MUTED}`}>{flight.groups.map((group) => GROUP_REASONS[group] ?? group).join("; ")}</span>
                  </td>
                  <td className="px-2 py-1.5">
                    <button type="button" className={`${BUTTON} !px-2 !py-0.5`} onClick={() => onShowFlight(flight.flight_id)}>
                      Show on map
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!rows.length && <p className={`py-4 text-center text-sm ${MUTED}`}>No flight matches.</p>}
      {rows.length > limit && (
        <button type="button" className={`${BUTTON} w-full`} onClick={() => setLimit(limit + FLIGHT_PAGE)}>
          Show {Math.min(FLIGHT_PAGE, rows.length - limit)} more
        </button>
      )}
    </div>
  );
}
