"use client";

import { Play, X } from "lucide-react";
import { useMemo, useState } from "react";

import { BUTTON, FIELD, JobProgress, MUTED, PRIMARY, Problem, Select } from "@/components/dynamic-rad/ui";
import { useRadJob } from "@/components/dynamic-rad/useRadJob";
import { formatCount } from "@/lib/dynamicRad";
import { fitsDraft, solutionsApi, type RegulationChoice, type SolutionList } from "@/lib/solutions";

/** Puts a draft, regulations, or both together, and has the backend evaluate and store them. */
export default function SolutionForm({ list, onMade, onCancel }: { list: SolutionList; onMade: (solution: string) => void; onCancel: () => void }) {
  const [plan, setPlan] = useState("");
  const [regulation, setRegulation] = useState("");
  const [label, setLabel] = useState("");
  const job = useRadJob<{ solution: string }>((ended) => {
    if (ended.status === "done" && ended.result) onMade(ended.result.solution);
  });
  const { applied } = list;
  const drafts = list.drafts.filter((draft) => draft.base);
  const chosen = list.drafts.find((draft) => draft.plan === plan);
  const run = list.runs.find((item) => `${item.methodology}:${item.run_id}` === regulation);
  const problem = useMemo(() => {
    if (!plan && !regulation) return "Choose a draft, regulations, or both.";
    if (chosen && !chosen.counted) return "The base plan of this draft has no count of traffic-volume entries yet. Count it on the Dynamic RAD page, under Demand.";
    if (chosen && run && !fitsDraft(run)) return "This run was solved on other flights than those of the drafts. It can only be shown alone.";
    if (regulation === "applied" && plan && applied?.plan !== plan) return "The applied regulations belong to the traffic of the Regulation page. Choose that draft, or no draft.";
    return null;
  }, [applied, chosen, plan, regulation, run]);
  const start = () => {
    const choice: RegulationChoice | null = regulation === "applied" ? { methodology: "applied" } : run ? { methodology: run.methodology, run_id: run.run_id } : null;
    void job.start(() => solutionsApi.build(plan || null, choice, label));
  };
  return (
    <div className="max-w-2xl space-y-4 rounded-xl border border-white/10 bg-slate-900/40 p-5">
      <div>
        <h3 className="text-sm font-semibold">Make a network solution</h3>
        <p className={`mt-1 text-xs ${MUTED}`}>
          The parts are applied to the traffic of the day one after the other: first the new routes, then the delays. The result is stored and stays
          readable when a part is deleted later.
        </p>
      </div>
      <label className="block space-y-1 text-xs">
        <span>RAD rule changes and reroutes</span>
        <Select
          label="Draft"
          className="w-full"
          value={plan}
          onChange={setPlan}
          options={[{ value: "", label: "None" }, ...drafts.map((draft) => ({ value: draft.plan, label: `${draft.label} (${draft.changes.slice(0, 3).join(", ")}${draft.changes.length > 3 ? ", …" : ""})` }))]}
        />
      </label>
      <label className="block space-y-1 text-xs">
        <span>Regulations</span>
        <Select
          label="Regulations"
          className="w-full"
          value={regulation}
          onChange={setRegulation}
          options={[
            { value: "", label: "None" },
            ...(applied ? [{ value: "applied", label: `Applied on the Regulation page: ${formatCount(applied.flights)} flights, ${formatCount(applied.delay_min)} min` }] : []),
            ...list.runs.map((item) => ({
              value: `${item.methodology}:${item.run_id}`,
              label: `${item.methodology.toUpperCase()} ${item.run_id}${fitsDraft(item) ? "" : `, ${item.traffic} traffic`}`,
            })),
          ]}
        />
      </label>
      <label className="block space-y-1 text-xs">
        <span>Name</span>
        <input className={FIELD} value={label} maxLength={80} onChange={(event) => setLabel(event.target.value)} placeholder="Taken from the parts when empty" />
      </label>
      {job.error && <Problem>{job.error}</Problem>}
      {job.job?.status === "failed" && <Problem>{job.job.error ?? "The solution could not be made."}</Problem>}
      {job.active && job.job ? (
        <>
          <JobProgress job={job.job} />
          <p className={`text-xs ${MUTED}`}>You can close this window. The work goes on, and the solution appears in the list.</p>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className={PRIMARY} disabled={problem !== null} onClick={start}>
            <Play aria-hidden="true" className="h-4 w-4" />
            Evaluate and store
          </button>
          <button type="button" className={BUTTON} onClick={onCancel}>
            <X aria-hidden="true" className="h-3.5 w-3.5" />
            Cancel
          </button>
          {problem && (plan || regulation) && <span className="text-xs text-amber-100">{problem}</span>}
        </div>
      )}
    </div>
  );
}
