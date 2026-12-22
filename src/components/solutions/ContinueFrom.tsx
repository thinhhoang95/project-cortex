"use client";

import { ArrowRight } from "lucide-react";

import { useDraftChoice } from "@/components/drafts/useDraftChoice";
import { useRadBasket } from "@/components/dynamic-rad/useRadBasket";
import { BUTTON, IconText, MUTED } from "@/components/dynamic-rad/ui";
import { useDirectiveBasket } from "@/components/reroute-scenarios/useDirectiveBasket";
import { useScenarioBasket } from "@/components/reroute-scenarios/useScenarioBasket";
import { usePendingSolution } from "@/components/solutions/usePendingSolution";
import { basketFromDirectives, isDirective } from "@/lib/directives";
import { activationOf, ruleEdits } from "@/lib/drafts";
import { basketFromEdits } from "@/lib/dynamicRad";
import { basketFromActivations } from "@/lib/rerouteScenarios";
import type { SolutionResult } from "@/lib/solutions";

function count(n: number, one: string): string {
  return `${n} ${one}${n === 1 ? "" : "s"}`;
}

/** Puts the parts of a solution into the baskets of the pages that edit them, to look at them there and change them. */
export default function ContinueFrom({ result }: { result: SolutionResult }) {
  const rules = ruleEdits(result.meta.edits);
  const scenarios = result.meta.edits.map(activationOf).filter((item) => item !== null);
  const directives = result.meta.edits.filter(isDirective);
  const waiting =
    useRadBasket((state) => state.items.length) + useScenarioBasket((state) => state.items.length) + useDirectiveBasket((state) => state.items.length);
  const reroutes = scenarios.length + directives.length;
  const plan = result.record.sources.plan;
  const date = result.meta.traffic_day;

  const edit = (page: string) => {
    // all baskets, because each page keeps the changes of the other one
    useRadBasket.getState().replaceAll(basketFromEdits(rules));
    useScenarioBasket.getState().replaceAll(basketFromActivations(scenarios));
    useDirectiveBasket.getState().replaceAll(basketFromDirectives(directives));
    useDraftChoice.getState().choose(date, plan);
    window.location.assign(page);
  };
  const regulate = () => {
    usePendingSolution.getState().open(date, result.solution);
    window.location.assign("/regulations");
  };
  if (!plan && !result.record.parts.regulations) return null;
  return (
    <section className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-3" aria-label="Continue from this solution">
      <p className={`min-w-0 flex-1 text-xs ${MUTED}`}>
        Open the parts of this solution on the map and change them. The solution itself stays as it is.
        {plan && waiting > 0 && ` The ${count(waiting, "change")} in the baskets of Dynamic RAD and Reroute will be replaced.`}
      </p>
      {plan && rules.length > 0 && (
        <button type="button" className={BUTTON} onClick={() => edit("/dynamic-rad")}>
          <IconText icon={ArrowRight}>{`Edit ${count(rules.length, "rule change")}`}</IconText>
        </button>
      )}
      {plan && result.record.parts.reroutes && (
        <button type="button" className={BUTTON} onClick={() => edit("/reroute-scenarios")}>
          <IconText icon={ArrowRight}>{reroutes ? `Edit ${count(reroutes, "reroute")}` : "Show the new routes on the map"}</IconText>
        </button>
      )}
      {result.record.parts.regulations && (
        <button type="button" className={BUTTON} onClick={regulate}>
          <IconText icon={ArrowRight}>Open the regulations</IconText>
        </button>
      )}
    </section>
  );
}
