"use client";

import { Activity, ArrowDownToLine, ArrowUpFromLine, CircleSlash, Copy, Minus, Pencil, Plus, ScrollText, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";

import PanelCloseButton from "@/components/PanelCloseButton";
import SectorComplexity from "@/components/dynamic-rad/SectorComplexity";
import { RuleShapeButton } from "@/components/dynamic-rad/ruleShapeMarks";
import { BUTTON, MUTED, Notes, PANEL, Problem, Segmented, Waiting } from "@/components/dynamic-rad/ui";
import { errorText } from "@/components/dynamic-rad/useRadJob";
import { FlowLines } from "@/components/reroute-scenarios/ScenariosPanel";
import { isCustom, rerouteScenarioApi, type Scenario, type CustomScenario, type ScenarioComplexity } from "@/lib/rerouteScenarios";

type Props = {
  /** The plan on the map: its counts are shown, and for a simulated plan the change. */
  plan: string;
  scenario: Scenario;
  countsReady: boolean;
  inBasket: boolean;
  onAdd: (scenario: Scenario) => void;
  onRemove: (scenarioId: string) => void;
  onClose: () => void;
  /** Start an own scenario from this one. */
  onCopy: (scenario: Scenario) => void;
  /** For a scenario of the user. */
  onChange: (scenario: CustomScenario) => void;
  onDelete: (scenario: CustomScenario) => Promise<void>;
};

type Tab = "scenario" | "offload" | "onload";

/** One scenario: what the workbook says, what the planner makes of it, and the complexity of its two sides. */
export default function ScenarioDetailPanel({ plan, scenario, countsReady, inBasket, onAdd, onRemove, onClose, onCopy, onChange, onDelete }: Props) {
  const [tab, setTab] = useState<Tab>("scenario");
  const [counts, setCounts] = useState<ScenarioComplexity | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const id = scenario.scenario_id;

  useEffect(() => {
    setCounts(null);
    setError(null);
    if (!plan) return;
    const abort = new AbortController();
    rerouteScenarioApi
      .complexity(plan, id, abort.signal)
      .then(setCounts)
      .catch((reason) => {
        if (!abort.signal.aborted) setError(errorText(reason));
      });
    return () => abort.abort();
  }, [attempt, countsReady, id, plan]);

  const side = tab === "scenario" ? null : tab;
  return (
    <section className={`${PANEL} p-4`} aria-label={`Scenario ${id}`}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <span className="truncate font-mono">{id}</span>
            <RuleShapeButton rule={id} />
          </h2>
          <p className={`text-xs ${MUTED}`}>Reroute scenario{scenario.types ? `, type ${scenario.types}` : isCustom(scenario) ? ", one of yours" : ""}</p>
        </div>
        {inBasket ? (
          <button type="button" className={BUTTON} onClick={() => onRemove(id)}>
            <Minus aria-hidden="true" className="h-3.5 w-3.5" />
            Take out
          </button>
        ) : (
          scenario.activatable && (
            <button type="button" className={BUTTON} onClick={() => onAdd(scenario)}>
              <Plus aria-hidden="true" className="h-3.5 w-3.5" />
              Add to basket
            </button>
          )
        )}
        <PanelCloseButton onClick={onClose} title={`Close ${id}`} />
      </div>
      <div className="mt-3">
        <Segmented
          label="Show"
          value={tab}
          onChange={setTab}
          options={[
            { value: "scenario", label: "Scenario", icon: ScrollText },
            { value: "offload", label: "Off-load", icon: ArrowUpFromLine, title: "Complexity of the sectors under the off-load areas" },
            { value: "onload", label: "On-load", icon: ArrowDownToLine, title: "Complexity of the sectors under the on-load areas" },
          ]}
        />
      </div>
      <div className="mt-3">
        {side === null ? (
          <>
            <About scenario={scenario} />
            <OwnActions scenario={scenario} onCopy={onCopy} onChange={onChange} onDelete={onDelete} />
          </>
        ) : error ? (
          <Problem onRetry={() => setAttempt(attempt + 1)}>{error}</Problem>
        ) : !counts ? (
          <p className="py-6 text-center text-sm">
            <Waiting>{`Loading the counts of ${id}…`}</Waiting>
          </p>
        ) : !counts[side] && counts.counts_ready ? (
          <p className={`py-4 text-sm ${MUTED}`}>No {side === "offload" ? "off-load" : "on-load"} area of this scenario has a place on the map.</p>
        ) : (
          <div className="space-y-2">
            {counts[side] && (
              <p className={`text-xs ${MUTED}`}>
                <Activity aria-hidden="true" className="mr-1 inline h-3.5 w-3.5 align-text-bottom" />
                Sectors under {counts[side].areas.join(", ")}
              </p>
            )}
            <SectorComplexity
              key={`${id} ${side} ${plan}`}
              data={counts[side]}
              countsReady={counts.counts_ready}
              where={side === "offload" ? "the off-load areas" : "the on-load areas"}
            />
          </div>
        )}
      </div>
    </section>
  );
}

/** Copy a scenario to the own ones; change or delete an own one. */
function OwnActions({ scenario, onCopy, onChange, onDelete }: Pick<Props, "scenario" | "onCopy" | "onChange" | "onDelete">) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!isCustom(scenario)) {
    return (
      <button type="button" className={`${BUTTON} mt-3`} onClick={() => onCopy(scenario)}>
        <Copy aria-hidden="true" className="h-3.5 w-3.5" />
        Copy to my scenarios
      </button>
    );
  }
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await onDelete(scenario);
    } catch (reason) {
      setError(errorText(reason));
      setBusy(false);
      setAsking(false);
    }
  };
  return (
    <div className="mt-3 space-y-2">
      <div className="flex items-center gap-1.5 text-xs">
        {asking ? (
          <>
            <span className="flex-1">Delete this scenario? Drafts made with it stay.</span>
            <button type="button" className={BUTTON} onClick={() => setAsking(false)} disabled={busy}>
              Keep
            </button>
            <button type="button" className={`${BUTTON} !border-red-400/50 !bg-red-500/25`} onClick={() => void remove()} disabled={busy}>
              <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
              Delete
            </button>
          </>
        ) : (
          <>
            <button type="button" className={BUTTON} onClick={() => onChange(scenario)}>
              <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
              Change
            </button>
            <button type="button" className={BUTTON} onClick={() => setAsking(true)}>
              <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
              Delete
            </button>
          </>
        )}
      </div>
      {error && <Problem>{error}</Problem>}
    </div>
  );
}

