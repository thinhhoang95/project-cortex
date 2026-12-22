"use client";

import { Check, ChevronDown, Clock, Flame, Gauge, Layers, Minus, Plane, Route, Ruler, Scale, TrendingUp } from "lucide-react";
import { useState } from "react";

import { Change } from "@/components/dynamic-rad/SlotCharts";
import { BUTTON, IconText, metricIcon, MUTED } from "@/components/dynamic-rad/ui";
import Tile from "@/components/solutions/Tile";
import { formatCount, formatNm, formatSigned, type Metric } from "@/lib/dynamicRad";
import { PART_LABELS, type SolutionMeasure, type SolutionParts, type SolutionSummary } from "@/lib/solutions";

const PAGE = 15;
const KIND_LABELS: Record<SolutionMeasure["kind"], string> = { rad: "RAD rule", scenario: "Reroute scenario", directive: "Reroute directive", regulation: "Regulation" };
const count = (value: number | null | undefined) => (value === null || value === undefined ? "–" : formatCount(value));

type Props = {
  summary: SolutionSummary;
  metrics: Metric[];
  sectors?: { changed: number; withTraffic: number } | null;
  demandReady?: boolean;
  /** The ids of the measures whose flights can be shown, and what shows them. */
  withFlights?: ReadonlySet<string>;
  onShowFlights?: (measure: SolutionMeasure) => void;
};

