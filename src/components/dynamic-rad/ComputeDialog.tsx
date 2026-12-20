"use client";

import { ArrowLeft, ChartColumn, ChevronDown, MapPin, Minimize2, Play, Plane, Square } from "lucide-react";
import { useMemo, useState } from "react";

import ModalDialog from "@/components/ModalDialog";
import { BUTTON, FIELD, JobProgress, MUTED, Notes, PRIMARY, Problem, SearchBox, Waiting } from "@/components/dynamic-rad/ui";
import {
  EDIT_LABELS,
  formatCount,
  formatDuration,
  formatNm,
  GROUP_REASONS,
  type PreviewResult,
  type PreviewRule,
  type RadJob,
  unreadRules,
} from "@/lib/dynamicRad";

const PAGE = 100;
const STATE_LABELS: Record<PreviewRule["state"], string> = {
  added: EDIT_LABELS.add,
  removed: EDIT_LABELS.remove,
  changed: EDIT_LABELS.change,
};

type Props = {
  open: boolean;
  onClose: () => void;
  totalFlights: number | null;
  preview: { job: RadJob<PreviewResult> | null; error: string | null; onRetry: () => void };
  compute: { job: RadJob<{ plan: string }> | null; error: string | null; onCancel: () => void };
  onCompute: (label: string, flights: number) => void;
  onShowFlights: (flightIds: string[]) => void;
  /** The plan that was already computed with exactly these edits. */
  existing: string | null;
  onOpenExisting: () => void;
  /** The words of another page that computes plans, e.g. the reroute scenarios. */
  words?: Partial<ComputeWords>;
  /** How a rule is named in the lists, e.g. the scenario behind the rule that switches it on. */
  ruleName?: (ruleId: string) => string;
};

export type ComputeWords = {
  /** What is computed: "the edits". */
  changes: string;
  /** One of them, as the table names it: "Rule". */
  one: string;
  labelExample: string;
  /** Label of the field for the name of the computed plan. */
  nameLabel: string;
};

const WORDS: ComputeWords = { changes: "the edits", one: "Rule", labelExample: "e.g. without-KIFMI", nameLabel: "Name of this scenario (optional)" };
const sameName = (ruleId: string) => ruleId;

