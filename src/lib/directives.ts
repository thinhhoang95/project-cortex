import type { RuleEdit } from "@/lib/dynamicRad";
import { clockOf, minutesOf } from "@/lib/rerouteScenarios";

// A free reroute directive (REROUTE 2F, `reroute2.free.directives`): an airspace is closed to a flow for a time. Unlike a
// published scenario it is in no workbook, so the page works on the rule itself, an added Annex 2B row. What is written here
// must be what the optimiser writes, letter by letter: an unchanged directive is then the same draft for the backend.

const PREFIX = "RR2F_";
const HEAD = "NOT AVBL FOR TFC\n";
/** The whole traffic, in the wording that the RAD parser reads. */
const ALL_TRAFFIC = "all";
const WINDOW = /^(\d\d:\d\d)-(\d\d:\d\d) \(.*\)$/;
const TERM = /^(NOT )?(DEP|ARR|VIA) \(([^()]*)\)$/;
const NAME = /^[A-Z0-9_]+\*{0,2}$/;

export type FlowField = "dep" | "arr" | "via" | "notDep" | "notArr";
export type DirectiveFlow = Record<FlowField, string[]>;

export interface Directive {
  id: string;
  /** The airspaces that the flow may not enter. */
  areas: string[];
  start: string;
  end: string;
  /** Null when the text of the rule has parts that these fields cannot hold; `flowText` is then edited. */
  flow: DirectiveFlow | null;
  flowText: string;
}

const TERMS: [FlowField, string][] = [
  ["dep", "DEP"],
  ["arr", "ARR"],
  ["via", "VIA"],
  ["notDep", "NOT DEP"],
  ["notArr", "NOT ARR"],
];
export const FLOW_LABELS: Record<FlowField, string> = {
  dep: "Departing",
  arr: "Arriving",
  via: "Flying through",
  notDep: "But not departing",
  notArr: "But not arriving",
};

/** `LG*, LTBA` as names, in capitals and each once. */
export function namesOf(text: string): string[] {
  return [...new Set(text.toUpperCase().split(/[\s,;()]+/).filter(Boolean))];
}

/** The fields of a flow in the wording of the RAD; null when they cannot hold it. */
export function flowOf(text: string): DirectiveFlow | null {
  const flow: DirectiveFlow = { dep: [], arr: [], via: [], notDep: [], notArr: [] };
  if (text === ALL_TRAFFIC) return flow;
  for (const term of text.split(" & ")) {
    const found = TERM.exec(term);
    const field = found && TERMS.find(([, words]) => words === `${found[1] ?? ""}${found[2]}`)?.[0];
    if (!found || !field || flow[field].length) return null;
    flow[field] = namesOf(found[3]);
  }
  return flowText(flow) === text ? flow : null;
}

export function flowText(flow: DirectiveFlow): string {
  return (
    TERMS.filter(([field]) => flow[field].length)
      .map(([field, words]) => `${words} (${flow[field].join(", ")})`)
      .join(" & ") || ALL_TRAFFIC
  );
}

export function isDirective(edit: RuleEdit): boolean {
  return edit.op === "add" && (edit.rule_id || String(edit.fields?.rule_id ?? "")).startsWith(PREFIX);
}

/** The parts of a directive; null for any other edit, and for one whose text is not that of a directive. */
export function directiveOf(edit: RuleEdit): Directive | null {
  const fields = edit.fields ?? {};
  const text = String(fields.utilization ?? "").replace(/\r\n/g, "\n");
  const window = WINDOW.exec(String(fields.time_applicability ?? ""));
  if (!isDirective(edit) || edit.annex !== "2B" || !window || !text.startsWith(HEAD)) return null;
  const body = text.slice(HEAD.length);
  return {
    id: edit.rule_id || String(fields.rule_id),
    areas: namesOf(String(fields.point_or_airspace ?? "")),
    start: window[1],
    end: window[2],
    flow: flowOf(body),
    flowText: body,
  };
}

/** `edit` with the parts of `directive`; everything else of the rule, its name too, stays. */
export function editOf(edit: RuleEdit, directive: Directive): RuleEdit {
  const { areas, start, end, flow } = directive;
  const window = `${clockOf(minutesOf(start) ?? 0)}-${clockOf(minutesOf(end) ?? 0)}`;
  return {
    ...edit,
    fields: {
      ...edit.fields,
      point_or_airspace: areas.length === 1 ? areas[0] : `(${areas.join(", ")})`,
      utilization: `${HEAD}${flow ? flowText(flow) : directive.flowText.trim()}`,
      time_applicability: `${window} (${window})`,
    },
  };
}

/** What is wrong with a directive; empty when it can be sent. Whether the airspace exists is for the backend to say. */
export function directiveProblem(directive: Directive): string {
  const start = minutesOf(directive.start);
  const end = minutesOf(directive.end);
  if (!directive.areas.length) return "Name the airspace that is closed.";
  if (start === null || end === null) return "Give both times as HH:MM.";
  if (start === end || start === 24 * 60) return "The window must last for some time.";
  const names = [...directive.areas, ...(directive.flow ? Object.values(directive.flow).flat() : [])];
  const wrong = names.find((name) => !NAME.test(name));
  if (wrong) return `"${wrong}" is not a name. Use names such as LGAV, LG* or EDUUNTM3C.`;
  return directive.flow || directive.flowText.trim() ? "" : "Say which traffic it is for.";
}

/** The flow in words: "departing LG*, arriving EG*, not arriving EGLL". */
export function flowWords(directive: Directive): string {
  const { flow } = directive;
  if (!flow) return directive.flowText;
  const words = TERMS.filter(([field]) => flow[field].length).map(([field]) => `${FLOW_LABELS[field].toLowerCase()} ${flow[field].join(", ")}`);
  return words.length ? words.join(", ") : "all traffic";
}

/** "EDUUNTM3C closed 09:30–14:30, departing LG*" */
export function directiveLine(directive: Directive): string {
  return `${directive.areas.join(", ")} closed ${directive.start}\u2013${directive.end}, ${flowWords(directive)}`;
}

// -- the basket -----------------------------------------------------------------------------------------------------------
export interface DirectiveBasketItem {
  id: string;
  enabled: boolean;
  /** The rule as it is now, and as the solution or the draft had it. */
  edit: RuleEdit;
  original: RuleEdit;
}

export function basketFromDirectives(edits: RuleEdit[]): DirectiveBasketItem[] {
  return edits.map((edit) => ({ id: edit.rule_id || String(edit.fields?.rule_id), enabled: true, edit, original: edit }));
}

export function isChanged(item: DirectiveBasketItem): boolean {
  const parts = (edit: RuleEdit) => JSON.stringify([edit.fields?.point_or_airspace, edit.fields?.utilization, edit.fields?.time_applicability]);
  return parts(item.edit) !== parts(item.original);
}

/** The rules of the directives that are on, as the backend takes them. */
export function activeDirectives(items: DirectiveBasketItem[]): RuleEdit[] {
  return items.filter((item) => item.enabled).map((item) => item.edit);
}
