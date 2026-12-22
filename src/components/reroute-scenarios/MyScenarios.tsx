"use client";

import { FilePlus2 } from "lucide-react";

import { MUTED, BUTTON, Problem, Waiting } from "@/components/dynamic-rad/ui";
import { ScenarioRow, type ScenarioListProps } from "@/components/reroute-scenarios/ScenariosPanel";
import type { CustomScenario } from "@/lib/rerouteScenarios";

type Props = ScenarioListProps & {
  scenarios: CustomScenario[] | null;
  error: string | null;
  onRetry: () => void;
  onNew: () => void;
};

/** The reroute scenarios that the user wrote and kept. */
export default function MyScenarios({ scenarios, error, onRetry, onNew, basket, selectedId, ...actions }: Props) {
  const inBasket = new Set(basket.map((item) => item.scenario_id));
  return (
    <div className="space-y-3">
      <button type="button" className={`${BUTTON} w-full`} onClick={onNew}>
        <FilePlus2 aria-hidden="true" className="h-3.5 w-3.5" />
        New scenario
      </button>
      {error && <Problem onRetry={onRetry}>{error}</Problem>}
      {!scenarios && !error && (
        <p className="text-xs">
          <Waiting>Reading your scenarios…</Waiting>
        </p>
      )}
      {scenarios?.length === 0 && (
        <p className={`text-xs ${MUTED}`}>You have no scenarios of your own yet. Write one, or open a published scenario and copy it.</p>
      )}
      <ul className="divide-y divide-white/10">
        {scenarios?.map((scenario) => (
          <ScenarioRow
            key={scenario.scenario_id}
            scenario={scenario}
            selected={scenario.scenario_id === selectedId}
            inBasket={inBasket.has(scenario.scenario_id)}
            {...actions}
          />
        ))}
      </ul>
    </div>
  );
}
