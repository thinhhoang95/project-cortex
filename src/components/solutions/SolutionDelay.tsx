"use client";

import { ChevronDown, Clock, Plane, Timer } from "lucide-react";
import { useMemo, useState } from "react";

import { clock } from "@/components/dynamic-rad/ComputeDialog";
import { SortHead } from "@/components/dynamic-rad/ResultRoutes";
import Select from "@/components/Select";
import { BUTTON, MUTED, SearchBox } from "@/components/dynamic-rad/ui";
import Tile from "@/components/solutions/Tile";
import { formatCount } from "@/lib/dynamicRad";
import { delayOf } from "@/lib/measureFlights";
import type { RegulationDelays, SolutionFlight, SolutionMeasure, SolutionSummary } from "@/lib/solutions";

const PAGE = 100;
type Column = "flight" | "pair" | "eobt" | "delay";
const COLUMNS: { by: Column; label: string; left?: boolean }[] = [
  { by: "flight", label: "Flight", left: true },
  { by: "pair", label: "From and to", left: true },
  { by: "eobt", label: "Off block", left: true },
  { by: "delay", label: "Delay, min" },
];
const VALUE: Record<Column, (flight: SolutionFlight) => string | number> = {
  flight: (flight) => flight.callsign || flight.flight_id,
  pair: (flight) => `${flight.origin} ${flight.destination}`,
  eobt: (flight) => flight.eobt,
  delay: (flight) => flight.delay_min,
};

type Props = {
  summary: SolutionSummary;
  flights: SolutionFlight[];
  /** What each regulation gave to its flights, by the id of its measure, and the one that is looked at; null for all. */
  regulationDelays?: RegulationDelays;
  regulation?: string | null;
  onRegulation?: (id: string | null) => void;
};

const NONE: RegulationDelays = {};

/** A volume can be regulated more than once, so the window is part of the name. */
function nameOf(measure: SolutionMeasure): string {
  return [measure.label, measure.window, measure.traffic].filter(Boolean).join(", ");
}

