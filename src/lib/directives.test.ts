import { describe, expect, it } from "vitest";

import { activeDirectives, basketFromDirectives, directiveLine, directiveOf, directiveProblem, editOf, flowWords, isChanged } from "@/lib/directives";
import { editLine, rerouteEdits, ruleEdits } from "@/lib/drafts";
import type { RuleEdit } from "@/lib/dynamicRad";

const rule = (id: string, airspace: string, flow: string, window = "09:30-14:30"): RuleEdit => ({
  op: "add",
  annex: "2B",
  rule_id: id,
  fields: { rule_id: id, point_or_airspace: airspace, utilization: `NOT AVBL FOR TFC\n${flow}`, time_applicability: `${window} (${window})`, operational_goal: `free reroute directive ${id}` },
});
// as REROUTE 2F wrote them
const GREECE = rule("RR2F_S1_EDUUNTM3C_0930_1430_867", "EDUUNTM3C", "DEP (LG*)");
const SPAIN = rule("RR2F_S3_LEBLXAL_0715_1215_238", "LEBLXAL", "DEP (LE*) & NOT DEP (LEAP, LEBL) & NOT ARR (LEAP, LFMP)", "07:15-12:15");
const BAN: RuleEdit = { op: "remove", annex: "2B", rule_id: "LS2863" };

describe("free reroute directives", () => {
  it("are read into their parts and written back letter by letter", () => {
    for (const edit of [GREECE, SPAIN, rule("RR2F_1", "(A1, B2)", "all"), rule("RR2F_2", "A1", "DEP (LG*) & VIA (KIFMI)", "00:00-24:00")]) {
      const directive = directiveOf(edit)!;
      expect(directive.flow).not.toBeNull();
      expect(editOf(edit, directive)).toEqual(edit);
    }
    expect(directiveOf(SPAIN)!.flow).toEqual({ dep: ["LE*"], arr: [], via: [], notDep: ["LEAP", "LEBL"], notArr: ["LEAP", "LFMP"] });
    expect(directiveOf(BAN)).toBeNull();
  });

  it("keep a flow that the fields cannot hold as text", () => {
    const edit = rule("RR2F_3", "A1", "1. DEP (LG*)\n2. ARR (EG*)");
    const directive = directiveOf(edit)!;
    expect(directive.flow).toBeNull();
    expect(editOf(edit, directive)).toEqual(edit);
  });

  it("can be changed, and say when they cannot be sent", () => {
    const [item] = basketFromDirectives([GREECE]);
    const directive = directiveOf(GREECE)!;
    const edit = editOf(GREECE, { ...directive, start: "10:00", flow: { ...directive.flow!, arr: ["EG*"] } });
    expect(edit.fields).toMatchObject({ rule_id: GREECE.rule_id, utilization: "NOT AVBL FOR TFC\nDEP (LG*) & ARR (EG*)", time_applicability: "10:00-14:30 (10:00-14:30)" });
    expect(isChanged(item)).toBe(false);
    expect(isChanged({ ...item, edit })).toBe(true);
    expect(activeDirectives([{ ...item, edit }, { ...item, enabled: false }])).toEqual([edit]);
    expect(directiveProblem(directive)).toBe("");
    expect(directiveProblem({ ...directive, start: "22:00", end: "02:00" })).toBe(""); // past midnight
    expect(directiveProblem({ ...directive, end: directive.start })).toContain("last");
    expect(directiveProblem({ ...directive, areas: [] })).toContain("airspace");
    expect(directiveProblem({ ...directive, areas: ["A-1"] })).toContain("not a name");
  });

  it("belong to the Reroute page, and are told in words", () => {
    expect(rerouteEdits([BAN, GREECE])).toEqual([GREECE]);
    expect(ruleEdits([BAN, GREECE])).toEqual([BAN]);
    expect(flowWords(directiveOf(rule("RR2F_1", "A1", "all"))!)).toBe("all traffic");
    expect(editLine(GREECE)).toBe(directiveLine(directiveOf(GREECE)!));
    expect(editLine(GREECE)).toBe("EDUUNTM3C closed 09:30–14:30, departing LG*");
  });
});
