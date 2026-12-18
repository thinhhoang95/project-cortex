"use client";

import { BUTTON, JobProgress, MUTED, PRIMARY, Problem, Segmented } from "@/components/dynamic-rad/ui";
import { isActive } from "@/components/dynamic-rad/useRadJob";
import {
  formatCount,
  formatNm,
  formatSigned,
  planName,
  type ComponentTotals,
  type DynamicRadStatus,
  type PlanSummary,
  type RadJob,
} from "@/lib/dynamicRad";

type Props = {
  status: DynamicRadStatus;
  plan: PlanSummary | null;
  base: PlanSummary | null;
  onPlan: (plan: string) => void;
  side: "after" | "before";
  onSide: (side: "after" | "before") => void;
  totals: ComponentTotals | null;
  baseTotals: ComponentTotals | null;
  prepare: { job: RadJob | null; error: string | null; onStart: (plan: string) => void };
  /** Null while the routes are loading. */
  newRoutes: number | null;
  onResults: () => void;
  /** How many flights a preview has marked on the map. */
  marked: number;
  onUnmark: () => void;
};

/** Which plan the map shows, and how much longer its routes are because of the RAD. */
export default function PlanPanel(props: Props) {
  const { status, plan, base, onPlan, side, onSide, totals, baseTotals, prepare, newRoutes, onResults, marked, onUnmark } = props;
  const bases = status.plans.filter((item) => !item.base && item.attribution);

  if (!plan || !base) {
    return (
      <div className="space-y-2 text-sm">
        <h1 className="text-base font-semibold">Dynamic RAD</h1>
        <p>
          There is no plan of {status.date} with rule shares yet. Make one on the server; a full day takes an hour or more. Then
          reload this page.
        </p>
        <pre className="modal-scrollbar overflow-x-auto whitespace-pre-wrap break-all rounded-lg bg-slate-950/60 p-3 text-[11px]">{status.base_command}</pre>
      </div>
    );
  }
  const preparing = isActive(prepare.job);
  const unready = [base, plan].find((item) => !item.ready || !item.counts_ready);
  return (
    <div className="space-y-3">
      <div>
        <label htmlFor="rad-plan" className={`mb-1 block text-xs ${MUTED}`}>
          Routes and rule shares of
        </label>
        <select
          id="rad-plan"
          value={plan.plan}
          onChange={(event) => onPlan(event.target.value)}
          className="w-full rounded-lg border border-white/20 bg-slate-800 px-2 py-2 text-sm text-white focus:border-white/50 focus:outline-none"
        >
          {bases.map((item) => (
            <optgroup key={item.plan} label={item.limit ? "Sample" : "Full day"}>
              <option value={item.plan}>{planName(item)}</option>
              {status.plans
                .filter((edited) => edited.base === item.plan)
                .map((edited) => (
                  <option key={edited.plan} value={edited.plan}>
                    {`\u2514 ${planName(edited)}`}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </div>
      {plan.base && plan.ready && base.ready && (
        <div className="space-y-2">
          <Segmented
            label="Before or after the edits"
            value={side}
            onChange={onSide}
            options={[
              { value: "before", label: "Before the edits" },
              { value: "after", label: "After the edits" },
            ]}
          />
          <div className="flex items-center gap-2 text-[11px]">
            {side === "after" ? (
              <>
                <span aria-hidden="true" className="h-0.5 w-5 shrink-0 bg-slate-50" />
                <span>
                  {newRoutes === null ? "" : `${formatCount(newRoutes)} `}new {newRoutes === 1 ? "route" : "routes"}
                </span>
                <span aria-hidden="true" className="ml-2 w-5 shrink-0 border-t-2 border-dashed border-slate-400" />
                <span className={MUTED}>where they were</span>
              </>
            ) : (
              <span className={MUTED}>The map shows the base plan.</span>
            )}
            <button type="button" className={`${BUTTON} ml-auto`} onClick={onResults}>
              Open results
            </button>
          </div>
        </div>
      )}
      {totals && (
        <dl className="grid grid-cols-3 gap-2 text-center">
          <Figure
            label="Extra miles"
            value={formatNm(totals.gap_nm)}
            note={
              plan.base && side === "after" && baseTotals
                ? `${formatSigned(totals.gap_nm - baseTotals.gap_nm, formatNm)} by the edits`
                : `${totals.gap_pct.toFixed(1)}% of the distance`
            }
          />
          <Figure label="Flights made longer" value={formatCount(totals.flights_with_gap)} note={`of ${formatCount(totals.flights)}`} />
          <Figure label="Rules with a share" value={formatCount(totals.rules)} note="" />
        </dl>
      )}
      {totals && (
        <p className={`text-[11px] ${MUTED}`}>
          Extra miles: how much longer the best route is that keeps the RAD than the best one without its rules.
        </p>
      )}
      {marked > 0 && (
        <div className="flex items-center gap-2 text-[11px]">
          <span aria-hidden="true" className="h-0.5 w-5 shrink-0 bg-amber-400" />
          <span className="flex-1">{formatCount(marked)} affected flights, with the routes they have now</span>
          <button type="button" className={BUTTON} onClick={onUnmark}>
            Hide
          </button>
        </div>
      )}
      {prepare.error && <Problem>{prepare.error}</Problem>}
      {prepare.job?.status === "failed" && <Problem>{prepare.job.error ?? "The preparation failed."}</Problem>}
      {preparing && prepare.job ? (
        <JobProgress job={prepare.job} />
      ) : (
        unready && (
          <div className="space-y-2 text-sm">
            <p>
              {unready.ready
                ? "The complexity counts of this plan are missing."
                : "This plan has not been prepared for the map yet. That is done once per plan and takes some minutes for a full day."}
            </p>
            <button type="button" className={`${PRIMARY} w-full`} onClick={() => prepare.onStart(unready.plan)}>
              {unready.ready ? "Make the counts" : "Prepare the plan"}
            </button>
          </div>
        )
      )}
    </div>
  );
}

function Figure({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-lg border border-white/10 bg-white/5 px-1.5 py-2">
      <dt className={`text-[11px] ${MUTED}`}>{label}</dt>
      <dd className="text-base font-semibold">{value}</dd>
      <dd className={`text-[10px] ${MUTED}`}>{note}</dd>
    </div>
  );
}