/** The delays that the regulations give, or one of them: how they spread, and flight by flight. */
export default function SolutionDelay({ summary, flights: everyFlight, regulationDelays = NONE, regulation = null, onRegulation }: Props) {
  const whole = summary.kpis.delay;
  const regulations = summary.measures.filter((measure) => measure.kind === "regulation");
  const own = regulation === null ? undefined : regulationDelays[regulation];
  // of one regulation, a flight has the minutes that this one gave; its other delay stands beside it
  const flights = useMemo(
    () => (own ? everyFlight.filter((flight) => own[flight.flight_id]).map((flight) => ({ ...flight, delay_min: own[flight.flight_id] })) : everyFlight),
    [everyFlight, own],
  );
  const inAll = useMemo(() => new Map(everyFlight.map((flight) => [flight.flight_id, flight.delay_min])), [everyFlight]);
  const delay = useMemo(() => (whole && own ? delayOf(Object.values(own), whole.classes) : whole), [own, whole]);
  const [text, setText] = useState("");
  const [sort, setSort] = useState<{ by: Column; descending: boolean }>({ by: "delay", descending: true });
  const [limit, setLimit] = useState(PAGE);
  const rows = useMemo(() => {
    const asked = text.trim().toUpperCase();
    const value = VALUE[sort.by];
    return flights
      .filter((flight) => flight.delay_min > 0)
      .filter((f) => !asked || [f.flight_id, f.callsign, f.origin, f.destination, ...f.regulations].some((word) => word.toUpperCase().includes(asked)))
      .sort((a, b) => {
        const [x, y] = [value(a), value(b)];
        return (x < y ? -1 : x > y ? 1 : 0) * (sort.descending ? -1 : 1) || a.flight_id.localeCompare(b.flight_id);
      });
  }, [flights, sort, text]);
  if (!delay) return <p className={`py-6 text-center text-sm ${MUTED}`}>Regulations are not part of this solution, so no flight is delayed.</p>;
  const most = Math.max(1, ...delay.classes.map((row) => row.flights));
  const minutes = (value: number | null) => (value === null ? "–" : `${formatCount(value)} min`);
  return (
    <div className="space-y-5">
      {onRegulation && regulations.length > 1 && (
        <div className="flex max-w-3xl flex-wrap items-center gap-2 text-xs">
          <label htmlFor="delays-of-regulation" className={MUTED}>
            Delays of
          </label>
          <Select
            id="delays-of-regulation"
            size="sm"
            className="min-w-0 flex-1"
            value={own ? (regulation as string) : ""}
            onChange={(event) => {
              setLimit(PAGE);
              onRegulation(event.target.value || null);
            }}
          >
            <option value="">all regulations</option>
            {regulations.map((measure, i) => (
              <option key={measure.id} value={measure.id} disabled={!regulationDelays[measure.id]}>
                {`${i + 1}. ${nameOf(measure)} (${regulationDelays[measure.id] ? `${formatCount(measure.flights ?? 0)} flights, ${formatCount(measure.delay_min ?? 0)} min` : "delays known only together with others"})`}
              </option>
            ))}
          </Select>
        </div>
      )}
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Tile icon={Timer} label="Delay in all" value={minutes(delay.total_min)} note={delay.min_per_flight_of_day !== null ? `${delay.min_per_flight_of_day} min per flight of the day` : own ? "from this regulation alone" : ""} />
        <Tile icon={Plane} label="Flights delayed" value={formatCount(delay.flights)} note={`${formatCount(delay.flights_over_15)} by more than 15 min`} />
        <Tile icon={Clock} label="Average of a delayed flight" value={minutes(delay.mean_min)} note={`half of them have ${minutes(delay.median_min)} or less`} />
        <Tile icon={Clock} label="95 of 100 delayed flights" value={`≤ ${minutes(delay.p95_min)}`} note="the other five wait longer" />
        <Tile icon={Clock} label="Longest delay" value={minutes(delay.max_min)} note="of one flight" />
      </dl>
      <section className="space-y-2">
        <h3 className="text-sm font-semibold">Flights by length of the delay</h3>
        <ul className="space-y-1.5 text-xs">
          {delay.classes.map((row) => (
            <li key={row.from} className="grid grid-cols-[7rem_minmax(0,1fr)_4rem] items-center gap-3 tabular-nums">
              <span className={MUTED}>{row.to === null ? `over ${row.from - 1} min` : `${row.from} to ${row.to} min`}</span>
              <span aria-hidden="true" className="h-3 overflow-hidden rounded bg-white/5">
                <span className="block h-full rounded bg-blue-500" style={{ width: `${(100 * row.flights) / most}%` }} />
              </span>
              <span className="text-right">{formatCount(row.flights)}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-sm font-semibold">Delayed flights</h3>
          <div className="ml-auto w-80 max-w-full">
            <SearchBox value={text} onChange={setText} placeholder="Search flight, aerodrome or regulation" />
          </div>
        </div>
        <div className="modal-scrollbar overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full min-w-[560px] text-right text-xs tabular-nums">
            <thead className="bg-slate-800">
              <tr>
                {COLUMNS.map((column) => (
                  <SortHead
                    key={column.by}
                    left={column.left}
                    active={sort.by === column.by}
                    descending={sort.descending}
                    onSort={() => setSort({ by: column.by, descending: sort.by === column.by ? !sort.descending : !column.left })}
                  >
                    {column.label}
                  </SortHead>
                ))}
                <th className="px-2 py-2 text-left font-medium text-white/70">Regulated at</th>
                <th className="px-2 py-2 text-left font-medium text-white/70">Route</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {rows.slice(0, limit).map((flight) => (
                <tr key={flight.flight_id}>
                  <td className="px-2 py-1.5 text-left font-mono">
                    {flight.callsign || flight.flight_id}
                    {flight.callsign && <span className={`ml-1.5 text-[10px] ${MUTED}`}>{flight.flight_id}</span>}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-left">
                    {flight.origin} to {flight.destination}
                  </td>
                  <td className="px-2 py-1.5 text-left">{clock(flight.eobt)}</td>
                  <td className="px-2 py-1.5">
                    {formatCount(flight.delay_min)}
                    {own && inAll.get(flight.flight_id) !== flight.delay_min && <span className={`ml-1.5 ${MUTED}`}>of {formatCount(inAll.get(flight.flight_id) ?? 0)}</span>}
                  </td>
                  <td className="px-2 py-1.5 text-left font-mono">{flight.regulations.join(", ") || "–"}</td>
                  <td className="px-2 py-1.5 text-left">{flight.new_route ? "new route too" : <span className={MUTED}>same route</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && <p className={`py-4 text-center text-sm ${MUTED}`}>No flight matches.</p>}
        {rows.length > limit && (
          <button type="button" className={`${BUTTON} w-full`} onClick={() => setLimit(limit + PAGE)}>
            <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
            Show {Math.min(PAGE, rows.length - limit)} more of {formatCount(rows.length)}
          </button>
        )}
      </section>
    </div>
  );
}
