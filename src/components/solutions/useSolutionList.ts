"use client";

import { useCallback, useEffect, useState } from "react";

import { errorText } from "@/components/dynamic-rad/useRadJob";
import { solutionsApi, type SolutionList } from "@/lib/solutions";

/** The stored solutions of the day and the parts that a new one can be made from. */
export function useSolutionList(enabled = true) {
  const [list, setList] = useState<SolutionList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const abort = new AbortController();
    setError(null);
    solutionsApi
      .list(abort.signal)
      .then(setList)
      .catch((reason) => {
        if (!abort.signal.aborted) setError(errorText(reason));
      });
    return () => abort.abort();
  }, [attempt, enabled]);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { list, error, reload };
}
