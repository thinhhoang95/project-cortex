import { describe, expect, it } from "vitest";

import {
  activationsKey,
  activationsText,
  activeActivations,
  basketFromActivations,
  basketItem,
  clockOf,
  defaultWindow,
  minutesOf,
  nextWindow,
  scenarioOfRule,
  windowProblem,
  windowProblems,
  type Scenario,
  type ScenarioBasketItem,
} from "@/lib/rerouteScenarios";
import { LEGEND, legendKey, shapeLayers, type RuleShape } from "@/lib/ruleShapes";

const scenario = (id: string): Scenario => ({
  scenario_id: id,
  types: "RR",
  origin: "from LEBL",
  destination: "to EDDK",
  onload: ["LFBBCTA"],
  offload: ["LFMMCTA"],
  activatable: true,
  problems: [],
  closed_areas: ["LFMMCTA"],
  left_out: [],
});
const item = (id: string, start: string, end: string, enabled = true): ScenarioBasketItem => ({ ...basketItem(scenario(id), { start, end }), enabled });

describe("windows of a scenario", () => {
  it("reads and writes times of day", () => {
    expect(minutesOf("09:30")).toBe(570);
    expect(minutesOf("24:00")).toBe(1440);
    expect(minutesOf("24:01")).toBeNull();
    expect(minutesOf("9h")).toBeNull();
    expect(clockOf(570)).toBe("09:30");
    expect(clockOf(2000)).toBe("24:00");
  });

  it("needs an end after the start", () => {
    expect(windowProblem("10:00", "14:00")).toBe("");
    expect(windowProblem("14:00", "10:00")).not.toBe("");
    expect(windowProblem("", "10:00")).not.toBe("");
  });

  it("starts at the hour of the clock and stays within the day", () => {
    expect(defaultWindow(13.5 * 3600)).toEqual({ start: "13:00", end: "17:00" });
    expect(defaultWindow(23 * 3600)).toEqual({ start: "20:00", end: "24:00" });
  });
});

describe("the reroute basket", () => {
  const twice = { ...item("RN1", "13:00", "16:00"), windows: [{ start: "13:00", end: "16:00" }, { start: "08:00", end: "09:00" }] };

  it("asks for every window of a scenario, in the order of the day, and takes them back", () => {
    const active = activeActivations([twice]);
    expect(active).toEqual([
      { scenario_id: "RN1", start: "08:00", end: "09:00" },
      { scenario_id: "RN1", start: "13:00", end: "16:00" },
    ]);
    const back = basketFromActivations(active);
    expect(back).toHaveLength(1);
    expect(back[0].windows).toEqual([{ start: "08:00", end: "09:00" }, { start: "13:00", end: "16:00" }]);
  });

  it("refuses windows that overlap, and lets one begin where the other ends", () => {
    expect(windowProblems([{ start: "08:00", end: "10:00" }, { start: "10:00", end: "11:00" }])).toEqual(["", ""]);
    const overlap = [{ start: "08:00", end: "10:00" }, { start: "09:00", end: "11:00" }];
    expect(windowProblems(overlap).every(Boolean)).toBe(true);
    expect(activeActivations([{ ...twice, windows: overlap }])).toEqual([]);
  });

  it("proposes the next window after the others", () => {
    expect(nextWindow(twice.windows)).toEqual({ start: "17:00", end: "18:00" });
    expect(nextWindow([{ start: "20:00", end: "24:00" }])).toEqual({ start: "", end: "" });
  });

  it("asks for the scenarios that are on, in a fixed order", () => {
    const basket = [item("RR9", "10:00", "12:00"), item("RN1", "9:00", "11:00"), item("RR2", "10:00", "12:00", false), item("RR3", "12:00", "10:00")];
    const active = activeActivations(basket);
    expect(active).toEqual([
      { scenario_id: "RN1", start: "09:00", end: "11:00" },
      { scenario_id: "RR9", start: "10:00", end: "12:00" },
    ]);
    expect(activationsKey(active)).toBe(activationsKey([...active].reverse()));
    expect(activationsText(active)).toBe("RN1 09:00–11:00, RR9 10:00–12:00");
  });

  it("comes back from the scenarios of a plan, with what it knew of them", () => {
    const back = basketFromActivations([{ scenario_id: "RN1", start: "08:00", end: "09:00" }, { scenario_id: "NEW", start: "01:00", end: "02:00" }], [item("RN1", "10:00", "12:00", false)]);
    expect(back[0]).toMatchObject({ scenario_id: "RN1", windows: [{ start: "08:00", end: "09:00" }], enabled: true, origin: "from LEBL" });
    expect(back[1]).toMatchObject({ scenario_id: "NEW", origin: "", offload: [] });
  });

  it("names the scenario behind the rule that switches it on", () => {
    expect(scenarioOfRule("RR2_RN1LFSIK")).toBe("RN1LFSIK");
    expect(scenarioOfRule("RR2_RN1LFSIK@2")).toBe("RN1LFSIK (window 2)");
    expect(scenarioOfRule("LF3726")).toBe("LF3726");
  });
});

describe("a scenario on the map", () => {
  it("stripes the off-load areas in red and tints the on-load areas in green", () => {
    expect(legendKey("offload")).toBe("offload");
    expect(LEGEND.offload).toMatchObject({ fill: "stripe", color: "#ef4444" });
    expect(LEGEND.onload).toMatchObject({ fill: "tint", color: "#22c55e" });
    const outline: GeoJSON.Polygon = { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] };
    const area = { label: "A", name: "A", note: "", lat: 0, lon: 0, min_fl: 245, max_fl: 660, outline };
    const shape: RuleShape = {
      rule: "RN1", rule_id: "RN1", annex: "reroute scenario", text: "", effects: ["reroute"],
      areas: [{ ...area, role: "offload" }, { ...area, role: "onload", label: "B", name: "B" }],
      points: [{ role: "via", kind: "point", label: "SAMAR", note: "", lat: 1, lon: 1 }],
      links: [], undrawn: [], bounds: [0, 0, 1, 1],
    };
    const layers = shapeLayers([shape]);
    expect(layers.areas.features.map((feature) => [feature.properties?.key, feature.properties?.fill])).toEqual([["offload", "stripe"], ["onload", "tint"]]);
    expect(shapeLayers([shape], new Set(["onload"] as const)).areas.features).toHaveLength(1);
    expect(layers.points.features[0].properties?.label).toBe("SAMAR");
  });
});
