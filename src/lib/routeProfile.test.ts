import { describe, expect, it } from "vitest";

import { routesOfMarks, withMeasureMark } from "@/components/dynamic-rad/flightMarks";
import type { ResultFlight, RuleEdit } from "@/lib/dynamicRad";
import { belongsTo, delayOf, measureFlights, NO_RULE, sameRule } from "@/lib/measureFlights";
import type { Trajectory } from "@/lib/models";
import { comparedProfile, highestLevel, levelAt, profileOf } from "@/lib/routeProfile";

const track = (flightId: string, coords: Trajectory["coords"]): Trajectory => ({ flightId, coords, t0: 0, t1: 1, times: coords.map((_, i) => i) });

describe("the profile of a route", () => {
  // one degree of latitude is 60 NM
  const before = profileOf(track("F1", [[0, 0, 0], [0, 1, 30000], [0, 2, 0]]));
  const after = profileOf(track("F1", [[0, 0, 0], [0, 1, 36000], [0, 3, 0]]));

  it("is the level over the distance flown", () => {
    expect(before.map((point) => Math.round(point.nm))).toEqual([0, 60, 120]);
    expect(levelAt(before, 30)).toBeCloseTo(150, 0);
    expect(levelAt(before, 500)).toBeNull();
    expect([highestLevel(before), highestLevel(after), highestLevel([])]).toEqual([300, 360, null]);
  });

  it("is compared at the points of both; the longer one goes on alone", () => {
    const rows = comparedProfile(before, after);
    expect(rows).toHaveLength(4); // the start and the first top are shared
    expect(rows[1]).toMatchObject({ before: 300, after: 360 });
    expect(rows[3].before).toBeNull();
    expect(comparedProfile([], after).every((row) => row.before === null)).toBe(true);
  });

  it("is empty without heights", () => {
    expect(profileOf(track("F1", [[0, 0], [0, 1]]))).toEqual([]);
    expect(profileOf(undefined)).toEqual([]);
  });
});

describe("the flights of one change", () => {
  const flight = (flight_id: string, rules: string[], new_route = true) => ({ flight_id, rules, new_route }) as ResultFlight;
  const edit = (rule_id: string): RuleEdit => ({ op: "remove", annex: "2B", rule_id });
  const flights = [flight("F1", ["LF1"]), flight("F2", ["LF1_2", "LF10"], false), flight("F3", [])];

  it("are found by the rule, also with a row number", () => {
    expect([sameRule("LF1_2", "LF1"), sameRule("LF10", "LF1"), sameRule("LF1_X", "LF1")]).toEqual([true, false, false]);
    expect(measureFlights([edit("LF1"), edit("LF10")], flights).map((m) => [m.rule, m.flights, m.newRoutes])).toEqual([["LF1", 2, 1], ["LF10", 1, 0], [NO_RULE, 1, 1]]);
    expect(belongsTo(flights[2], NO_RULE)).toBe(true);
  });

  it("are not offered when the draft does not say whose they are", () => {
    expect(measureFlights([edit("LF1"), edit("LF10")], [flight("F1", []), flight("F2", [])])).toEqual([]);
  });

  it("have the delay figures of their regulation alone", () => {
    const delay = delayOf([16, 5, 40, 10], [{ from: 1, to: 15, flights: 9 }, { from: 16, to: null, flights: 9 }]);
    expect(delay).toMatchObject({ flights: 4, total_min: 71, mean_min: 17.8, median_min: 13, p95_min: 40, max_min: 40, flights_over_15: 2 });
    expect(delay.classes.map((row) => row.flights)).toEqual([2, 2]);
    expect(delayOf([], []).mean_min).toBeNull();
  });

  it("limit the routes on the main map, one change at a time", () => {
    const routes = { before: [track("F1", []), track("F2", [])], after: [track("F1", []), track("F2", [])] };
    expect(routesOfMarks(routes, [{ key: "p|rule|X", label: "X", ids: ["F1"] }])).toBe(routes); // another group limits nothing
    const marks = withMeasureMark(withMeasureMark([], "LF1", "one", ["F1"]), "LF10", "two", ["F2"]);
    expect(marks.map((mark) => mark.label)).toEqual(["two"]);
    expect(routesOfMarks(routes, marks).after.map((t) => t.flightId)).toEqual(["F2"]);
  });
});
