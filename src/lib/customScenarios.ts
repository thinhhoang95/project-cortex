import { flowOf, namesOf } from "@/lib/directives";
import type { CustomFields, CustomFlow, Scenario } from "@/lib/rerouteScenarios";
import type { RuleShape } from "@/lib/ruleShapes";

// The form of a reroute scenario that the user writes: its fields as text, and what they say.

export type CustomForm = { name: string; note: string; offload: string; onload: string } & Record<keyof CustomFlow, string>;

export const EMPTY_FORM: CustomForm = { name: "", note: "", offload: "", onload: "", dep: "", arr: "", via: "", not_dep: "", not_arr: "" };

const list = (names: string[]) => names.join(", ");

export function formOf(fields: CustomFields): CustomForm {
  const { dep, arr, via, not_dep, not_arr } = fields.flow;
  return {
    name: fields.name,
    note: fields.note,
    offload: list(fields.offload),
    onload: list(fields.onload),
    dep: list(dep),
    arr: list(arr),
    via: list(via),
    not_dep: list(not_dep),
    not_arr: list(not_arr),
  };
}

export function fieldsOf(form: CustomForm): CustomFields {
  return {
    name: form.name,
    note: form.note,
    offload: namesOf(form.offload),
    onload: namesOf(form.onload),
    flow: { dep: namesOf(form.dep), arr: namesOf(form.arr), via: namesOf(form.via), not_dep: namesOf(form.not_dep), not_arr: namesOf(form.not_arr) },
  };
}

/** A published scenario as the start of an own one. `flowLeftOut`: its traffic has a form that the fields cannot hold. */
export function copyOf(scenario: Scenario & { flow_text: string }, shape: RuleShape): { form: CustomForm; flowLeftOut: boolean } {
  const flow = scenario.flow_text ? flowOf(scenario.flow_text) : null;
  const named = (role: string) => shape.areas.filter((area) => area.role === role).map((area) => area.label);
  return {
    form: formOf({
      name: scenario.scenario_id,
      note: `Copied from ${scenario.scenario_id}`,
      offload: scenario.closed_areas.length ? scenario.closed_areas : named("offload"),
      onload: named("onload"),
      flow: { dep: flow?.dep ?? [], arr: flow?.arr ?? [], via: flow?.via ?? [], not_dep: flow?.notDep ?? [], not_arr: flow?.notArr ?? [] },
    }),
    flowLeftOut: !flow,
  };
}

/** The name that is being typed at the end of a list; empty after a comma. */
export function typedName(text: string): string {
  return (/[^\s,;]*$/.exec(text)?.[0] ?? "").toUpperCase();
}

/** The list with the name that is being typed replaced by `name`. */
export function withName(text: string, name: string): string {
  return `${text.slice(0, text.length - typedName(text).length)}${name}, `;
}