/** The whole solution on one page: its parts, the main figures, what each stage did, and the measures one by one. */
export default function SolutionOverview({ summary, metrics, sectors, demandReady = true, withFlights, onShowFlights }: Props) {
  const { demand, routes, delay, flights, efficiency } = summary.kpis;
  return (
    <div className="space-y-5">
      <ul className="flex flex-wrap gap-2 text-xs" aria-label="Parts of the solution">
        {(Object.keys(PART_LABELS) as (keyof SolutionParts)[]).map((part) => (
          <li
            key={part}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 ${summary.parts[part] ? "border-emerald-400/40 bg-emerald-500/10" : `border-white/10 ${MUTED}`}`}
          >
            {summary.parts[part] ? <Check aria-hidden="true" className="h-3.5 w-3.5" /> : <Minus aria-hidden="true" className="h-3.5 w-3.5" />}
            {PART_LABELS[part]}
            {!summary.parts[part] && ": not part of this solution"}
          </li>
        ))}
      </ul>

      {demand ? (
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Tile
            icon={Gauge}
            label="Excess over capacity"
            value={formatCount(demand.excess_after)}
            change={demand.excess_change}
            note={`${formatCount(demand.excess_before)} before (${formatSigned(demand.excess_change)}${demand.excess_change_pct === null ? "" : `, ${formatSigned(demand.excess_change_pct, (v) => v.toFixed(1))}%`}); flights over the hourly capacity, summed over volumes and time bins`}
          />
          <Tile
            icon={Flame}
            label="Hotspot periods"
            value={formatCount(demand.hotspots_after)}
            change={demand.hotspots_after - demand.hotspots_before}
            note={`${formatCount(demand.hotspots_before)} before`}
          />
          <Tile
            icon={TrendingUp}
            label="Highest excess in one hour"
            value={formatCount(demand.peak_excess_after)}
            change={demand.peak_excess_after - demand.peak_excess_before}
            note={`${formatCount(demand.peak_excess_before)} before`}
          />
          <Tile
            icon={Scale}
            label="Volumes relieved"
            value={formatCount(demand.volumes_relieved)}
            note={`no longer over capacity at any time; ${formatCount(demand.volumes_newly_hot)} are over it only now`}
          />
        </dl>
      ) : (
        <p className={`rounded-xl border border-white/10 bg-slate-900/40 p-4 text-sm ${MUTED}`}>
          {demandReady ? "The demand was not compared." : "The demand of the traffic volumes has not been compared yet. Open Demand to start it; the excess and hotspots appear here after that."}
        </p>
      )}

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile
          icon={Plane}
          label="Flights touched"
          value={formatCount(flights.touched)}
          note={[
            flights.touched_pct !== null ? `${flights.touched_pct}% of the ${formatCount(flights.in_day ?? 0)} of the day` : "with a new route or a delay",
            flights.rerouted_and_delayed !== null ? `${formatCount(flights.rerouted_and_delayed)} both rerouted and delayed` : "",
          ]
            .filter(Boolean)
            .join("; ")}
        />
        {routes && (
          <>
            <Tile
              icon={Route}
              label="Flights with a new route"
              value={formatCount(routes.flights_new_route)}
              note={`of ${formatCount(routes.flights_planned_again)} planned again${routes.flights_without_route ? `; ${formatCount(routes.flights_without_route)} found no route` : ""}`}
            />
            <Tile
              icon={Ruler}
              label="Extra distance flown"
              value={`${formatSigned(routes.extra_nm, formatNm)} NM`}
              change={routes.extra_nm}
              note={[
                routes.extra_min !== null ? `${formatSigned(Math.round(routes.extra_min))} minutes in the air` : "",
                routes.mean_extra_nm !== null ? `${formatSigned(routes.mean_extra_nm, formatNm)} NM per flight` : "",
                routes.max_extra_nm !== null ? `at most ${formatSigned(routes.max_extra_nm, formatNm)}` : "",
              ]
                .filter(Boolean)
                .join("; ")}
            />
          </>
        )}
        {delay && (
          <>
            <Tile
              icon={Clock}
              label="Delay in all"
              value={`${formatCount(delay.total_min)} min`}
              note={delay.min_per_flight_of_day !== null ? `${delay.min_per_flight_of_day} min per flight of the day` : ""}
            />
            <Tile
              icon={Clock}
              label="Flights delayed"
              value={formatCount(delay.flights)}
              note={`${count(delay.mean_min)} min on average, at most ${count(delay.max_min)}; ${formatCount(delay.flights_over_15)} by more than 15 min`}
            />
          </>
        )}
        {sectors && <Tile icon={Layers} label="Sectors with a change" value={formatCount(sectors.changed)} note={`of ${formatCount(sectors.withTraffic)} with traffic; see Airspace complexity`} />}
        {efficiency.excess_removed_per_100_delay_min !== null && (
          <Tile icon={Scale} label="Excess removed per 100 min of delay" value={String(efficiency.excess_removed_per_100_delay_min)} note="by the regulations alone" />
        )}
        {efficiency.excess_removed_per_100_extra_nm !== null && (
          <Tile icon={Scale} label="Excess removed per 100 extra NM" value={String(efficiency.excess_removed_per_100_extra_nm)} note="by the new routes alone; below zero they added excess" />
        )}
      </dl>

      {summary.stages.length > 1 && <Stages summary={summary} metrics={metrics} />}
      <Measures summary={summary} withFlights={withFlights} onShowFlights={onShowFlights} />
    </div>
  );
}

function Stages({ summary, metrics }: { summary: SolutionSummary; metrics: Metric[] }) {
  const counted = metrics.filter((metric) => summary.stages.some((stage) => stage.complexity?.[metric.key] !== undefined));
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">What each stage does</h3>
      <p className={`text-xs ${MUTED}`}>
        The stages are applied one after the other: each row starts from the one above.
        {counted.length > 0 && " The complexity columns show the change of each count, summed over all sectors and the day."}
      </p>
      <div className="modal-scrollbar overflow-x-auto rounded-xl border border-white/10">
        <table className="w-full text-right text-xs tabular-nums">
          <thead className={`bg-slate-800 ${MUTED}`}>
            <tr>
              <th className="px-3 py-2 text-left font-medium">Stage</th>
              {["Excess after", "Change", "Hotspot periods", "Highest hour", "Extra NM", "Delay, min"].map((name) => (
                <th key={name} className="px-3 py-2 font-medium">{name}</th>
              ))}
              {counted.map((metric) => (
                <th key={metric.key} title={metric.label} className="px-2 py-2 font-medium">
                  <IconText icon={metricIcon(metric.key)}>{metric.short}</IconText>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {summary.stages.map((stage) => (
              <tr key={stage.key}>
                <td className="whitespace-nowrap px-3 py-1.5 text-left">{stage.label}</td>
                <td className="px-3 py-1.5">{count(stage.excess)}</td>
                <td className="px-3 py-1.5">{stage.excess_removed === null ? "–" : <Change value={-stage.excess_removed} />}</td>
                <td className="px-3 py-1.5">{count(stage.hotspots)}</td>
                <td className="px-3 py-1.5">{count(stage.peak_excess)}</td>
                <td className="px-3 py-1.5">{stage.extra_nm === null ? "–" : formatSigned(stage.extra_nm, formatNm)}</td>
                <td className="px-3 py-1.5">{count(stage.delay_min)}</td>
                {counted.map((metric) => (
                  <td key={metric.key} className="px-2 py-1.5">
                    {stage.complexity ? formatSigned(stage.complexity[metric.key] ?? 0) : "–"}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Measures({ summary, withFlights, onShowFlights }: Pick<Props, "summary" | "withFlights" | "onShowFlights">) {
  const [limit, setLimit] = useState(PAGE);
  const { measures, parts } = summary;
  const noList = parts.regulations && !measures.some((measure) => measure.kind === "regulation");
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">Measures ({formatCount(measures.length)})</h3>
      {noList && <p className={`text-xs ${MUTED}`}>These regulations give each flight its delay directly; there is no list of regulated volumes. The flights are under Delay.</p>}
      {measures.length > 0 && (
        <div className="modal-scrollbar overflow-x-auto rounded-xl border border-white/10">
          <table className="w-full min-w-[900px] text-right text-xs tabular-nums">
            <thead className={`bg-slate-800 ${MUTED}`}>
              <tr>
                {["Kind", "Measure", "What it does", "Traffic", "When"].map((name) => (
                  <th key={name} className="px-3 py-2 text-left font-medium">{name}</th>
                ))}
                {["Flights", "New routes", "Extra NM", "Delay, min", "Longest"].map((name) => (
                  <th key={name} className="px-3 py-2 font-medium">{name}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {measures.slice(0, limit).map((measure) => (
                <tr key={measure.id} className="align-top">
                  <td className="whitespace-nowrap px-3 py-1.5 text-left">{KIND_LABELS[measure.kind]}</td>
                  <td className="break-words px-3 py-1.5 text-left font-mono">{measure.label}</td>
                  <td className="max-w-[18rem] px-3 py-1.5 text-left">
                    {measure.what}
                    {measure.where && measure.where !== measure.label && <span className={`block break-words font-mono text-[11px] ${MUTED}`}>{measure.where}</span>}
                    {measure.rate_allowed != null && (
                      <span className={`block text-[11px] ${MUTED}`}>
                        {measure.rate_before != null && `${formatNm(measure.rate_before)} → `}
                        {formatNm(measure.rate_allowed)} entries an hour
                      </span>
                    )}
                  </td>
                  <td className="max-w-[18rem] break-words px-3 py-1.5 text-left">{measure.traffic ?? "–"}</td>
                  <td className="whitespace-nowrap px-3 py-1.5 text-left">{measure.window ?? "–"}</td>
                  <td className="px-3 py-1.5">
                    <MeasureFlightCount measure={measure} withFlights={withFlights} onShowFlights={onShowFlights} />
                  </td>
                  <td className="px-3 py-1.5">{count(measure.new_routes)}</td>
                  <td className="px-3 py-1.5">{measure.extra_nm === null ? "–" : formatSigned(measure.extra_nm, formatNm)}</td>
                  <td className="px-3 py-1.5">{count(measure.delay_min)}</td>
                  <td className="px-3 py-1.5">{count(measure.max_delay_min)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {measures.length > limit && (
        <button type="button" className={`${BUTTON} w-full`} onClick={() => setLimit(measures.length)}>
          <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
          Show all {formatCount(measures.length)}
        </button>
      )}
    </section>
  );
}

/** The number of flights; a button to their routes where these are known. */
function MeasureFlightCount({ measure, withFlights, onShowFlights }: { measure: SolutionMeasure } & Pick<Props, "withFlights" | "onShowFlights">) {
  const Icon = measure.kind === "regulation" ? Clock : Route;
  if (!onShowFlights || !withFlights?.has(measure.id)) return <>{count(measure.flights)}</>;
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 underline decoration-white/40 underline-offset-2 hover:decoration-white"
      title={measure.kind === "regulation" ? "Show the delays of these flights" : "Show the old and new routes of these flights"}
      aria-label={`Show the flights of ${measure.label}`}
      onClick={() => onShowFlights(measure)}
    >
      <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
      {count(measure.flights)}
    </button>
  );
}
