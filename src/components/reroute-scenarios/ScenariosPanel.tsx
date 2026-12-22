"use client";

import { ArrowRight, ChevronDown, CircleSlash, Eye, Minus, PlaneLanding, PlaneTakeoff, Plus, Route } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { RuleShapeButton } from "@/components/dynamic-rad/ruleShapeMarks";
import { BUTTON, IconText, MUTED, Problem, SearchBox, Waiting } from "@/components/dynamic-rad/ui";
import { errorText } from "@/components/dynamic-rad/useRadJob";
import { formatCount } from "@/lib/dynamicRad";
import { isCustom, rerouteScenarioApi, SCENARIO_PAGE, type Scenario, type ScenarioBasketItem, type ScenarioSearchResponse } from "@/lib/rerouteScenarios";

const DEBOUNCE_MS = 250;

export type ScenarioListProps = {
  basket: ScenarioBasketItem[];
  selectedId: string | null;
  onOpen: (scenario: Scenario) => void;
  onAdd: (scenario: Scenario) => void;
  onRemove: (scenarioId: string) => void;
};

/** The published reroute scenarios of the workbook, searchable. */
export default function ScenariosPanel({ basket, selectedId, onOpen, onAdd, onRemove }: ScenarioListProps) {
  const [text, setText] = useState("");
  const [usable, setUsable] = useState(false);
  const [found, setFound] = useState<ScenarioSearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);

  useEffect(() => {
    const abort = new AbortController();
    generation.current += 1;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        setFound(await rerouteScenarioApi.scenarios(text, usable, 0, abort.signal));
        setError(null);
      } catch (reason) {
        if (!abort.signal.aborted) setError(errorText(reason));
      } finally {
        if (!abort.signal.aborted) setLoading(false);
      }
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [attempt, text, usable]);

  const more = async () => {
    if (!found) return;
    const asked = generation.current;
    setLoading(true);
    try {
      const next = await rerouteScenarioApi.scenarios(text, usable, found.scenarios.length);
      if (asked === generation.current) setFound({ ...found, scenarios: [...found.scenarios, ...next.scenarios] });
    } catch (reason) {
      if (asked === generation.current) setError(errorText(reason));
    } finally {
      if (asked === generation.current) setLoading(false);
    }
  };

  const inBasket = new Set(basket.map((item) => item.scenario_id));
  return (
    <div className="space-y-3">
      <SearchBox value={text} onChange={setText} placeholder="Search scenario id, aerodrome or area" />
      <label className="flex items-center gap-2 text-xs text-white/80">
        <input type="checkbox" checked={usable} onChange={(event) => setUsable(event.target.checked)} />
        Only scenarios that the planner can switch on
      </label>
      {error && <Problem onRetry={() => setAttempt(attempt + 1)}>{error}</Problem>}
      <p className={`text-xs ${MUTED}`} aria-live="polite">
        {found ? (
          <IconText icon={Route}>
            {`${formatCount(found.total)} ${found.total === 1 ? "scenario" : "scenarios"}`}
            {found.total === found.published && `, ${formatCount(found.can_be_switched_on)} can be switched on`}
          </IconText>
        ) : loading ? (
          <Waiting>Reading the published scenarios…</Waiting>
        ) : (
          ""
        )}
      </p>
      <ul className={`divide-y divide-white/10 transition-opacity ${loading ? "opacity-60" : ""}`}>
        {found?.scenarios.map((scenario) => (
          <ScenarioRow
            key={scenario.scenario_id}
            scenario={scenario}
            selected={scenario.scenario_id === selectedId}
            inBasket={inBasket.has(scenario.scenario_id)}
            onOpen={onOpen}
            onAdd={onAdd}
            onRemove={onRemove}
          />
        ))}
      </ul>
      {found && !found.scenarios.length && !loading && <p className={`py-2 text-center text-sm ${MUTED}`}>No scenario matches.</p>}
      {found && found.scenarios.length < found.total && (
        <button type="button" className={`${BUTTON} w-full`} onClick={more} disabled={loading}>
          <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          Show {Math.min(SCENARIO_PAGE, found.total - found.scenarios.length)} more
        </button>
      )}
    </div>
  );
}

export function ScenarioRow({
  scenario,
  selected,
  inBasket,
  onOpen,
  onAdd,
  onRemove,
}: { scenario: Scenario; selected: boolean; inBasket: boolean } & Pick<ScenarioListProps, "onOpen" | "onAdd" | "onRemove">) {
  return (
    <li className={`rounded-lg px-1 py-2.5 ${selected ? "bg-white/10" : ""}`}>
      <div className="flex items-baseline gap-2">
        <button
          type="button"
          onClick={() => onOpen(scenario)}
          className="min-w-0 truncate font-mono text-xs font-semibold hover:underline"
          title="Open the scenario"
        >
          {scenario.scenario_id}
        </button>
        <span className={`shrink-0 text-[11px] ${MUTED}`}>{scenario.types}</span>
        <RuleShapeButton rule={scenario.scenario_id} />
        {inBasket && <span className="shrink-0 rounded-full border border-amber-300/50 px-1.5 text-[10px] text-amber-100">In the basket</span>}
      </div>
      {isCustom(scenario) && scenario.custom.note && <p className={`mt-1 line-clamp-2 break-words text-[11px] ${MUTED}`}>{scenario.custom.note}</p>}
      <FlowLines scenario={scenario} className="mt-1" clamp />
      <p className="mt-1 flex items-start gap-1.5 text-[11px]">
        <span className="min-w-0 flex-1 break-words text-red-200">{scenario.offload.join(", ") || "none"}</span>
        <ArrowRight aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0 text-white/50" />
        <span className="min-w-0 flex-1 break-words text-emerald-200">{scenario.onload.join(", ") || "none"}</span>
      </p>
      <div className="mt-1.5 flex items-center gap-1.5">
        {!scenario.activatable && (
          <IconText icon={CircleSlash} className={`min-w-0 text-[11px] ${MUTED}`} title={scenario.problems.join("; ")}>
            cannot be switched on
          </IconText>
        )}
        <span className="flex-1" />
        {inBasket ? (
          <button type="button" className={BUTTON} onClick={() => onRemove(scenario.scenario_id)}>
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
        <button type="button" className={BUTTON} onClick={() => onOpen(scenario)}>
          <Eye aria-hidden="true" className="h-3.5 w-3.5" />
          View
        </button>
      </div>
    </li>
  );
}

/** The traffic of a scenario as the workbook writes it: where from, where to. */
export function FlowLines({ scenario, className = "", clamp = false }: { scenario: Pick<Scenario, "origin" | "destination">; className?: string; clamp?: boolean }) {
  const line = `flex items-start gap-1.5 text-xs text-white/80`;
  const text = `min-w-0 whitespace-pre-line break-words ${clamp ? "line-clamp-2" : ""}`;
  return (
    <div className={`space-y-0.5 ${className}`}>
      {scenario.origin && (
        <p className={line}>
          <PlaneTakeoff aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0 text-white/50" />
          <span className={text}>{scenario.origin}</span>
        </p>
      )}
      {scenario.destination && (
        <p className={line}>
          <PlaneLanding aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0 text-white/50" />
          <span className={text}>{scenario.destination}</span>
        </p>
      )}
    </div>
  );
}
