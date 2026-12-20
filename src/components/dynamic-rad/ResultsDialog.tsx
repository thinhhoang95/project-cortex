"use client";

import { Activity, Gauge, Layers, RefreshCw, Route, Ruler, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import ModalDialog from "@/components/ModalDialog";
import ResultDistance from "@/components/dynamic-rad/ResultDistance";
import ResultRoutes from "@/components/dynamic-rad/ResultRoutes";
import ResultSectors from "@/components/dynamic-rad/ResultSectors";
import { LESS, MORE } from "@/components/dynamic-rad/SlotCharts";
import { IconText, MUTED, Notes, Problem, Segmented, Waiting } from "@/components/dynamic-rad/ui";
import { EDIT_LABELS, formatCount, formatNm, formatSigned, type ResultPayload } from "@/lib/dynamicRad";
import type { Trajectory } from "@/lib/models";

type Props = {
  open: boolean;
  onClose: () => void;
  result: ResultPayload | null;
  error: string | null;
  onRetry: () => void;
  /** The routes that the edits replaced, and the ones they gave. */
  routes: { before: Trajectory[]; after: Trajectory[] };
  callsigns: Map<string, string>;
  onShowFlight: (flightId: string) => void;
  /** What was computed, when it is not rule edits: `title` e.g. "Effect of the scenarios", `what` names them one by one. */
  title?: string;
  what?: string;
  /**
   * The demand of the traffic volumes, before and after (`TvDemandEffect`). With it the third view is "Demand": the
   * traffic volumes first, and the collapsed sectors on a switch. Without it the third view is the sectors.
   */
  volumes?: ReactNode;
};

/** What an edit did: to the routes, to the distance that the flights fly, and to the complexity of every sector. */
export default function ResultsDialog({ open, onClose, result, error, onRetry, routes, callsigns, onShowFlight, title = "Effect of the edits", what, volumes }: Props) {
  const [tab, setTab] = useState<"routes" | "distance" | "demand">("routes");
  const [demandBy, setDemandBy] = useState<"volumes" | "sectors">("volumes");
  const meta = result?.meta;
  const extra = meta ? (meta.flown_delta_nm ?? meta.distance_delta_nm) : 0;
  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={meta?.label ? `${title}: ${meta.label}` : title}
      description={
        meta &&
        `${what ?? meta.edits.map((edit) => `${edit.rule_id} (${EDIT_LABELS[edit.op].toLowerCase()})`).join(", ")}. Compared with the base plan for the traffic of ${meta.traffic_day}.`
      }
      width="w-[min(1560px,97vw)]"
      height="h-[94vh]"
    >
      <div className="space-y-4 p-6">
        {error && <Problem onRetry={onRetry}>{error}</Problem>}
        {!result && !error && (
          <p className="text-sm">
            <Waiting>Loading the comparison…</Waiting>
          </p>
        )}
        {result && meta && (
          <>
            <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Tile icon={RefreshCw} label="Flights planned again" value={formatCount(meta.flights_affected)} note={meta.flights ? `of ${formatCount(meta.flights)} in the traffic of the day` : ""} />
              <Tile
                icon={Route}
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
              <Tile
                icon={Ruler}
                label="Extra distance flown"
                value={`${formatSigned(extra, formatNm)} NM`}
                change={extra}
                note="in all, by the flights with a route before and after"
              />
              <Tile
                icon={Layers}
                label="Sectors with a change"
                value={formatCount(meta.sectors_with_a_change)}
                note={`of ${formatCount(meta.sectors_with_traffic)} with traffic`}
              />
            </dl>
            <Notes items={meta.warnings} />
            <div className="w-[34rem] max-w-full">
              <Segmented
                label="Show"
                value={tab}
                onChange={setTab}
                options={[
                  { value: "routes", label: "Routes and flights", icon: Route },
                  { value: "distance", label: "Flown distance", icon: Ruler },
                  volumes ? { value: "demand", label: "Demand", icon: Gauge } : { value: "demand", label: "Airspace complexity", icon: Activity },
                ]}
              />
            </div>
            {tab === "routes" && <ResultRoutes key={meta.plan} result={result} routes={routes} callsigns={callsigns} onShowFlight={onShowFlight} />}
            {tab === "distance" && <ResultDistance key={meta.plan} result={result} callsigns={callsigns} />}
            {tab === "demand" && volumes && (
              <div className="w-[26rem] max-w-full">
                <Segmented
                  label="Demand by"
                  value={demandBy}
                  onChange={setDemandBy}
                  options={[
                    { value: "volumes", label: "Traffic volumes", icon: Gauge },
                    { value: "sectors", label: "Airspace sectors", icon: Layers },
                  ]}
                />
              </div>
            )}
            {tab === "demand" && volumes && demandBy === "volumes" && volumes}
            {tab === "demand" && (!volumes || demandBy === "sectors") && <ResultSectors key={meta.plan} result={result} />}
          </>
        )}
      </div>
    </ModalDialog>
  );
}

function Tile({ icon, label, value, note, change }: { icon: LucideIcon; label: string; value: string; note: string; change?: number }) {
  return (
    <div className="rounded-xl border border-white/10 bg-slate-900/40 px-4 py-3">
      <dt className={`text-xs ${MUTED}`}>
        <IconText icon={icon}>{label}</IconText>
      </dt>
      <dd className="flex items-center gap-2 text-2xl font-semibold">
        {value}
        {change !== undefined && change !== 0 && (
          <span className="rounded p-0.5" style={{ backgroundColor: `${change > 0 ? MORE : LESS}59` }} title={change > 0 ? "The flights fly more" : "The flights fly less"}>
            {change > 0 ? <TrendingUp aria-hidden="true" className="h-4 w-4" /> : <TrendingDown aria-hidden="true" className="h-4 w-4" />}
          </span>
        )}
      </dd>
      <dd className={`text-xs ${MUTED}`}>{note}</dd>
    </div>
  );
}
