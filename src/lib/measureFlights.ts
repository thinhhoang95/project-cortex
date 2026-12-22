import { editLine } from "@/lib/drafts";
import type { ResultFlight, RuleEdit } from "@/lib/dynamicRad";
import type { SolutionMeasure, SolutionSummary } from "@/lib/solutions";

// Which flights belong to one rule edit, scenario or directive of a draft.

export interface MeasureFlights {
  /** The rule id of the edit; `NO_RULE` for flights that no edit named. */
  rule: string;
  label: string;
  flights: number;
  newRoutes: number;
}

/** The flights that REROUTE 2F moved although no directive closes their old route. */
export const NO_RULE = "";

/** As `rad2.runs.touch.same_rule`: the same id, or that id with a row number (`X_2`). */
export function sameRule(recorded: string, edited: string): boolean {
  return recorded === edited || (recorded.startsWith(`${edited}_`) && /^\d+$/.test(recorded.slice(edited.length + 1)));
}

/** The rule id in the id of a measure (`directive:RR2F_...`); a regulation has none. */
export function ruleOf(measure: SolutionMeasure): string | null {
  return measure.kind === "regulation" ? null : measure.id.slice(measure.kind.length + 1);
}

export function belongsTo(flight: ResultFlight, rule: string): boolean {
  return rule === NO_RULE ? !flight.rules.length : flight.rules.some((recorded) => sameRule(recorded, rule));
}

/** One line per edit with its flights. A flight that two edits name counts for both. Empty when the draft has no edit, or
 *  does not say of any flight which edit it belongs to. */
export function measureFlights(edits: RuleEdit[], flights: ResultFlight[]): MeasureFlights[] {
  if (!flights.some((flight) => flight.rules.length)) return [];
  const line = (rule: string, label: string): MeasureFlights => {
    const own = flights.filter((flight) => belongsTo(flight, rule));
    return { rule, label, flights: own.length, newRoutes: own.filter((flight) => flight.new_route).length };
  };
  const lines = edits.map((edit) => {
    const rule = edit.rule_id || String(edit.fields?.rule_id ?? edit.fields?.arr_id ?? edit.fields?.dep_id ?? "");
    return line(rule, editLine(edit));
  });
  const rest = line(NO_RULE, "No directive closes the old route");
  return rest.flights ? [...lines, rest] : lines;
}

type Delay = NonNullable<SolutionSummary["kpis"]["delay"]>;

/** The delay figures of some flights, counted as `nm_solution.summary` counts those of the whole solution. */
export function delayOf(minutes: number[], classes: Delay["classes"]): Delay {
  const late = minutes.filter((value) => value > 0).sort((a, b) => a - b);
  const total = late.reduce((sum, value) => sum + value, 0);
  const middle = late.length / 2;
  return {
    flights: late.length,
    total_min: total,
    mean_min: late.length ? Math.round((10 * total) / late.length) / 10 : null,
    median_min: late.length ? (late.length % 2 ? late[Math.floor(middle)] : (late[middle - 1] + late[middle]) / 2) : null,
    p95_min: late.length ? late[Math.ceil(0.95 * late.length) - 1] : null,
    max_min: late.length ? late[late.length - 1] : null,
    flights_over_15: late.filter((value) => value > 15).length,
    min_per_flight_of_day: null,
    classes: classes.map(({ from, to }) => ({ from, to, flights: late.filter((value) => value >= from && (to === null || value <= to)).length })),
  };
}
