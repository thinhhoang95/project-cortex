"use client";

import { Route } from "lucide-react";
import { useState } from "react";

import { switchServerTraffic } from "@/components/regulation/switchServerTraffic";
import { useSimStore } from "@/components/useSimStore";
import { useServerTraffic } from "@/lib/serverTraffic";

const PILL = "shrink-0 rounded-full border border-amber-200/40 bg-black/30 px-2 py-1 text-amber-50 transition-colors hover:bg-black/50 disabled:opacity-60";

/**
 * Shown on every page while the backend works on the planner routes of a draft and not on the filed traffic: the figures
 * of every page are then those of the draft. The button goes back to the filed traffic, after a second click.
 */
export default function ServerTrafficBadge() {
  const traffic = useServerTraffic();
  const applied = useSimStore((state) => Math.max(0, state.resourceStateStates.length - 1));
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!traffic.plan) return null;

  const back = async () => {
    setBusy(true);
    setError(null);
    try {
      await switchServerTraffic(null);
      window.location.reload(); // every panel of the page holds figures of the draft
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setBusy(false);
      setAsking(false);
    }
  };

  return (
    <span
      className="inline-flex max-w-[34rem] items-center gap-1.5 rounded-full border border-amber-300/50 bg-amber-500/20 py-0.5 pl-2 pr-0.5 text-[11px] font-medium leading-none text-amber-100"
      title={error ?? `The server works on the planner routes of the draft "${traffic.label}". The figures of every page are those of this draft.`}
    >
      <Route aria-hidden="true" className="h-3 w-3 shrink-0" />
      {asking ? (
        <>
          <span className="truncate">
            Filed traffic on every page?{applied ? ` ${applied} applied regulation step${applied === 1 ? " is" : "s are"} forgotten.` : ""}
          </span>
          <button type="button" onClick={() => void back()} disabled={busy} className={PILL}>
            {busy ? "Switching…" : "Yes, switch"}
          </button>
          {!busy && (
            <button type="button" onClick={() => setAsking(false)} className={PILL}>
              No
            </button>
          )}
        </>
      ) : (
        <>
          <span className="truncate">Traffic: draft {traffic.label}</span>
          <button type="button" onClick={() => setAsking(true)} className={PILL}>
            {error ? "Try again" : "Back to filed"}
          </button>
        </>
      )}
    </span>
  );
}
