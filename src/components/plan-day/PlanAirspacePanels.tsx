"use client";

import { Play } from "lucide-react";

import LeftControl1 from "@/components/LeftControl1";
import RightControl1 from "@/components/RightControl1";
import { JobProgress, MUTED, PANEL, PRIMARY, Problem, Waiting } from "@/components/dynamic-rad/ui";
import type { PlanDay } from "@/components/plan-day/usePlanDay";
import { useSimStore } from "@/components/useSimStore";
import { planDayWork } from "@/lib/planDay";

// The airspace panels of the Monitoring page (hotspots on the left, Airspace Information on the right), for a page that
// shows a stored plan. They are the same components; `usePlanDay` makes them read the planner routes of the plan.

/** What is shown while the day of the plan is not there: what is missing, the job that makes it, or the button for it. */
function Preparing({ day, what }: { day: PlanDay; what: string }) {
  const work = day.status ? planDayWork(day.status) : null;
  return (
    <div className="space-y-3 text-sm">
      <p>{what}</p>
      {day.error && <Problem onRetry={day.retry}>{day.error}</Problem>}
      {day.job && day.running && <JobProgress job={day.job} />}
      {!day.status && !day.error && <Waiting>Looking for the traffic volumes of this plan…</Waiting>}
      {work && !day.running && !(work.short && !day.error) && (
        <>
          {!work.short && (
            <p className={`text-xs ${MUTED}`}>
              Every flight of the base plan is counted once on its planner route, by the counting stages of the case. After
              that a plan with edits only counts the flights it rerouted.
            </p>
          )}
          <button type="button" className={PRIMARY} onClick={day.start}>
            <Play aria-hidden="true" className="h-4 w-4" />
            {work.label}
          </button>
        </>
      )}
      {day.running && <p className={`text-xs ${MUTED}`}>You can go on working. The panels appear when it is done.</p>}
    </div>
  );
}

/** The hotspot panel ("Demand Capacity Balancing") on the planner routes of the plan. */
export function PlanHotspotPanel({ day }: { day: PlanDay }) {
  if (!day.plan) return null;
  if (day.ready) return <LeftControl1 key={day.plan} embedded />;
  return (
    <div className={`${PANEL} p-4`}>
      <h2 className="mb-3 font-semibold">Demand Capacity Balancing</h2>
      <Preparing day={day} what="Hotspots are counted on the planner routes of this plan. They are not prepared yet." />
    </div>
  );
}

/** The Airspace Information panel for the traffic volume or sector that is selected on the map, on planner routes. */
export function PlanAirspaceInfoPanel({ day }: { day: PlanDay }) {
  const selected = useSimStore((s) => s.selectedTrafficVolumes.length > 0 || !!s.selectedTrafficVolume || !!s.selectedCollapsedSector);
  if (!day.plan || !selected) return null;
  if (day.ready) return <RightControl1 key={day.plan} embedded />;
  return (
    <div className={`${PANEL} p-4`}>
      <h2 className="mb-3 font-semibold">Airspace Information</h2>
      <Preparing day={day} what="The entries and flights of a traffic volume are counted on the planner routes of this plan. They are not prepared yet." />
    </div>
  );
}
