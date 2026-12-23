import { describe, expect, it } from "vitest";

import { copyOf, EMPTY_FORM, fieldsOf, formOf, typedName, withName } from "@/lib/customScenarios";
import { basketItem, type Scenario } from "@/lib/rerouteScenarios";
import type { RuleShape } from "@/lib/ruleShapes";

const SCENARIO = { scenario_id: "RN1", closed_areas: ["LFMMCTA"] } as Scenario;
const SHAPE = { areas: [{ role: "offload", label: "LFMMCTA" }, { role: "onload", label: "LFBBCTA" }] } as unknown as RuleShape;

describe("custom scenarios", () => {
  it("reads the text of the form as names and writes them back", () => {
    const fields = fieldsOf({ ...EMPTY_FORM, name: "x", offload: "lfmmcta, LFMMCTA lfbbcta,", dep: "le*" });
    expect(fields.offload).toEqual(["LFMMCTA", "LFBBCTA"]);
    expect(fields.flow).toEqual({ dep: ["LE*"], arr: [], via: [], not_dep: [], not_arr: [] });
    expect(formOf(fields).offload).toBe("LFMMCTA, LFBBCTA");
  });

  it("starts from a published scenario, and says when its traffic does not fit the fields", () => {
    const good = copyOf({ ...SCENARIO, flow_text: "DEP (LE**) & ARR (ED**) & NOT DEP (LEBL)" }, SHAPE);
    expect(good.flowLeftOut).toBe(false);
    expect(good.form).toMatchObject({ offload: "LFMMCTA", onload: "LFBBCTA", dep: "LE**", arr: "ED**", not_dep: "LEBL" });
    for (const flow_text of ["", "1. DEP (LE**)\n2. DEP (LF**)"]) {
      const odd = copyOf({ ...SCENARIO, flow_text }, SHAPE);
      expect(odd.flowLeftOut).toBe(true);
      expect(odd.form.dep).toBe("");
    }
  });

  it("goes on in the basket under the id of its new version", () => {
    const old = basketItem({ ...SCENARIO, scenario_id: "USR_X" }, { start: "06:00", end: "22:00" });
    const now = basketItem({ ...SCENARIO, scenario_id: "USR_X_V2" }, old.windows[0]);
    expect([now.scenario_id, now.windows]).toEqual(["USR_X_V2", [{ start: "06:00", end: "22:00" }]]);
  });

  it("puts a suggested name in the place of the one being typed", () => {
    expect(typedName("LFMMCTA, lfb")).toBe("LFB");
    expect(typedName("LFMMCTA, ")).toBe("");
    expect(withName("LFMMCTA, lfb", "LFBBCTA")).toBe("LFMMCTA, LFBBCTA, ");
  });
});
