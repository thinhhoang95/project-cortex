"use client";

import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, History, Layers2, MapPin, MousePointerClick, PlaneLanding, PlaneTakeoff, Route, Ruler, Sparkles, X } from "lucide-react";
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";

import FlightStatisticsButton from "@/components/FlightStatisticsButton";
import Select from "@/components/Select";
import { clock } from "@/components/dynamic-rad/ComputeDialog";
import RoutePatternMap, { AFTER_LINE, BEFORE_LINE, PICKED_LINE, type PatternSide } from "@/components/dynamic-rad/RoutePatternMap";
import RouteProfiles from "@/components/dynamic-rad/RouteProfiles";
import { Change, LESS, MORE } from "@/components/dynamic-rad/SlotCharts";
import { BUTTON, IconText, MUTED, Problem, SearchBox, Segmented, Waiting } from "@/components/dynamic-rad/ui";
import { errorText } from "@/components/dynamic-rad/useRadJob";
import {
  dynamicRadApi,
  filterFlights,
  flightDelta,
  formatCount,
  formatNm,
  formatSigned,
  GROUP_REASONS,
  sortFlights,
  type FlightDetail,
  type FlightRoute,
  type FlightSort,
  type ResultFlight,
  type ResultPayload,
} from "@/lib/dynamicRad";
import { belongsTo, type MeasureFlights } from "@/lib/measureFlights";
import type { Trajectory } from "@/lib/models";

const PAGE = 100;

type Props = {
  result: ResultPayload;
  /** The routes that the edits replaced, and the ones they gave. */
  routes: { before: Trajectory[]; after: Trajectory[] };
  callsigns: Map<string, string>;
  /** Shows one flight on the main map; missing where there is no such map. */
  onShowFlight?: (flightId: string) => void;
  /** The changes of the draft with their flights, and the one whose flights are listed; null for all. */
  measures?: MeasureFlights[];
  rule?: string | null;
  onRule?: (rule: string | null) => void;
  /** Brings the flights of one change out on the main map. */
  onShowMeasure?: ShowMeasure;
};

export type ShowMeasure = (rule: string, label: string, flightIds: string[]) => void;

const EVERY = "all"; // a rule is `rule:<id>` in the select, so that it cannot be taken for this

const COLUMNS: { by: FlightSort["by"]; label: string; left?: boolean }[] = [
  { by: "flight_id", label: "Flight", left: true },
  { by: "pair", label: "From and to", left: true },
  { by: "eobt", label: "Off block", left: true },
  { by: "base_flown_nm", label: "Before" },
  { by: "edited_flown_nm", label: "After" },
  { by: "delta", label: "Extra" },
];

