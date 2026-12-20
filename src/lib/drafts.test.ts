import { describe, expect, it } from "vitest";

import type { RuleEdit } from "@/lib/dynamicRad";
import { activationOf, editLine, formatMb, mergeEdits, ruleEdits, scenarioEdits } from "@/lib/drafts";

const scenario: RuleEdit = {
  op: "add",
  annex: "2B",
  rule_id: "RR2_RN1LFSIK",
  fields: { rule_id: "RR2_RN1LFSIK", point_or_airspace: "LFMMCTA", time_applicability: "12:00-16:00 (12:00-16:00)" },
};
const cancelled: RuleEdit = { op: "remove", annex: "2B", rule_id: "LS2863" };
const direct: RuleEdit = { op: "change", annex: "3B_DCT", rule_id: "AB1", fields: { utilization: "x" } };

describe("the changes of a draft", () => {
  it("tells a scenario that is switched on from a rule edit", () => {
    expect(activationOf(scenario)).toEqual({ scenario_id: "RN1LFSIK", start: "12:00", end: "16:00" });
    expect(activationOf(cancelled)).toBeNull();
    // a rule that was added by hand under such a name, without the window of a scenario, is a rule edit
    expect(activationOf({ ...scenario, fields: { time_applicability: "H24" } })).toBeNull();
    expect(scenarioEdits([cancelled, scenario, direct])).toEqual([scenario]);
    expect(ruleEdits([cancelled, scenario, direct])).toEqual([cancelled, direct]);
  });

  it("keeps the changes of the other page, in the order of the edit basket", () => {
    expect(mergeEdits([direct, cancelled], [scenario]).map((edit) => edit.rule_id)).toEqual(["LS2863", "RR2_RN1LFSIK", "AB1"]);
    // an edit of the basket replaces the kept one of the same rule
    const again = { ...scenario, fields: { ...scenario.fields, time_applicability: "01:00-02:00 (01:00-02:00)" } };
    expect(mergeEdits([again], [scenario, cancelled])).toEqual([cancelled, again]);
    expect(mergeEdits([], [])).toEqual([]);
  });

  it("names a change in a few words", () => {
    expect(editLine(cancelled)).toBe("Cancelled 2B LS2863");
    expect(editLine(direct)).toBe("Edited 3B DCT AB1");
    expect(editLine(scenario)).toBe("Scenario RN1LFSIK 12:00\u201316:00");
    expect([0.4, 62, 1430].map(formatMb)).toEqual(["0.4 MB", "62 MB", "1.4 GB"]);
  });
});
