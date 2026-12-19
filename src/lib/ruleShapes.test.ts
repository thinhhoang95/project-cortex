import { describe, expect, it } from "vitest";

import { effectText, isDrawn, LEGEND, LEGEND_KEYS, legendKey, legendOf, markerId, SHAPE_ROLES, shapeBounds, shapeLayers, type RuleShape } from "@/lib/ruleShapes";

const square: GeoJSON.Geometry = { type: "Polygon", coordinates: [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]] };

function rule(change: Partial<RuleShape> = {}): RuleShape {
  return {
    rule: "LF1",
    rule_id: "LF1",
    annex: "2B",
    text: "NOT AVBL FOR TFC VIA AREA EXC VIA (A UN1 B)",
    effects: ["not_available"],
    areas: [{ role: "via", label: "AREA", name: "Somewhere", note: "item 1", lat: 1, lon: 1, min_fl: 195, max_fl: 660, outline: square }],
    points: [
      { role: "banned", kind: "point", label: "P", note: "", lat: 1, lon: 1 },
      { role: "except", kind: "point", label: "A", note: "item 1a", lat: 1, lon: 0 },
      { role: "except", kind: "aerodrome", label: "LFPG", note: "DEP", lat: 1, lon: 2 },
    ],
    links: [{ role: "except", kind: "airway", label: "UN1", note: "item 1a", arrow: true, path: [[0, 1], [1, 1], [2, 1]] }],
    undrawn: ["E*** (ARR)"],
    bounds: [0, 0, 2, 2],
    ...change,
  };
}

describe("the looks of the roles", () => {
  it("has one look for every role that the backend can send", () => {
    for (const role of SHAPE_ROLES) expect(LEGEND_KEYS).toContain(legendKey(role));
    expect(new Set(LEGEND_KEYS.map((key) => LEGEND[key].label)).size).toBe(LEGEND_KEYS.length);
  });

  it("stripes what is closed and tells the free-route points apart by a letter too", () => {
    expect(LEGEND.banned.fill).toBe("cross");
    expect(LEGEND.only.fill).toBe("stripe");
    expect(["entry", "exit", "entry_exit", "intermediate"].map((key) => LEGEND[key as "entry"].letter)).toEqual(["E", "X", "EX", "I"]);
    expect(markerId("arrival_departure", "point")).toBe("rad-mark-connecting-pt-AD");
    expect(markerId("via", "aerodrome")).toBe("rad-mark-via-ad");
  });
});

describe("a rule as map features", () => {
  it("draws areas, links and points with the look of their role", () => {
    const layers = shapeLayers([rule()]);
    expect(layers.areas.features[0].properties).toMatchObject({ rule: "LF1", key: "via", fill: "none", label: "Somewhere" });
    expect(layers.areas.features[0].properties?.tip).toBe("Somewhere (AREA)\nThe traffic that the rule is about: VIA, DEP, ARR, crossing\nitem 1; FL195 to FL660");
    expect(layers.areaLabels.features[0].geometry).toEqual({ type: "Point", coordinates: [1, 1] });
    expect(layers.links.features[0].properties).toMatchObject({ key: "except", kind: "airway", label: "UN1", arrow: true, color: LEGEND.except.color });
    expect(layers.points.features.map((feature) => [feature.properties?.image, feature.properties?.rank])).toEqual([
      ["rad-mark-banned-pt", 0], // what the rule closes lies over the traffic it names
      ["rad-mark-except-pt", 1],
      ["rad-mark-except-ad", 1],
    ]);
  });

  it("leaves out the looks that are hidden", () => {
    const layers = shapeLayers([rule()], new Set(["except"]));
    expect([layers.areas.features.length, layers.links.features.length, layers.points.features.length]).toEqual([1, 0, 1]);
  });

  it("counts the parts of each look in the order of the legend", () => {
    expect(legendOf([rule(), rule({ rule: "LF2" })])).toEqual([
      { key: "banned", count: 2 },
      { key: "via", count: 2 },
      { key: "except", count: 6 },
    ]);
  });

  it("frames several rules together and knows a rule without a place", () => {
    const nowhere = rule({ areas: [], points: [], links: [], bounds: null });
    expect(shapeBounds([rule(), rule({ bounds: [-3, 1, 1, 5] }), nowhere])).toEqual([-3, 0, 2, 5]);
    expect(shapeBounds([nowhere])).toBeNull();
    expect([isDrawn(rule()), isDrawn(nowhere)]).toEqual([true, false]);
  });

  it("says in words what the rule does", () => {
    expect(effectText(rule({ effects: ["compulsory", "not_available"] }))).toBe("Compulsory for the traffic shown; then: Not available for the traffic shown");
  });
});
