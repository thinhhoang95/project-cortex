"use client";

import { Package } from "lucide-react";
import { useState } from "react";

import ModalDialog from "@/components/ModalDialog";
import { BUTTON, JobProgress, MUTED, Problem } from "@/components/dynamic-rad/ui";
import { useRadJob } from "@/components/dynamic-rad/useRadJob";
import SolutionPage from "@/components/solutions/SolutionPage";
import type { RadJob } from "@/lib/dynamicRad";

type Props = {
  /** What will be stored, in one or two sentences. */
  children: string;
  build: () => Promise<RadJob<{ solution: string }>>;
};

/** Stores what was made by hand on a page as a network solution, the same package as an optimiser's result, and opens it. */
export default function StoreSolution({ children, build }: Props) {
  const [made, setMade] = useState<string | null>(null);
  const job = useRadJob<{ solution: string }>((ended) => {
    if (ended.status === "done" && ended.result) setMade(ended.result.solution);
  });
  return (
    <div className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-4 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <p className={`min-w-0 flex-1 text-xs ${MUTED}`}>{children} It is then listed under Agent, Network solutions.</p>
        <button type="button" className={BUTTON} disabled={job.active} onClick={() => void job.start(build)}>
          <Package aria-hidden="true" className="h-3.5 w-3.5" />
          Store as a network solution
        </button>
      </div>
      {job.error && <Problem>{job.error}</Problem>}
      {job.job?.status === "failed" && <Problem>{job.job.error ?? "The solution could not be made."}</Problem>}
      {job.active && job.job && <JobProgress job={job.job} />}
      <ModalDialog open={made !== null} onClose={() => setMade(null)} title="Network solution" width="w-[min(1560px,97vw)]" height="h-[94vh]">
        <div className="p-6">{made && <SolutionPage solution={made} />}</div>
      </ModalDialog>
    </div>
  );
}
