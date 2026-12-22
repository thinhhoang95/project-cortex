"use client";

import { ChartColumn, FolderCog, History, Layers, Play, Sparkles, type LucideIcon } from "lucide-react";

import Select from "@/components/Select";
import { BUTTON, FLIGHTS_ICON, IconText, JobProgress, MUTED, NM_ICON, PRIMARY, Problem, RULES_ICON, Segmented } from "@/components/dynamic-rad/ui";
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
  /** Opens the list of all drafts: what is computed for each, rename, remove. */
  onManage?: () => void;
  /** The words of another page that shows plans, e.g. the reroute scenarios. */
  words?: Partial<PlanWords>;
  /** Without them the panel only chooses the plan: the rule shares are not what the page is about. */
  showShares?: boolean;
};

export type PlanWords = {
  title: string;
  /** Label of the list of plans. */
  of: string;
  /** What was laid over the base plan: "the edits". */
  changes: string;
};

const WORDS: PlanWords = { title: "Dynamic RAD", of: "Routes and rule shares of", changes: "the edits" };

/** Which plan the map shows, and how much longer its routes are because of the RAD. */
export default function PlanPanel(props: Props) {
  const { status, plan, base, onPlan, side, onSide, totals, baseTotals, prepare, newRoutes, onResults, onManage, showShares = true } = props;
  const words = { ...WORDS, ...props.words };
  const bases = status.plans.filter((item) => !item.base && item.attribution);

  if (!plan || !base) {
    return (
      <div className="space-y-2 text-sm">
        <h1 className="text-base font-semibold">{words.title}</h1>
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
          <IconText icon={Layers}>{words.of}</IconText>
        </label>
        <div className="flex items-center gap-1.5">
          <Select id="rad-plan" value={plan.plan} onChange={(event) => onPlan(event.target.value)} className="min-w-0 flex-1">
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
          </Select>
          {onManage && (
            <button type="button" className={`${BUTTON} shrink-0 self-stretch`} onClick={onManage} title="All drafts: what is computed, rename, remove">
              <FolderCog aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              Drafts
            </button>
          )}
        </div>
      </div>
      {plan.base && plan.ready && base.ready && (
        <div className="space-y-2">
          <Segmented
            label={`Before or after ${words.changes}`}
            value={side}
            onChange={onSide}
            options={[
              { value: "before", label: `Before ${words.changes}`, icon: History },
              { value: "after", label: `After ${words.changes}`, icon: Sparkles },
            ]}
          />
          <div className="flex items-center gap-2 text-[11px]">
            <span className={MUTED}>
              {side === "before"
                ? "The map shows the base plan."
                : `${newRoutes === null ? "" : `${formatCount(newRoutes)} `}new ${newRoutes === 1 ? "route" : "routes"} on the map.`}
            </span>
            <button type="button" className={`${BUTTON} ml-auto`} onClick={onResults}>
              <ChartColumn aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              Open results
            </button>
          </div>
        </div>
      )}
      {showShares && totals && (
        <dl className="grid grid-cols-3 gap-2 text-center">
          <Figure
            icon={NM_ICON}
            label="Extra miles"
            value={formatNm(totals.gap_nm)}
            note={
              plan.base && side === "after" && baseTotals
                ? `${formatSigned(totals.gap_nm - baseTotals.gap_nm, formatNm)} by ${words.changes}`
                : `${totals.gap_pct.toFixed(1)}% of the distance`
            }
          />
          <Figure icon={FLIGHTS_ICON} label="Flights made longer" value={formatCount(totals.flights_with_gap)} note={`of ${formatCount(totals.flights)}`} />
          <Figure icon={RULES_ICON} label="Rules with a share" value={formatCount(totals.rules)} note="" />
        </dl>
      )}
      {showShares && totals && (
        <p className={`text-[11px] ${MUTED}`}>
          Extra miles: how much longer the best route is that keeps the RAD than the best one without its rules.
        </p>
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
              <Play aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              {unready.ready ? "Make the counts" : "Prepare the plan"}
            </button>
          </div>
        )
      )}
    </div>
  );
}

function Figure({ icon: Icon, label, value, note }: { icon: LucideIcon; label: string; value: string; note: string }) {
  return (
    <div className="rounded-lg border border-white/10 bg-white/5 px-1.5 py-2">
      <dt className={`text-[11px] ${MUTED}`}>{label}</dt>
      <dd className="flex items-center justify-center gap-1.5 text-base font-semibold">
        <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-white/60" />
        {value}
      </dd>
      <dd className={`text-[10px] ${MUTED}`}>{note}</dd>
    </div>
  );
}
