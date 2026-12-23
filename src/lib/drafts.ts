import { backendApi, basketKey, EDIT_LABELS, type RuleEdit } from "@/lib/dynamicRad";
import { directiveLine, directiveOf, isDirective } from "@/lib/directives";
import type { Activation } from "@/lib/rerouteScenarios";

// A draft is a stored plan: a base plan, or a base plan with changes laid over it. The changes are RAD rule edits
// (Dynamic RAD page), and on the Reroute Scenarios page scenarios switched on and free reroute directives. One draft may hold both, so each page
// keeps the changes of the other page when it computes a new draft. The backend is `server_tailwind.drafts`.

export type DraftPartKey = "routes" | "map" | "complexity" | "demand" | "panels";

export interface DraftPart {
  key: DraftPartKey;
  label: string;
  ready: boolean;
}

export interface Draft {
  plan: string;
  label: string;
  created_utc: string;
  /** Null for a base plan. */
  base: string | null;
  limit: number;
  planned_day: string | null;
  flights: number | null;
  affected: number | null;
  activations: Activation[];
  directives: RuleEdit[];
  rule_edits: RuleEdit[];
  parts: DraftPart[];
  /** Room on the disk of the server, in MB: all of it, and per part. */
  mb: number;
  size: Record<string, number>;
  /** For a base plan: the drafts laid over it. */
  drafts: number;
  busy: string | null;
  can_delete: boolean;
  kept_because: string | null;
}

export interface DraftList {
  date: string;
  case: string;
  default_plan: string | null;
  drafts: Draft[];
  mb: number;
}

const { get, post } = backendApi("drafts");

export const draftsApi = {
  list: (signal?: AbortSignal) => get<DraftList>("list", {}, signal),
  rename: (plan: string, name: string) => post<{ plan: string; label: string }>("rename", { plan, name }),
  remove: (plan: string) => post<{ plan: string; freed_mb: number; left: string[] }>("delete", { plan }),
};

// -- the two kinds of change in one edit list ----------------------------------------------------------------------------------
const SCENARIO_RULE = /^RR2_([^@]+)(?:@\d+)?$/; // `@2`: the second window of the scenario
const WINDOW = /^(\d\d:\d\d)-(\d\d:\d\d) \(.*\)$/;

function ruleId(edit: RuleEdit): string {
  return edit.rule_id || String(edit.fields?.rule_id ?? "");
}

/** The scenario that a rule edit switches on (as `reroute2.activation.window_of` reads it); null for any other edit. */
export function activationOf(edit: RuleEdit): Activation | null {
  const rule = SCENARIO_RULE.exec(ruleId(edit));
  const window = WINDOW.exec(String(edit.fields?.time_applicability ?? ""));
  if (edit.op !== "add" || edit.annex !== "2B" || !rule || !window) return null;
  return { scenario_id: rule[1], start: window[1], end: window[2] };
}

/** The edits of the Reroute Scenarios page: scenarios and free reroute directives. */
export function rerouteEdits(edits: RuleEdit[]): RuleEdit[] {
  return edits.filter((edit) => activationOf(edit) !== null || isDirective(edit));
}

export function ruleEdits(edits: RuleEdit[]): RuleEdit[] {
  return edits.filter((edit) => activationOf(edit) === null && !isDirective(edit));
}

/** `own` with the edits of `kept` that it does not replace, in the order of the edit basket (annex, then rule). */
export function mergeEdits(own: RuleEdit[], kept: RuleEdit[]): RuleEdit[] {
  const key = (edit: RuleEdit) => basketKey(edit.annex, ruleId(edit));
  const mine = new Set(own.map(key));
  return [...own, ...kept.filter((edit) => !mine.has(key(edit)))].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}

/** One change in a few words: "Cancelled 2B LS2863", "Scenario RN1LFSIK 12:00–16:00". */
export function editLine(edit: RuleEdit): string {
  const directive = directiveOf(edit);
  if (directive) return directiveLine(directive);
  const on = activationOf(edit);
  return on ? activationLine(on) : `${EDIT_LABELS[edit.op]} ${edit.annex.replace("_", " ")} ${ruleId(edit)}`;
}

export function activationLine(on: Activation): string {
  return `Scenario ${on.scenario_id} ${on.start}\u2013${on.end}`;
}

export function formatMb(mb: number): string {
  return mb >= 1000 ? `${(mb / 1000).toFixed(1)} GB` : mb >= 10 ? `${Math.round(mb)} MB` : `${mb.toFixed(1)} MB`;
}
