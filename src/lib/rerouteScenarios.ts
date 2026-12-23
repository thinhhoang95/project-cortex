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

/** The traffic of a custom scenario, as the backend keeps it. Empty lists mean any airport. */
export interface CustomFlow {
  dep: string[];
  arr: string[];
  via: string[];
  not_dep: string[];
  not_arr: string[];
}

/** What the form of a custom scenario edits. */
export interface CustomFields {
  name: string;
  note: string;
  offload: string[];
  onload: string[];
  flow: CustomFlow;
}

/** A scenario that the user wrote. A change is a new version with an id of its own, so plans made before keep theirs. */
export interface CustomScenario extends Scenario {
  warnings: string[];
  custom: CustomFields & { version: number; created_utc: string };
}

export function isCustom(scenario: Scenario): scenario is CustomScenario {
  return "custom" in scenario;
}

export interface CustomCheck {
  /** Why the planner could not switch it on; empty when it can be saved. */
  problems: string[];
  warnings: string[];
  shape: RuleShape;
}

export interface AirspaceName {
  name: string;
  title: string;
  min_fl: number;
  max_fl: number;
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
  /** Its free reroute directives (REROUTE 2F), as the rules they are. */
  directives: RuleEdit[];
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
  /** The scenarios that the user wrote, the last one first. */
  custom: (signal?: AbortSignal) => get<{ scenarios: CustomScenario[] }>("custom", {}, signal),
  checkCustom: (fields: CustomFields) => post<CustomCheck>("custom_check", fields),
  /** `replaces`: the scenario that this is a change of. */
  saveCustom: (fields: CustomFields, replaces: string) => post<CustomScenario>("custom_save", { ...fields, replaces }),
  deleteCustom: (scenarioId: string) => post<{ deleted: string }>("custom_delete", { scenario_id: scenarioId }),
  airspaces: (q: string, signal?: AbortSignal) => get<{ total: number; airspaces: AirspaceName[] }>("airspaces", { q }, signal),
  scenario: (scenarioId: string, signal?: AbortSignal) => get<Scenario & { flow_text: string }>("scenario", { scenario_id: scenarioId }, signal),
  shape: (scenarioId: string, signal?: AbortSignal) => get<RuleShape>("shape", { scenario_id: scenarioId }, signal),
  /** A free reroute directive on the map; refused with the reason when the planner could not close anything. */
  directiveShape: (edit: RuleEdit) => post<RuleShape>("directive_shape", { edit }),
  complexity: (plan: string, scenarioId: string, signal?: AbortSignal) =>
    get<ScenarioComplexity>("complexity", { plan, scenario_id: scenarioId }, signal),
  /** `edits`: the free reroute directives, and the other rule edits of the draft, which stay in force beside the scenarios. */
  preview: (plan: string, activations: Activation[], edits: RuleEdit[] = []) =>
    post<RadJob<PreviewResult>>("preview", { plan, activations, edits }),
  compute: (plan: string, activations: Activation[], label: string, flights: number, edits: RuleEdit[] = []) =>
    post<RadJob<{ plan: string }>>("compute", { plan, activations, label, flights, edits }),
};

// -- the basket -----------------------------------------------------------------------------------------------------------
export interface TimeWindow {
  start: string;
  end: string;
}

/** A scenario of the basket, once, with every window it is on. */
export interface ScenarioBasketItem {
  scenario_id: string;
  windows: TimeWindow[];
  enabled: boolean;
  origin: string;
  destination: string;
  offload: string[];
  onload: string[];
}

const RULE_PREFIX = "RR2_";

/** The scenario behind the rule that switches it on (`RR2_<id>`, `RR2_<id>@2` for its second window); any other rule keeps its name. */
export function scenarioOfRule(ruleId: string): string {
  if (!ruleId.startsWith(RULE_PREFIX)) return ruleId;
  const [scenario, window] = ruleId.slice(RULE_PREFIX.length).split("@");
  return window ? `${scenario} (window ${window})` : scenario;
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

/** What is wrong with each window of a scenario: its times, or that it shares time with another one. */
export function windowProblems(windows: TimeWindow[]): string[] {
  const own = windows.map((window) => windowProblem(window.start, window.end));
  return windows.map((window, index) => {
    if (own[index]) return own[index];
    const overlaps = windows.some(
      (other, at) => at !== index && !own[at] && minutesOf(window.start)! < minutesOf(other.end)! && minutesOf(other.start)! < minutesOf(window.end)!,
    );
    return overlaps ? "This window overlaps another one of the scenario." : "";
  });
}

export function itemUsable(item: ScenarioBasketItem): boolean {
  return item.windows.length > 0 && windowProblems(item.windows).every((problem) => !problem);
}

/** The window that is added after the others: an hour, an hour after the latest end. Empty when the day has no room for it. */
export function nextWindow(windows: TimeWindow[]): TimeWindow {
  const latest = Math.max(0, ...windows.map((window) => minutesOf(window.end) ?? 0));
  const start = Math.min(latest + 60, 23 * 60);
  return start < latest ? { start: "", end: "" } : { start: clockOf(start), end: clockOf(start + 60) };
}

const WINDOW_MINUTES = 4 * 60;

/** The window a scenario gets when it is put in the basket: from the hour of the clock `t` (seconds), four hours long. */
export function defaultWindow(t: number): { start: string; end: string } {
  const start = Math.min(24 * 60 - WINDOW_MINUTES, Math.max(0, Math.floor(t / 3600) * 60));
  return { start: clockOf(start), end: clockOf(start + WINDOW_MINUTES) };
}

export function basketItem(scenario: Scenario, window: { start: string; end: string }): ScenarioBasketItem {
  const { scenario_id, origin, destination, offload, onload } = scenario;
  const { start, end } = window; // and nothing else of it: a basket item may be given here
  return { scenario_id, windows: [{ start, end }], enabled: true, origin, destination, offload, onload };
}

/** The windows of the scenarios that are on and have usable windows, as the backend takes them. Sorted, so that the same basket always asks for the same plan. */
export function activeActivations(items: ScenarioBasketItem[]): Activation[] {
  return items
    .filter((item) => item.enabled && itemUsable(item))
    .flatMap(({ scenario_id, windows }) =>
      windows.map(({ start, end }) => ({ scenario_id, start: clockOf(minutesOf(start) ?? 0), end: clockOf(minutesOf(end) ?? 0) })),
    )
    .sort((a, b) => (a.scenario_id < b.scenario_id ? -1 : a.scenario_id > b.scenario_id ? 1 : a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}

export function activationsKey(activations: Activation[]): string {
  return activations
    .map((item) => `${item.scenario_id}@${item.start}-${item.end}`)
    .sort()
    .join(" ");
}

/** Basket items from the scenarios of a stored plan. The columns of the workbook are not in the plan and stay empty. */
export function basketFromActivations(activations: Activation[], known: ScenarioBasketItem[] = []): ScenarioBasketItem[] {
  return [...new Set(activations.map((item) => item.scenario_id))].map((scenario_id) => {
    const old = known.find((other) => other.scenario_id === scenario_id);
    const windows = activations.filter((item) => item.scenario_id === scenario_id).map(({ start, end }) => ({ start, end }));
    return { origin: "", destination: "", offload: [], onload: [], ...old, scenario_id, windows, enabled: true };
  });
}

/** `RN1LFSIK 12:00-16:00, ...` */
export function activationsText(activations: Activation[]): string {
  return activations.map((item) => `${item.scenario_id} ${item.start}–${item.end}`).join(", ");
}
