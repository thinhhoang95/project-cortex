"use client";

import { Activity, ChartNoAxesCombined, Clock, Gauge, LayoutDashboard, Route, Ruler } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import ResultDistance from "@/components/dynamic-rad/ResultDistance";
import ResultRoutes, { type ShowMeasure } from "@/components/dynamic-rad/ResultRoutes";
import ResultSectors from "@/components/dynamic-rad/ResultSectors";
import { MUTED, Notes, Problem, Segmented, Waiting } from "@/components/dynamic-rad/ui";
import SolutionBreakdown from "@/components/solutions/SolutionBreakdown";
import SolutionDelay from "@/components/solutions/SolutionDelay";
import SolutionOverview from "@/components/solutions/SolutionOverview";
import type { ResultPayload } from "@/lib/dynamicRad";
import { measureFlights, ruleOf } from "@/lib/measureFlights";
import type { Trajectory } from "@/lib/models";
import type { RegulationDelays, SolutionFlight, SolutionMeasure, SolutionSummary } from "@/lib/solutions";

export type SolutionTab = "overview" | "routes" | "distance" | "delay" | "demand" | "complexity" | "breakdown";

type Props = {
  /** The compared draft, or a package in the same form. */
  result: ResultPayload;
  summary: SolutionSummary | null;
  summaryError?: string | null;
  onSummaryRetry?: () => void;
  /** False: the demand of this draft can be compared but was not yet. */
  demandReady?: boolean;
  /** Why there are no sector counts; null or missing when there are. */
  complexityMissing?: string | null;
  routes: { before: Trajectory[]; after: Trajectory[] };
  /** Minutes per flight of each regulation, by the id of its measure. */
  regulationDelays?: RegulationDelays;
  callsigns: Map<string, string>;
  /** Shows one flight on the map of the page; missing where there is no such map. */
  onShowFlight?: (flightId: string) => void;
  /** Brings the flights of one change out on the map of the page. */
  onShowMeasure?: ShowMeasure;
  /** The demand of the traffic volumes before and after. */
  demand?: ReactNode;
  onTab?: (tab: SolutionTab) => void;
  initialTab?: SolutionTab;
};

/**
 * The one view of a result: of an edited RAD, of reroutes, of regulations, or of all of them together. Every part has the
 * same place in it, and a part that a solution does not have says so.
 */
export default function SolutionResultView({ result, summary, summaryError, onSummaryRetry, demandReady = true, complexityMissing, routes, regulationDelays, callsigns, onShowFlight, onShowMeasure, demand, onTab, initialTab = "overview" }: Props) {
  const [tab, setTab] = useState<SolutionTab>(initialTab);
  useEffect(() => onTab?.(tab), [onTab, tab]);
  // the views of the routes are about the flights that were planned again; one that is only delayed keeps its route
  const planned = useMemo(
    () => ({ ...result, flights: result.flights.filter((flight) => (flight as Partial<SolutionFlight>).planned_again !== false) }),
    [result],
  );
  const measures = useMemo(() => measureFlights(result.meta.edits ?? [], planned.flights), [planned.flights, result.meta.edits]);
  /** The change whose flights the routes are about; null for all. */
  const [rule, setRule] = useState<string | null>(null);
  const [regulation, setRegulation] = useState<string | null>(null);
  /** The ids of the measures whose flights can be shown. */
  const withFlights = useMemo(
    () =>
      new Set(
        (summary?.measures ?? [])
          .filter((item) => (item.kind === "regulation" ? Object.keys(regulationDelays?.[item.id] ?? {}).length : measures.some((own) => own.flights && own.rule === ruleOf(item))))
          .map((item) => item.id),
      ),
    [measures, regulationDelays, summary],
  );
  const showFlightsOf = (measure: SolutionMeasure) => {
    if (measure.kind === "regulation") setRegulation(measure.id);
    else setRule(ruleOf(measure));
    setTab(measure.kind === "regulation" ? "delay" : "routes");
  };
  const { sectors_with_a_change: changed, sectors_with_traffic: withTraffic } = result.meta;
  const sectors = !complexityMissing && changed !== undefined ? { changed, withTraffic } : null;
  const noRoutes = summary !== null && !summary.kpis.routes;
  const waiting = summaryError ? (
    <Problem onRetry={onSummaryRetry}>{summaryError}</Problem>
  ) : (
    <p className="text-sm">
      <Waiting>Adding up the figures…</Waiting>
    </p>
  );
  const absent = (text: string) => <p className={`py-6 text-center text-sm ${MUTED}`}>{text}</p>;
  return (
    <div className="space-y-4">
      <Notes items={result.meta.warnings} />
      <div className="modal-scrollbar overflow-x-auto">
        <div className="min-w-[56rem]">
          <Segmented
            label="Show"
            value={tab}
            onChange={setTab}
            options={[
              { value: "overview", label: "Overview", icon: LayoutDashboard },
              { value: "routes", label: "Routes and flights", icon: Route },
              { value: "distance", label: "Flown distance", icon: Ruler },
              { value: "delay", label: "Delay", icon: Clock },
              { value: "demand", label: "Demand", icon: Gauge },
              { value: "complexity", label: "Airspace complexity", icon: Activity },
              { value: "breakdown", label: "Breakdown", icon: ChartNoAxesCombined },
            ]}
          />
        </div>
      </div>
      {tab === "overview" && (summary ? <SolutionOverview summary={summary} metrics={result.metrics} sectors={sectors} demandReady={demandReady} withFlights={withFlights} onShowFlights={showFlightsOf} /> : waiting)}
      {tab === "routes" &&
        (noRoutes ? absent("Rule changes and reroutes are not part of this solution, so every flight keeps its route.") : <ResultRoutes result={planned} routes={routes} callsigns={callsigns} onShowFlight={onShowFlight} measures={measures} rule={rule} onRule={setRule} onShowMeasure={onShowMeasure} />)}
      {tab === "distance" &&
        (noRoutes ? absent("Rule changes and reroutes are not part of this solution, so every flight flies the same distance.") : <ResultDistance result={planned} callsigns={callsigns} />)}
      {tab === "delay" && (summary ? <SolutionDelay summary={summary} flights={result.flights as SolutionFlight[]} regulationDelays={regulationDelays} regulation={regulation} onRegulation={setRegulation} /> : waiting)}
      {tab === "demand" && (demand ?? absent("The demand was not compared."))}
      {tab === "complexity" && (complexityMissing ? absent(complexityMissing) : <ResultSectors result={result} />)}
      {tab === "breakdown" && (summary ? <SolutionBreakdown summary={summary} /> : waiting)}
    </div>
  );
}
