import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import SolutionResultView, { type SolutionTab } from "@/components/solutions/SolutionResultView";
import type { ResultPayload } from "@/lib/dynamicRad";
import { fitsDraft, partsText, toTrajectories, trafficText, type SolutionFlight, type SolutionParts, type SolutionSummary } from "@/lib/solutions";

vi.mock("@/components/dynamic-rad/ResultRoutes", () => ({
  default: ({ result }: { result: ResultPayload }) => <p>routes of {result.flights.map((f) => f.flight_id).join(" ")}</p>,
  SortHead: ({ children }: { children: React.ReactNode }) => <th>{children}</th>,
}));
vi.mock("@/components/dynamic-rad/ResultDistance", () => ({ default: () => <p>distances</p> }));
vi.mock("@/components/dynamic-rad/ResultSectors", () => ({ default: () => <p>sectors</p> }));

const flight = (id: string, more: Partial<SolutionFlight>): SolutionFlight => ({
  flight_id: id, origin: "LEBL", destination: "EDDF", eobt: "2023-07-16T06:10:00", groups: [], rules: [], new_route: false, base_nm: 600, edited_nm: 600,
  base_flown_nm: 600, edited_flown_nm: 600, planned_again: false, delay_min: 0, callsign: "", regulations: [], ...more,
});
const FLIGHTS = [flight("F1", { planned_again: true, new_route: true }), flight("F2", { delay_min: 33, regulations: ["LFMGG"] })];

function summary(parts: SolutionParts): SolutionSummary {
  const empty = { total: 0, rows: [] };
  return {
    schema: 1,
    parts,
    kpis: {
      demand: { excess_before: 87735, excess_after: 86957, excess_change: -778, excess_change_pct: -0.9, peak_excess_before: 88, peak_excess_after: 84, bins_over_before: 1, bins_over_after: 1, hotspots_before: 1093, hotspots_after: 1088, volumes_relieved: 7, volumes_newly_hot: 4 },
      routes: parts.rad || parts.reroutes ? { flights_planned_again: 1, flights_new_route: 1, flights_without_route: 0, flights_gained_route: 0, extra_nm: 12, extra_cost_nm: 14, mean_extra_nm: 12, max_extra_nm: 12, flights_longer: 1, flights_shorter: 0, extra_min: 2 } : null,
      delay: parts.regulations ? { flights: 1, total_min: 33, mean_min: 33, median_min: 33, p95_min: 33, max_min: 33, flights_over_15: 1, min_per_flight_of_day: 0.1, classes: [{ from: 31, to: 60, flights: 1 }, { from: 91, to: null, flights: 0 }] } : null,
      flights: { in_day: 200, touched: 2, touched_pct: 1, rerouted_and_delayed: null },
      efficiency: { excess_removed_per_100_delay_min: null, excess_removed_per_100_extra_nm: null },
      complexity: null,
    },
    stages: [],
    measures: [],
    breakdowns: { operator: null, od: empty, departure: empty, hour: empty, acc: empty },
  };
}

const show = (parts: SolutionParts, initialTab: SolutionTab, more = {}) =>
  renderToStaticMarkup(
    <SolutionResultView
      result={{ meta: { plan: "p", warnings: ["Look here."], sectors_with_a_change: 469, sectors_with_traffic: 477 }, metrics: [], slots: [], day_totals: {}, sectors: [], flights: FLIGHTS } as unknown as ResultPayload}
      summary={summary(parts)}
      routes={{ before: [], after: [] }}
      callsigns={new Map()}
      demand={<p>volumes</p>}
      initialTab={initialTab}
      {...more}
    />,
  );
const ALL = { rad: true, reroutes: true, regulations: true };
const RAD = { rad: true, reroutes: false, regulations: false };
const REGULATIONS = { rad: false, reroutes: false, regulations: true };

describe("the shared result view", () => {
  it("shows every part of a full package", () => {
    const overview = show(ALL, "overview");
    expect(overview).toContain("86,957");
    expect(overview).toContain("Look here.");
    expect(overview).toContain("of 477 with traffic");
    expect(overview).not.toContain("not part of this solution");
    expect(show(ALL, "routes")).toContain("routes of F1<"); // F2 is only delayed
    const delay = show(ALL, "delay");
    expect(delay).toContain("LFMGG");
    expect(delay).toContain("over 90 min");
    expect(show(ALL, "demand")).toContain("volumes");
    expect(show(ALL, "complexity")).toContain("sectors");
  });

  it("says which parts a package does not have", () => {
    expect(show(REGULATIONS, "overview").match(/not part of this solution/g)).toHaveLength(2);
    expect(show(REGULATIONS, "routes")).toContain("every flight keeps its route");
    expect(show(REGULATIONS, "distance")).toContain("flies the same distance");
    expect(show(REGULATIONS, "complexity", { complexityMissing: "The sectors cannot be counted." })).toContain("The sectors cannot be counted.");
    expect(show(RAD, "delay")).toContain("no flight is delayed");
    expect(show(RAD, "breakdown")).toContain("Nothing changes here.");
  });

  it("shows a draft whose figures are still being added up, or failed", () => {
    expect(show(RAD, "routes", { summary: null })).toContain("routes of F1<");
    expect(show(RAD, "overview", { summary: null })).toContain("Adding up the figures");
    expect(show(RAD, "overview", { summary: null, summaryError: "no such plan" })).toContain("no such plan");
  });
});

describe("the parts of a solution", () => {
  it("are named, and runs on other flights do not fit a draft", () => {
    expect(partsText({ rad: true, reroutes: false, regulations: true })).toBe("RAD rule changes + Regulations");
    expect(["planner", "standard", "rnest"].map(trafficText)).toEqual(["planner routes", "filed traffic", "RNEST traffic"]);
    expect([fitsDraft({ traffic: "standard" }), fitsDraft({ traffic: "rnest" }), fitsDraft({ traffic: null })]).toEqual([true, false, true]);
  });

  it("turns stored tracks into what the maps draw", () => {
    const [track] = toTrajectories([{ flight_id: "F1", callsign: "", origin: "LEBL", destination: "EDDF", coords: [[1, 2, 3], [4, 5, 6]], times: [10, 20] }]);
    expect(track).toMatchObject({ flightId: "F1", callSign: undefined, t0: 10, t1: 20 });
  });
});
