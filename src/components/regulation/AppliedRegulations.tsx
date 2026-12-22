"use client";

import { ListChecks } from "lucide-react";
import { useState } from "react";

import { BUTTON, IconText, PRIMARY, Problem, Waiting } from "@/components/dynamic-rad/ui";
import { errorText } from "@/components/dynamic-rad/useRadJob";
import { switchServerTraffic } from "@/components/regulation/switchServerTraffic";
import { useSimStore } from "@/components/useSimStore";

/** What was committed on the traffic of the server, and the way back to that traffic without it. Nothing when nothing was. */
export default function AppliedRegulations({ plan, disabled }: { plan: string | null; disabled: boolean }) {
  const steps = useSimStore((state) => state.resourceStateStates);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const last = steps[steps.length - 1];
  if (steps.length < 2 || !last) return null;

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await switchServerTraffic(plan, true);
      window.location.reload(); // every panel of the page holds figures with the regulations
    } catch (reason) {
      setError(errorText(reason));
      setBusy(false);
      setAsking(false);
    }
  };

  return (
    <section className="space-y-2 rounded-lg border border-white/20 bg-white/10 p-3 text-xs" aria-label="Applied regulations">
      <IconText icon={ListChecks}>
        Regulations applied: {Math.round(last.num_delayed_flights).toLocaleString("en-US")} flights,{" "}
        {Math.round(last.total_cumulative_delay_minutes).toLocaleString("en-US")} min
      </IconText>
      {busy ? (
        <Waiting>Loading the traffic without them…</Waiting>
      ) : asking ? (
        <div className="flex gap-2">
          <button type="button" className={PRIMARY} onClick={() => void remove()}>
            Remove all
          </button>
          <button type="button" className={BUTTON} onClick={() => setAsking(false)}>
            Keep them
          </button>
        </div>
      ) : (
        <button type="button" className={`${BUTTON} w-full`} disabled={disabled} onClick={() => setAsking(true)}>
          Remove the applied regulations
        </button>
      )}
      {error && <Problem>{error}</Problem>}
    </section>
  );
}
