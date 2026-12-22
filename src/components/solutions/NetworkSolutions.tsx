"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import { BUTTON, MUTED, PRIMARY, Problem } from "@/components/dynamic-rad/ui";
import { errorText } from "@/components/dynamic-rad/useRadJob";
import SolutionForm from "@/components/solutions/SolutionForm";
import SolutionList from "@/components/solutions/SolutionList";
import SolutionPage from "@/components/solutions/SolutionPage";
import { useSolutionList } from "@/components/solutions/useSolutionList";
import { solutionsApi } from "@/lib/solutions";

/** The stored solutions on the left, the chosen one or the form for a new one on the right. */
export default function NetworkSolutions({ initial = null }: { initial?: string | null }) {
  const { list, error, reload } = useSolutionList();
  const [picked, setPicked] = useState<string | null>(initial);
  const [making, setMaking] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const shown = making ? null : (picked ?? list?.solutions[0]?.run_id ?? null);
  const open = (solution: string) => {
    setPicked(solution);
    setMaking(false);
    setRemoving(false);
    setProblem(null);
  };
  const remove = async () => {
    if (!shown) return;
    try {
      await solutionsApi.remove(shown);
      setPicked(null);
      setRemoving(false);
      reload();
    } catch (reason) {
      setProblem(errorText(reason));
    }
  };
  return (
    <div className="grid gap-6 lg:grid-cols-[19rem_minmax(0,1fr)]">
      <aside className="space-y-3">
        <button type="button" className={`${PRIMARY} w-full`} disabled={!list} onClick={() => setMaking(true)}>
          <Plus aria-hidden="true" className="h-4 w-4" />
          Make a solution
        </button>
        <SolutionList items={list?.solutions ?? null} error={error} onRetry={reload} selected={shown} onSelect={open} />
      </aside>
      <div className="min-w-0 space-y-4">
        {making && list && (
          <SolutionForm
            list={list}
            onCancel={() => setMaking(false)}
            onMade={(solution) => {
              open(solution);
              reload();
            }}
          />
        )}
        {shown && <SolutionPage key={shown} solution={shown} />}
        {shown && (
          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3 text-xs">
            {problem && <Problem>{problem}</Problem>}
            {removing ? (
              <>
                <span>Delete this solution? The draft and the run it was made from stay.</span>
                <button type="button" className={`${BUTTON} !border-red-400/50 !bg-red-500/25`} onClick={() => void remove()}>Delete</button>
                <button type="button" className={BUTTON} onClick={() => setRemoving(false)}>Keep</button>
              </>
            ) : (
              <button type="button" className={BUTTON} onClick={() => setRemoving(true)}>
                <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                Delete this solution
              </button>
            )}
          </div>
        )}
        {!shown && !making && list && (
          <p className={`rounded-xl border border-white/10 bg-white/5 p-6 text-sm ${MUTED}`}>
            A network solution puts RAD rule changes, reroutes and regulations into one package and shows what they do together. Any of the three can be
            left out.
          </p>
        )}
      </div>
    </div>
  );
}