function About({ scenario }: { scenario: Scenario }) {
  const closed = new Set(scenario.closed_areas);
  return (
    <div className="space-y-3 text-xs">
      {isCustom(scenario) && scenario.custom.note && <p className="break-words">{scenario.custom.note}</p>}
      {isCustom(scenario) && <Notes items={scenario.warnings} />}
      {!scenario.activatable && (
        <div className="rounded-lg border border-amber-300/30 bg-amber-400/10 px-3 py-2 text-amber-50">
          <p className="flex items-center gap-1.5 font-medium">
            <CircleSlash aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            The planner cannot switch this scenario on yet.
          </p>
          <ul className="mt-1 list-disc pl-5">
            {scenario.problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <h3 className={`mb-1 font-medium ${MUTED}`}>Traffic</h3>
        <FlowLines scenario={scenario} />
      </div>
      <div>
        <h3 className={`mb-1 font-medium ${MUTED}`}>Off-load areas (closed for this traffic while the scenario is on)</h3>
        <p className="break-words text-red-200">{scenario.offload.join(", ") || "none"}</p>
      </div>
      <div>
        <h3 className={`mb-1 font-medium ${MUTED}`}>On-load areas (where the traffic is expected to go)</h3>
        <p className="break-words text-emerald-200">{scenario.onload.join(", ") || "none"}</p>
      </div>
      {scenario.activatable && (
        <Notes
          items={[
            ...(scenario.left_out.length
              ? [`The planner has no airspace for ${scenario.left_out.join(", ")}. It closes ${[...closed].join(", ")}.`]
              : []),
          ]}
        />
      )}
      <p className={`text-[11px] ${MUTED}`}>
        The planner closes the off-load areas and looks for the best route that is left. The on-load areas are not required; the
        results show where the flights went.
      </p>
    </div>
  );
}
