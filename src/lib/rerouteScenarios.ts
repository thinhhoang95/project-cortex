import { backendApi, type DynamicRadStatus, type Metric, type PlanSummary, type PreviewResult, type RadJob, type RuleEdit, type SectorCounts, type Slot } from "@/lib/dynamicRad";
import type { RuleShape } from "@/lib/ruleShapes";

// Types and plain functions of the Reroute Scenarios page. The backend is `server_tailwind.reroute2`: it lists the
// published scenarios and turns the ones that are switched on into rule edits. From there on everything is a plan of the
// Dynamic RAD service, so jobs, routes and results come from `dynamicRadApi`.

/** A scenario of the workbook, as the columns give it. */
export interface Scenario {
  scenario_id: string;
  types: string;
  origin: string;
  destination: string;
  onload: string[];
  offload: string[];
  /** False when the planner cannot switch it on; `problems` says why. */
  activatable: boolean;
  problems: string[];
  /** The off-load areas that the planner closes. */
  closed_areas: string[];
  /** Off-load entries that the planner has no airspace for. */
  left_out: string[];
}

export interface ScenarioSearchResponse {
  total: number;
  offset: number;
  published: number;
  can_be_switched_on: number;
  scenarios: Scenario[];
}

/** One scenario that is on, from `start` to `end` (`HH:MM`, UTC; `24:00` is the end of the day). */
export interface Activation {
  scenario_id: string;
  start: string;
  end: string;
}

export interface ScenarioPlan extends PlanSummary {
  /** The scenarios that the plan switches on; empty for a full plan. */
  activations: Activation[];
  /** Its other changes: RAD rule edits made on the Dynamic RAD page. */
  rule_edits: RuleEdit[];
}

export interface RerouteStatus extends DynamicRadStatus {
  plans: ScenarioPlan[];
  workbook: string;
}

export interface SideCounts {
  metrics: Metric[];
  slots: Slot[];
  sectors: SectorCounts[];
  /** The areas of this side that are on the map. */
  areas: string[];
}

export interface ScenarioComplexity {
  scenario_id: string;
  plan: string;
  counts_ready: boolean;
  offload: SideCounts | null;
  onload: SideCounts | null;
}

export const SCENARIO_PAGE = 50;

const { get, post } = backendApi("reroute2");

export const rerouteScenarioApi = {
  status: (signal?: AbortSignal) => get<RerouteStatus>("status", {}, signal),
  scenarios: (q: string, activatable: boolean, offset: number, signal?: AbortSignal) =>
    get<ScenarioSearchResponse>("scenarios", { q, activatable, offset, limit: SCENARIO_PAGE }, signal),
  shape: (scenarioId: string, signal?: AbortSignal) => get<RuleShape>("shape", { scenario_id: scenarioId }, signal),
  complexity: (plan: string, scenarioId: string, signal?: AbortSignal) =>
    get<ScenarioComplexity>("complexity", { plan, scenario_id: scenarioId }, signal),
  /** `edits`: the other rule edits of the draft, which stay in force beside the scenarios. */
  preview: (plan: string, activations: Activation[], edits: RuleEdit[] = []) =>
    post<RadJob<PreviewResult>>("preview", { plan, activations, edits }),
  compute: (plan: string, activations: Activation[], label: string, flights: number, edits: RuleEdit[] = []) =>
    post<RadJob<{ plan: string }>>("compute", { plan, activations, label, flights, edits }),
};

// -- the basket -----------------------------------------------------------------------------------------------------------
export interface ScenarioBasketItem extends Activation {
  enabled: boolean;
  origin: string;
  destination: string;
  offload: string[];
  onload: string[];
}

const RULE_PREFIX = "RR2_";

/** The scenario behind the rule that switches it on (`RR2_<id>`); any other rule keeps its name. */
export function scenarioOfRule(ruleId: string): string {
  return ruleId.startsWith(RULE_PREFIX) ? ruleId.slice(RULE_PREFIX.length) : ruleId;
}

/** Minutes of the day of `HH:MM`; null for anything else. */
export function minutesOf(time: string): number | null {
  const found = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!found) return null;
  const minutes = Number(found[1]) * 60 + Number(found[2]);
  return Number(found[2]) < 60 && minutes <= 24 * 60 ? minutes : null;
}

export function clockOf(minutes: number): string {
  const whole = Math.max(0, Math.min(24 * 60, Math.round(minutes)));
  return `${String(Math.floor(whole / 60)).padStart(2, "0")}:${String(whole % 60).padStart(2, "0")}`;
}

/** What is wrong with a window; empty when it can be used. */
export function windowProblem(start: string, end: string): string {
  const a = minutesOf(start);
  const b = minutesOf(end);
  if (a === null || b === null) return "Give both times as HH:MM.";
  return a < b ? "" : "The window must end after it starts, within the day.";
}

const WINDOW_MINUTES = 4 * 60;

/** The window a scenario gets when it is put in the basket: from the hour of the clock `t` (seconds), four hours long. */
export function defaultWindow(t: number): { start: string; end: string } {
  const start = Math.min(24 * 60 - WINDOW_MINUTES, Math.max(0, Math.floor(t / 3600) * 60));
  return { start: clockOf(start), end: clockOf(start + WINDOW_MINUTES) };
}

export function basketItem(scenario: Scenario, window: { start: string; end: string }): ScenarioBasketItem {
  const { scenario_id, origin, destination, offload, onload } = scenario;
  return { scenario_id, ...window, enabled: true, origin, destination, offload, onload };
}

/** The scenarios that are on and have a usable window, as the backend takes them. Sorted, so that the same basket always asks for the same plan. */
export function activeActivations(items: ScenarioBasketItem[]): Activation[] {
  return items
    .filter((item) => item.enabled && !windowProblem(item.start, item.end))
    .map(({ scenario_id, start, end }) => ({ scenario_id, start: clockOf(minutesOf(start) ?? 0), end: clockOf(minutesOf(end) ?? 0) }))
    .sort((a, b) => (a.scenario_id < b.scenario_id ? -1 : a.scenario_id > b.scenario_id ? 1 : 0));
}

export function activationsKey(activations: Activation[]): string {
  return activations
    .map((item) => `${item.scenario_id}@${item.start}-${item.end}`)
    .sort()
    .join(" ");
}

/** Basket items from the scenarios of a stored plan. The columns of the workbook are not in the plan and stay empty. */
export function basketFromActivations(activations: Activation[], known: ScenarioBasketItem[] = []): ScenarioBasketItem[] {
  return activations.map((item) => {
    const old = known.find((other) => other.scenario_id === item.scenario_id);
    return { origin: "", destination: "", offload: [], onload: [], ...old, ...item, enabled: true };
  });
}

/** `RN1LFSIK 12:00-16:00, ...` */
export function activationsText(activations: Activation[]): string {
  return activations.map((item) => `${item.scenario_id} ${item.start}–${item.end}`).join(", ");
}