/** The old and the new routes on one map, and beside it the flights with what each one flies more or less. */
export default function ResultRoutes({ result, routes, callsigns, onShowFlight, measures = [], rule = null, onRule, onShowMeasure }: Props) {
  const [show, setShow] = useState<PatternSide>("both");
  const [picked, setPicked] = useState<string | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [onlyNew, setOnlyNew] = useState(true);
  const [sort, setSort] = useState<FlightSort>({ by: "delta", descending: true });
  const [limit, setLimit] = useState(PAGE);

  const rows = useMemo(
    () => sortFlights(filterFlights(rule === null ? result.flights : result.flights.filter((flight) => belongsTo(flight, rule)), text, onlyNew, callsigns), sort),
    [callsigns, onlyNew, result.flights, rule, sort, text],
  );
  const measure = rule === null ? undefined : measures.find((item) => item.rule === rule);
  // the map draws the flights of the list, so a search narrows the pattern too
  const listed = useMemo(() => new Set(rows.map((flight) => flight.flight_id)), [rows]);
  const drawn = useMemo(
    () => ({
      before: routes.before.filter((track) => listed.has(track.flightId)),
      after: routes.after.filter((track) => listed.has(track.flightId)),
    }),
    [listed, routes],
  );
  const largest = useMemo(() => rows.reduce((most, flight) => Math.max(most, Math.abs(flightDelta(flight) ?? 0)), 0), [rows]);
  const pick = (id: string | null) => {
    setPicked(id);
    if (!id) return;
    const at = rows.findIndex((flight) => flight.flight_id === id);
    if (at >= limit) setLimit(Math.ceil((at + 1) / PAGE) * PAGE);
    // after the row is there
    window.setTimeout(() => document.getElementById(`rad-flight-${id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 0);
  };
  const pickedFlight = picked ? result.flights.find((flight) => flight.flight_id === picked) : undefined;

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="space-y-2 xl:sticky xl:top-4 xl:self-start">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-80 max-w-full">
            <Segmented
              label="Routes on the map"
              value={show}
              onChange={setShow}
              options={[
                { value: "both", label: "Both", icon: Layers2 },
                { value: "before", label: "Before", icon: History },
                { value: "after", label: "After", icon: Sparkles },
              ]}
            />
          </div>
          <span className={`flex flex-wrap items-center gap-x-3 text-[11px] ${MUTED}`}>
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="w-5 border-t-2 border-dashed" style={{ borderColor: BEFORE_LINE }} />
              {formatCount(drawn.before.length)} before
            </span>
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-0.5 w-5" style={{ backgroundColor: AFTER_LINE }} />
              {formatCount(drawn.after.length)} after
            </span>
            {picked && (
              <span className="flex items-center gap-1.5">
                <span aria-hidden="true" className="h-0.5 w-5" style={{ backgroundColor: PICKED_LINE }} />
                the chosen flight, after
              </span>
            )}
          </span>
        </div>
        <RoutePatternMap before={drawn.before} after={drawn.after} show={show} pickedId={picked} onPick={pick} className={picked ? "h-[max(300px,calc(94vh-570px))]" : "h-[max(420px,calc(94vh-400px))]"} />
        {picked && <RouteProfiles before={routes.before.find((track) => track.flightId === picked)} after={routes.after.find((track) => track.flightId === picked)} show={show} />}
        {pickedFlight ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-amber-300/40 bg-amber-400/10 px-3 py-1.5 text-xs">
            <span className="font-mono font-semibold">{callsigns.get(pickedFlight.flight_id) ?? pickedFlight.flight_id}</span>
            <IconText icon={Route}>
              {pickedFlight.origin} to {pickedFlight.destination}
            </IconText>
            <Extra flight={pickedFlight} />
            <span className="flex-1" />
            {onShowFlight && (
              <button type="button" className={BUTTON} onClick={() => onShowFlight(pickedFlight.flight_id)}>
                <MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                On the main map
              </button>
            )}
            <button type="button" className={BUTTON} onClick={() => setPicked(null)}>
              <X aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              All routes again
            </button>
          </div>
        ) : (
          <p className={`text-[11px] ${MUTED}`}>
            <IconText icon={MousePointerClick}>
              Where lines run together the map gets brighter. Click a line or a flight of the list to see its two routes alone, with their altitude.
            </IconText>
          </p>
        )}
        {!routes.before.length && !routes.after.length && (
          <p className={`text-xs ${MUTED}`}>No flight got another route, so there is no pattern to compare.</p>
        )}
      </div>

      <div className="min-w-0 space-y-2">
        {onRule && (measures.length > 1 || measure) && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label htmlFor="flights-of-measure" className={MUTED}>
              Flights of
            </label>
            <Select
              id="flights-of-measure"
              size="sm"
              className="min-w-0 flex-1"
              value={rule === null ? EVERY : `rule:${rule}`}
              onChange={(event) => {
                setPicked(null);
                onRule(event.target.value === EVERY ? null : event.target.value.slice("rule:".length));
              }}
            >
              <option value={EVERY}>all changes</option>
              {measures.map((item) => (
                <option key={item.rule} value={`rule:${item.rule}`}>
                  {`${item.label} (${formatCount(item.newRoutes)} new ${item.newRoutes === 1 ? "route" : "routes"} of ${formatCount(item.flights)})`}
                </option>
              ))}
            </Select>
            {onShowMeasure && measure && (
              <button
                type="button"
                className={BUTTON}
                disabled={!measure.newRoutes}
                title="Draw only the old and new routes of these flights on the map of the page"
                onClick={() => onShowMeasure(measure.rule, measure.label, result.flights.filter((flight) => flight.new_route && belongsTo(flight, measure.rule)).map((flight) => flight.flight_id))}
              >
                <MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                On the main map
              </button>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="min-w-[14rem] flex-1">
            <SearchBox value={text} onChange={setText} placeholder="Search flight, callsign, aerodrome or rule" />
          </div>
          <label className="flex items-center gap-1.5 text-xs text-white/80">
            <input type="checkbox" checked={onlyNew} onChange={(event) => setOnlyNew(event.target.checked)} />
            Only flights with a new route
          </label>
          <FlightStatisticsButton
            flightIds={rows.map((flight) => flight.flight_id)}
            title="More about the listed flights: aerodromes, hours, sectors"
            ariaLabel="Open the statistics of the listed flights"
            buttonClassName="!h-7 !w-7 !rounded-lg !border-white/20 bg-white/10"
          />
        </div>
        <p className={`text-xs ${MUTED}`}>
          {formatCount(rows.length)} of {formatCount(result.flights.length)} flights that were planned again. Distances are those flown, in NM.
        </p>
        <div className="modal-scrollbar overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full min-w-[560px] text-right text-xs tabular-nums">
            <thead className="bg-slate-800">
              <tr>
                <th className="w-6" />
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
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, limit).map((flight) => {
                const id = flight.flight_id;
                const delta = flightDelta(flight);
                return (
                  <Fragment key={id}>
                    <tr
                      id={`rad-flight-${id}`}
                      onClick={() => pick(picked === id ? null : id)}
                      aria-selected={picked === id}
                      className={`cursor-pointer border-t border-white/10 ${picked === id ? "bg-amber-400/15" : "hover:bg-white/5"}`}
                    >
                      <td className="py-1 pl-1">
                        <button
                          type="button"
                          aria-expanded={opened === id}
                          aria-label={`${opened === id ? "Hide" : "Show"} the routes of ${callsigns.get(id) ?? id}`}
                          title="The route before and after, and why the flight was planned again"
                          onClick={(event) => {
                            event.stopPropagation();
                            setOpened(opened === id ? null : id);
                          }}
                          className="rounded p-1 text-white/70 hover:bg-white/15 hover:text-white"
                        >
                          <ChevronRight aria-hidden="true" className={`h-3.5 w-3.5 transition-transform ${opened === id ? "rotate-90" : ""}`} />
                        </button>
                      </td>
                      <td className="px-2 py-1.5 text-left font-mono">
                        {callsigns.get(id) ?? id}
                        {callsigns.has(id) && <span className={`ml-1.5 text-[10px] ${MUTED}`}>{id}</span>}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-left">
                        {flight.origin} to {flight.destination}
                      </td>
                      <td className="px-2 py-1.5 text-left">{clock(flight.eobt)}</td>
                      <td className="px-2 py-1.5">{flight.base_flown_nm === null ? "no route" : formatNm(flight.base_flown_nm)}</td>
                      <td className="px-2 py-1.5">{flight.edited_flown_nm === null ? "no route" : formatNm(flight.edited_flown_nm)}</td>
                      <td className="px-2 py-1.5">
                        {delta === null ? (
                          "–"
                        ) : !flight.new_route ? (
                          <span className={MUTED}>same route</span>
                        ) : (
                          <span className="inline-flex items-center justify-end gap-1.5">
                            <span aria-hidden="true" className="hidden h-1.5 w-12 overflow-hidden rounded-full bg-white/10 sm:block">
                              <span
                                className="block h-full rounded-full"
                                style={{ width: `${largest ? (100 * Math.abs(delta)) / largest : 0}%`, backgroundColor: delta > 0 ? MORE : LESS }}
                              />
                            </span>
                            {formatSigned(delta, formatNm)}
                          </span>
                        )}
                      </td>
                    </tr>
                    {opened === id && (
                      <tr>
                        <td colSpan={COLUMNS.length + 1} className="bg-slate-900/50 p-3 text-left">
                          <FlightContext plan={result.meta.plan} flight={flight} onShowFlight={onShowFlight} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        {!rows.length && <p className={`py-4 text-center text-sm ${MUTED}`}>No flight matches.</p>}
        {rows.length > limit && (
          <button type="button" className={`${BUTTON} w-full`} onClick={() => setLimit(limit + PAGE)}>
            <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            Show {Math.min(PAGE, rows.length - limit)} more
          </button>
        )}
      </div>
    </div>
  );
}

export function SortHead({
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

function Extra({ flight }: { flight: ResultFlight }) {
  const delta = flightDelta(flight);
  if (delta === null) return <span className={MUTED}>{flight.edited_flown_nm === null ? "no route after the edits" : "no route before the edits"}</span>;
  return (
    <span className="inline-flex items-center gap-1.5 tabular-nums">
      <Ruler aria-hidden="true" className="h-3.5 w-3.5 opacity-75" />
      {formatNm(flight.base_flown_nm)} → {formatNm(flight.edited_flown_nm)} NM
      {flight.new_route ? <Change value={Math.round(delta * 10) / 10} /> : <span className={MUTED}>same route</span>}
    </span>
  );
}

/** The words of a route text that the other route does not have. */
function ownWords(route: string | null, other: string | null): Set<string> {
  const theirs = new Set((other ?? "").split(/\s+/));
  return new Set((route ?? "").split(/\s+/).filter((word) => word && !theirs.has(word)));
}

function RouteText({ icon, label, route, other, tone }: { icon: typeof History; label: string; route: FlightRoute | null; other: FlightRoute | null; tone: string }) {
  if (!route) return null;
  const own = ownWords(route.route, other?.route ?? null);
  return (
    <div className="min-w-0 rounded-lg border border-white/10 bg-white/5 p-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px]">
        <IconText icon={icon} className="font-semibold">{label}</IconText>
        {route.accepted && route.dist_nm !== null && <IconText icon={Ruler}>{formatNm(route.dist_nm)} NM flown</IconText>}
        {route.accepted && route.cost_nm !== null && (
          <span className={MUTED} title="What the planner compares: the distance and what it adds for climbs and the like">
            cost {formatNm(route.cost_nm)} NM
          </span>
        )}
        {route.rfl !== null && <span className={MUTED}>requested FL{route.rfl}</span>}
      </div>
      {route.accepted && route.route ? (
        <p className="mt-1.5 break-words font-mono text-[11px] leading-relaxed text-white/75">
          {route.route.split(/\s+/).map((word, i) => (
            <Fragment key={i}>
              {own.has(word) ? (
                <mark className="rounded px-0.5 font-semibold text-white" style={{ backgroundColor: tone }}>
                  {word}
                </mark>
              ) : (
                word
              )}{" "}
            </Fragment>
          ))}
        </p>
      ) : (
        <p className="mt-1.5 text-[11px]">No route that keeps the rules was found{route.reason ? `: ${route.reason}` : "."}</p>
      )}
    </div>
  );
}

/** What stands behind one row: both routes as text, with what differs brought out, and why the flight was planned again. */
function FlightContext({ plan, flight, onShowFlight }: { plan: string; flight: ResultFlight; onShowFlight?: (flightId: string) => void }) {
  const [detail, setDetail] = useState<FlightDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    setError(null);
    dynamicRadApi
      .flight(plan, flight.flight_id, abort.signal)
      .then(setDetail)
      .catch((reason) => {
        if (!abort.signal.aborted) setError(errorText(reason));
      });
    return () => abort.abort();
  }, [attempt, flight.flight_id, plan]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
        <IconText icon={PlaneTakeoff}>
          {flight.origin}, off block {clock(flight.eobt)}
        </IconText>
        <IconText icon={PlaneLanding}>{flight.destination}</IconText>
        <Extra flight={flight} />
        <span className="flex-1" />
        {onShowFlight && (
          <button type="button" className={`${BUTTON} !py-0.5`} onClick={() => onShowFlight(flight.flight_id)}>
            <MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            Show on the main map
          </button>
        )}
      </div>
      <p className="text-[11px]">
        <span className={MUTED}>Planned again because of </span>
        <span className="font-mono">{flight.rules.join(", ") || "the edits"}</span>
        <span className={MUTED}>: {flight.groups.map((group) => GROUP_REASONS[group] ?? group).join("; ")}.</span>
      </p>
      {error && <Problem onRetry={() => setAttempt(attempt + 1)}>{error}</Problem>}
      {!detail && !error && <Waiting className="text-xs">Loading the two routes…</Waiting>}
      {detail && (
        <div className="grid gap-2 lg:grid-cols-2">
          <RouteText icon={History} label="Before the edits" route={detail.base_route ?? detail.route} other={detail.route} tone={`${LESS}8c`} />
          <RouteText icon={Sparkles} label="After the edits" route={detail.route} other={detail.base_route} tone={`${MORE}8c`} />
        </div>
      )}
      {detail && !flight.new_route && <p className={`text-[11px] ${MUTED}`}>The flight was planned again and kept its route.</p>}
    </div>
  );
}