/** Affected flights first, then the go-ahead, then the progress of the computation. */
export default function ComputeDialog(props: Props) {
  const { open, onClose, preview, compute, totalFlights, existing, onOpenExisting, ruleName = sameName } = props;
  const words = { ...WORDS, ...props.words };
  const [label, setLabel] = useState("");
  const running = compute.job?.status === "queued" || compute.job?.status === "running";
  const result = preview.job?.status === "done" ? preview.job.result : null;
  const unread = unreadRules(result?.rules ?? []);
  const failed = [preview.job, compute.job].find((job) => job?.status === "failed");

  let body;
  if (running && compute.job) {
    body = (
      <>
        <JobProgress job={compute.job} />
        <p className={`text-xs ${MUTED}`}>You can close this window. The computation goes on, and its results open when it is done.</p>
        <div className="flex justify-end gap-2">
          <button type="button" className={BUTTON} onClick={compute.onCancel}>
            <Square aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            Stop the computation
          </button>
          <button type="button" className={PRIMARY} onClick={onClose}>
            <Minimize2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            Run in the background
          </button>
        </div>
      </>
    );
  } else if (preview.error || preview.job?.status === "failed" || preview.job?.status === "cancelled") {
    body = <Problem onRetry={preview.onRetry}>{preview.error ?? preview.job?.error ?? "The search was stopped."}</Problem>;
  } else if (!result) {
    body = preview.job ? <JobProgress job={preview.job} /> : <p className="text-sm"><Waiting>Starting…</Waiting></p>;
  } else {
    body = (
      <>
        {compute.error && <Problem>{compute.error}</Problem>}
        {failed && failed === compute.job && <Problem>{failed.error ?? "The computation failed."}</Problem>}
        {compute.job?.status === "cancelled" && <Notes items={["The computation was stopped. Nothing was changed."]} />}
        <Found result={result} unread={unread} totalFlights={totalFlights} onShowFlights={props.onShowFlights} words={words} ruleName={ruleName} />
        <div className="space-y-3 border-t border-white/15 pt-4">
          {existing ? (
            <div className="flex items-center gap-3">
              <p className="flex-1 text-sm">This has already been computed.</p>
              <button type="button" className={PRIMARY} onClick={onOpenExisting}>
                <ChartColumn aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                Open the results
              </button>
            </div>
          ) : unread.length > 0 ? (
            <div className="flex items-center gap-3">
              <p className="flex-1 text-sm">
                Correct {unread.map((rule) => ruleName(rule.rule_id)).join(", ")} or turn {unread.length === 1 ? "it" : "them"} off before computing.
              </p>
              <button type="button" className={PRIMARY} onClick={onClose}>
                <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                Back to {words.changes}
              </button>
            </div>
          ) : result.affected === 0 ? (
            <p className="text-sm">No flight is affected, so there is nothing to compute.</p>
          ) : (
            <form
              className="flex items-end gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                props.onCompute(label, result.affected);
              }}
            >
              <div className="flex-1">
                <label htmlFor="rad-label" className="mb-1 block text-xs font-medium text-white/80">
                  {words.nameLabel}
                </label>
                <input
                  id="rad-label"
                  value={label}
                  maxLength={40}
                  onChange={(event) => setLabel(event.target.value)}
                  placeholder={words.labelExample}
                  className={FIELD}
                />
              </div>
              <button type="submit" className={PRIMARY}>
                <Play aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                Compute, about {formatDuration(result.estimate_s)}
              </button>
            </form>
          )}
        </div>
      </>
    );
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={running ? `Computing ${words.changes}` : "Affected flights"}
      description={
        running
          ? "Only the affected flights are planned again. All others keep their route."
          : `The flights that ${words.changes} can change. Only these are planned again.`
      }
      width="w-[min(860px,95vw)]"
      height="h-auto max-h-[90vh]"
    >
      <div className="space-y-4 p-6">{body}</div>
    </ModalDialog>
  );
}

function Found({
  result,
  unread,
  totalFlights,
  onShowFlights,
  words,
  ruleName,
}: {
  result: PreviewResult;
  unread: PreviewRule[];
  totalFlights: number | null;
  onShowFlights: (flightIds: string[]) => void;
  words: ComputeWords;
  ruleName: (ruleId: string) => string;
}) {
  const [text, setText] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const found = useMemo(() => {
    const words = text.trim().toUpperCase().split(/\s+/).filter(Boolean);
    return result.flights.filter((flight) => {
      const all = `${flight.flight_id} ${flight.origin} ${flight.destination} ${flight.rules.join(" ")}`.toUpperCase();
      return words.every((word) => all.includes(word));
    });
  }, [result.flights, text]);
  const groups = Object.entries(result.stats.groups ?? {}).filter(([, n]) => n > 0);
  const halfRead = result.rules.filter((rule) => rule.state !== "removed" && rule.levels.includes("zero") && !unread.includes(rule));
  const reasons = (rule: PreviewRule) => (rule.reasons.length ? `: ${rule.reasons.join("; ")}` : "");
  if (unread.length > 0) {
    // every flight counts as affected by a rule nobody can read; the number would only mislead
    return (
      <>
        <p className="text-sm">The affected flights can be counted once the planner understands all of {words.changes}.</p>
        <Notes items={unread.map((rule) => `The planner does not understand ${ruleName(rule.rule_id)} as it is written${reasons(rule)}.`)} />
      </>
    );
  }
  return (
    <>
      <div className="flex items-end gap-4">
        <p>
          <Plane aria-hidden="true" className="mr-2 inline h-6 w-6 align-baseline text-white/60" />
          <span className="text-3xl font-semibold">{formatCount(result.affected)}</span>
          <span className="ml-2 text-sm text-white/80">
            {result.affected === 1 ? "flight is" : "flights are"} affected
            {totalFlights ? `, ${((100 * result.affected) / totalFlights).toFixed(1)}% of ${formatCount(totalFlights)}` : ""}
          </span>
        </p>
        <span className="flex-1" />
        {result.affected > 0 && (
          <button type="button" className={BUTTON} onClick={() => onShowFlights(result.flights.map((flight) => flight.flight_id))}>
            <MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            Show them on the map
          </button>
        )}
      </div>
      {groups.length > 0 && (
        <ul className="space-y-0.5 text-xs text-white/80">
          {groups.map(([group, n]) => (
            <li key={group}>
              <span className="inline-block w-14 text-right tabular-nums">{formatCount(n)}</span>
              <span className="ml-2">{GROUP_REASONS[group] ?? group}</span>
            </li>
          ))}
          <li className={MUTED}>A flight can be in more than one of these lines.</li>
        </ul>
      )}
      <Notes
        items={[
          ...halfRead.map((rule) => `The planner does not understand every row of ${ruleName(rule.rule_id)}${reasons(rule)}. It leaves those rows out.`),
          ...result.warnings,
        ]}
      />
      <table className="w-full text-left text-xs">
        <thead className={MUTED}>
          <tr>
            <th className="py-1 pr-3 font-medium">{words.one}</th>
            <th className="py-1 pr-3 font-medium">Annex</th>
            <th className="py-1 pr-3 font-medium">Edit</th>
            <th className="py-1 font-medium">How the planner reads it</th>
          </tr>
        </thead>
        <tbody>
          {result.rules.map((rule) => (
            <tr key={`${rule.annex}|${rule.rule_id}`} className="border-t border-white/10 align-top">
              <td className="py-1.5 pr-3 font-mono">{ruleName(rule.rule_id)}</td>
              <td className="py-1.5 pr-3">{rule.annex}</td>
              <td className="py-1.5 pr-3">{STATE_LABELS[rule.state]}</td>
              <td className="py-1.5">{readingOf(rule)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {result.affected > 0 && (
        <details>
          <summary className="cursor-pointer text-sm text-white/80 hover:text-white">List of the flights</summary>
          <div className="mt-2 space-y-2">
            <SearchBox value={text} onChange={setText} placeholder="Search flight, aerodrome or rule" />
            <div className="modal-scrollbar max-h-64 overflow-y-auto rounded-lg border border-white/10">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-800">
                  <tr>
                    {["Flight", "From", "To", "Off block", "Route now", "Affected by"].map((head) => (
                      <th key={head} className="px-2 py-1.5 font-medium">
                        {head}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {found.slice(0, limit).map((flight) => (
                    <tr key={flight.flight_id} className="border-t border-white/5">
                      <td className="px-2 py-1 font-mono">{flight.flight_id}</td>
                      <td className="px-2 py-1">{flight.origin}</td>
                      <td className="px-2 py-1">{flight.destination}</td>
                      <td className="px-2 py-1 tabular-nums">{clock(flight.eobt)}</td>
                      <td className="px-2 py-1 tabular-nums">{flight.cost_nm === null ? "none found" : `${formatNm(flight.cost_nm)} NM`}</td>
                      <td className="px-2 py-1 font-mono">{flight.rules.map(ruleName).join(", ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {found.length > limit && (
              <button type="button" className={`${BUTTON} w-full`} onClick={() => setLimit(limit + PAGE)}>
                <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                Show {Math.min(PAGE, found.length - limit)} more of {formatCount(found.length)}
              </button>
            )}
          </div>
        </details>
      )}
    </>
  );
}

function readingOf(rule: PreviewRule): string {
  if (rule.state === "removed") return "no longer applied";
  const reasons = rule.reasons.length ? `: ${rule.reasons.join("; ")}` : "";
  if (!rule.levels.length) return "not applied to any flight";
  if (rule.levels.includes("zero")) return `only in part${reasons}`;
  return rule.levels.every((level) => level === "full") ? "in full" : `${rule.levels.join(", ")}${reasons}`;
}

/** `2026-12-13T06:40:00` or `06:40` as `06:40`. */
export function clock(time: string | null | undefined): string {
  const found = /(\d{2}:\d{2})(?::\d{2})?(?:Z|[+-]\d{2}:?\d{2})?$/.exec(time ?? "");
  return found ? found[1] : (time ?? "");
}
